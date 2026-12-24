import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, T } from '../lib/game.js';

class Clock {
  constructor() { this.t = 0; this.q = []; this.n = 0; }
  now() { return this.t; }
  set(fn, ms) { const h = { at: this.t + ms, fn, n: this.n++ }; this.q.push(h); return h; }
  clear(h) { this.q = this.q.filter((x) => x !== h); }
  run(ms) {
    const end = this.t + ms;
    for (;;) { const h = this.q.filter((x) => x.at <= end).sort((a, b) => a.at - b.at || a.n - b.n)[0]; if (!h) break; this.clear(h); this.t = h.at; h.fn(); }
    this.t = end;
  }
}
const Q = () => ({ text: 'Q', category: 'C', options: ['a', 'b', 'c', 'd'], correct: 2 });
function setup(n, round) {
  const clock = new Clock();
  const g = new Game({ draw: Q, clock, rnd: () => 0.5 });
  for (let i = 0; i < n; i++) g.join({ id: `p${i}`, kind: 'phone', name: `P${i}` });
  if (round) { g.start(); g.plan = [round]; g.roundNo = -1; g._nextRound(); clock.run(T.intro); }
  return { g, clock, score: (i) => g.player(`p${i}`).score };
}

// A considered press: waits for the buttons to settle, as a person reading them would.
const tap = (g, clock, id, b) => { clock.run(g._settling(g.player(id))); g.press(id, b); };

test('all ready starts the game, and un-readying stops the countdown', () => {
  const { g, clock } = setup(2);
  g.press('p0', 'red'); g.press('p1', 'red'); g.press('p1', 'red');
  clock.run(T.countdown + 10); assert.equal(g.phase, 'lobby');
  g.press('p1', 'red'); clock.run(T.countdown); assert.equal(g.phase, 'intro');
});
test('one player only gets the rounds that work alone', () => {
  const { g } = setup(1); g.start(); assert.deepEqual(g.plan, ['everyone', 'quick', 'stakes']);
});
test('everyone in: flat points, first answer sticks', () => {
  const { g, clock, score } = setup(2, 'everyone'); clock.run(T.read);
  g.press('p0', 2); g.press('p1', 1); 
  assert.equal(g.phase, 'reveal'); assert.equal(score(0), 250); assert.equal(score(1), 0);
});
test('quick draw pays by speed among right answers only', () => {
  const { g, clock, score } = setup(3, 'quick'); clock.run(T.read);
  g.press('p1', 0); g.press('p2', 2); g.press('p2', 0); g.press('p0', 2);
  assert.deepEqual([score(0), score(1), score(2)], [300, 0, 400]);
});
test('a press for an old question is dropped', () => {
  const { g, clock } = setup(2, 'everyone'); clock.run(T.read);
  g.press('p0', 2, g.qn - 1); assert.equal(g.answers.size, 0);
});
test('the answer never leaves the server before the reveal', () => {
  const { g, clock } = setup(2, 'everyone');
  assert.equal(g.view('p0').question.correct, null); assert.equal(g.view().question.options, null);
  clock.run(T.read); assert.equal(g.view().question.correct, null); assert.ok(g.view().question.options);
  g.press('p0', 1); assert.equal(g.view('p1').players[0].choice, null);
  g.press('p1', 1); assert.equal(g.view().question.correct, 2);
});
test('robbery: wrong buzz costs, others get a go, thief takes from the chosen victim', () => {
  const { g, clock, score } = setup(3, 'robbery');
  g.player('p0').score = 1000; g.player('p1').score = 250; clock.run(T.read);
  tap(g, clock, 'p0', 'red'); tap(g, clock, 'p1', 'red'); assert.equal(g.buzzer, 'p0');
  tap(g, clock, 'p0', 0); assert.equal(score(0), 700); assert.equal(g.phase, 'buzz');
  tap(g, clock, 'p0', 'red'); assert.equal(g.phase, 'buzz');
  tap(g, clock, 'p2', 'red'); tap(g, clock, 'p2', 2); assert.equal(g.phase, 'steal');
  assert.deepEqual(g.victims, ['p0', 'p1']);
  tap(g, clock, 'p2', 1); assert.equal(score(1), 0); assert.equal(score(2), 350); assert.equal(g.result.amount, 250);
});
test('robbery: everyone wrong ends the question', () => {
  const { g, clock } = setup(2, 'robbery'); clock.run(T.read);
  tap(g, clock, 'p0', 'red'); clock.run(T.solo); tap(g, clock, 'p1', 'red'); tap(g, clock, 'p1', 0);
  assert.equal(g.phase, 'reveal'); assert.equal(g.result.kind, 'nobody');
});
test('potato: right passes it on, wrong keeps it, bang costs the holder', () => {
  const { g, clock, score } = setup(2, 'potato');
  assert.equal(g.holder, 'p0'); tap(g, clock, 'p1', 2); assert.equal(g.phase, 'potato');
  tap(g, clock, 'p0', 2); assert.equal(g.holder, 'p1'); clock.run(T.passed);
  tap(g, clock, 'p1', 0); assert.equal(g.holder, 'p1');
  g.player('p1').score = 900; clock.run(T.fuseMax);
  g.player('p1'); assert.equal(score(1), 600); assert.equal(score(0), 100);
});
test('pause freezes every clock, including the fuse', () => {
  const { g, clock } = setup(2, 'potato'); clock.run(3000); g.pause();
  const left = g.timeLeft('fuse').left; clock.run(600000); assert.equal(g.phase, 'potato'); g.press('p0', 2); assert.equal(g.answers.size, 0);
  g.pause(); assert.equal(g.timeLeft('fuse').left, left); clock.run(T.potato - 3000 + 1); assert.equal(g.phase, 'passed');
});
test('players dropping off never stall the game', () => {
  for (const r of ['everyone', 'robbery', 'potato']) {
    const { g, clock } = setup(3, r); if (r !== 'potato') clock.run(T.read);
    if (r === 'everyone') { g.press('p0', 2); g.press('p1', 2); g.setConnected('p2', false); assert.equal(g.phase, 'reveal'); }
    if (r === 'robbery') { g.press('p0', 'red'); g.setConnected('p0', false); assert.equal(g.phase, 'buzz'); }
    if (r === 'potato') { g.leave('p0'); assert.equal(g.holder, 'p1'); g.setConnected('p2', false); clock.run(1); }
  }
});
test('200 random games always reach the end, unless everybody leaves', () => {
  let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  let quit = 0;
  for (let k = 0; k < 200; k++) {
    const clock = new Clock(); const g = new Game({ draw: Q, clock, rnd, topics: () => ['A', 'B', 'C', 'D'] }); g.setPicker(['last', 'winner', 'vote'][k % 3]); g.setLength(['short', 'medium', 'long'][k % 5 % 3]); const n = 1 + Math.floor(rnd() * 8);
    for (let i = 0; i < n; i++) g.join({ id: `p${i}`, kind: 'phone' });
    g.start(); let guard = 0;
    while (!['final', 'lobby'].includes(g.phase) && guard++ < 20000) {
      const id = `p${Math.floor(rnd() * n)}`; const x = rnd();
      if (x < 0.004) g.leave(id); else if (x < 0.02) g.setConnected(id, false); else if (x < 0.06) g.setConnected(id, true);
      else if (x < 0.07) g.pause(); else g.press(id, rnd() < 0.3 ? 'red' : Math.floor(rnd() * 4));
      if (g.paused && rnd() < 0.3) g.pause();
      clock.run(rnd() * 3000);
      for (const p of g.players) assert.ok(p.score >= 0 && Number.isInteger(p.score));
    }
    if (g.phase === 'lobby') { assert.equal(g.players.length, 0, 'only a game nobody is in may stop early'); quit++; continue; }
    if (g.players.length) assert.ok(g.players.some((p) => p.place === 1), 'somebody has to win');
    assert.equal(g.phase, 'final', `game ${k} stuck in ${g.phase}`);
  }
  assert.ok(quit < 100, `${quit} games were abandoned`);
});
test('skip always gets to the end, bombs included', () => {
  const { g } = setup(4); g.start(); let n = 0;
  while (g.phase !== 'final' && n++ < 250) g.skip();
  g.skip(); assert.equal(g.phase, 'final'); assert.equal(g.timers.size, 0);
  g.skip(); assert.equal(g.phase, 'lobby');
});

function chooser(n, { picker = 'last', scores = [] } = {}) {
  const clock = new Clock(); const asked = [];
  const g = new Game({ draw: (w) => { asked.push(w.topic); return Q(); }, clock, rnd: () => 0.5, topics: () => ['Films', 'Sport', 'Food', 'Music'] });
  for (let i = 0; i < n; i++) g.join({ id: `p${i}`, kind: 'phone' });
  g.setPicker(picker); g.start(); g.plan = ['everyone', 'quick']; scores.forEach((x, i) => { g.players[i].score = x; });
  return { g, clock, asked };
}
test('last place picks the category, nobody else can, and it lasts three questions', () => {
  const { g, clock, asked } = chooser(3, { scores: [500, 100, 900] }); clock.run(T.intro);
  assert.equal(g.phase, 'pick'); assert.equal(g.chooser, 'p1'); assert.equal(g.view().question, null);
  tap(g, clock, 'p0', 0); assert.equal(g.phase, 'pick'); tap(g, clock, 'p1', 2); assert.equal(g.phase, 'picked'); assert.equal(g.topic, 'Food');
  for (let i = 0; i < 3; i++) { clock.run(i ? T.reveal : T.picked); assert.equal(g.phase, 'read'); clock.run(T.read); for (const p of g.players) tap(g, clock, p.id, 0); }
  assert.deepEqual(asked, ['Food', 'Food', 'Food']); clock.run(T.reveal); assert.equal(g.phase, 'pick');
});
test('nobody picks: one is chosen for them', () => { const { g, clock } = chooser(2); clock.run(T.intro + T.pick); assert.equal(g.phase, 'picked'); assert.ok(g.topic); });
test('the picker leaving does not stall the game', () => { const { g, clock } = chooser(3, { scores: [5, 0, 9] }); clock.run(T.intro); g.leave('p1'); assert.equal(g.phase, 'picked'); });
test('voting: most votes wins, ends once everyone is in', () => {
  const { g, clock } = chooser(3, { picker: 'vote' }); clock.run(T.intro); assert.equal(g.chooser, null);
  tap(g, clock, 'p0', 3); tap(g, clock, 'p0', 1); tap(g, clock, 'p1', 1); assert.equal(g.phase, 'pick'); tap(g, clock, 'p2', 1); assert.equal(g.topic, 'Sport');
});
test('winner mode: whoever won the last round picks', () => {
  const { g, clock } = chooser(3, { picker: 'winner' }); clock.run(T.intro); tap(g, clock, g.chooser, 0);
  g.player('p2').score += 700; g.inRound = 99; clock.run(T.picked); assert.equal(g.phase, 'scores'); clock.run(T.scores + T.intro); assert.equal(g.chooser, 'p2');
});
test('high rollers: right wins the bet, wrong or silent loses it, no bet means the smallest', () => {
  const { g, clock, score } = setup(3, 'stakes'); for (const p of g.players) p.score = 1000;
  assert.equal(g.phase, 'bet'); g.press('p0', 0); g.press('p1', 1); assert.equal(g.view('p2').players[0].bet, null); clock.run(T.bet); clock.run(T.read);
  g.press('p0', 2); g.press('p1', 0); clock.run(T.answer); assert.deepEqual([0, 1, 2].map(score), [1500, 750, 950]);
  clock.run(T.reveal); assert.equal(g.phase, 'bet');
});
test('pies: first right answer throws, two hits is out, last one clean scores 1000', () => {
  const { g, clock, score } = setup(3, 'pies'); const round = (hit) => { clock.run(T.read); tap(g, clock, 'p0', 2); assert.equal(g.phase, 'toss'); tap(g, clock, 'p1', 0); tap(g, clock, 'p0', g.victims.indexOf(hit)); assert.equal(g.result.kind, 'splat'); clock.run(T.reveal); };
  round('p1'); round('p1'); assert.ok(g.player('p1').out); clock.run(T.read); tap(g, clock, 'p1', 2); assert.equal(g.phase, 'answer', 'someone who is out cannot answer');
  tap(g, clock, 'p0', 2); assert.deepEqual(g.victims, ['p2']); tap(g, clock, 'p0', 0); clock.run(T.reveal); round('p2');
  assert.deepEqual([0, 1, 2].map(score), [1000, 250, 500]);
});
test('countdown: points become time, answering stops your clock, last one standing wins on place not points', () => {
  const { g, clock } = setup(3); g.start(); g.plan = ['countdown']; g.roundNo = -1; g.players.forEach((p, i) => { p.score = [2000, 1000, 0][i]; }); g._nextRound(); clock.run(T.intro);
  assert.deepEqual(g.players.map((p) => p.fuel), [30000, 21000, 12000]); clock.run(1400); assert.equal(g.phase, 'drain'); assert.equal(g.view().question.correct, null);
  clock.run(1000); g.press('p2', 2); clock.run(1000); g.press('p1', 0); assert.equal(g.view().players[2].fuel, 11000);
  g.press('p0', 2); assert.equal(g.phase, 'reveal'); assert.deepEqual(g.players.map((p) => p.fuel), [28000, 15000, 13000]);
  clock.run(T.countReveal + 1400); g.press('p2', 2); clock.run(15000); assert.ok(g.player('p1').out); clock.run(13000); assert.ok(g.player('p0').out);
  assert.equal(g.phase, 'reveal'); clock.run(T.countReveal); assert.equal(g.phase, 'final'); assert.deepEqual(g.players.map((p) => p.place), [2, 3, 1]);
});
test('pausing the countdown stops every clock', () => {
  const { g, clock } = setup(2); g.start(); g.plan = ['countdown']; g.roundNo = -1; g._nextRound(); clock.run(T.intro + 1400 + 500); g.pause(); const f = g.view().players[0].fuel; clock.run(99999);
  assert.equal(g.view().players[0].fuel, f); assert.equal(g.view().players[0].draining, false); g.pause(); assert.equal(g.phase, 'drain');
});
test('a game everyone has left goes back to the joining screen', () => {
  { const { g } = setup(1, 'everyone'); g._final(); assert.equal(g.phase, 'final'); g.leave('p0'); assert.equal(g.phase, 'lobby'); }
  { const { g } = setup(2, 'everyone'); g.leave('p0'); assert.notEqual(g.phase, 'lobby'); g.leave('p1'); assert.equal(g.phase, 'lobby'); }
  for (const how of ['play', 'pause', 'final']) {
    const { g, clock } = setup(2, 'everyone'); if (how === 'pause') g.pause(); if (how === 'final') g._final();
    g.setConnected('p0', false); g.setConnected('p1', false); clock.run(T.empty - 1000); assert.notEqual(g.phase, 'lobby', how);
    clock.run(2000); assert.equal(g.phase, 'lobby', how); assert.equal(g.players.length, 0); assert.equal(g.paused, false);
  }
});
test('phones that come back in time keep their game', () => {
  const { g, clock } = setup(2, 'everyone'); g._final();
  g.setConnected('p0', false); g.setConnected('p1', false); clock.run(T.empty - 1000); g.setConnected('p1', true);
  clock.run(T.empty * 2); assert.equal(g.phase, 'final');
});

test('hammering the buzzer never picks an answer by accident', () => {
  const { g, clock } = setup(2, 'robbery'); clock.run(T.read);
  g.press('p0', 'red');
  for (let i = 0; i < 8; i++) { clock.run(150); g.press('p0', 0); }
  assert.equal(g.phase, 'solo'); assert.ok(g.view('p0').settling > 0);
  clock.run(T.calm); assert.equal(g.view('p0').settling, 0);
  g.press('p0', 2); assert.equal(g.phase, 'steal');
});
test('the bomb can not be answered by a tap that was already on its way', () => {
  const { g, clock } = setup(3, 'potato'); const h = g.holder, qn = g.qn;
  g.press(h, 2, qn); assert.equal(g.phase, 'potato');
  clock.run(T.settle); g.press(h, 2, qn); assert.equal(g.phase, 'passed');
});
test('somebody who never stops hammering still gets a go', () => {
  const { g, clock } = setup(2, 'robbery'); clock.run(T.read); g.press('p0', 'red');
  for (let i = 0; i < 25 && g.phase === 'solo'; i++) { clock.run(100); g.press('p0', 2); }
  assert.equal(g.phase, 'steal');
});
test('beat the intro: only with music, and sooner is worth more', () => {
  const { g } = setup(3); g.start(); assert.ok(!g.plan.includes('intro')); g.toLobby(); g.music = () => true; g.start(); assert.ok(g.plan.includes('intro'));
  const b = setup(3, 'intro'); b.clock.run(T.read); b.clock.run(100); b.g.press('p1', 2); b.clock.run(6000); b.g.press('p0', 2); b.g.press('p2', 1);
  assert.equal(b.score(1), 500); assert.equal(b.score(0), 300); assert.equal(b.score(2), 0);
});
test('everyone has their own noise, chosen with green and yellow', () => {
  const { g } = setup(2), heard = []; g.on('sound', (n) => heard.push(n));
  assert.notEqual(g.player('p0').noise, g.player('p1').noise);
  const was = g.player('p0').noise; g.press('p0', 3); assert.equal(g.player('p0').noise, was + 1); g.press('p0', 2); g.press('p0', 2); g.press('p0', 2);
  assert.equal(g.player('p0').noise, 10); assert.equal(heard.at(-1), 'noise:10');
  g.press('p0', 'red'); assert.equal(heard.at(-1), 'noise:10');
});

// ---- children ----
test('a child gets longer to answer, and nobody else can use it', () => {
  const { g, clock, score } = setup(2, 'everyone'); g.setKid('p1', true); clock.run(T.read + T.answer);
  assert.equal(g.phase, 'answer'); assert.equal(g.view().extra, true);
  g.press('p0', 2); assert.equal(g.answers.size, 0);
  g.press('p1', 2); assert.equal(g.phase, 'reveal'); assert.deepEqual([score(0), score(1)], [0, 250]);
});
test('no extra time without a child, once the child has answered, or when it runs out', () => {
  let { g, clock } = setup(2, 'everyone'); clock.run(T.read + T.answer); assert.equal(g.phase, 'reveal');
  ({ g, clock } = setup(2, 'everyone')); g.setKid('p1', true); clock.run(T.read); g.press('p1', 0); clock.run(T.answer); assert.equal(g.phase, 'reveal');
  ({ g, clock } = setup(2, 'everyone')); g.setKid('p1', true); clock.run(T.read + T.answer + T.kidExtra); assert.equal(g.phase, 'reveal');
});
test('a child leaving during their extra time does not hold everybody up', () => {
  const { g, clock } = setup(2, 'everyone'); g.setKid('p1', true); clock.run(T.read + T.answer); g.setConnected('p1', false); assert.equal(g.phase, 'reveal');
});
test('quick draw halves a child’s time', () => {
  const { g, clock, score } = setup(2, 'quick'); g.setKid('p1', true); clock.run(T.read);
  clock.run(3000); g.press('p0', 2); clock.run(2000); g.press('p1', 2); assert.deepEqual([score(0), score(1)], [300, 400]);
});
test('the bomb asks a child something easy and gives them longer', () => {
  const asked = [], clock = new Clock(), g = new Game({ draw: (w) => { asked.push(w.easy ?? null); return Q(); }, clock, rnd: () => 0.5 });
  g.join({ id: 'p0', kind: 'phone', name: 'A', kid: true }); g.join({ id: 'p1', kind: 'phone', name: 'B' });
  g.start(); g.plan = ['potato']; g.roundNo = -1; g._nextRound(); clock.run(T.intro);
  assert.equal(g.holder, 'p0'); assert.equal(asked.at(-1), 'all'); assert.equal(g.timeLeft().total, T.potato + T.kidPotato);
  tap(g, clock, 'p0', 2); clock.run(T.passed); assert.equal(g.holder, 'p1'); assert.equal(asked.at(-1), null); assert.equal(g.timeLeft().total, T.potato);
});
test('a finished game reports who played, and characters without a name stay out of it', () => {
  const clock = new Clock(), g = new Game({ draw: Q, clock, rnd: () => 0.5 }); let r = null; g.on('finished', (x) => { r = x; });
  g.join({ id: 'p0', kind: 'phone', name: 'Anna' }); g.join({ id: 'p1', kind: 'usb' });
  g.start(); g.plan = ['robbery']; g.roundNo = -1; g._nextRound(); clock.run(T.intro + T.read);
  clock.run(420); g.press('p0', 'red'); tap(g, clock, 'p0', 2); assert.deepEqual(g.fastest, { name: 'Anna', ms: 420 });
  g.plan = ['robbery']; g._endRound(); assert.equal(g.phase, 'final');
  assert.equal(r.players.find((p) => p.name === 'Anna').place, 1); assert.equal(r.players.filter((p) => p.name === null).length, 1); assert.equal(r.fastest.ms, 420);
});
test('a game everybody walked out of does not count, but one that ends on nothing does', () => {
  for (const [points, stay] of [[500, false], [0, true], [500, true]]) {
    const clock = new Clock(), g = new Game({ draw: Q, clock, rnd: () => 0.5 }); let n = 0; g.on('finished', () => { n++; });
    for (const id of ['p0', 'p1']) g.join({ id, kind: 'phone', name: id }); g.start(); g.player('p0').score = points;
    if (!stay) for (const id of ['p0', 'p1']) g.setConnected(id, false);
    g._final(); assert.equal(n, stay ? 1 : 0); assert.equal(g.phase, 'final');
  }
});

test('robbery: answers stay hidden until somebody buzzes, or nobody dares', () => {
  const a = setup(3, 'robbery'); a.clock.run(T.read); assert.equal(a.g.phase, 'buzz');
  assert.equal(a.g.view().question.options, null); assert.equal(a.g.view('p1').question.options, null);
  a.g.press('p0', 'red'); assert.equal(a.g.view('p1').question.options.length, 4);       // up for everyone once somebody commits
  a.clock.run(T.solo); assert.equal(a.g.phase, 'buzz'); assert.equal(a.g.view().question.options.length, 4);
  const b = setup(3, 'robbery'); b.clock.run(T.read); b.clock.run(T.buzzBlind); assert.equal(b.g.phase, 'buzz'); assert.equal(b.g.view().question.options.length, 4);
  b.clock.run(T.buzz); assert.equal(b.g.phase, 'reveal');
});
test('robbery: buzzing before the answers show is worth more', () => {
  const a = setup(2, 'robbery'); a.clock.run(T.read); tap(a.g, a.clock, 'p0', 'red'); tap(a.g, a.clock, 'p0', 2); assert.equal(a.score(0), 250);
  const b = setup(2, 'robbery'); b.clock.run(T.read); b.clock.run(T.buzzBlind); tap(b.g, b.clock, 'p0', 'red'); tap(b.g, b.clock, 'p0', 2); assert.equal(b.score(0), 100);
});
test('robbery: a question that needs its answers shows them straight away', () => {
  const { g, clock } = setup(2, 'robbery'); g.q.text = 'Which of these came out first?'; clock.run(T.read); assert.equal(g.view().question.options.length, 4);
});
test('the winner is kept secret until the drum roll ends', () => {
  const { g, clock } = setup(3, 'robbery'); const heard = []; g.on('sound', (n) => heard.push(n));
  g.player('p1').score = 900; g._final(); assert.equal(g.phase, 'final'); assert.ok(g.view().drum); assert.ok(g.view('p1').players.every((p) => p.place === null));
  clock.run(T.finalLock); assert.equal(g.view().drum, false); assert.equal(g.view().players[1].place, 1); assert.deepEqual(heard, ['drumroll', 'final']);
  g.press('p0', 'red'); assert.equal(g.phase, 'final'); clock.run(T.finalLock); g.press('p0', 'red'); assert.equal(g.phase, 'lobby');
  const one = setup(1, 'everyone'); one.g._final(); assert.equal(one.g.view().drum, false);
  const sk = setup(2, 'robbery'); sk.g._final(); sk.g.skip(); assert.equal(sk.g.phase, 'final'); assert.equal(sk.g.view().drum, false); sk.g.skip(); assert.equal(sk.g.phase, 'lobby');
});
test('joining late in a last-one-standing round means watching it, and never stalls it', () => {
  const late = (g) => { g.join({ id: 'late', kind: 'phone', name: 'Late' }); return g.player('late'); };
  { const { g, clock } = setup(3, 'pies'); clock.run(T.read); const l = late(g);
    assert.equal(l.out, true); assert.equal(l.late, true); assert.equal(g._clean().length, 3);
    g.press('late', 2); assert.equal(g.phase, 'answer', 'a latecomer can’t throw');
    for (const id of ['p1', 'p1', 'p2', 'p2']) { g.buzzer = 'p0'; g._splat(id); }
    g._pieScores(); assert.equal(g.player('p0').score, 1000); assert.equal(l.score, 0); assert.equal(l.out || l.late, false, 'in again afterwards'); }
  { const { g, clock } = setup(3, 'countdown'); clock.run(3000); assert.equal(g.phase, 'drain'); late(g);
    for (const i of [0, 1, 2]) g.press(`p${i}`, 2);
    assert.equal(g.phase, 'reveal', 'nobody waits for them'); clock.run(300_000);
    assert.equal(g.phase, 'final'); assert.equal(g.player('late').place, 4); assert.deepEqual(g.players.map((p) => p.place).sort(), [1, 2, 3, 4]); }
  { const { g } = setup(3); g.start(); g.plan = ['pies']; g.roundNo = -1; g._nextRound(); assert.equal(late(g).out, false, 'before the first question they’re in'); }
});
test('coming back in the middle of a countdown question starts your clock again', () => {
  const { g, clock } = setup(3, 'countdown'); g.setConnected('p2', false); clock.run(3000); assert.equal(g.phase, 'drain');
  g.setConnected('p2', true); g.press('p0', 2); g.press('p1', 2); assert.equal(g.phase, 'drain');
  clock.run(T.fuelMin + T.fuelSpread + 100); assert.notEqual(g.phase, 'drain');
});
test('nonsense names and lengths are ignored', () => {
  const { g } = setup(1); g.join({ id: 'x', kind: 'phone', name: { toString: 1, valueOf: 1 } }); assert.equal(g.player('x').name, 'Captain Crisps');
  g.setLength('constructor'); assert.equal(g.length, 'medium'); g.start(); assert.equal(g.phase, 'intro');
});

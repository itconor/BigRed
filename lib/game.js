// The game itself. Knows nothing about sockets, USB or files: players press
// buttons via press(), and every change emits 'change'.
import { EventEmitter } from 'node:events';

export const CHARACTERS = [
  'Turbo Granny', 'Captain Crisps', 'DJ Soda', 'Professor Pasty',
  'Disco Dave', 'Lord Biscuit', 'Neon Nora', 'Big Shuggie',
];
// Made on the TV by public/sound.js, in this order.
export const NOISES = ['Buzzer', 'Air horn', 'Duck', 'Boing', 'Police siren', 'Laser', 'Cow', 'Doorbell', 'Sad trombone', 'Whoopee cushion', 'Robot', 'Dog'];
export const MAX_PLAYERS = 8;

export const ROUNDS = {
  everyone: { name: 'Everyone In', min: 1, how: 'Everybody answers. Every right answer is worth 250.', solo: 'Every right answer is worth 250.' },
  quick: { name: 'Quick Draw', min: 1, how: 'Everybody answers, and the fastest right answers score the most.', solo: 'One go at each question. Every right answer is worth 400.' },
  intro: { name: 'Beat the Intro', min: 1, music: true, how: 'Every song is worth 500, and dropping. Answer before the points run out.' },
  robbery: { name: 'Daylight Robbery', min: 2, how: 'Know it? Hit red, and you get the answers and five seconds. Right robs somebody, wrong costs you 300.' },
  potato: { name: 'Hot Potato', min: 2, how: 'Answer right to pass the bomb on. Don’t be holding it when it goes off.' },
  pies: { name: 'Pie in the Face', min: 2, max: 6, how: 'First right answer throws a pie. Two pies and you’re out. Last one clean gets 1,000.' },
  stakes: { name: 'High Rollers', min: 1, how: 'See the category, place your bet. Right wins it, wrong loses it.' },
  countdown: { name: 'Beat the Clock', min: 2, how: 'Your points are now time, and it’s running out. Answer to stop your clock. Last one standing wins.' },
};
const PLANS = {
  short: ['everyone', 'potato', 'intro', 'robbery', 'countdown'],
  medium: ['everyone', 'potato', 'intro', 'quick', 'pies', 'robbery', 'stakes', 'countdown'],
  long: ['everyone', 'potato', 'intro', 'quick', 'pies', 'robbery', 'stakes', 'countdown'],
};
export const PICKERS = ['last', 'winner', 'vote'];
export const BETS = [500, 250, 100, 50];
const QUICK_POINTS = [400, 300, 200, 100, 50, 50, 50, 50];
const PIE_POINTS = [1000, 500, 250];
const PER_ROUND = { short: 3, medium: 6, long: 9 };
const BOMBS = { short: 1, medium: 2, long: 3 };
const TOGETHER = ['everyone', 'quick', 'intro', 'stakes'];   // rounds where everybody answers
const PICK_EVERY = 3;            // a fresh category every three questions

export const T = {
  countdown: 4000, intro: 7000, read: 2600, readAudio: 1200, answer: 12000, answerAudio: 18000,
  buzzBlind: 6000, buzz: 8000, buzzAgain: 6000, solo: 5000, steal: 9000, reveal: 4800, scores: 6500,
  potato: 8000, passed: 1300, boom: 5000, fuseMin: 25000, fuseMax: 48000, finalLock: 6000, drumMin: 3200, drumMax: 8000, drumDraw: 2500,
  pick: 12000, picked: 2200, bet: 9000, toss: 8000,
  fuelMin: 12000, fuelSpread: 18000, fuelWrong: -4000, fuelFirst: 2000, empty: 120_000, countReveal: 3200,
  settle: 650, calm: 350, settleMax: 2000,
  kidExtra: 7000, kidSolo: 5000, kidPotato: 5000, kidFuel: 6000,
};

const realClock = {
  now: () => Date.now(),
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (h) => clearTimeout(h),
};

export class Game extends EventEmitter {
  constructor({ draw, clock = realClock, rnd = Math.random, host = () => 0, topics = () => [], music = () => false } = {}) {
    super();
    this.draw = draw;            // ({audio: boolean}) => question | null
    this.host = host;            // (event, data) => how many ms the host talks for
    this.topics = topics;        // ({audio}) => up to four category names to choose from
    this.music = music;          // () => are there songs to play?
    this.picker = 'last';
    this.clock = clock;
    this.rnd = rnd;
    this.players = [];
    this.length = 'medium';
    this.timers = new Map();     // name -> {at, left, fn, handle}
    this.paused = false;
    this.qn = 0;                 // goes up every question; late presses for an old one are dropped
    this.toLobby();
  }

  // ---- timers that can be paused together ----
  _timer(name, ms, fn) {
    this._cancel(name);
    const t = { at: this.clock.now() + ms, left: ms, total: ms, fn, handle: null };
    this.timers.set(name, t);
    if (!this.paused) this._arm(name, t);
  }
  _arm(name, t) {
    t.at = this.clock.now() + t.left;
    t.handle = this.clock.set(() => { this.timers.delete(name); t.fn(); }, t.left);
  }
  _cancel(name) {
    const t = this.timers.get(name);
    if (t) { this.clock.clear(t.handle); this.timers.delete(name); }
  }
  _cancelAll() { for (const n of [...this.timers.keys()]) this._cancel(n); }
  timeLeft(name = 'phase') {
    const t = this.timers.get(name);
    if (!t) return null;
    return { left: Math.max(0, this.paused ? t.left : t.at - this.clock.now()), total: t.total };
  }
  pause(on = !this.paused) {
    if (on === this.paused || this.phase === 'lobby' || this.phase === 'final') return;
    this.paused = on;
    for (const [n, t] of this.timers) {
      if (on) { t.left = Math.max(0, t.at - this.clock.now()); this.clock.clear(t.handle); }
      else this._arm(n, t);
    }
    this._changed();
  }
  _changed() { this.emit('change'); }
  _sound(name) { this.emit('sound', name); }
  // Tell the host something happened, along with how the game stands, so he only says what's true.
  _say(event, d = {}) { return this.host(event, { ...d, now: this._now() }); }
  _now() {
    const on = this.active, clean = this._clean(), said = clean.filter((p) => this.answers.has(p.id));
    const right = said.filter((p) => this.answers.get(p.id).choice === this.q?.correct), top = [...on].sort((a, b) => b.score - a.score);
    const one = on.length === 1 ? on[0] : null, a = one && this.answers.get(one.id);
    return {
      players: this.phase === 'final' ? this.players.length : on.length, kids: clean.filter((p) => p.kid).length, grownups: clean.filter((p) => !p.kid).length,
      asked: clean.length, right: right.length, wrong: said.length - right.length, rounds: this.plan.length, left: this.plan.slice(this.roundNo + 1).filter((x) => ROUNDS[x].min <= on.length).length,
      run: this.run, took: a?.took ?? null, late: !!a?.late, bet: one && this.round === 'stakes' ? this.bets.get(one.id) ?? 0 : 0, lost: this.lost,
      top: top[0]?.score ?? 0, gap: top.length > 1 ? top[0].score - top[1].score : null, overtook: this.overtook,
      tally: this.tally, before: this.before,
    };
  }
  // How the last few questions have gone. Only for rounds where everybody answers.
  _keepCount() {
    const on = this._clean(), ok = on.filter((p) => this.answers.get(p.id)?.choice === this.q.correct);
    const how = on.length === 1 ? (ok.length ? 'right' : 'wrong') : !ok.length ? 'nobody' : ok.length === on.length ? 'all' : ok.length === 1 ? `one:${ok[0].id}` : 'some';
    this.run = this.run.how === how ? { how, n: this.run.n + 1, after: this.run.after } : { how, n: 1, after: this.run };
    this.run.after = { how: this.run.after?.how, n: this.run.after?.n };
    if (on.length === 1) { this.tally.asked++; this.tally.right += ok.length; }
  }

  // ---- players ----
  player(id) { return this.players.find((p) => p.id === id); }
  get active() { return this.players.filter((p) => p.connected); }

  join({ id, kind, slot = null, name, kid = false }) {
    const old = this.player(id);
    if (old) { this.setConnected(id, true); return old; }
    if (this.players.length >= MAX_PLAYERS) return null;
    const used = new Set(this.players.map((p) => p.avatar));
    const avatar = CHARACTERS.findIndex((_, i) => !used.has(i));
    const p = {
      id, kind, slot, avatar, noise: avatar, connected: true, ready: false, score: 0, delta: 0, out: false, hits: 0, fuel: 0, place: null, late: false,
      name: cleanName(name) || CHARACTERS[avatar],
      named: !!cleanName(name), kid: kid === true,
    };
    this.players.push(p);
    // These two rounds are a fight to be the last one left, so nobody walks in fresh half way through.
    if (this.phase !== 'lobby' && (this.round === 'countdown' ? this.phase !== 'intro' : this.round === 'pies' && this.inRound > 0)) {
      p.late = p.out = true; if (this.round === 'countdown') this.outs.unshift(p.id);
    }
    this._checkReady();
    this._checkEmpty();
    this._sound('join');
    if (this.phase === 'lobby') this._say('join', { name: p.name });
    this._changed();
    return p;
  }
  leave(id) {
    const i = this.players.findIndex((p) => p.id === id);
    if (i < 0) return;
    const p = this.players[i];
    p.connected = false;
    this._playerGone(p);
    this.players.splice(this.players.indexOf(p), 1);
    this._checkReady();
    this._checkEmpty();
    this._changed();
  }
  setConnected(id, on) {
    const p = this.player(id);
    if (!p || p.connected === on) return;
    p.connected = on;
    if (!on) this._playerGone(p);
    // Back in the middle of a question: their clock has to run like everybody else's.
    else if (this.round === 'countdown' && this.phase === 'drain' && !p.out && !this.answers.has(id)) this._timer(`fuel:${id}`, p.fuel, () => this._fuelOut(p));
    this._checkReady();
    this._checkEmpty();
    this._changed();
  }
  // Never leave the TV sitting on a game nobody is in. Phones that only dropped off get a while to come back.
  _checkEmpty() {
    if (this.phase !== 'lobby' && !this.players.length) return this.toLobby();
    const empty = this.phase !== 'lobby' && !this.active.length;
    if (!empty) { this.clock.clear(this.emptyFor); this.emptyFor = null; }
    else this.emptyFor ??= this.clock.set(() => this.toLobby(), T.empty);
  }
  rename(id, name) {
    const p = this.player(id); const n = cleanName(name);
    if (p && n) { p.name = n; p.named = true; this._changed(); }
  }
  // Children get easier questions and a bit longer. Everybody else plays as normal.
  setKid(id, on) { const p = this.player(id); if (p && p.kid !== !!on) { p.kid = !!on; this._changed(); } }
  get kids() { return this.active.some((p) => p.kid); }
  setAvatar(id, step) {
    const p = this.player(id);
    if (!p || this.phase !== 'lobby') return;
    const used = new Set(this.players.filter((o) => o !== p).map((o) => o.avatar));
    let a = p.avatar;
    do a = (a + step + CHARACTERS.length) % CHARACTERS.length; while (used.has(a) && a !== p.avatar);
    p.avatar = a;
    if (!p.named) p.name = CHARACTERS[a];
    this._changed();
  }
  setNoise(id, step) {
    const p = this.player(id);
    if (!p || this.phase !== 'lobby') return;
    p.noise = (p.noise + step + NOISES.length) % NOISES.length;
    this._sound(`noise:${p.noise}`); this._changed();
  }
  // Someone dropped off mid-question: never leave the room waiting on them.
  _playerGone(p) {
    if (this.round === 'countdown' && this.phase === 'drain') { if (!p.out) this._fuelOut(p); return; }
    if (this.phase === 'pick') { if (!this.chooser) this._maybeVoted(); else if (this.chooser === p.id) this._picked(null); return; }
    if (this.phase === 'bet') return this._maybeBetsIn();
    if (this.phase === 'toss') { if (this.buzzer === p.id) this._splat(this.victims[0]); return; }
    if (this.phase === 'answer') this._maybeAllIn();
    else if ((this.phase === 'solo' || this.phase === 'steal') && this.buzzer === p.id) {
      if (this.phase === 'solo') this._soloWrong(); else this._steal(null);
    } else if (this.phase === 'buzz') this._maybeNobodyLeft();
    else if (this.round === 'potato' && this.holder === p.id && ['read', 'potato', 'passed'].includes(this.phase)) {
      const next = this._nextHolder();
      if (!next) this._endRound(); else { this.holder = next; this._potatoQuestion(); }
    }
  }

  // ---- lobby ----
  toLobby() {
    this._cancelAll();
    this.clock.clear(this.emptyFor); this.emptyFor = null;
    this.paused = false;
    this.phase = 'lobby';
    this.counted = false; this.pickedAt = null; this.betFor = null; this._fresh();
    this.plan = []; this.roundNo = -1; this.round = null;
    this.q = null; this.answers = new Map(); this.result = null;
    this.buzzer = null; this.holder = null; this.tried = new Set(); this.victims = [];
    this.topic = null; this.choices = []; this.chooser = null; this.bets = new Map();
    this.players = this.players.filter((p) => p.connected);
    for (const p of this.players) Object.assign(p, { score: 0, delta: 0, ready: false, out: false, hits: 0, fuel: 0, place: null, late: false });
    this._changed();
  }
  _fresh() { this.run = { how: null, n: 0 }; this.tally = { asked: 0, right: 0 }; this.before = { asked: 0, right: 0 }; this.lost = 0; this.leader = null; this.overtook = false; this.why = null; }
  _checkReady() {
    if (this.phase !== 'lobby') return;
    const all = this.active.length > 0 && this.active.every((p) => p.ready);
    if (all && !this.timers.has('phase')) this._timer('phase', T.countdown, () => this.start());
    if (!all) this._cancel('phase');
  }
  setLength(len) { if (Object.hasOwn(PER_ROUND, len) && this.phase === 'lobby') { this.length = len; this._changed(); } }

  setPicker(v) { if (PICKERS.includes(v)) { this.picker = v; this._changed(); } }

  start() {
    if (this.phase !== 'lobby' || !this.active.length) return;
    this._cancelAll();
    this.players = this.active;
    for (const p of this.players) Object.assign(p, { score: 0, delta: 0, out: false, hits: 0, place: null });
    const n = this.players.length;
    this.plan = PLANS[this.length].filter((r) => ROUNDS[r].min <= n && n <= (ROUNDS[r].max ?? 99) && (!ROUNDS[r].music || this.music()));
    if (n === 1 && this.length === 'short') this.plan = [...this.plan.filter((r) => ROUNDS[r].music || r === 'everyone'), 'stakes'];
    this.lastWinner = null; this.fastest = null; this._fresh();
    this.roundNo = -1;
    this._nextRound();
  }
  _nextRound() {
    this.roundNo++;
    this.q = null; this.result = null; this.buzzer = null; this.holder = null;
    this.topic = null; this.chooser = null;
    for (const p of this.players) Object.assign(p, { delta: 0, out: false, hits: 0, late: false, began: p.score });
    // Players may have left since the start: a two-player round cannot run with one.
    while (this.plan[this.roundNo] && ROUNDS[this.plan[this.roundNo]].min > this.active.length) this.roundNo++;
    this.round = this.plan[this.roundNo];
    if (!this.round) return this._final();
    this.inRound = 0; this.before = { ...this.tally };
    if (!TOGETHER.includes(this.round)) this.run = { how: null, n: 0 };   // "three in a row" can't reach across a bomb
    this.perRound = this.round === 'potato' ? BOMBS[this.length] : this.round === 'pies' ? this.active.length * 2 + 2 : PER_ROUND[this.length];
    this._sound('round');
    const talk = this._say('round', { round: this.round, first: this.roundNo === 0 });
    this._go('intro', Math.max(T.intro, talk + 700), () => (this.round === 'potato' ? this._newBomb() : this.round === 'countdown' ? this._startCountdown() : this._question()));
  }
  _go(phase, ms, fn) {
    this.phase = phase; this.began = this.clock.now(); this.calm = new Map();
    this._cancel('phase');
    if (ms) this._timer('phase', ms, fn);
    this._changed();
  }
  // Hands are still hammering away when the buttons change under them. Presses only count once
  // the new choices have been up for a moment and the hammering has stopped.
  _settling(p) {
    if (!['solo', 'steal', 'toss', 'potato', 'pick'].includes(this.phase)) return 0;
    return Math.max(0, Math.max(this.began + T.settle, Math.min(this.calm.get(p.id) ?? 0, this.began + T.settleMax)) - this.clock.now());
  }
  _endRound() {
    this._cancelAll();
    this.q = null; this.topic = null;
    const best = Math.max(...this.active.map((p) => p.score - (p.began ?? 0)));
    this.lastWinner = this._any(this.active.filter((p) => p.score - (p.began ?? 0) === best && best > 0))?.id ?? null;   // nobody wins a round nobody scored in
    const [first, second] = [...this.active].sort((a, b) => b.score - a.score), ahead = first && first.score > (second?.score ?? 0) ? first : null;
    this.overtook = !!(ahead && this.leader && this.leader !== ahead.id); this.leader = ahead?.id ?? this.leader;
    for (const p of this.players) p.out = p.late = false;
    if (this.roundNo + 1 >= this.plan.length) return this._final();
    this._go('scores', Math.max(T.scores, this._say('scores', { leader: ahead?.name }) + 700), () => this._nextRound());
  }
  _final() {
    this._cancelAll();
    this.q = null; this.round = null;
    this.finalAt = this.clock.now(); this.drum = false;
    this._rank();
    const names = this.players.filter((p) => p.place === 1).map((p) => p.name), many = this.active.length > 1;
    const talk = names.length ? this._say('final', { names }) : 0;
    if (!many) { this._sound('final'); return; }
    // Lights down until the host gets to the name, which is the last second or so of what he says.
    this.drum = true; this._sound('drumroll');
    this._go('final', names.length > 1 ? T.drumDraw : Math.min(T.drumMax, Math.max(T.drumMin, talk - 1000)), () => this._unveil());
  }
  _unveil() { this.drum = false; this.finalAt = this.clock.now(); this._sound('final'); this._go('final'); }
  // The countdown decides the winner; without one, points do.
  _rank() {
    for (const p of this.players) if (p.place === null || !this.counted) p.place = 1 + this.players.filter((o) => o.score > p.score).length;
    // If everybody wandered off, nobody won. All on nothing still counts: the countdown picks a winner.
    if (this.active.length) this.emit('finished', { length: this.length, fastest: this.fastest, players: this.players.map((p) => ({ name: p.named ? p.name : null, score: p.score, place: p.place, kid: p.kid })) });
    this._go('final');
  }
  // Host skip: finish whatever is on screen now.
  skip() {
    if (this.paused) this.pause(false);
    if (this.phase === 'final') { if (!this.drum) return this.toLobby(); this._cancel('phase'); return this._unveil(); }
    // Skipping one bomb question would only bring up another; skip the whole bomb.
    if (this.phase === 'potato' || this.phase === 'passed') { this._cancel('fuse'); return this._newBomb(); }
    if (this.phase === 'drain') return this._drainOver();
    if (this.phase === 'answer') this.extra = true;   // no second helping of time either
    const t = this.timers.get('phase');
    if (this.phase === 'lobby' || !t) return;
    this._cancel('phase'); t.fn();
  }

  // ---- questions ----
  _load(audio, short = false) {
    // The bomb is one person's question, so a child holding it always gets an easy one.
    const easy = !this.kids ? null : this.round !== 'potato' ? 'some' : this.player(this.holder)?.kid ? 'all' : null;
    const q = this.draw({ audio, short, topic: this.topic, ...(ROUNDS[this.round]?.music ? { music: true } : {}), ...(easy ? { easy } : {}) });
    if (!q) return false;
    this.qn++; this.extra = false; this.answersUp = false;
    this.q = q; this.answers = new Map(); this.result = null; this.tried = new Set(); this.buzzer = null;
    for (const p of this.players) p.delta = 0;
    return true;
  }
  _question() {
    this.result = null;
    if (this.round === 'pies' && this._clean().length < 2) return this._pieScores();
    if (this.inRound >= this.perRound) return this.round === 'pies' ? this._pieScores() : this._endRound();
    if (this.inRound % PICK_EVERY === 0 && this.pickedAt !== `${this.roundNo}:${this.inRound}`) return this._pick();
    if (this.round === 'stakes' && this.betFor !== `${this.roundNo}:${this.inRound}`) return this._bet();
    this._ask();
  }
  _ask() {
    if (!this._load(true)) return this.round === 'pies' ? this._pieScores() : this._endRound();
    this.inRound++;
    // Answers go up once the question has been read out, so nobody has to shout over the host.
    this._go('read', Math.max(this.q.audio ? T.readAudio : T.read, Math.min(9000, this._say('question', { q: this.q }) + 250)), () => {
      if (this.round === 'robbery') this._openBuzzers();
      else this._go('answer', this.q.audio ? T.answerAudio : T.answer, () => this._answerOver());
    });
  }

  // The answers stay hidden at first, so buzzing in means you know it, or you're feeling lucky.
  // If nobody dares, they go up and anyone can have a go.
  _openBuzzers() {
    const show = () => { this.answersUp = true; this._go('buzz', T.buzz, () => this._reveal()); };
    this.buzzFrom = this.clock.now();
    if (/\b(these|following)\b/i.test(this.q.text)) return show();      // no sense without them
    this._go('buzz', T.buzzBlind, () => { this._sound('pop'); show(); });
  }

  // Time's up for the grown-ups; any child still thinking gets a little longer.
  _answerOver() {
    if (this.extra || !this._clean().some((p) => p.kid && !this.answers.has(p.id))) return this._reveal();
    this.extra = true; this._say('extra');
    this._go('answer', T.kidExtra, () => this._reveal());
  }

  // ---- choosing a category ----
  _any(list) { return list[Math.floor(this.rnd() * list.length)]; }
  _pick() {
    this.pickedAt = `${this.roundNo}:${this.inRound}`;
    this.q = null; this.answers = new Map(); this.topic = null;
    for (const p of this.players) p.delta = 0;
    this.choices = this.topics({ audio: true, ...(ROUNDS[this.round]?.music ? { music: true } : {}), ...(this.kids ? { easy: 'some' } : {}) }).slice(0, 4);
    if (this.choices.length < 2 || !this.active.length) { this.topic = this.choices[0] ?? null; return this._question(); }
    this.qn++;
    const alone = this.active.length === 1, level = this.active.every((p) => p.score === this.active[0].score);
    if (this.picker === 'vote' && !alone) { this.chooser = null; this.why = 'vote'; }
    else {
      // Buzz! rules: whoever is bottom of the table chooses.
      const low = Math.min(...this.active.map((p) => p.score));
      const won = this.picker === 'winner' && this.player(this.lastWinner)?.connected ? this.player(this.lastWinner) : null;
      this.chooser = (won ?? this._any(this.active.filter((p) => p.score === low))).id;
      this.why = this.roundNo === 0 && this.inRound === 0 ? 'first' : alone ? 'solo' : won ? 'winner' : level ? 'level' : 'last';
    }
    const talk = this._say('pick', { how: this.why, name: alone ? null : this.player(this.chooser)?.name });
    this._go('pick', Math.max(T.pick, talk + 6000), () => this._picked(null));
  }
  _maybeVoted() { if (this.active.length && this.active.every((p) => this.answers.has(p.id))) this._picked(null); }
  _picked(i) {
    if (i === null) {
      const votes = this.choices.map((_, c) => [...this.answers.values()].filter((a) => a.choice === c).length);
      const most = Math.max(...votes);
      i = this._any(votes.flatMap((v, c) => (v === most ? [c] : [])));
    }
    this.topic = this.choices[i];
    this._sound('right');
    const talk = this._say('topic', { topic: this.topic });
    this._go('picked', Math.max(T.picked, talk + 300), () => this._question());
  }

  // ---- High Rollers ----
  _bet() {
    this.betFor = `${this.roundNo}:${this.inRound}`;
    this.q = null; this.bets = new Map(); this.answers = new Map(); this.qn++;
    for (const p of this.players) p.delta = 0;
    this._say('bet');
    this._go('bet', T.bet, () => this._ask());
  }
  _maybeBetsIn() { if (this.active.length && this.active.every((p) => this.bets.has(p.id))) this._ask(); }

  // ---- Pie in the Face ----
  _clean() { return this.active.filter((p) => !p.out); }
  _splat(victimId) {
    const v = this.player(victimId);
    this.victims = [];
    if (v) { v.hits++; if (v.hits >= 2) { v.out = true; v.outAt = this.inRound; } }
    this.result = { kind: 'splat', by: this.buzzer, from: v?.id ?? null, out: !!v?.out };
    this._sound('splat');
    const talk = this._say(v?.out ? 'splat:out' : 'splat');
    this._go('reveal', Math.max(T.reveal, talk + 500), () => this._question());
  }
  _pieScores() {
    // Still in beats out, then fewest pies, then whoever lasted longest.
    const order = this.active.filter((p) => !p.late).sort((a, b) => a.out - b.out || a.hits - b.hits || (b.outAt ?? 0) - (a.outAt ?? 0));
    order.forEach((p) => {
      const i = order.findIndex((o) => o.out === p.out && o.hits === p.hits && (o.outAt ?? 0) === (p.outAt ?? 0));
      this._score(p, PIE_POINTS[i] ?? 0);
    });
    this._endRound();
  }

  // ---- Beat the Clock ----
  _alive() { return this.players.filter((p) => !p.out && p.connected); }
  _startCountdown() {
    const top = Math.max(1, ...this.active.map((p) => p.score));
    this.counted = true; this.outs = [];
    for (const p of this.players) { p.place = null; p.out = !p.connected; p.fuel = T.fuelMin + Math.round(T.fuelSpread * (p.score / top)) + (p.kid ? T.kidFuel : 0); if (p.out) this.outs.push(p.id); }
    this.perRound = 20;
    this._countQuestion();
  }
  _countQuestion() {
    if (this._alive().length < 2 || this.inRound >= this.perRound || !this._load(false, true)) return this._countDone();
    this.inRound++;
    this._go('read', Math.max(1400, Math.min(6000, this._say('question', { q: this.q }) - 600)), () => {
      this._go('drain');
      for (const p of this._alive()) this._timer(`fuel:${p.id}`, p.fuel, () => this._fuelOut(p));
      this._changed();
    });
  }
  _fuel(p, ms) { p.fuel = Math.max(0, Math.min(40000, p.fuel + ms)); }
  _fuelOut(p) {
    this._cancel(`fuel:${p.id}`);
    p.fuel = 0; p.out = true; this.outs.push(p.id);
    this._sound('out');
    if (this._alive().length < 2) return this._drainOver();
    this._changed(); this._maybeDrained();
  }
  _maybeDrained() { if (this.phase === 'drain' && this._alive().every((p) => this.answers.has(p.id))) this._drainOver(); }
  _drainOver() {
    for (const p of this._alive()) { const t = this.timeLeft(`fuel:${p.id}`); if (t) p.fuel = t.left; this._cancel(`fuel:${p.id}`); }
    const ok = [...this.answers].filter(([, a]) => a.choice === this.q.correct).sort((a, b) => a[1].order - b[1].order).map(([id]) => id);
    const before = this._alive();
    for (const p of before) if (this.answers.has(p.id) && !ok.includes(p.id)) this._fuel(p, p.kid ? T.fuelWrong / 2 : T.fuelWrong);
    const first = this.player(ok[0]); if (first && !first.out) this._fuel(first, T.fuelFirst);
    const gone = before.filter((p) => p.fuel <= 0);
    // If the last two run dry together, the quickest to answer survives.
    if (gone.length === before.length && gone.length) { const keep = gone.sort((a, b) => (this.answers.get(a.id)?.order ?? 99) - (this.answers.get(b.id)?.order ?? 99))[0]; keep.fuel = 1000; }
    for (const p of before) if (p.fuel <= 0) { p.out = true; this.outs.push(p.id); }
    this.result = { kind: ok.length ? 'right' : 'nobody', count: ok.length };
    this._sound(ok.length ? 'right' : 'wrong');
    this._go('reveal', T.countReveal, () => this._countQuestion());
  }
  _countDone() {
    const left = this._alive().sort((a, b) => b.fuel - a.fuel);
    [...left.map((p) => p.id), ...[...this.outs].reverse()].forEach((id, i) => { const p = this.player(id); if (p && !p.place) p.place = i + 1; });
    this._final();
  }

  press(id, button, qn = null) {
    const p = this.player(id);
    if (!p || this.paused) return;
    if (qn !== null && qn !== this.qn) return;   // meant for a question that has gone
    const colour = Number.isInteger(button) && button >= 0 && button <= 3 ? button : null;
    if (button !== 'red' && colour === null) return;

    if (this._settling(p) > 0) {
      if (id === this.buzzer || id === this.holder || id === this.chooser || (this.phase === 'pick' && !this.chooser)) { this.calm.set(id, this.clock.now() + T.calm); this._changed(); }
      return;
    }
    switch (this.phase) {
      case 'lobby':
        if (button === 'red') {
          p.ready = !p.ready; this._sound(p.ready ? `noise:${p.noise}` : 'pop'); this._checkReady(); this._changed();
        } else if (colour < 2) this.setAvatar(id, colour ? 1 : -1); else this.setNoise(id, colour === 2 ? -1 : 1);
        return;
      case 'answer':
        if (colour === null || this.answers.has(id) || p.out || (this.extra && !p.kid)) return;
        { const t = this.timeLeft(), ms = this.clock.now() - this.began, worth = t && !this.extra ? 100 + Math.round((t.left / t.total) * 40) * 10 : 100;
          this.answers.set(id, { choice: colour, order: this.answers.size, ms: this.extra ? 1e6 + ms : p.kid ? ms / 2 : ms, took: ms, late: this.extra || (!!t && t.left < t.total * 0.12), worth: p.kid ? Math.min(500, worth + 100) : worth }); }
        if (this.round === 'pies' && colour === this.q.correct) return this._pieWon(p);
        this._sound('lock'); this._changed(); this._maybeAllIn();
        return;
      case 'pick':
        if (colour === null || colour >= this.choices.length) return;
        if (this.chooser) { if (id === this.chooser) this._picked(colour); return; }
        if (this.answers.has(id)) return;
        this.answers.set(id, { choice: colour, order: this.answers.size });
        this._sound('lock'); this._changed(); this._maybeVoted();
        return;
      case 'bet':
        if (colour === null || this.bets.has(id)) return;
        this.bets.set(id, BETS[colour]);
        this._sound('lock'); this._changed(); this._maybeBetsIn();
        return;
      case 'toss':
        if (id === this.buzzer && colour !== null && this.victims[colour]) this._splat(this.victims[colour]);
        return;
      case 'drain': {
        if (colour === null || this.answers.has(id) || p.out) return;
        this.answers.set(id, { choice: colour, order: this.answers.size });
        p.fuel = this.timeLeft(`fuel:${id}`)?.left ?? p.fuel; this._cancel(`fuel:${id}`);
        this._sound('lock'); this._changed(); this._maybeDrained();
        return;
      }
      case 'buzz':
        if (button !== 'red' || this.tried.has(id)) return;
        this.buzzer = id; this.tried.add(id); this.buzzMs = this.clock.now() - this.buzzFrom;
        this.brave = !this.answersUp; this.answersUp = true;
        this._sound(`noise:${p.noise}`);
        this._say('solo', { name: p.name });
        this._go('solo', T.solo + (p.kid ? T.kidSolo : 0), () => this._soloWrong());
        return;
      case 'solo':
        if (id !== this.buzzer || colour === null) return;
        this.answers.set(id, { choice: colour, order: 0 });
        if (colour === this.q.correct) this._soloRight(p); else this._soloWrong();
        return;
      case 'steal':
        if (id === this.buzzer && colour !== null && this.victims[colour]) this._steal(this.victims[colour]);
        return;
      case 'potato':
        if (id !== this.holder || colour === null) return;
        this._potatoAnswer(p, colour);
        return;
      case 'final':
        if (button === 'red' && !this.drum && this.clock.now() - this.finalAt > T.finalLock) this.toLobby();
    }
  }
  _pieWon(p) {
    this.buzzer = p.id;
    this.victims = this._clean().filter((o) => o !== p).sort((a, b) => b.score - a.score).slice(0, 4).map((o) => o.id);
    if (!this.victims.length) return this._reveal();
    this._sound('right');
    this._say('toss', { name: p.name });
    this._go('toss', T.toss, () => this._splat(this.victims[0]));
  }
  _maybeAllIn() { const on = this._clean().filter((p) => p.kid || !this.extra); if (this._clean().length && on.every((p) => this.answers.has(p.id))) this._reveal(); }
  _score(p, d) { const before = p.score; p.score = Math.max(0, p.score + d); p.delta += p.score - before; return p.score - before; }

  _reveal() {
    let right = 0;
    if (['everyone', 'quick', 'intro'].includes(this.round)) {
      const ok = [...this.answers].filter(([, a]) => a.choice === this.q.correct).sort((a, b) => a[1].ms - b[1].ms || a[1].order - b[1].order);
      ok.forEach(([id], i) => { const p = this.player(id); if (p) this._score(p, this.round === 'everyone' ? 250 : this.round === 'intro' ? this.answers.get(id).worth : QUICK_POINTS[i]); });
      right = ok.length;
    }
    if (this.round === 'stakes') {
      this.lost = 0;
      for (const p of this.active) {
        const ok = this.answers.get(p.id)?.choice === this.q.correct, bet = this.bets.get(p.id) ?? 50;
        this.lost = -Math.min(0, this._score(p, ok ? bet : -bet)); if (ok) right++;
      }
    }
    if (this.result?.kind === 'stolen') right = 1;
    else this.result = { kind: right ? 'right' : 'nobody', count: right };
    this._sound(right ? 'right' : 'wrong');
    const r = this.result, alone = this._clean().length === 1 && this.active.length === 1;
    if (TOGETHER.includes(this.round)) this._keepCount();
    const talk = this._say(r.kind === 'stolen' ? (r.amount ? 'stolen' : 'stolen:none') : r.kind === 'nobody' ? 'nobody'
      : alone ? 'right:solo' : r.count === 1 ? 'right:one' : r.count === this.active.length ? 'right:all' : 'right:some');
    this._go('reveal', Math.max(T.reveal, talk + 500), () => this._question());
  }

  // ---- Daylight Robbery ----
  _soloRight(p) {
    // Quicker than a tenth of a second is somebody already hammering, not somebody quick.
    if (p.named && this.buzzMs >= 100 && this.buzzMs < (this.fastest?.ms ?? Infinity)) this.fastest = { name: p.name, ms: this.buzzMs };
    this._score(p, this.brave ? 250 : 100);
    this.victims = this.active.filter((o) => o !== p).sort((a, b) => b.score - a.score).slice(0, 4).map((o) => o.id);
    if (!this.victims.length) return this._reveal();
    this._sound('right');
    this._say('steal', { name: p.name });
    this._go('steal', T.steal, () => this._steal(this.victims[0]));
  }
  _soloWrong() {
    const p = this.player(this.buzzer);
    const spoke = !!p && this.answers.has(p.id);
    this.lost = p ? -this._score(p, -300) : 0;
    this._sound('wrong');
    this.buzzer = null;
    this.phase = 'buzz'; this.buzzFrom = this.clock.now();
    if (!this._maybeNobodyLeft()) { this._say(spoke ? 'buzzwrong' : 'buzzlate'); this._go('buzz', T.buzzAgain, () => this._reveal()); }
  }
  _maybeNobodyLeft() {
    if (this.active.some((p) => !this.tried.has(p.id))) return false;
    this._reveal();
    return true;
  }
  _steal(victimId) {
    const thief = this.player(this.buzzer); const v = this.player(victimId);
    let amount = 0;
    if (thief && v) { amount = -this._score(v, -300); this._score(thief, amount); }
    this.result = { kind: 'stolen', from: v?.id ?? null, by: thief?.id ?? null, amount };
    this._reveal();
  }

  // ---- Hot Potato ----
  _newBomb() {
    if (this.inRound >= this.perRound || this.active.length < 2) return this._endRound();
    this.inRound++;
    // The leader gets it first, then whoever lost last time starts the next one.
    if (!this.player(this.holder)?.connected) this.holder = [...this.active].sort((a, b) => b.score - a.score)[0].id;
    this.result = null;
    this._timer('fuse', T.fuseMin + this.rnd() * (T.fuseMax - T.fuseMin), () => this._boom());
    this._potatoQuestion();
  }
  _nextHolder() {
    const i = this.players.findIndex((p) => p.id === this.holder);
    for (let k = 1; k <= this.players.length; k++) {
      const p = this.players[(i + k) % this.players.length];
      if (p.connected && p.id !== this.holder) return p.id;
    }
    return null;
  }
  _potatoQuestion() {
    if (!this._load(false, true)) return this._endRound();
    this._say('question', { q: this.q });
    this._go('potato', T.potato + (this.player(this.holder)?.kid ? T.kidPotato : 0), () => this._potatoAnswer(this.player(this.holder), null));
  }
  _potatoAnswer(p, choice) {
    const ok = choice === this.q.correct;
    if (p && choice !== null) this.answers.set(p.id, { choice, order: 0 });
    this.result = { kind: ok ? 'passed' : 'stuck', by: p?.id ?? null };
    if (ok && p) { this._score(p, 100); this.holder = this._nextHolder() ?? this.holder; }
    this._sound(ok ? 'right' : 'wrong');
    this._go('passed', T.passed, () => this._potatoQuestion());
  }
  _boom() {
    const p = this.player(this.holder);
    for (const o of this.players) o.delta = 0;
    if (p) this._score(p, -300);
    this.result = { kind: 'boom', by: p?.id ?? null, amount: p?.delta ?? 0 };
    this._sound('boom');
    this._go('boom', Math.max(T.boom, this._say('boom', { name: p?.name }) + 500), () => this._newBomb());
  }

  // ---- what each screen is allowed to know ----
  // The right answer only ever leaves the server once it is on the TV.
  view(playerId = null) {
    const q = this.q;
    const shown = ['reveal', 'passed', 'boom', 'steal', 'toss'].includes(this.phase);
    const optionsUp = shown || ['answer', 'solo', 'potato', 'drain'].includes(this.phase) || (this.phase === 'buzz' && this.answersUp);
    const base = {
      phase: this.phase, paused: this.paused, qn: this.qn, length: this.length,
      time: this.timeLeft(),
      round: this.round ? { id: this.round, ...ROUNDS[this.round], how: (this.active.length === 1 && ROUNDS[this.round].solo) || ROUNDS[this.round].how, no: this.roundNo + 1, of: this.plan.length } : null,
      step: { no: this.inRound ?? 0, of: this.perRound ?? 0 },
      players: this.players.map((p) => ({
        id: p.id, kind: p.kind, slot: p.slot, name: p.name, avatar: p.avatar, noise: NOISES[p.noise], kid: p.kid, score: p.score, delta: p.delta,
        connected: p.connected, ready: p.ready, answered: this.phase === 'bet' ? this.bets.has(p.id) : this.answers.has(p.id), out: p.out || (this.phase === 'buzz' && this.tried.has(p.id)),
        late: p.late, hits: this.round === 'pies' ? p.hits : 0, place: this.phase === 'final' && !this.drum ? p.place : null, bet: shown && this.round === 'stakes' ? this.bets.get(p.id) ?? 50 : null,
        fuel: this.round === 'countdown' ? this.timeLeft(`fuel:${p.id}`)?.left ?? p.fuel : null, draining: this.timers.has(`fuel:${p.id}`) && !this.paused,
        vote: this.phase === 'pick' && this.picker === 'vote' ? this.answers.get(p.id)?.choice ?? null : null,
        choice: shown ? this.answers.get(p.id)?.choice ?? null : null,
      })),
      extra: this.phase === 'answer' && !!this.extra, picker: this.picker, why: this.why, chooser: this.chooser, topic: this.topic,
      choices: ['pick', 'picked'].includes(this.phase) ? this.choices : [],
      bets: BETS,
      buzzer: this.buzzer, holder: this.holder, drum: this.phase === 'final' && !!this.drum,
      victims: ['steal', 'toss'].includes(this.phase) ? this.victims : [],
      result: this.result,
      question: q && {
        text: q.text, category: q.category, hasAudio: !!q.audio && !q.audio.video, hasVideo: !!q.audio?.video, hasPicture: !!q.picture, own: !!q.own, trick: q.audio?.trick ?? null,
        options: optionsUp ? q.options : null,
        correct: shown ? q.correct : null,
        note: shown ? q.note ?? null : null,
      },
    };
    if (playerId === null) return base;
    const me = this.player(playerId);
    return { ...base, me: me ? me.id : null, settling: me ? this._settling(me) : 0, mine: this.answers.get(playerId)?.choice ?? null, betIndex: this.bets.has(playerId) ? BETS.indexOf(this.bets.get(playerId)) : null };
  }
}

export function cleanName(n) {
  return (typeof n === 'string' ? n : '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14);
}

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { Voice, keyOf, HOST_VOICE } from '../lib/voice.js';
import { Host, WHEN } from '../lib/host.js';
import { Game, T } from '../lib/game.js';

const file = path.join(import.meta.dirname, '../host/lines.txt');
const cfg = (o) => ({ mode: 'both', localVoice: 'bm_fable', elevenVoice: 'v1', elevenModel: 'm', names: [], ...o });
function rig(o = {}, fetcher) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bigred-v-')); const made = []; let child;
  const spawn = () => { child = new EventEmitter(); child.kill = () => {}; child.send = (m) => { made.push(m.text); child.last = m; }; return child; };
  const v = new Voice({ dataDir, cfg: cfg(o), spawn, fetcher });
  const finish = () => { const m = child.last; fs.mkdirSync(path.dirname(m.file), { recursive: true }); fs.writeFileSync(m.file, Buffer.alloc(44 + 48000)); child.emit('message', { t: 'done', id: m.id }); };
  const eleven = (t, size = 32000) => { const d = path.join(v.dir, 'eleven/v1'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, `${keyOf(t)}.mp3`), Buffer.alloc(size)); };
  return { v, made, finish, eleven, child: () => child };
}
test('ElevenLabs clips win, the local voice fills gaps, urgent lines jump the queue', () => {
  const r = rig(); r.eleven('A');
  r.v.prepare('A'); r.v.prepare('later', 5); r.v.prepare('now', 0); assert.equal(r.v.clip('now'), null);
  r.child().emit('message', { t: 'ready' }); assert.deepEqual(r.made, ['now']);
  r.finish(); assert.deepEqual(r.made, ['now', 'later']);
  assert.equal(r.v.clip('A').ms, 2000); assert.equal(r.v.clip('now').ms, 1000);
  r.v.cfg.mode = 'local'; assert.equal(r.v.clip('A'), null); r.v.cfg.mode = 'off'; assert.equal(r.v.clip('now'), null);
});
test('a broken local voice is reported and never blocks anything', () => {
  const r = rig(); r.v.prepare('x'); r.child().emit('message', { t: 'failed', error: 'nope' });
  r.v.prepare('y'); assert.equal(r.v.state, 'failed'); assert.equal(r.v.clip('y'), null);
});
test('batch makes only missing lines, retries when busy, and never repeats finished work', async () => {
  let n = 0; const sent = [];
  const r = rig({}, async (u, i) => { if (n++ === 0) return new Response('{}', { status: 429 }); assert.equal(i.headers['xi-api-key'], 'k'.repeat(12)); sent.push(JSON.parse(i.body).text); return new Response(Buffer.alloc(9000)); });
  r.v.setKey('k'.repeat(12)); r.eleven('have');
  await r.v.generate(['have', 'a', 'b', 'a']); assert.deepEqual(sent.sort(), ['a', 'b']); assert.match(r.v.batch.message, /All 2/);
  await r.v.generate(['have', 'a', 'b']); assert.equal(sent.length, 2);
});
test('out of credit stops the batch, says so, and keeps what was made', async () => {
  let n = 0; const r = rig({}, async () => (n++ < 2 ? new Response(Buffer.alloc(9000)) : new Response(JSON.stringify({ detail: { message: 'quota exceeded' } }), { status: 401 })));
  r.v.setKey('k'.repeat(12)); await r.v.generate(['a', 'b', 'c', 'd', 'e', 'f']);
  assert.match(r.v.batch.message, /Stopped after 2 of 6.*quota exceeded/); assert.ok(n <= 6); assert.equal(r.v.missing(['a', 'b', 'c']).length, 1);
});
test('host skips lines that are not ready and never announces a winner without a name', () => {
  const r = rig(); const played = []; const h = new Host({ file, voice: r.v, play: (c) => played.push(c.map((x) => x.text)) });
  const now = { players: 3, kids: 0, grownups: 3, asked: 3, right: 0, wrong: 2, run: { n: 1 } }; assert.equal(h.say('nobody', { now }), 0);
  for (const t of h.stock()) r.eleven(t);
  assert.equal(h.say('final', { names: ['Zed'] }), 0);
  r.eleven('Zed!'); assert.ok(h.say('final', { names: ['Zed'] }) > 4000); assert.equal(played.at(-1)[1], 'Zed!');
  const seen = new Set(); const all = h.lines.nobody.filter((l) => l.when.every((w) => WHEN[w](now)) ).length; assert.ok(all > 2); for (let i = 0; i < all; i++) { h.say('nobody', { now }); seen.add(played.at(-1)[0]); } assert.equal(seen.size, all);
  for (const e of ['question', 'round']) assert.ok(h.say(e, { q: { say: 'chart:who' }, round: 'quick', first: true }) > 0);
});
test('every event the game sends has lines, and long speech holds the answers back', () => {
  const h = new Host({ file, voice: rig().v, play() {} }); const events = new Set(); let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let game = 0; game < 30; game++) {
  let now = 0; const q = [];
  const clock = { now: () => now, set: (fn, ms) => { const x = { at: now + ms, fn }; q.push(x); return x; }, clear: (x) => { const i = q.indexOf(x); if (i >= 0) q.splice(i, 1); } };
  const g = new Game({ clock, rnd, topics: () => ['Films', 'Sport'], draw: () => ({ text: 'Q', options: [1, 2, 3, 4], correct: 0 }), host: (e) => { events.add(e); return e === 'question' ? 6000 : 0; } });
  for (let i = 0; i < 3; i++) g.join({ id: `p${i}`, kind: 'phone' });
  g.start(); g.skip(); g.skip(); g.skip(); assert.equal(g.phase, 'read'); assert.equal(g.timeLeft().total, 6250); g.skip(); let k = 0;
  while (g.phase !== 'final' && k++ < 20000) { const x = [...q].sort((a, b) => a.at - b.at)[0]; for (let i = 0; i < 3; i++) { if (rnd() < 0.4) g.press(`p${i}`, 'red'); if (rnd() < 0.6) g.press(`p${i}`, Math.floor(rnd() * 4)); } if (q.includes(x)) { q.splice(q.indexOf(x), 1); now = x.at; x.fn(); } }
  assert.equal(g.phase, 'final');
  }
  const alias = { question: 'chart:who', round: 'round:quick', join: 'name:join', solo: 'name:solo', steal: 'name:steal', pick: 'pick:last', topic: 'topic:Films' };
  for (const e of events) assert.ok(h.lines[alias[e] ?? e]?.length, `no lines for ${e}`);
  assert.ok(events.size >= 12, [...events].join());
});
// Plays whole games with every line recorded, and checks each one against what really happened.
function watched(n, picker, seed) {
  const r = rig(), said = [], h = new Host({ file, voice: r.v, play: (c) => said.push(...c.map((x) => x.text)) }); for (const t of h.stock()) r.eleven(t);
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647); let now = 0; const q = [], log = [];
  const clock = { now: () => now, set: (fn, ms) => { const x = { at: now + ms, fn }; q.push(x); return x; }, clear: (x) => { const i = q.indexOf(x); if (i >= 0) q.splice(i, 1); } };
  const g = new Game({ clock, rnd, topics: () => ['Films', 'Sport'], music: () => true, draw: () => ({ text: 'Q', options: [1, 2, 3, 4], correct: 0 }), host: (e, d) => { said.length = 0; const ms = h.say(e, d); log.push({ e, n: d.now, said: [...said], correct: [...g.answers.values()].map((a) => a.choice === 0) }); return ms; } });
  for (let i = 0; i < n; i++) g.join({ id: `p${i}`, kind: 'phone' });
  g.setPicker(picker); g.start(); let k = 0;
  while (g.phase !== 'final' && k++ < 20000) { const x = [...q].sort((a, b) => a.at - b.at)[0]; now += Math.floor(rnd() * Math.max(0, x.at - now)); for (let i = 0; i < n; i++) { if (rnd() < 0.3) g.press(`p${i}`, 'red'); if (rnd() < 0.5) g.press(`p${i}`, rnd() < 0.5 ? 0 : Math.floor(rnd() * 4)); } if (q.includes(x)) { q.splice(q.indexOf(x), 1); now = x.at; x.fn(); } }
  assert.equal(g.phase, 'final'); return log;
}
test('every condition in the lines file is one the host knows', () => {
  for (const [e, ls] of Object.entries(new Host({ file, voice: rig().v, play() {} }).lines)) for (const l of ls) for (const w of l.when) assert.ok(WHEN[w], `${e} asks for ${w}`);
});
test('playing alone, the host never talks as if the room is full, and always has something to say', () => {
  const heard = new Set();
  for (let s = 1; s <= 24; s++) for (const { e, n, said, correct } of watched(1, ['last', 'winner', 'vote'][s % 3], s)) {
    for (const t of said) { heard.add(t); assert.doesNotMatch(t, /all of you|some of you|one of you|none of you|single one of|split in the room|points for some|all round\.|Mostly|One person|everyone's head|family argument|winner|last place|Bottom of|won the last/i, `${e}: ${t}`); }
    if (!['question', 'topic', 'join'].includes(e)) assert.ok(said.length, `nothing to say for ${e}`);
    if (e === 'nobody') assert.ok(!correct.includes(true)); if (/Time's up!/.test(said[0])) assert.equal(correct.length, 0); if (/hardly put a foot/.test(said[0])) assert.ok(n.tally.right / n.tally.asked >= 0.8);
  }
  assert.ok([...heard].some((t) => /in a row/.test(t)), 'streaks get noticed');
  assert.ok(![...heard].some((t) => /Four rounds/.test(t)));
});
test('betting big every time does not get the same line every time', () => {
  const r = rig(), said = [], h = new Host({ file, voice: r.v, play: (c) => said.push(c[0].text) }); for (const t of h.stock()) r.eleven(t);
  const now = { players: 1, asked: 1, right: 0, wrong: 1, run: { how: 'wrong', n: 7 }, took: 4000, bet: 500, lost: 500 }; for (let i = 0; i < 12; i++) h.say('nobody', { now });
  assert.match(said[0], /big bet/); assert.ok(said.filter((t) => /big bet/.test(t)).length <= 4, said.join(' / ')); for (let i = 1; i < said.length; i++) assert.notEqual(said[i], said[i - 1]);
});
test('with company, what the host says about the room is true', () => {
  const heard = new Set();
  for (let s = 1; s <= 24; s++) for (const { e, n, said, correct } of watched(2 + (s % 4), ['last', 'winner', 'vote'][s % 3], s)) for (const t of said) {
    heard.add(t); const ok = correct.filter(Boolean).length, no = correct.length - ok;
    if (/split in the room|Some of you were brave/.test(t)) assert.ok(ok && no, t);
    if (/^All of you|^Everybody got it|all round\.|both got it/.test(t)) assert.equal(ok, n.players, t);
    if (/Silence\./.test(t)) assert.equal(correct.length, 0, t);
    if (/better guesses/.test(t)) assert.ok(no > 0 && !ok, t);
    if (/^One of you|^Neither|^You both/.test(t)) assert.equal(n.players, 2, t);
    if (/^Four rounds|One winner, and/.test(t)) assert.equal(n.rounds, 4);
    if (/^Too slow|and then nothing/.test(t)) assert.equal(e, 'buzzlate');
    if (/new leader/.test(t)) assert.ok(n.overtook && n.gap > 0);
    assert.doesNotMatch(t, /Just you tonight|Nobody to argue with|nobody here to see/);
  }
  for (const r of [/new leader/, /close at the top/, /Too slow/, /again!/i]) assert.ok([...heard].some((t) => r.test(t)), String(r));
});
test('names match however they are typed, and tricky ones are said properly', () => {
  const h = new Host({ file, names: path.join(import.meta.dirname, '../host/names.txt'), voice: rig().v, play() {} });
  for (const n of ['conor', 'CONOR', 'Conor']) assert.equal(h.spoken(n), 'Conor');
  assert.equal(h.spoken('Róisín'), 'Rosheen'); assert.equal(h.spoken('niamh'), 'Neave'); assert.equal(h.spoken('mary-kate'), 'Mary-Kate');
  assert.equal(h.spoken('DJ'), 'DJ'); assert.equal(h.spoken('McCoy'), 'McCoy'); assert.ok(h.forName('AOIFE').includes('Welcome, Eefa!'));
});
test('the recordings that come with the game are used, after your own voice and before the local one', () => {
  const r = rig({ elevenVoice: '' }); r.v.bundled = fs.mkdtempSync(path.join(os.tmpdir(), 'bigred-b-'));
  fs.writeFileSync(path.join(r.v.bundled, `${keyOf('A')}.mp3`), Buffer.alloc(16000));
  r.v.prepare('A'); assert.equal(r.v.clip('A').ms, 1000); assert.deepEqual(r.v.missing(['A', 'B']), ['B']);
  // Somebody who picks their own voice can still make every line in it.
  r.v.cfg.elevenVoice = HOST_VOICE; assert.deepEqual(r.v.missing(['A', 'B']), ['B']);
  r.v.cfg.elevenVoice = 'v1'; assert.deepEqual(r.v.missing(['A', 'B']), ['A', 'B']); assert.equal(r.v.clip('A').ms, 1000);
  r.eleven('A'); assert.equal(r.v.clip('A').ms, 2000);
});
test('every name on the recorded list, and every other spelling of one, has all its recordings', () => {
  const root = path.join(import.meta.dirname, '..'), h = new Host({ file, names: path.join(root, 'host/names.txt'), voice: rig().v, play() {} });
  const real = new Host({ file: path.join(root, 'host/lines.txt'), names: path.join(root, 'host/names.txt'), voice: rig().v, play() {} });
  const list = fs.readFileSync(path.join(root, 'host/recorded.txt'), 'utf8').split('\n').filter((l) => !l.startsWith('#')).join(' ').split(',').map((n) => n.trim()).filter(Boolean);
  assert.ok(list.length > 1000); assert.equal(new Set(list).size, list.length);
  const gone = [...list, ...Object.keys(h.sayAs)].flatMap((n) => real.forName(n)).filter((l) => !fs.existsSync(path.join(root, 'voice', `${keyOf(l)}.mp3`)));
  assert.deepEqual([...new Set(gone)], []);
  assert.equal(h.spoken('Zoë'), 'Zoe'); assert.equal(h.spoken('steven'), 'Stephen');
});
test('every written question has been recorded in the host\'s own voice', async () => {
  const { parsePack } = await import('../lib/questions.js'), dir = path.join(import.meta.dirname, '..');
  const texts = fs.readdirSync(path.join(dir, 'packs')).flatMap((f) => parsePack(fs.readFileSync(path.join(dir, 'packs', f), 'utf8'), f)).map((q) => q.text);
  assert.deepEqual(texts.filter((t) => !fs.existsSync(path.join(dir, 'voice', `${keyOf(t)}.mp3`))), []);
});

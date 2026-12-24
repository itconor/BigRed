import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { Voice, keyOf, HOST_VOICE } from '../lib/voice.js';
import { Host } from '../lib/host.js';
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
  assert.equal(h.say('nobody'), 0);
  for (const t of h.stock()) r.eleven(t);
  assert.equal(h.say('final', { names: ['Zed'] }), 0);
  r.eleven('Zed!'); assert.ok(h.say('final', { names: ['Zed'] }) > 4000); assert.equal(played.at(-1)[1], 'Zed!');
  const seen = new Set(); const all = h.lines.nobody.length; for (let i = 0; i < all; i++) { h.say('nobody'); seen.add(played.at(-1)[0]); } assert.equal(seen.size, all);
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

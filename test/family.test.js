import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Family, sniff } from '../lib/family.js';
import { ClipMaker } from '../lib/clipmaker.js';
import { Questions, parsePack, FAMILY } from '../lib/questions.js';
import { Scores } from '../lib/scores.js';
import { newer, check } from '../lib/updates.js';

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bigred-'));
const maker = new ClipMaker({ dataDir: temp(), films: { titles: {} } });
await maker.check();
const ff = async (...a) => { const r = await maker.run(maker.ffmpeg, ['-v', 'error', '-y', ...a], 60_000); assert.equal(r.code, 0, r.err); };
const info = async (f) => (await maker.run(maker.ffmpeg, ['-hide_banner', '-i', f], 20_000)).err;
const Q = { text: 'Whose is this?', right: 'Anna', wrong: ['Ben', 'Tom', 'Lucy'] };

test('a photo becomes a JPG that fits the TV, with its details taken off', async () => {
  const d = temp(), src = path.join(d, 'x.jpg'), f = new Family(d, maker);
  await ff('-f', 'lavfi', '-i', 'testsrc=s=3000x4000', '-frames:v', '1', '-metadata', 'comment=SECRETPLACE', src);
  const { id, kind } = await f.take(src); assert.equal(kind, 'photo'); f.save({ id, ...Q });
  const out = f.media(id), t = await info(out); assert.match(t, /750x1000/); assert.ok(!fs.readFileSync(out).includes('SECRETPLACE'));
  assert.equal(new Family(d, maker).count, 1);
  f.remove(id); assert.equal(f.count, 0); assert.ok(!fs.existsSync(out));
});
test('iPhone HEIC photos work on a Mac, and say what to do anywhere else', async () => {
  const d = temp(), f = new Family(d, maker), p = path.join(d, 'x.heic');
  if (process.platform === 'darwin') {
    await ff('-f', 'lavfi', '-i', 'testsrc=s=800x600', '-frames:v', '1', path.join(d, 'x.jpg'));
    await maker.run('/usr/bin/sips', ['-s', 'format', 'heic', path.join(d, 'x.jpg'), '--out', p], 30_000);
    const { id } = await f.take(p); assert.match(await info(f.media(id)), /800x600/); assert.deepEqual(fs.readdirSync(f.dir), [`${id}.jpg`]);
  }
  fs.writeFileSync(p, Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(40)])); await assert.rejects(f.take(p), /HEIC/);
});
test('a video is cut to 12 seconds from where you said, with or without sound', async () => {
  const d = temp(), f = new Family(d, maker), a = path.join(d, 'a.mov'), b = path.join(d, 'b.mp4');
  await Promise.all([ff('-f', 'lavfi', '-i', 'testsrc=s=640x1136:d=30', '-f', 'lavfi', '-i', 'sine=d=30', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', a), ff('-f', 'lavfi', '-i', 'testsrc=s=320x240:d=5', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', b)]);
  const [x, y] = await Promise.all([f.take(a, 10), f.take(b, 99)]);
  const i = await info(f.media(x.id)); assert.match(i, /Duration: 00:00:12/); assert.match(i, /Audio: aac/); assert.match(i, /406x720/);
  assert.match(await info(f.media(y.id)), /Duration: 00:00:0[12]/); assert.ok(f.media(x.id, true).endsWith('.jpg'));
  f.save({ id: x.id, ...Q }); const q = f.draw(new Set()); assert.equal(q.options[q.correct], 'Anna'); assert.equal(q.audio.video, true); assert.ok(q.own);
});
test('anything that is not really a photo or video is refused', async () => {
  const d = temp(), f = new Family(d, maker), p = path.join(d, 'x.jpg'); fs.writeFileSync(p, '#EXTM3U\n#EXTINF:1,\nfile:///etc/hosts\n');
  await assert.rejects(f.take(p), /isn’t a photo or video/); assert.equal(sniff(Buffer.from('<svg xmlns="x">    ')), null);
});
test('questions need four different answers', () => {
  const f = new Family(temp(), maker); f.drafts.set('x', { id: 'x', kind: 'photo', file: 'x.jpg' });
  assert.throws(() => f.save({ id: 'nope', ...Q }), /first/); assert.throws(() => f.save({ id: 'x', ...Q, wrong: ['anna', 'b', 'c'] }), /same/); assert.throws(() => f.save({ id: 'x', ...Q, wrong: ['b', 'c'] }), /three/);
});

const none = { tracks: [], ready: false, topics: () => ({}), draw: () => null }, weeks = { size: 0, draw: () => null };
const bank = (text, family = null) => { const p = temp(); fs.writeFileSync(path.join(p, 'a.txt'), text); return new Questions({ packDir: p, dataDir: temp(), charts: weeks, music: none, family }); };
const lots = (c, n, easy = '') => Array.from({ length: n }, (_, i) => `${c} | ${c}${easy}${i}? | a | b | c | d${easy ? ' | easy' : ''}`).join('\n');
test('"easy" is allowed on the end of a line and nothing else is', () => {
  assert.equal(parsePack('A | q | 1 | 2 | 3 | 4 | easy', 'x')[0].easy, true); assert.throws(() => parsePack('A | q | 1 | 2 | 3 | 4 | hard', 'x'), /6 parts/);
});
test('a child holding the bomb only ever gets easy ones, even after they run out', () => {
  const b = bank(`${lots('A', 3, 'e')}\n${lots('A', 30)}`); for (let i = 0; i < 12; i++) assert.match(b.draw({ short: true, easy: 'all' }).text, /^Ae/);
});
test('with children playing, two of the choices suit them and the charts stay out', () => {
  const b = bank(['P', 'Q', 'R'].map((c) => lots(c, 8)).concat(lots('K1', 8, 'e'), lots('K2', 8, 'e'), lots('Chart Hits', 9)).join('\n'));
  for (let i = 0; i < 30; i++) { const t = b.topics({ easy: 'some' }); assert.equal(t.length, 4); assert.ok(t.includes('K1') && t.includes('K2') && !t.includes('Chart Hits'), t.join()); }
});
test('Our Family needs three, then comes up every other time', () => {
  const fam = { count: 2, draw: () => ({ id: 'f:1', text: 'mine' }) }, b = bank(['P', 'Q', 'R', 'S', 'T'].map((c) => lots(c, 8)).join('\n'), fam);
  assert.ok(!b.topics().includes(FAMILY)); fam.count = 3;
  const got = Array.from({ length: 6 }, () => b.topics()); assert.deepEqual(got.map((t) => t.includes(FAMILY)), [true, false, true, false, true, false]); assert.ok(got.every((t) => new Set(t).size === 4));
  assert.equal(b.draw({ audio: true, topic: FAMILY }).text, 'mine');
});

test('the scoreboard adds up, survives a restart, and tells accents and capitals apart from people', () => {
  const d = temp(), s = new Scores(d), P = (name, score, place) => ({ name, score, place });
  assert.deepEqual(s.add({ length: 'short', fastest: { name: 'Zoë', ms: 500 }, players: [P('Zoë', 900, 1), P('Ben', 100, 2), P(null, 50, 3)] }), ['That’s Zoë’s first win']);
  assert.deepEqual(s.add({ length: 'short', fastest: { name: 'Ben', ms: 410 }, players: [P('ZOE', 950, 1), P('Ben', 0, 2)] }), ['Fastest buzz ever: Ben, 0.41 seconds', 'New highest score: ZOE, 950']);
  const t = new Scores(d).table(); assert.equal(t.rows.length, 2); assert.equal(t.rows[0].wins, 2); assert.equal(t.champion, 'ZOE'); assert.equal(t.fastest.name, 'Ben');
  s.remove('ben'); assert.equal(s.table().rows.length, 1); assert.equal(s.table().fastest.name, 'Zoë');
  s.clear(); assert.equal(new Scores(d).table().games, 0);
});
test('playing alone is not a win', () => { const s = new Scores(temp()); s.add({ players: [{ name: 'A', score: 5, place: 1 }] }); assert.equal(s.table().rows[0].wins, 0); assert.equal(s.table().champion, null); });
test('only a higher version number counts as new', async () => {
  assert.ok(newer('v1.10.0', '1.9.9')); for (const v of ['1.2.0', '1.1.9', 'nightly', undefined]) assert.ok(!newer(v, '1.2.0'));
  let sent; const get = async (u, o) => { sent = { u, o }; return { ok: true, json: async () => ({ tag_name: 'v9.0.0' }) }; };
  assert.equal(await check('1.2.0', get), '9.0.0'); assert.equal(await check('9.0.0', get), null); assert.ok(!JSON.stringify(sent).includes('1.2.0'));
});

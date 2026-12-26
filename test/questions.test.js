import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { Charts, tidy } from '../lib/charts.js';
import { Music, cleanTitle } from '../lib/music.js';
import { Questions, parsePack } from '../lib/questions.js';
import { norm, sameArtist } from '../lib/util.js';
import { Buzzers, decode, bitToButton } from '../lib/buzzers.js';

const root = path.join(import.meta.dirname, '..');
const chartFile = path.join(root, 'data/charts.json');
const hasCharts = fs.existsSync(chartFile);
const check = (q) => { assert.equal(q.options.length, 4); assert.equal(new Set(q.options).size, 4, JSON.stringify(q)); assert.ok(q.correct >= 0 && q.correct < 4); };

test('starter pack is well formed with no repeats', () => {
  const p = parsePack(fs.readFileSync(path.join(root, 'packs/starter.txt'), 'utf8'), 'starter');
  assert.ok(p.length > 120); assert.equal(new Set(p.map((q) => q.id)).size, p.length);
});
test('names are compared loosely', () => {
  assert.equal(norm('Beyoncé (feat. Jay-Z)'), 'beyonce'); assert.ok(sameArtist('Queen', 'Queen & David Bowie')); assert.ok(!sameArtist('Ash', 'Clash'));
  assert.equal(cleanTitle('Parklife - 2012 Remaster'), 'Parklife'); assert.equal(cleanTitle('Hello (Radio Edit)'), 'Hello');
  assert.equal(tidy("DON'T WORRY"), "Don't Worry"); assert.equal(tidy('UNCHAINED MELODY {1990}'), 'Unchained Melody');
});
test('chart questions are valid and the answer checks out', { skip: !hasCharts }, () => {
  const c = new Charts(chartFile); const kinds = {};
  for (let i = 0; i < 3000; i++) { const q = c.draw(new Set()); check(q); const k = q.id.slice(0, 2); kinds[k] = (kinds[k] ?? 0) + 1; }
  assert.equal(Object.keys(kinds).length, 4);
});
test('music questions are valid', () => {
  const m = new Music('/nonexistent', new Charts(hasCharts ? chartFile : '/x'));
  m._take([['Oasis', 'Wonderwall'], ['Blur', 'Parklife'], ['EMF', 'Unbelievable'], ['Vanilla Ice', 'Ice Ice Baby'], ['Oasis', 'Roll With It'], ['Pulp', 'Common People']].map(([artist, title]) => ({ file: `/${title}`, artist, title })));
  for (let i = 0; i < 500; i++) { const q = m.draw(new Set()); check(q); assert.ok(q.audio.file); }
});
test('questions do not repeat until the pile is used up', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bigred-')); fs.mkdirSync(path.join(d, 'packs'));
  fs.writeFileSync(path.join(d, 'packs/a.txt'), Array.from({ length: 10 }, (_, i) => `C|Q${i}|1|2|3|4`).join('\n'));
  const mk = () => new Questions({ packDir: path.join(d, 'packs'), dataDir: d, charts: new Charts('/x'), music: { tracks: [], draw: () => null } });
  const a = mk(), seen = new Set(); for (let i = 0; i < 6; i++) seen.add(a.draw({ audio: true }).id);
  const b = mk(); for (let i = 0; i < 4; i++) seen.add(b.draw({ audio: true }).id);
  assert.equal(seen.size, 10); assert.ok(b.draw({ audio: true }));
});
test('USB reports decode to the right handset and button', () => {
  assert.equal(decode(Buffer.from([127, 127, 0, 0, 0xf0])), 0);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 19].map(bitToButton), ['red', 3, 2, 1, 0, 'red', 0]);
  class Dev extends EventEmitter { write(b) { this.last = b; } close() {} }
  const dev = new Dev(); let plugged = true;
  const b = new Buzzers({ devices: () => (plugged ? [{ vendorId: 0x54c, productId: 2, path: 'x' }] : []), HID: function () { return dev; } });
  const got = []; b.on('press', (s, x) => got.push([s, x])); b._look();
  dev.emit('data', Buffer.from([127, 127, 0x20, 0, 0xf0])); dev.emit('data', Buffer.from([127, 127, 0x21, 0, 0xf0]));
  assert.deepEqual(got, [[1, 'red'], [0, 'red']]);
  b.setLeds([true, false, false, true]); assert.deepEqual(dev.last, [0, 0, 255, 0, 0, 255, 0, 0]);
  plugged = false; dev.emit('error', new Error('gone')); assert.equal(b.connected, false);
});
test('songs come round again once every one has been played', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bigred-')); const m = new Music('/nonexistent', new Charts('/x'));
  m._take(['A', 'B', 'C', 'D', 'E'].map((x) => ({ file: `/${x}`, artist: `Band ${x}`, title: `Song ${x}` })));
  const q = new Questions({ packDir: path.join(root, 'packs'), dataDir: d, charts: new Charts('/x'), music: m });
  q.mix = { general: false, charts: false, music: true };
  const got = Array.from({ length: 15 }, () => q.draw({ audio: true }));
  assert.ok(got.every((x) => x.audio)); assert.equal(new Set(got.slice(0, 5).map((x) => x.id)).size, 5);
});

import { Films } from '../lib/films.js';
import { parseLines } from '../lib/host.js';
function filmRig(clips) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bigred-f-')); fs.mkdirSync(path.join(d, 'clips')); fs.writeFileSync(path.join(d, 'clips/index.json'), JSON.stringify(clips));
  for (const c of clips) fs.writeFileSync(path.join(d, 'clips', c.file), '');
  const films = new Films(path.join(d, 'clips'), path.join(root, 'library'));
  return { d, films, q: new Questions({ packDir: path.join(root, 'packs'), dataDir: d, charts: new Charts('/x'), music: new Music('/x', new Charts('/x')), films }) };
}
const CLIPS = [['a', 'Shrek', 'F', 'shrek', ['Cartoons', '2000s Films'], 2001], ['b', 'Die Hard', 'A', 'diehard', ['Action Heroes'], 1988], ['c', 'Harry Potter and the Goblet of Fire', 'F', 'potter', ['Wizards and Quests'], 2005]]
  .map(([f, title, cert, series, topics, year]) => ({ file: `${f}.mp4`, kind: 'film', folder: title, title, cert, series, topics, year }));
test('grown-up clips stay out unless switched on, and binned ones never return', () => {
  const { films } = filmRig(CLIPS); assert.equal(films.ok().length, 2); films.grownUp = true; assert.equal(films.ok().length, 3);
  films.bin('/x/a.mp4'); assert.ok(!films.ok().some((c) => c.file === 'a.mp4'));
});
test('film questions are fair: one right answer, nothing else from the same series', () => {
  const { films } = filmRig(CLIPS);
  for (let i = 0; i < 300; i++) { const x = films.draw(new Set(), Math.random, 'Wizards and Quests'); assert.equal(new Set(x.options).size, 4); if (x.say === 'clip:film') { assert.equal(x.options.filter((o) => /potter/i.test(o)).length, 1); assert.match(x.options[x.correct], /Goblet/); } else assert.equal(x.options[x.correct], '2005'); assert.ok(!/potter/i.test(x.text)); }
});
test('categories: four different ones, a mix, and each only asks its own questions', () => {
  const { q } = filmRig(CLIPS);
  for (let i = 0; i < 60; i++) {
    const t = q.topics({ audio: true }); assert.equal(new Set(t).size, 4);
    for (const topic of t) { const x = q.draw({ audio: true, topic }); if (topic !== 'Pot Luck') assert.equal(x.category, topic); }
  }
});
test('pack questions in a music category get asked, alongside the song list', async () => {
  const { Songbook } = await import('../lib/songbook.js'); const { q } = filmRig(CLIPS); q.book = new Songbook(path.join(root, 'library/songs.txt')); const n = { p: 0, s: 0 };
  for (let i = 0; i < 80; i++) { const x = q.draw({ audio: true, topic: 'Northern Irish Music' }); assert.equal(x.category, 'Northern Irish Music'); n[x.id[0]]++; }
  assert.ok(n.p > 10 && n.s > 10, JSON.stringify(n));
});
test('every category and every spoken question type has something for the host to say', () => {
  const lines = parseLines(fs.readFileSync(path.join(root, 'host/lines.txt'), 'utf8')); const cats = new Set();
  for (const f of ['films.txt', 'shows.txt']) for (const l of fs.readFileSync(path.join(root, 'library', f), 'utf8').split('\n')) if (l && !l.startsWith('#')) l.split('|')[1].split(',').forEach((c) => cats.add(c));
  for (const f of fs.readdirSync(path.join(root, 'packs'))) for (const x of parsePack(fs.readFileSync(path.join(root, 'packs', f), 'utf8'), f)) cats.add(x.category);
  for (const c of cats) assert.ok(lines[`topic:${c}`], `no line for ${c}`);
  for (const k of ['clip:film', 'clip:tv', 'clip:year', 'pick:first', 'pick:last', 'pick:winner', 'pick:vote', 'bet', 'toss', 'splat', 'splat:out', 'round:pies', 'round:stakes', 'round:countdown']) assert.ok(lines[k], k);
});
test('every written song question has a stock line, so none needs its own recording', async () => {
  const { Songbook } = await import('../lib/songbook.js'), { parseLines } = await import('../lib/host.js');
  const book = new Songbook(path.join(root, 'library/songs.txt')), lines = parseLines(fs.readFileSync(path.join(root, 'host/lines.txt'), 'utf8')), kinds = new Set();
  for (let i = 0; i < 500; i++) { const q = book.draw(new Set()); assert.ok(lines[q.say]?.length, q.say); kinds.add(q.say); }
  assert.equal(kinds.size, 4);
});
test('Chart Hits works from written questions alone, and follows the charts switch', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bigred-')); fs.mkdirSync(path.join(d, 'packs'));
  fs.writeFileSync(path.join(d, 'packs/c.txt'), Array.from({ length: 8 }, (_, i) => `Chart Hits | Written ${i}? | r${i} | a | b | c`).join('\n'));
  const q = new Questions({ packDir: '/none', dataDir: d, charts: new Charts('/x'), music: { tracks: [], draw: () => null, topics: () => ({}) } });
  assert.ok(q.topics({ audio: false }).includes('Chart Hits'));
  for (let i = 0; i < 20; i++) assert.match(q.draw({ audio: false, topic: 'Chart Hits' }).text, /^Written/);
  q.mix = { ...q.mix, charts: false }; assert.ok(!q.topics({ audio: false }).includes('Chart Hits'));
});
const packOf = (lines) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bigred-')); fs.mkdirSync(path.join(d, 'packs')); fs.writeFileSync(path.join(d, 'packs/a.txt'), lines.join('\n'));
  return new Questions({ packDir: path.join(d, 'packs'), dataDir: d, charts: new Charts('/x'), music: { tracks: [], draw: () => null } });
};
const ask = (q, easy) => q._take([() => q._written('C', easy)]);
test('when a category runs out, the ones just asked are the last to come back', () => {
  const q = packOf(Array.from({ length: 12 }, (_, i) => `C | Q${i} | 1 | 2 | 3 | 4`)), asked = [];
  for (let i = 0; i < 200; i++) { const x = ask(q).id; assert.ok(!asked.slice(-5).includes(x), `asked again after ${asked.length - asked.lastIndexOf(x)}`); asked.push(x); }
});
test('children get a harder question before an easy one they have already had', () => {
  const q = packOf(Array.from({ length: 12 }, (_, i) => `C | Q${i} | 1 | 2 | 3 | 4${i < 3 ? ' | easy' : ''}`));
  assert.equal(new Set(Array.from({ length: 12 }, () => ask(q, 'some').id)).size, 12);
  const r = packOf(Array.from({ length: 12 }, (_, i) => `C | Q${i} | 1 | 2 | 3 | 4${i < 3 ? ' | easy' : ''}`));
  for (let i = 0; i < 30; i++) assert.match(ask(r, 'all').id, /Q[012]$/);
});
test('a film is not shown again while there are others, and a song is left alone for a while', async () => {
  const { Films } = await import('../lib/films.js'); const { Songbook } = await import('../lib/songbook.js');
  const f = new Films(fs.mkdtempSync(path.join(os.tmpdir(), 'bigred-')), path.join(root, 'library')); f.load = () => {};
  f.clips = f.titles.film.filter((t) => t.cert !== 'A').slice(0, 20).flatMap((t) => [1, 2, 3].map((n) => ({ ...t, kind: 'film', file: `${t.folder}${n}.mp4` })));
  const used = new Set(), titles = []; for (let i = 0; i < 20; i++) { const q = f.draw(used); used.add(q.id); titles.push(q.note); }
  assert.equal(new Set(titles).size, 20);
  const b = new Songbook(path.join(root, 'library/songs.txt')), had = new Set(), notes = []; for (let i = 0; i < 60; i++) { const q = b.draw(had); had.add(q.id); notes.push(q.note); }
  assert.equal(new Set(notes).size, 60);
});
test('every category has enough questions to last, and nothing is asked twice in different packs', () => {
  const all = fs.readdirSync(path.join(root, 'packs')).flatMap((f) => parsePack(fs.readFileSync(path.join(root, 'packs', f), 'utf8'), f)), n = {}, plain = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const q of all) n[q.category] = (n[q.category] ?? 0) + 1;
  for (const [c, k] of Object.entries(n)) assert.ok(k >= 25, `${c} only has ${k}`);
  assert.equal(new Set(all.map((q) => plain(q.text + q.right))).size, all.length);
});

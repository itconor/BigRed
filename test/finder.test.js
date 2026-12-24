import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { key, parse, walk, sort } from '../lib/finder.js';
import { ClipMaker } from '../lib/clipmaker.js';
import { Films } from '../lib/films.js';

const lib = path.join(import.meta.dirname, '../library');
const titles = new Films('/nowhere', lib).titles;
const film = (...p) => ({ path: p.join('/'), name: p.at(-1), folders: p.slice(0, -1), size: 5 });
const find = (kind, ...f) => { const r = sort(kind, f, titles[kind]); return { got: r.got.map((x) => x.folder), maybe: r.maybe.map((x) => x.folder), other: r.other }; };

test('every title on the list finds itself', () => {
  for (const kind of ['film', 'tv']) for (const t of titles[kind]) assert.deepEqual(find(kind, film(t.folder, 'disc')).got, [t.folder]);
});
test('messy file names are understood', () => {
  for (const [name, want] of [['Grease.1978.1080p.BluRay.x264-GRP', 'Grease (1978)'], ['[ABC] Die Hard 2 [1990] 4K', 'Die Hard 2 (1990)'], ['the_little_mermaid_(1989)', 'The Little Mermaid (1989)'],
    ['Back to the Future Part 2 (1989)', 'Back to the Future Part II (1989)'], ['Harry Potter and the Sorcerers Stone 2001', "Harry Potter and the Philosopher's Stone (2001)"], ['Zootropolis (2016)', 'Zootopia (2016)'], ['9 to 5 (1980)', 'Nine to Five (1980)']])
    assert.deepEqual(find('film', film(name)).got, [want], name);
  assert.deepEqual(parse('Blade.Runner.2049.2017.2160p', 2026), { title: 'Blade Runner 2049', year: 2017, episode: false });
  assert.deepEqual(parse('1917 (2019)'), { title: '1917', year: 2019, episode: false }); assert.equal(parse('2012').title, '2012');
  assert.equal(key('Tom & Jerry: The Movie'), key('Tom and Jerry - The Movie'));
});
test('remakes and sequels are never mistaken for the film on the list', () => {
  for (const n of ['The Little Mermaid (2023)', 'Aladdin (2019)', 'Blade Runner 2049 (2017)', 'Mean Girls (2024)', 'Shrek 2 (2004)', 'Superman (1978)', 'Superman (2025)']) assert.deepEqual(find('film', film(n)).got, [n]);
  for (const n of ['Total Recall (2012)', 'Grease 2 (1982)', 'Robin Hood (2010)', 'The Lion King 2 (1998)']) assert.deepEqual(find('film', film(n)), { got: [], maybe: [], other: 1 }, n);
  assert.deepEqual(find('film', film('Shrek (2001)', 'Shrek the Third (2007)')).got, ['Shrek the Third (2007)']);
  assert.deepEqual(find('film', film('Shrek (2001)', 'Shrek Halloween Special (2010)')).got, []);
  assert.deepEqual(find('film', film('Elf')), { got: [], maybe: ['Elf (2003)'], other: 0 });
  assert.deepEqual(sort('film', [film('Mean Girls')], titles.film).either, ['Mean Girls']);
  assert.deepEqual(find('film', film('Elf'), film('Elf 2003')), { got: ['Elf (2003)'], maybe: [], other: 0 });
  assert.deepEqual(find('film', film('Superman.S01E02.720p')).got, []);
});
test('the lists are tidy: no repeats, and versions of one title count as one series', () => {
  const topics = new Set(titles.film.concat(titles.tv).flatMap((t) => t.topics)); assert.ok(topics.size < 18, [...topics].join());
  for (const kind of ['film', 'tv']) {
    const l = titles[kind], by = new Map(); assert.equal(new Set(l.map((t) => t.folder)).size, l.length);
    for (const t of l) { assert.match(t.cert, /^[FA]$/, t.folder); assert.ok(t.topics.every(Boolean) && t.title); const s = by.get(t.title) ?? t.series; assert.equal(t.series, s, t.folder); by.set(t.title, s); }
  }
});
test('shows are found from the folder or the episode name', () => {
  assert.deepEqual(find('tv', film('Greys Anatomy', 'Season 1', 'episode 4')).got, ["Grey's Anatomy"]);
  assert.deepEqual(find('tv', film('The.Mandalorian.S01E02.1080p.WEB-DL')).got, ['The Mandalorian']);
  const r = sort('tv', [film('DuckTales (2017)', 'a'), film('DuckTales', 'b'), film('DuckTales', 'c')], titles.tv); assert.deepEqual(r.got[0].files, ['DuckTales/b', 'DuckTales/c']);
});
test('clips are made, kept to the family list, and only once', { skip: spawnSync('ffmpeg', ['-version']).error ? 'no ffmpeg' : false, timeout: 60_000 }, async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bigred-test-')), src = path.join(d, 'Films'), data = path.join(d, 'data');
  for (const x of ['Grease (1978)', 'Alien (1979)/Extras']) fs.mkdirSync(path.join(src, x), { recursive: true });
  const f = path.join(src, 'Grease (1978)', "it's; $(odd).mkv");
  assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=320x180:r=10:d=150', '-f', 'lavfi', '-i', 'sine=d=150', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', f]).status, 0);
  fs.copyFileSync(f, path.join(src, 'Alien (1979)', 'Alien (1979).mkv')); fs.copyFileSync(f, path.join(src, 'Alien (1979)/Extras', 'Willow (1988).mkv')); fs.writeFileSync(path.join(src, 'Elf (2003).mkv'), 'broken '.repeat(50));
  fs.symlinkSync(src, path.join(src, 'loop'));
  const before = fs.statSync(f), films = new Films(path.join(data, 'clips'), lib); let playing = true;
  const m = new ClipMaker({ dataDir: data, films, minSize: 100, playing: () => playing });
  await m.rescan({ film: src, tv: '' }); let s = m.state(); assert.equal(s.scan.error, null); assert.equal(s.film.got, 3); assert.equal(s.held, 1); assert.equal(s.clips, 4);
  const run = m.make(); await new Promise((r) => setTimeout(r, 800)); assert.equal(m.batch.waiting, true); assert.equal(films.counts().clips, 0); playing = false; await run;
  assert.match(m.batch.message, /^Finished\. Made 2 clips\. No usable clip from Elf\.$/);
  const q = films.draw(new Set(), () => 0.5, 'Musicals'); assert.equal(q.options[q.correct], 'Grease'); assert.equal(films.counts().clips, 2);
  assert.deepEqual([fs.statSync(f).size, fs.statSync(f).mtimeMs], [before.size, before.mtimeMs]);
  films.grownUp = true; const again = new ClipMaker({ dataDir: data, films }); assert.equal(again.state().clips, 4); assert.equal(again.state().held, 0);
  await m.rescan({ film: '/no/such/place', tv: '' }); assert.match(m.scan.error, /not found/); assert.equal(m.state().film.got, 3);
  fs.rmSync(d, { recursive: true });
});
test('film details are read from what FFmpeg prints, picking out pictures, commentary and HDR', async () => {
  const { describe } = await import('../lib/clipmaker.js');
  const d = describe(`  Duration: 01:47:03.52, start: 0.000000, bitrate: 9000 kb/s
  Stream #0:0[0x1](eng): Video: hevc (Main 10), yuv420p10le(tv, bt2020nc/bt2020/smpte2084), 3840x2160, 24 fps (default)
  Stream #0:1(fre): Audio: ac3, 48000 Hz, 5.1(side), fltp, 640 kb/s (default)
  Stream #0:2(eng): Audio: aac (LC), 48000 Hz, stereo, fltp (comment)
  Stream #0:3: Audio: aac (LC), 48000 Hz, stereo, fltp
  Stream #0:4(eng): Subtitle: subrip
  Stream #0:5: Video: mjpeg (Baseline), yuvj420p(pc, bt470bg/unknown/unknown), 600x900, 90k tbr (attached pic)`);
  assert.ok(Math.abs(d.dur - 6423.52) < 0.01); assert.equal(d.streams.length, 5);
  assert.deepEqual(d.streams.map((s) => [s.index, s.type, s.lang, s.hdr, s.picture, s.comment]), [[0, 'video', 'eng', true, false, false], [1, 'audio', 'fre', false, false, false], [2, 'audio', 'eng', false, false, true], [3, 'audio', 'und', false, false, false], [5, 'video', 'und', false, true, false]]);
  assert.ok(Number.isNaN(describe('No such file').dur));
});

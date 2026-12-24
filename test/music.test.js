import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Songbook, songKey } from '../lib/songbook.js';
import { apostrophes, Music, fromName, cleanTitle } from '../lib/music.js';
import { Charts } from '../lib/charts.js';
import { Questions } from '../lib/questions.js';
import { sameArtist } from '../lib/util.js';

const root = path.join(import.meta.dirname, '..');
const book = new Songbook(path.join(root, 'library/songs.txt'));
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bigred-m-'));
const music = (rows) => { const m = new Music('/x', new Charts('/x'), book); m._take(rows.map(([artist, title]) => ({ file: `/${artist}-${title}`, artist, title }))); return m; };
const check = (q) => { assert.ok(q); assert.equal(q.options.length, 4); assert.equal(new Set(q.options.map((o) => o.toLowerCase())).size, 4, JSON.stringify(q)); assert.ok(q.correct >= 0); assert.ok(q.text && q.category); };

test('the songbook reads cleanly', () => {
  const lines = fs.readFileSync(path.join(root, 'library/songs.txt'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));
  assert.equal(book.songs.length, lines.length); assert.ok(book.songs.length > 900);
  for (const t of ['80s Music', '90s Music', 'Christmas Songs', 'Northern Irish Music']) assert.ok(book.topics()[t] >= 10, t);
});
test('songbook questions never offer a second right answer', () => {
  for (let i = 0; i < 6000; i++) {
    const q = book.draw(new Set()); check(q); const right = q.options[q.correct], wrong = q.options.filter((o) => o !== right);
    if (q.text.startsWith('Who sang')) { const t = q.text.slice(10, -2); for (const s of book.sung(t)) assert.ok(!wrong.some((w) => sameArtist(w, s.artist)), JSON.stringify(q)); }
    if (q.text.startsWith('Which of these is by')) { const a = q.text.slice(21, -1); for (const w of wrong) assert.ok(!book.sung(w).some((s) => sameArtist(s.artist, a)), JSON.stringify(q)); }
    if (q.text.startsWith('What year')) for (const w of wrong) assert.ok(Math.abs(w - right) >= 3);
    if (q.text.startsWith('Which of these came')) { const y = (t) => Math.min(...book.sung(t).map((s) => s.year)); for (const w of wrong) assert.ok(y(w) - y(right) >= 3, JSON.stringify(q)); }
  }
});
test('songs are recognised however they are written', () => {
  for (const [a, t] of [['DEXYS MIDNIGHT RUNNERS', 'COME ON EILEEN'], ['Guns N Roses', 'Sweet Child O’ Mine'], ['Beyonce', 'Crazy In Love (feat. Jay-Z)'], ['Queen', 'Bohemian Rhapsody - Remastered 2011'], ['ACDC', 'Back In Black'], ['Snow Patrol', 'Chasing Cars'], ['The Pogues', 'Fairytale of New York (feat. Kirsty MacColl)'], ['Mel & Kim', "Rockin' Around The Christmas Tree"], ['Slade', 'Merry Christmas Everybody'], ['Bill Haley & His Comets', 'Rock Around The Clock'], ['P!nk', 'So What'], ['Michael Buble', 'Haven\'t Met You Yet'], ['Prince & The Revolution', 'Purple Rain']])
    assert.ok(book.find(a, cleanTitle(t)), `${a} - ${t}`);
  assert.equal(book.find('Zutons', 'Valerie'), null); assert.equal(songKey('1999'), '1999');
});
test('untagged files are worked out from their names and folders', () => {
  const at = (f) => { const g = fromName(f, book, '/m'); return g && `${g.artist}|${cleanTitle(g.title)}`; };
  assert.equal(at('/m/Top UK/036 - Queen - Killer Queen.mp3'), 'Queen|Killer Queen');
  assert.equal(at('/m/COME ON EILEEN - DEXYS MIDNIGHT RUNNERS.MP3'), 'DEXYS MIDNIGHT RUNNERS|COME ON EILEEN');
  assert.equal(at('/m/Guns N Roses - Greatest Hits (2004)/11 - Yesterdays.mp3'), 'Guns N Roses|Yesterdays');
  assert.equal(at('/m/Snow Patrol/Eyes Open/11 The Finish Line.mp3'), 'Snow Patrol|The Finish Line');
  assert.equal(at("/m/The Ramones/Ramones Mania/14-Mama's Boy.mp3"), "The Ramones|Mama's Boy");
  assert.equal(at('/m/7 Years - Lukas Graham.mp3'), 'Lukas Graham|7 Years');
  assert.equal(at('/m/02 50 Cent - In da Club.mp3'), '50 Cent|In da Club'); assert.equal(at('/m/50 Cent - Some Other One.mp3'), '50 Cent|Some Other One');
  assert.equal(at('/m/something.mp3'), null);
});
test('questions about your own songs are fair', () => {
  const m = music([['Gareth Gates', 'Unchained Melody'], ['Oasis', 'Wonderwall'], ['Oasis', 'Some Old B Side'], ['Queen', 'Killer Queen'], ['Ash', 'Oh Yeah'], ['Pulp', 'Common People'], ['Wham!', 'Last Christmas'], ['Slade', 'Merry Xmas Everybody'], ['East 17', 'Stay Another Day'], ['Mud', 'Lonely This Christmas'], ['Unheard Band', 'Unheard Song'], ['queen', 'KILLER QUEEN']]);
  assert.equal(m.tracks.length, 11); assert.equal(m.coverage().have, 9); assert.equal(m.coverage().other, 2);
  const seen = {};
  for (let i = 0; i < 4000; i++) {
    const q = m.draw(new Set()); check(q); seen[q.say] = 1; const wrong = q.options.filter((_, k) => k !== q.correct);
    if (q.note.includes('Unchained')) { assert.notEqual(q.say, 'tune:year'); if (/^Who/.test(q.text)) assert.ok(!wrong.some((w) => /Righteous|Robson/.test(w))); }
    if (q.say === 'tune:also') { const a = q.note.split(' – ')[0]; assert.ok(!wrong.some((w) => book.sung(w).some((s) => sameArtist(s.artist, a)))); }
  }
  assert.deepEqual(Object.keys(seen).sort(), ['also', 'artist', 'back', 'fast', 'slow', 'title', 'year'].map((x) => `tune:${x}`));
  for (let i = 0; i < 100; i++) { const q = m.draw(new Set(), Math.random, 'Christmas Songs', true); assert.ok(!q.audio.trick); assert.match(q.note, /Christmas|Xmas|Stay Another/); }
});
test('names off the disk are tidied up', () => {
  assert.equal(apostrophes('don t stop me now'), "don't stop me now"); assert.equal(apostrophes('toca s miracle'), "toca's miracle"); assert.equal(apostrophes("don't s"), "don't s"); assert.equal(apostrophes('vitamin c'), 'vitamin c');
  const m = music([]); m._take([['Jonas Blue/Dakota', 'fast car'], ['AC/DC', 'Some Album Track'], ['Mark Ronson/Bruno Mars', 'Uptown Funk'], ['phil collins', 'we wait and we wonder'], ['queen', 'don t stop me now']].map(([artist, title], i) => ({ file: `/m/${i}.mp3`, artist, title, dur: 200 })));
  assert.deepEqual(m.tracks.map((t) => `${t.name.artist}|${t.name.title}|${t.known}`), ['Jonas Blue|Fast Car|false', 'AC/DC|Some Album Track|false', 'Mark Ronson and Bruno Mars|Uptown Funk|true', 'Phil Collins|We Wait And We Wonder|false', "Queen|Don't Stop Me Now|true"]);
});
test('a decade folder sorts songs the game has never heard of', () => {
  const m = music([]); m._take([['/m/90s/a.mp3', 1], ['/m/10s/b.mp3', 2], ['/m/Hits/1980s Pop/Disc 1/c.mp3', 3], ['/m/00s/d.mp3', 4], ['/m/Top 50 songs/e.mp3', 5], ['/m/x/f.mp3', 6]].map(([file, n]) => ({ file, artist: `Nobody ${n}`, title: `Nothing ${n}` })));
  assert.deepEqual(m.tracks.map((t) => t.topics[0]), ['90s Music', '2010s Music', '80s Music', '2000s Music', undefined, undefined]);
});
test('without any music the music categories still work, silently', () => {
  const q = new Questions({ packDir: path.join(root, 'packs'), dataDir: tmp(), charts: new Charts('/x'), music: new Music('/x', new Charts('/x'), book), book });
  for (const t of Object.keys(book.topics())) { const x = q.draw({ audio: true, topic: t }); check(x); assert.equal(x.category, t); assert.ok(!x.audio); }
  const offered = new Set(Array.from({ length: 60 }, () => q.topics()).flat()); assert.ok(offered.has('80s Music')); assert.ok(!offered.has('Name That Tune'));
});
let ff = true; try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch { ff = false; }
test('a real folder: tags, no tags, karaoke, jingles and rubbish', { skip: !ff }, async () => {
  const d = tmp(), mk = (f, secs, tags = {}) => { const o = path.join(d, f); fs.mkdirSync(path.dirname(o), { recursive: true }); execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `sine=440:d=${secs}`, '-b:a', '32k', ...Object.entries(tags).flatMap(([k, v]) => ['-metadata', `${k}=${v}`]), o]); };
  mk('a/track01.mp3', 90, { artist: 'Queen', title: 'Killer Queen (2011 Remaster)' }); mk('b/02 - Blur - Parklife.mp3', 90); mk('b/x.flac', 90, { artist: 'Ash', title: 'Oh Yeah' });
  mk('c/Karaoke/Oasis - Wonderwall (Karaoke Version).mp3', 90); mk('c/Oasis - Jingle.mp3', 5); mk('c/Track 3.mp3', 90, { artist: 'Unknown Artist', title: 'Track 3' }); mk('d/Pulp - Common People.m4a', 90); mk('d/copy/Pulp - Common People.mp3', 90);
  fs.writeFileSync(path.join(d, 'a/broken - file.mp3'), 'not music'); fs.writeFileSync(path.join(d, 'a/song.mp3:Zone.Identifier'), 'x'); fs.symlinkSync(d, path.join(d, 'loop'));
  const cache = path.join(d, 'music.json'), m = new Music(cache, new Charts('/x'), book); await m.rescan(d);
  assert.equal(m.scan.error, null);
  assert.deepEqual(m.tracks.filter((t) => t.known).map((t) => t.name.title).sort(), ['Common People', 'Killer Queen', 'Oh Yeah', 'Parklife']);
  assert.ok(!m.tracks.some((t) => /broken/.test(t.file)));
  const again = new Music(cache, new Charts('/x'), book); assert.equal(again.tracks.length, m.tracks.length); assert.equal(again.root, d);
  await m.rescan(path.join(d, 'nowhere')); assert.match(m.scan.error, /not found/); assert.equal(m.tracks.length, again.tracks.length);
});

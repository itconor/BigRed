import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Plex } from '../lib/plex.js';
import { Music } from '../lib/music.js';
import { ClipMaker } from '../lib/clipmaker.js';
import { Charts } from '../lib/charts.js';
import { Songbook } from '../lib/songbook.js';

const until = async (f) => { for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 10)); assert.ok(f()); };
const part = (n, name, size = 5) => [{ Part: [{ key: `/library/parts/${n}/1/${name}`, file: `/m/${name}`, size }] }];
// A small stand-in for plex.tv and a server on the home network.
async function fake(o = {}) {
  const seen = []; let ok = false, port;
  const all = {
    '1:10': [{ title: 'Killer Queen (Remastered)', grandparentTitle: 'Queen', duration: 180000, Media: part(1, 'a.mp3') }, { title: 'Parklife', grandparentTitle: 'Various Artists', originalTitle: 'Blur', duration: 180000, Media: part(2, 'b.flac') },
      { title: 'Oh Yeah', grandparentTitle: 'Karaoke Stars', parentTitle: 'Karaoke Hits', duration: 180000, Media: part(3, 'c.mp3') }, { title: 'Old', grandparentTitle: 'Someone', duration: 180000, Media: part(4, 'd.wma') },
      { title: 'let_it_be', grandparentTitle: 'Various Artists', duration: 180000, Media: part(5, 'let_it_be.mp3') }],
    '2:1': [{ title: 'Grease', year: 1978, Media: part(20, 'small.mkv', 1).concat(part(21, 'big.mkv', 9)) }, { title: 'Some Home Video', year: 2001, Media: part(22, 'h.mkv') }],
    '3:2': [{ title: 'Friends', year: 1994, ratingKey: '77' }, { title: 'Nobody Knows This', year: 2001, ratingKey: '78' }],
  };
  const srv = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x'), p = u.pathname; seen.push({ p, m: q.method, token: q.headers['x-plex-token'] });
    const say = (b, c = 200) => { r.writeHead(c, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(b)); };
    if (p === '/tv/pins') return say({ id: 5, code: 'AB12', expiresIn: 900 }, 201);
    if (p === '/tv/pins/5') return say({ authToken: ok ? 'user-secret' : null });
    if (p === '/tv/users/signout') return say(null, 200);
    if (p === '/tv/resources') return say([{ name: 'Home', provides: 'server', clientIdentifier: 'me', accessToken: 'server-secret', connections: [{ uri: `http://127.0.0.1:${port}`, local: true, address: '127.0.0.1', port }] },
      { name: 'Friend', provides: 'server', clientIdentifier: 'other', accessToken: 'friend-secret', connections: [{ uri: `http://127.0.0.1:${port}`, local: true, address: '127.0.0.1', port }] }, { name: 'TV', provides: 'player' }]);
    if (p === '/identity') return o.down ? say({}, 500) : say({ MediaContainer: { machineIdentifier: 'me' } });
    if (q.headers['x-plex-token'] !== 'server-secret') return say({}, 401);
    if (p === '/library/sections') return say({ MediaContainer: { Directory: [{ key: '1', type: 'artist', title: 'Music', Location: [{ path: '/m' }] }, { key: '2', type: 'movie', title: 'Films' }, { key: '3', type: 'show', title: 'TV' }, { key: '4', type: 'photo', title: 'Pics' }, ...(o.more ?? [])] } });
    const m = /^\/library\/sections\/(\d)\/all$/.exec(p);
    if (m) { const l = all[`${m[1]}:${u.searchParams.get('type')}`], s = +q.headers['x-plex-container-start']; return say({ MediaContainer: { totalSize: l.length, Metadata: l.slice(s, s + 2) } }); }
    if (p === '/library/metadata/77/allLeaves') return say({ MediaContainer: { Metadata: [{ parentIndex: 0, Media: part(30, 'special.mkv') }, { parentIndex: 1, Media: part(31, 'e1.mkv') }] } });
    if (p === '/library/parts/1/1/a.mp3') { r.writeHead(206, { 'Content-Range': 'bytes 2-4/10', 'Content-Length': 3 }); assert.equal(q.headers.range, 'bytes=2-4'); return r.end('cde'); }
    if (p === '/library/parts/9/1/x.mp3') { r.writeHead(302, { Location: 'http://127.0.0.1:1/steal' }); return r.end(); }
    say({}, 404);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); port = srv.address().port; srv.unref();
  return { o, seen, approve: () => { ok = true; }, tv: `http://127.0.0.1:${port}/tv`, close: () => { srv.closeAllConnections(); srv.close(); } };
}
async function signedIn() {
  const f = await fake(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plex-')), plex = new Plex({ file: path.join(dir, 'plex.json'), tv: f.tv, every: 10 });
  await plex.begin(); assert.equal(plex.state().code, 'AB12'); assert.equal(plex.state().signedIn, false);
  f.approve(); await until(() => plex.on);
  return { f, dir, plex };
}

test('signing in with a code finds the home server, and nobody else sees the sign-in', async () => {
  const { f, plex, dir } = await signedIn();
  try {
    const s = plex.state();
    assert.equal(s.server.name, 'Home'); assert.equal(s.code, ''); assert.equal(s.away, false);
    assert.deepEqual(s.servers.map((x) => x.name), ['Home']); assert.deepEqual(s.libs.map((l) => l.kind), ['music', 'film', 'tv']);
    assert.doesNotMatch(JSON.stringify(s), /secret|127\.0/);
    assert.ok(!f.seen.some((x) => x.token === 'friend-secret')); assert.ok(f.seen.filter((x) => x.p === '/identity').every((x) => !x.token));
    if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(dir, 'plex.json')).mode & 0o077, 0);
    const again = new Plex({ file: path.join(dir, 'plex.json'), tv: f.tv }); assert.equal(again.on, true); assert.equal(again.away, true); await again.check(); assert.equal(again.away, false);
    plex.tick('2', false); f.o.more = [{ key: '9', type: 'artist', title: 'New music' }]; await plex.readLibs(); assert.deepEqual(plex.state().libs.map((l) => [l.key, l.on]), [['1', true], ['2', false], ['3', true], ['9', true]]);
    await plex.signOut(); assert.equal(plex.on, false); assert.ok(f.seen.some((x) => x.m === 'DELETE' && x.token === 'user-secret')); assert.doesNotMatch(fs.readFileSync(path.join(dir, 'plex.json'), 'utf8'), /secret/);
  } finally { f.close(); }
});
test('songs come from Plex, page by page, and drop out while it is away', async () => {
  const { f, plex, dir } = await signedIn();
  try {
    const book = new Songbook(new URL('../library/songs.txt', import.meta.url).pathname), m = new Music(path.join(dir, 'music.json'), new Charts('/x'), book);
    await m.rescanPlex(plex); assert.equal(m.scan.error, null);
    assert.deepEqual(m.tracks.map((t) => [t.name.artist, t.name.title]), [['Queen', 'Killer Queen'], ['Blur', 'Parklife']]); assert.equal(m.scan.skipped, 3);
    m.setAway(true); assert.equal(m.tracks.length, 0); m.setAway(false); assert.equal(m.tracks.length, 2);
    assert.equal(new Music(path.join(dir, 'music.json'), new Charts('/x'), book).tracks.length, 2);
    plex.tick('1', false); await m.rescanPlex(plex); assert.equal(m.tracks.length, 0);
  } finally { f.close(); }
});
test('films and shows match our lists, and only known shows are asked about', async () => {
  const { f, plex, dir } = await signedIn();
  try {
    const films = { grownUp: true, titles: { film: [{ folder: 'Grease (1978)', title: 'Grease', year: 1978 }], tv: [{ folder: 'Friends (1994)', title: 'Friends' }] } };
    const mk = new ClipMaker({ dataDir: dir, films, plex, port: 1234 }); await mk.rescan({ film: '', tv: '' });
    assert.equal(mk.scan.error, null); assert.deepEqual(mk.found.got.map((e) => e.files), [['plex:/library/parts/21/1/big.mkv'], ['plex:/library/parts/31/1/e1.mkv']]);
    assert.equal(mk.found.other, 2); assert.ok(!f.seen.some((x) => x.p.includes('/78/')));
    const a = plex.address(mk.found.got[0].files[0], 1234); assert.match(a, /^http:\/\/127\.0\.0\.1:1234\/plex\//); assert.doesNotMatch(a, /server-secret/); assert.equal(plex.local(new URL(a).pathname), mk.found.got[0].files[0]); assert.equal(plex.local('/plex/wrong/library/parts/1/1/a.mp3'), null);
    mk.dropPlex(); assert.equal(mk.found.got.length, 0);
  } finally { f.close(); }
});
test('files are handed on in pieces, and only real files', async () => {
  const { f, plex } = await signedIn(), want = {};
  const us = http.createServer((q, r) => plex.serve(q, r, want.file, 'audio/mpeg')); await new Promise((r) => us.listen(0, '127.0.0.1', r)); us.unref();
  const get = (h = {}) => fetch(`http://127.0.0.1:${us.address().port}/`, { headers: h });
  try {
    want.file = 'plex:/library/parts/1/1/a.mp3'; const r = await get({ Range: 'bytes=2-4' }); assert.equal(r.status, 206); assert.equal(await r.text(), 'cde'); assert.equal(r.headers.get('content-range'), 'bytes 2-4/10');
    for (const [file, code] of [['plex:/myplex/account', 404], ['plex:/library/parts/1/../../x', 404], ['plex:/library/parts/9/1/x.mp3', 502], ['plex:/library/parts/8/1/none.mp3', 404]]) { want.file = file; assert.equal((await get()).status, code, file); }
    f.o.down = true; await plex.check(); assert.equal(plex.away, true);
  } finally { f.close(); us.closeAllConnections(); us.close(); }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
import { Bucket, visitor, rude } from '../online/limits.js';
import { keyOf } from '../lib/voice.js';

const root = path.join(import.meta.dirname, '..');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, ms = 5000) { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) throw new Error(`gave up waiting for ${f}`); await wait(20); } }
let port = 18400 + (process.pid % 900);
async function server(t, env = {}) {
  const p = ++port, base = `http://localhost:${p}`, log = [];
  const c = spawn(process.execPath, ['online/server.js'], { cwd: root, env: { PATH: process.env.PATH, PORT: p, ...env } });
  for (const s of [c.stdout, c.stderr]) s.on('data', (d) => log.push(String(d)));
  t.after(() => c.kill('SIGKILL'));
  await until(() => log.join('').includes('online at'));
  const from = (ip) => ({ 'cf-connecting-ip': ip });
  const open = (ip = '1.1.1.1', h = { 'x-bigred': '1' }) => fetch(`${base}/new`, { method: 'POST', headers: { ...from(ip), ...h } });
  const get = (u, ip = '1.1.1.1', h = {}) => fetch(base + u, { redirect: 'manual', headers: { ...from(ip), ...h } });
  const link = (room, hello, ip = '1.1.1.1', origin = base) => {
    const ws = new WebSocket(`ws://localhost:${p}/live?room=${room}`, { headers: { ...from(ip), origin } }), me = { ws, s: null, say: [], gone: null, code: null, refused: null };
    ws.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'state') me.s = m; else if (m.t === 'gone') me.gone = m.why; else if (m.t === 'say') me.say.push(...m.src); });
    ws.on('open', () => hello && ws.send(JSON.stringify(hello))); ws.on('close', (x) => { me.code = x; }); ws.on('error', () => {}); ws.on('unexpected-response', (_, r) => { me.refused = r.statusCode; ws.terminate(); });
    me.send = (m) => ws.send(typeof m === 'string' ? m : JSON.stringify(m)); t.after(() => ws.terminate()); return me;
  };
  const health = async () => (await fetch(`${base}/health`)).json();
  return { base, open, get, link, log, health, tv: (r, ip) => link(r.code, { t: 'hello', role: 'tv', host: r.key }, ip), phone: (code, n, ip) => link(code, { t: 'hello', role: 'play', key: `player-key-${code}-${n}-0000` }, ip) };
}
const room = async (s, ip) => (await s.open(ip)).json();

test('visitors are told apart, and a house with IPv6 counts once', () => {
  assert.equal(visitor('::ffff:10.1.2.3'), '10.1.2.3'); assert.equal(visitor('2a00:23c7:1:2:aaaa::1'), visitor('2a00:23c7:0001:0002:bbbb:cc::9'));
  assert.notEqual(visitor('2a00:23c7:1:2::1'), visitor('2a00:23c7:1:3::1')); assert.equal(visitor('<script>'), 'unknown'); assert.equal(visitor(undefined), 'unknown');
});
test('allowances run out, come back, and are forgotten', () => {
  let t = 0; const b = new Bucket(2, 1, () => t);
  assert.deepEqual([b.take('a'), b.take('a'), b.take('a'), b.take('b')], [true, true, false, true]); assert.ok(b.empty('a'));
  t = 1000; assert.ok(b.take('a')); t = 9000; b.sweep(); assert.equal(b.all.size, 0);
});
test('rude names are caught, ordinary ones are not', () => {
  for (const n of ['fuck', 'F U C K', 'sh1thead', 'Fuuuck', 'c0ck', 'b!tch', 'wänker', 'fucktorpedo']) assert.ok(rude(n), n);
  for (const n of ['Sam', 'Priya', 'Oliver', 'Megan', 'Siobhán', 'Scunthorpe', 'Hancock', 'Dickson', 'Cassie', 'Torpedo', 'Essex', 'Aoife', 'Nana', 'Mum', 'Grandpa']) assert.ok(!rude(n), n);
});
test('two games at once never see each other', async (t) => {
  const s = await server(t), a = await room(s), b = await room(s, '2.2.2.2');
  assert.match(a.code, /^[B-Z]{4}$/); assert.notEqual(a.code, b.code);
  const ta = s.tv(a), tb = s.tv(b, '2.2.2.2'), pa = s.phone(a.code, 1), pb = s.phone(b.code, 1, '3.3.3.3');
  await until(() => pa.s && pb.s && ta.s && tb.s);
  assert.ok(ta.s.qr.includes('<svg')); assert.equal(ta.s.code, a.code);
  pa.send({ t: 'join', name: 'Alice' }); pb.send({ t: 'join', name: 'Bob' });
  await until(() => ta.s.players.length && tb.s.players.length);
  assert.deepEqual([ta, tb].map((x) => x.s.players.map((p) => p.name)), [['Alice'], ['Bob']]);
  pa.send({ t: 'control', do: 'start' });
  await until(() => ta.s.phase !== 'lobby', 15000);
  await wait(300); assert.equal(tb.s.phase, 'lobby'); assert.ok(ta.say.length); assert.deepEqual(tb.say, [`/voice/${keyOf('Welcome, Bob!')}.mp3`]);
  const clip = await s.get(ta.say[0], '1.1.1.1', { range: 'bytes=0-1' }); assert.equal(clip.status, 206); assert.match(clip.headers.get('cache-control'), /immutable/);
  // The answer is never sent before it's shown.
  assert.ok(!JSON.stringify(pa.s).includes('"correct":0') || pa.s.question?.correct !== null);
});
test('only the screen that started the game has its buttons', async (t) => {
  const s = await server(t), a = await room(s), tv = s.tv(a), other = s.link(a.code, { t: 'hello', role: 'tv', host: 'nope' }), p = s.phone(a.code, 1), q = s.phone(a.code, 2);
  await until(() => p.s && q.s && other.s); p.send({ t: 'join', name: 'A' }); await until(() => tv.s.players.length === 1); q.send({ t: 'join', name: 'B' }); await until(() => tv.s.players.length === 2);
  other.send({ t: 'control', do: 'start' }); q.send({ t: 'control', do: 'start' }); q.send({ t: 'control', do: 'remove', id: p.s.me }); await wait(300);
  assert.equal(tv.s.phase, 'lobby'); assert.equal(tv.s.time ?? null, null); assert.equal(tv.s.players.length, 2);
  // The captain can take somebody out, and they can't walk back in.
  p.send({ t: 'control', do: 'remove', id: q.s.me }); await until(() => q.gone === 'removed'); assert.equal(tv.s.players.length, 1);
  const again = s.phone(a.code, 2); await until(() => again.gone === 'removed');
  tv.send({ t: 'control', do: 'start' }); await until(() => tv.s.phase !== 'lobby' || tv.s.time);
});
test('junk and hostile messages do no harm', async (t) => {
  const s = await server(t), a = await room(s), b = await room(s, '2.2.2.2'), tv = s.tv(a), safe = s.tv(b, '2.2.2.2'), p = s.phone(a.code, 1);
  await until(() => p.s && tv.s && safe.s);
  for (const name of ['<img src=x onerror=alert(1)>', '__proto__', 'constructor', {}, null, 7, ['x'], 'x'.repeat(900), '\u0000\u202e', 'fuck']) {
    p.send({ t: 'join', name }); await until(() => tv.s.players.length === 1); assert.ok(tv.s.players[0].name.length > 0 && tv.s.players[0].name.length <= 14); assert.ok(!rude(tv.s.players[0].name)); p.send({ t: 'leave' }); await until(() => !tv.s.players.length);
  }
  p.send({ t: 'join', name: 'constructor' }); await until(() => tv.s.players.length === 1); await wait(3000);
  const odd = [null, 0, -1, 99, 1.5, 'red', '__proto__', {}, [], [0], true, 'constructor', 1e400];
  for (const v of odd) for (const m of [{ t: 'press', b: v, qn: v }, { t: 'control', do: v, value: v, id: v }, { t: 'control', do: 'length', value: v }, { t: 'control', do: 'picker', value: v }, { t: 'control', do: 'rename', id: v, name: v }, { t: 'control', do: 'kid', id: v, on: v }, { t: 'control', do: 'remove', id: v }, { t: v }]) { p.send(m); tv.send({ ...m, t: m.t === 'press' ? 'usb' : m.t, slot: v }); await wait(70); if (m.do === 'end') break; }
  p.send('{'); p.send('[]'); p.send('null'); p.send('"x"'); await wait(100);
  assert.equal(p.ws.readyState, 1); assert.ok((await s.health()).rooms === 2); assert.equal(s.log.join('').includes('fault'), false, s.log.join(''));
  p.send('x'.repeat(5000)); await until(() => p.code !== null);     // far too big: cut off
  assert.equal(safe.ws.readyState, 1); assert.equal(safe.s.phase, 'lobby');
});
test('a machine hammering the button is cut off, a person is not', async (t) => {
  const s = await server(t), a = await room(s), tv = s.tv(a), p = s.phone(a.code, 1), bot = s.phone(a.code, 2);
  await until(() => p.s && bot.s && tv.s); p.send({ t: 'join', name: 'A' });
  for (let i = 0; i < 30; i++) { p.send({ t: 'press', b: 0 }); await wait(80); } assert.equal(p.ws.readyState, 1);
  for (let i = 0; i < 300; i++) bot.send({ t: 'press', b: 0 }); await until(() => bot.code !== null); assert.equal(p.ws.readyState, 1);
});
test('limits: rooms each, rooms in all, wrong codes, other websites', async (t) => {
  const s = await server(t, { MAX_ROOMS: 4 });
  assert.equal((await s.open('9.9.9.9', {})).status, 403);
  assert.deepEqual([await s.open(), await s.open(), await s.open(), await s.open()].map((r) => r.status), [200, 200, 200, 429]);
  const last = await room(s, '2.2.2.2'); const no = await s.open('3.3.3.3'); assert.equal(no.status, 503); assert.match((await no.json()).error, /Every game is taken/);
  let codes = []; for (let i = 0; i < 16; i++) codes.push((await s.get('/BBBB', '6.6.6.6')).status);
  assert.equal(codes[0], 302); assert.equal(codes.at(-1), 429); assert.equal((await s.get(`/${last.code}`, '6.6.6.6')).status, 429); assert.equal((await s.get(`/${last.code}`, '7.7.7.7')).status, 200);
  assert.equal((await s.get(`/${last.code.toLowerCase()}`, '7.7.7.7')).headers.get('location'), `/${last.code}`);
  const evil = s.link(last.code, null, '5.5.5.5', 'https://evil.example'); await until(() => evil.refused === 403);
  let r; for (let i = 0; i < 420; i++) r = await s.get('/robots.txt', '8.8.8.8'); assert.equal(r.status, 429); assert.equal((await s.get('/', '7.7.7.7')).status, 200);
});
test('nothing private is served', async (t) => {
  const s = await server(t);
  for (const u of ['/setup', '/family', '/welcome', '/api/setup', '/media/x', '/voice/../package.json', '/voice/..%2fpackage.json', '/..%2f..%2fetc/passwd', '/package.json', '/.env', '/online/server.js', '/plex/x', '/data/config.json']) assert.ok([404, 302].includes((await s.get(u)).status), u);
  assert.equal((await s.get('/health')).status, 404); assert.equal((await s.open('1.2.3.4')).headers.get('x-frame-options'), 'DENY');
  assert.equal((await fetch(`${s.base}/`, { method: 'PUT' })).status, 405);
});
test('plain http is sent to the secure address', async (t) => {
  const s = await server(t, { SITE: 'https://quiz.example' }), h = { 'x-forwarded-proto': 'http' };
  const r = await s.get('/BCDF', '1.1.1.1', h); assert.equal(r.status, 301); assert.equal(r.headers.get('location'), 'https://quiz.example/BCDF');
  assert.equal((await s.get('//evil.example', '1.1.1.1', h)).headers.get('location')?.startsWith('https://quiz.example/'), true);
  assert.equal((await s.get('/', '1.1.1.1', { 'x-forwarded-proto': 'https' })).status, 200);
});

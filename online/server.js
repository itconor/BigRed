// Big Red online: many games at once, each with its own code. Written questions only.
// Made to sit behind a Cloudflare Tunnel; it should never be reachable any other way.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';
import { Room } from './room.js';
import { Stock } from './stock.js';
import { Bucket, visitor } from './limits.js';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, '..');
const num = (k, d) => (Number.isFinite(+process.env[k]) && +process.env[k] > 0 ? +process.env[k] : d);
const PORT = num('PORT', 8420), MAX_ROOMS = num('MAX_ROOMS', 10), MAX_MB = num('MAX_MB', 700);
const SITE = (process.env.SITE || `http://localhost:${PORT}`).replace(/\/$/, ''), SITE_HOST = new URL(SITE).host;
const stock = new Stock(ROOT), rooms = new Map();

// ---- how much one visitor may do. A house shares one address, so there's room for a full party. ----
const LOAD = +process.env.LOAD_TEST === 1 ? 1e6 : 1;     // only ever set while load testing
const asks = new Bucket(400 * LOAD, 10 * LOAD), makes = new Bucket(5 * LOAD, (5 * LOAD) / 600), links = new Bucket(60 * LOAD, 1 * LOAD), guesses = new Bucket(12 * LOAD, (12 * LOAD) / 60);
const everyone = new Bucket(MAX_ROOMS * 2, Math.max(0.5, MAX_ROOMS / 60));      // new rooms, from everybody together
const PER_VISITOR = { sockets: 40 * LOAD, rooms: 3 * LOAD };
const holding = new Map();       // visitor -> open connections
setInterval(() => { for (const b of [asks, makes, links, guesses, everyone]) b.sweep(); }, 60_000).unref();
const who = (req) => visitor(req.headers['cf-connecting-ip'] ?? req.socket.remoteAddress);

// ---- pages. Shared with the home game, with a few words changed for playing online. ----
const pub = (f) => path.join(ROOT, 'public', f), mod = (f) => path.join(ROOT, 'node_modules', f), read = (f) => fs.readFileSync(f);
function change(file, pairs) {
  let s = fs.readFileSync(file, 'utf8');
  for (const [a, b] of pairs) { if (s.split(a).length !== 2) throw new Error(`${path.basename(file)} has changed; can't find: ${a}`); s = s.replace(a, () => b); }
  return Buffer.from(s);
}
const files = new Map(), put = (url, type, body, cache) => files.set(url, { type, body, cache, tag: `"${crypto.createHash('sha256').update(body).digest('hex').slice(0, 16)}"` });
const HTML = 'text/html; charset=utf-8', JS = 'text/javascript; charset=utf-8', CSS = 'text/css; charset=utf-8', SHORT = 'public, max-age=120', LONG = 'public, max-age=604800';
put('/shared.js', JS, change(pub('shared.js'), [
  ["://${location.host}/live`", "://${location.host}/live?room=${ROOM}`"],
  ['ws.send(JSON.stringify(hello));', 'ws.send(JSON.stringify({ ...hello, host: hostKey() }));'],
  ["if (m.t === 'build') {", "if (m.t === 'gone') { location.replace(`/?${m.why === 'removed' ? 'removed' : 'over'}`); return; }\n      if (m.t === 'build') {"],
  ['// A socket that keeps coming back.', "// The room is the last part of the address.\nconst ROOM = location.pathname.split('/').pop().toUpperCase();\nconst hostKey = () => { try { const [c, k] = (localStorage.getItem('bigred-host') ?? '').split(':'); return c === ROOM ? k : null; } catch { return null; } };\n// A socket that keeps coming back."],
]), SHORT);
put('/play.js', JS, change(pub('play.js'), [["(c && (p.kind === 'usb' || !p.connected))", 'c']]), SHORT);
put('/tv.js', JS, change(pub('tv.js'), [
  ['<li><kbd>Phones:</kbd> scan the code to join</li>', '<li><kbd>Phones:</kbd> scan the square, or type the four letters</li>'],
  ['<li><kbd>Buzzers:</kbd> hit the red button to join, blue and orange change character, green and yellow change your noise</li>', '<li><kbd>Friends elsewhere?</kbd> Same four letters. They can show the game on their screen too</li>'],
  ["<p>${esc(s.url.replace(/^http:\\/\\//, '').replace(/\\/$/, ''))}</p>", '<p>${esc(s.url)}</p><strong>${esc(s.code)}</strong>'],
]), SHORT);
for (const f of ['sound.js', 'awake.js', 'stage.js', 'cast.js']) put(`/${f}`, JS, read(pub(f)), SHORT);
for (const f of ['base.css', 'play.css', 'tv.css', 'show.css']) put(`/${f}`, CSS, f === 'show.css' ? Buffer.concat([read(pub(f)), Buffer.from('.ticket strong{display:block;font:400 calc(6*var(--u))/1 Display,sans-serif;letter-spacing:.08em;text-indent:.08em;color:#a90f22;margin-top:calc(.5*var(--u))}\n')]) : read(pub(f)), SHORT);
put('/home.js', JS, read(path.join(HERE, 'pages/home.js')), SHORT); put('/home.css', CSS, read(path.join(HERE, 'pages/home.css')), SHORT);
for (const f of ['three.module.js', 'three.core.js']) put(f === 'three.core.js' ? '/three.core.js' : '/three.js', JS, read(mod(`three/build/${f}`)), LONG);
for (const f of fs.readdirSync(pub('faces')).filter((x) => x.endsWith('.webp'))) put(`/faces/${f}`, 'image/webp', read(pub(`faces/${f}`)), LONG);
for (const [u, f] of [['display', 'lilita-one/files/lilita-one-latin-400-normal'], ['text-600', 'figtree/files/figtree-latin-600-normal'], ['text-800', 'figtree/files/figtree-latin-800-normal']]) put(`/font/${u}.woff2`, 'font/woff2', read(mod(`@fontsource/${f}.woff2`)), LONG);
put('/robots.txt', 'text/plain', Buffer.from('User-agent: *\nDisallow: /\n'), SHORT);
put('/', HTML, read(path.join(HERE, 'pages/home.html')), 'no-store');
const PLAY = read(pub('play.html')), TV = read(pub('tv.html'));
// Changes whenever the screens do, so pages left open know to refresh after an update.
const BUILD = crypto.createHash('sha256').update([...files.values()].map((f) => f.tag).join('')).digest('hex').slice(0, 10);

const HEAD = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' ${SITE.replace(/^http/, 'ws')}; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`,
};
function answer(req, res, code, type, body, cache = 'no-store', tag = null) {
  const h = { ...HEAD, 'Content-Type': type, 'Cache-Control': cache, ...(tag ? { ETag: tag } : {}) };
  if (tag && req.headers['if-none-match'] === tag) { res.writeHead(304, h); return res.end(); }
  res.writeHead(code, { ...h, 'Content-Length': Buffer.byteLength(body) }); res.end(req.method === 'HEAD' ? undefined : body);
}
const json = (req, res, code, body) => answer(req, res, code, 'application/json', JSON.stringify(body));

// ---- rooms ----
const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ', CODE = /^[BCDFGHJKLMNPQRSTVWXZ]{4}$/;       // no vowels, so no accidental words
function newCode() { for (;;) { const c = Array.from({ length: 4 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join(''); if (!rooms.has(c)) return c; } }
const FULL = { error: 'Every game is taken right now. Try again in a few minutes, or download Big Red and play at home.', full: true };
let refused = 0, made = 0;
async function open(req, res) {
  const v = who(req);
  // A form on somebody else's site can't send this header.
  if (req.headers['x-bigred'] !== '1') return json(req, res, 403, { error: 'Not allowed' });
  if ([...rooms.values()].filter((r) => r.owner === v).length >= PER_VISITOR.rooms || !makes.take(v)) { refused++; return json(req, res, 429, { error: 'You’ve started a lot of games. Wait a few minutes, then try again.' }); }
  if (rooms.size >= MAX_ROOMS || process.memoryUsage.rss() > MAX_MB * 1048576 || !everyone.take('all')) { refused++; return json(req, res, 503, FULL); }
  const code = newCode(), address = { text: SITE_HOST, qr: '' };
  const room = new Room({ code, stock, address, build: BUILD, onClose: (r) => { if (rooms.get(r.code) === r) rooms.delete(r.code); } });
  room.owner = v; rooms.set(code, room); made++;
  address.qr = await QRCode.toString(`${SITE}/${code}`, { type: 'svg', margin: 1, color: { dark: '#1a0b33', light: '#ffffff' } });
  json(req, res, 200, { code, key: room.key });
}
setInterval(() => { for (const r of rooms.values()) { const why = r.tired(); if (why) r.close(why); } }, 10_000).unref();

const server = http.createServer((req, res) => {
  res.on('error', () => {});
  let p; try { p = new URL(req.url, 'http://x').pathname; } catch { return answer(req, res, 400, 'text/plain', 'Bad request'); }
  if (p === '/health' && !req.headers['cf-connecting-ip']) return json(req, res, 200, { rooms: rooms.size, connections: wss.clients.size, mb: Math.round(process.memoryUsage.rss() / 1048576) });
  // The live connection needs the secure address, so plain http is sent there.
  if (SITE.startsWith('https:') && req.headers['x-forwarded-proto'] === 'http') { res.writeHead(301, { Location: SITE + (p.startsWith('//') ? '/' : p), 'Cache-Control': 'no-store' }); return res.end(); }
  const v = who(req);
  if (!asks.take(v)) { refused++; res.setHeader('Retry-After', '20'); return answer(req, res, 429, 'text/plain', 'Too many requests. Try again in a moment.'); }
  if (req.method === 'POST' && p === '/new') { req.resume(); return open(req, res).catch((e) => { console.error(e); if (!res.headersSent) json(req, res, 500, { error: 'Something went wrong' }); }); }
  if (req.method !== 'GET' && req.method !== 'HEAD') return answer(req, res, 405, 'text/plain', 'Not allowed');
  const f = files.get(p); if (f) return answer(req, res, 200, f.type, f.body, f.cache, f.tag);
  if (p.startsWith('/voice/')) {
    const n = p.slice(7); if (!stock.voices.has(n)) return answer(req, res, 404, 'text/plain', 'Not found');
    return fs.readFile(path.join(ROOT, 'voice', n), (e, b) => (e ? answer(req, res, 404, 'text/plain', 'Not found') : sound(req, res, b)));
  }
  const m = /^(\/tv)?\/([a-z]{4})$/i.exec(p);
  if (m) {
    const code = m[2].toUpperCase();
    if (guesses.empty(v)) { refused++; return answer(req, res, 429, 'text/plain', 'Too many wrong codes. Wait a minute, then try again.'); }
    if (!rooms.has(code)) { guesses.take(v); res.writeHead(302, { ...HEAD, Location: '/?wrong', 'Cache-Control': 'no-store' }); return res.end(); }
    if (m[2] !== code) { res.writeHead(302, { ...HEAD, Location: `${m[1] ?? ''}/${code}`, 'Cache-Control': 'no-store' }); return res.end(); }
    return answer(req, res, 200, HTML, m[1] ? TV : PLAY);
  }
  answer(req, res, 404, 'text/plain', 'Not found');
});
// Safari won't play sound it can't ask for in pieces.
function sound(req, res, b) {
  const h = { ...HEAD, 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=31536000, immutable', 'Accept-Ranges': 'bytes' }, m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
  let part = b, code = 200;
  if (m) { const a = +m[1], z = Math.min(b.length - 1, m[2] ? +m[2] : b.length - 1); if (a > z) { res.writeHead(416, { ...HEAD, 'Content-Range': `bytes */${b.length}` }); return res.end(); } part = b.subarray(a, z + 1); code = 206; h['Content-Range'] = `bytes ${a}-${z}/${b.length}`; }
  res.writeHead(code, { ...h, 'Content-Length': part.length }); res.end(req.method === 'HEAD' ? undefined : part);
}

// ---- live connections ----
const wss = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: false });
const refuse = (sock, code, text) => { refused++; sock.end(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`); };
server.on('upgrade', (req, sock, head) => {
  sock.on('error', () => {});
  let u; try { u = new URL(req.url, 'http://x'); } catch { return refuse(sock, 400, 'Bad Request'); }
  const v = who(req), n = holding.get(v) ?? 0;
  if (u.pathname !== '/live') return refuse(sock, 404, 'Not Found');
  if (req.headers.origin !== SITE) return refuse(sock, 403, 'Forbidden');
  if (!links.take(v) || n >= PER_VISITOR.sockets || wss.clients.size >= MAX_ROOMS * 14 + 20) return refuse(sock, 429, 'Too Many Requests');
  const code = (u.searchParams.get('room') ?? '').toUpperCase(), room = CODE.test(code) ? rooms.get(code) : null;
  if (!room && (guesses.empty(v) || !guesses.take(v))) return refuse(sock, 429, 'Too Many Requests');
  wss.handleUpgrade(req, sock, head, (ws) => {
    holding.set(v, (holding.get(v) ?? 0) + 1);
    ws.on('close', () => { const k = (holding.get(v) ?? 1) - 1; if (k > 0) holding.set(v, k); else holding.delete(v); });
    ws.on('error', () => {}); ws.alive = true; ws.on('pong', () => { ws.alive = true; });
    if (!room) { ws.send(JSON.stringify({ t: 'gone', why: 'over' })); setTimeout(() => ws.terminate(), 500).unref(); return; }
    room.add(ws);
    // Hammering a buzzer is about ten a second. Well past that is a machine.
    const pace = { left: 40, at: Date.now() };
    ws.on('message', (raw) => {
      const t = Date.now(); pace.left = Math.min(40, pace.left + ((t - pace.at) / 1000) * 15) - 1; pace.at = t;
      if (pace.left < -60) return ws.terminate(); if (pace.left < 0) return;
      let m; try { m = JSON.parse(raw); } catch { return; }
      if (m && typeof m === 'object') room.message(ws, m);
    });
    setTimeout(() => { if (!ws.role) ws.terminate(); }, 8000).unref();
  });
});
setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, 20_000).unref();
wss.on('error', () => {});

server.headersTimeout = 10_000; server.requestTimeout = 15_000; server.keepAliveTimeout = 65_000; server.maxHeadersCount = 60;
server.on('error', (e) => { console.error(e.message); process.exit(1); });
server.on('clientError', (e, s) => { if (s.writable) s.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n'); });
// Totals only. No names, addresses or codes are ever written down.
let before = '';
setInterval(() => { const t = `rooms ${rooms.size}/${MAX_ROOMS}, connections ${wss.clients.size}, started ${made}, refused ${refused}, memory ${Math.round(process.memoryUsage.rss() / 1048576)} MB`; if (t !== before) console.log(before = t); }, 300_000).unref();
server.listen(PORT, () => console.log(`Big Red online at ${SITE}, ${stock.base.pack.length} questions, ${stock.voices.size} recordings, up to ${MAX_ROOMS} games`));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { for (const r of [...rooms.values()]) r.close(); setTimeout(() => process.exit(0), 400); });

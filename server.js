import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import dgram from 'node:dgram';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';
import { Game, CHARACTERS, PICKERS } from './lib/game.js';
import { Charts } from './lib/charts.js';
import { Music } from './lib/music.js';
import { Songbook } from './lib/songbook.js';
import { Questions } from './lib/questions.js';
import { Buzzers } from './lib/buzzers.js';
import { Voice, LOCAL_VOICES } from './lib/voice.js';
import { Host } from './lib/host.js';
import { Films } from './lib/films.js';
import { ClipMaker } from './lib/clipmaker.js';
import { Plex, isPlex } from './lib/plex.js';
import { cleanName } from './lib/game.js';
import { Family } from './lib/family.js';
import { Scores } from './lib/scores.js';
import { check } from './lib/updates.js';
import { readJson, writeJson } from './lib/util.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA = process.env.BIGRED_DATA || path.join(ROOT, 'data');
const PORT = +(process.env.PORT || 8420);
fs.mkdirSync(DATA, { recursive: true });
const VERSION = readJson(path.join(ROOT, 'package.json'), {}).version ?? '';
// Half-finished uploads from last time.
for (const f of fs.readdirSync(DATA)) if (/^upload-[0-9a-f]+\.part$/.test(f)) fs.rmSync(path.join(DATA, f), { force: true });

const cfgFile = path.join(DATA, 'config.json');
const cfg = { pin: String(crypto.randomInt(1000, 10000)), url: '', mix: {}, grownUp: false, picker: 'last', updates: true, ...readJson(cfgFile, {}) };
cfg.mix = { general: true, charts: true, music: true, films: true, ...cfg.mix };
cfg.voice = { mode: 'both', localVoice: 'bm_fable', elevenVoice: '', elevenModel: 'eleven_multilingual_v2', names: [], ...cfg.voice };
const saveCfg = () => writeJson(cfgFile, cfg);
saveCfg();

const charts = new Charts(path.join(DATA, 'charts.json'));
const book = new Songbook(path.join(ROOT, 'library/songs.txt'));
const music = new Music(path.join(DATA, 'music.json'), charts, book);
const films = new Films(path.join(DATA, 'clips'), path.join(ROOT, 'library'));
films.grownUp = cfg.grownUp === true;
const plex = new Plex({ file: path.join(DATA, 'plex.json'), version: VERSION });
const maker = new ClipMaker({ dataDir: DATA, films, plex, port: PORT, playing: () => !['lobby', 'final'].includes(game.phase) && game.players.some((p) => p.connected) });
const family = new Family(DATA, maker), scores = new Scores(DATA);
const questions = new Questions({ packDir: path.join(ROOT, 'packs'), dataDir: DATA, charts, music, films, book, family });
Object.assign(questions.mix, cfg.mix);

// ---- media: the file is only ever known by a random name, so the address gives nothing away ----
let clip = null; // {token, file, at}, a sound, film or photo
let speech = new Map(); // address -> file, for the lines being spoken now
const voice = new Voice({ dataDir: DATA, cfg: cfg.voice, bundled: path.join(ROOT, 'voice') });
const host = new Host({ file: path.join(ROOT, 'host/lines.txt'), names: path.join(ROOT, 'host/names.txt'), voice, play: (clips) => {
  const list = clips.map((c) => { const u = `/voice/${crypto.randomBytes(9).toString('base64url')}`; return [u, c.file]; });
  speech = new Map([...[...speech].slice(-6), ...list]);
  toTv({ t: 'say', src: list.map(([u]) => u) });
} });
const toTv = (m) => { for (const ws of wss.clients) if (ws.role === 'tv' && ws.readyState === 1) ws.send(JSON.stringify(m)); };

// The next question is always picked early, so its speech is ready when it's needed.
const ahead = new Map();
const lane = (w) => `${!!w.audio}${!!w.short}${!!w.music}${w.easy ?? ''}|${w.topic ?? ''}`;
function lookAhead(want) {
  if (ahead.has(lane(want))) return;
  const q = questions.draw(want);
  if (q) { ahead.set(lane(want), q); voice.prepare(host.questionText(q), 0); }
}
function warmUp() { lookAhead({ audio: true }); lookAhead({ audio: false, short: true }); }
// One bad moment must never end the evening: note it, and carry on if the game still can.
const safely = (what, fn) => { try { return fn(); } catch (e) { console.error(`${what}:`, e.stack ?? e); } };
const game = new Game({
  clock: { now: () => Date.now(), clear: (h) => clearTimeout(h),
    // Without this step nothing would move the game on, so go back to the joining screen instead.
    set: (fn, ms) => setTimeout(() => { try { fn(); } catch (e) { console.error('Game:', e.stack ?? e); safely('Game', () => game.toLobby()); } }, ms) },
  draw: (want) => {
    const k = lane(want), q = ahead.get(k) ?? questions.draw(want);
    ahead.delete(k); setImmediate(lookAhead, { ...want });
    clip = q?.audio || q?.picture ? { token: crypto.randomBytes(9).toString('base64url'), ...(q.audio ?? q.picture) } : null;
    return q;
  },
  topics: (want) => { const t = questions.topics(want); for (const topic of t) setImmediate(lookAhead, { ...want, short: false, topic }); return t; },
  music: () => questions.mix.music && music.ready,
  host: (event, d) => host.say(event, d),
});
game.setPicker(cfg.picker);
let news = [];
game.on('finished', (r) => { news = scores.add(r); });
// In a container the films are always in the same two places.
for (const [k, d] of [['film', '/films'], ['tv', '/tv']]) if (!maker.found.at && process.env.BIGRED_DOCKER && fs.existsSync(d) && fs.readdirSync(d).length) maker.found.roots[k] = d;
if (!music.root && process.env.BIGRED_DOCKER && fs.existsSync('/music') && fs.readdirSync('/music').length) music.root = '/music';

// The guided setup shows once, on a machine nobody has set up or played on yet.
if (cfg.welcomed === undefined) { cfg.welcomed = !!(music.root || maker.found.at || cfg.voice.elevenVoice || questions.counts().used); saveCfg(); }

// ---- USB buzzers ----
let buzzers = null, usbNote = 'USB support is not installed';
try {
  const m = await import('node-hid');
  buzzers = new Buzzers(m.default ?? m);
  usbNote = null;
  buzzers.on('press', (slot, button) => usbPress(slot, button));
  buzzers.on('problem', (m2) => { usbNote = m2; console.log('USB buzzers:', m2); send(); });
  buzzers.on('connected', (on) => {
    usbNote = null;
    console.log(on ? 'USB buzzers connected' : 'USB buzzers unplugged');
    usbChanged();
  });
} catch (e) { console.log('USB buzzers unavailable:', e.message); }

function usbPress(slot, button) {
  const id = `usb${slot}`;
  const p = game.player(id);
  if (!p?.connected) { if (button === 'red') game.join({ id, kind: 'usb', slot }); return; }
  game.press(id, button);
}
// Buzzers can be here, or on the mini PC by the TV through its little helper (minipc/).
const usbOn = () => !!buzzers?.connected || [...wss.clients].some((w) => w.role === 'bridge' && w.usb && w.readyState === 1);
function usbChanged() {
  const on = usbOn();
  for (const p of game.players.filter((x) => x.kind === 'usb')) game.setConnected(p.id, on);
  send();
}
function lights() {
  const want = [0, 1, 2, 3].map((s) => {
    const p = game.player(`usb${s}`);
    if (!p || game.paused) return false;
    switch (game.phase) {
      case 'lobby': return p.ready;
      case 'answer': return !p.out && !game.answers.has(p.id);
      case 'buzz': return !game.tried.has(p.id);
      case 'pick': return game.chooser ? game.chooser === p.id : !game.answers.has(p.id);
      case 'bet': return !game.bets.has(p.id);
      case 'drain': return !p.out && !game.answers.has(p.id);
      case 'solo': case 'steal': case 'toss': return game.buzzer === p.id;
      case 'potato': case 'boom': return game.holder === p.id;
      default: return false;
    }
  });
  buzzers?.setLeds(want);
  for (const ws of wss.clients) if (ws.role === 'bridge' && ws.readyState === 1) ws.send(JSON.stringify({ t: 'leds', v: want }));
}

// ---- http ----
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.flac': 'audio/flac', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.wav': 'audio/wav', '.jpg': 'image/jpeg', '.mp4': 'video/mp4' };
const font = (pkg, f) => path.join(ROOT, 'node_modules', '@fontsource', pkg, 'files', f);
const pub = (f) => path.join(ROOT, 'public', f), three = (f) => path.join(ROOT, 'node_modules/three/build', f);
const PAGES = {
  '/': pub('play.html'), '/tv': pub('tv.html'), '/setup': pub('setup.html'), '/welcome': pub('welcome.html'), '/family': pub('family.html'), '/three.js': three('three.module.js'), '/three.core.js': three('three.core.js'),
  ...Object.fromEntries(fs.readdirSync(pub('')).filter((f) => /\.(js|css)$/.test(f)).map((f) => [`/${f}`, pub(f)])),
  ...Object.fromEntries((fs.existsSync(pub('faces')) ? fs.readdirSync(pub('faces')) : []).filter((f) => f.endsWith('.webp')).map((f) => [`/faces/${f}`, pub(`faces/${f}`)])),
};
const FONTS = {
  '/font/display.woff2': font('lilita-one', 'lilita-one-latin-400-normal.woff2'),
  '/font/text-600.woff2': font('figtree', 'figtree-latin-600-normal.woff2'),
  '/font/text-800.woff2': font('figtree', 'figtree-latin-800-normal.woff2'),
};

// The address this computer uses to reach the outside, which is the one phones can see. Nothing is sent.
let outside = '';
const findOutside = () => new Promise((done) => {
  const u = dgram.createSocket('udp4'), end = (a) => { outside = a; u.close(); done(); };
  u.on('error', () => end('')); u.connect(53, '192.0.2.1', () => end(u.address().address));
});
// Virtual machines and VPNs add addresses of their own that no phone can reach.
const VIRTUAL = /virtual|vmware|vbox|vethernet|hyper-v|wsl|docker|^br-|bridge|utun|tailscale|zerotier|wireguard|vpn|^tun|^tap/i;
function lanAddress() {
  const nets = Object.entries(os.networkInterfaces()), pickFrom = (list) => list.flatMap(([, a]) => a).filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'));
  const real = pickFrom(nets.filter(([name]) => !VIRTUAL.test(name))), all = real.length ? real : pickFrom(nets);
  if (all.some((a) => a.address === outside)) return outside;
  const rank = (a) => (a.address.startsWith('192.168.') ? 0 : a.address.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(a.address) ? 2 : 3);
  return all.sort((a, b) => rank(a) - rank(b))[0]?.address ?? 'localhost';
}
// In Docker the game can't see its own address, so it uses the one the TV reached it by.
let seenAt = '';
const playUrl = () => cfg.url || process.env.BIGRED_URL || seenAt || `http://${lanAddress()}:${PORT}/`;

const local = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
  && !req.headers['x-forwarded-for'] && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host ?? '');
let badPins = 0;
setInterval(() => { badPins = 0; }, 60_000).unref();
function mayEdit(req) {
  if (local(req)) return true;
  if (badPins >= 10) return false;
  if (req.headers['x-pin'] === cfg.pin) return true;
  if (req.headers['x-pin']) badPins++;
  return false;
}
const json = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };

function serveFile(req, res, file, cache = 'no-cache') {
  let st;
  try { st = fs.statSync(file); } catch { res.writeHead(404); res.end('Not found'); return; }
  const head = { 'Content-Type': TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  let start = 0, end = st.size - 1, code = 200;
  if (m && (m[1] || m[2])) {
    if (m[1]) { start = +m[1]; if (m[2]) end = Math.min(end, +m[2]); } else start = Math.max(0, st.size - +m[2]);
    if (start > end) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); res.end(); return; }
    code = 206; head['Content-Range'] = `bytes ${start}-${end}/${st.size}`;
  }
  head['Content-Length'] = st.size ? end - start + 1 : 0;
  res.writeHead(code, head);
  if (req.method === 'HEAD' || !st.size) return res.end();
  const s = fs.createReadStream(file, { start, end });
  s.on('error', () => res.destroy());
  res.on('close', () => s.destroy());
  s.pipe(res);
}

let update = null;   // the newer version, when there is one
const setupState = (req) => ({
  version: VERSION, update, updates: cfg.updates, family: family.list(), scores: scores.table(),
  // Only the game machine itself is shown the PIN, so it can hand it to a phone.
  ...(local(req) ? { pin: cfg.pin, familyAt: `${playUrl().replace(/\/$/, '')}/family#${cfg.pin}`, familyQr } : {}),
  plex: { ...plex.state(), looking: plexing }, root: music.root, scan: music.scan, counts: questions.counts(), errors: questions.errors, mix: questions.mix, picker: cfg.picker, grownUp: films.grownUp, films: films.counts(), finder: maker.state(),
  coverage: (({ have, of, other }) => ({ have, of, other }))(music.coverage()),
  usb: { connected: usbOn(), note: usbNote }, url: playUrl(), qr, players: game.players.filter((p) => p.connected).map((p) => p.name), playing: game.phase !== 'lobby', customUrl: cfg.url, trivia, voice: voiceState(),
});
// ---- Plex ----
let plexing = false;
const plexBusy = () => plexing || music.scan.running || maker.scan.running || maker.batch.running;
async function plexScan() {
  if (plexing) return;
  plexing = true; try { await lookInPlex(); } finally { plexing = false; }
}
async function lookInPlex() {
  while (music.scan.running || maker.scan.running || maker.batch.running) await new Promise((r) => setTimeout(r, 1000));
  if (!plex.on) return;
  await plex.readLibs().catch(() => {});   // if it can't be reached, the searches below say so
  if (plex.libs('music').length) await music.rescanPlex(plex); else if (music.plex.length) music.dropPlex();
  ahead.clear(); console.log(music.scan.error ? `Plex music: ${music.scan.error}` : `Plex music: ${music.plex.length} songs`);
  if (!plex.libs('film').length && !plex.libs('tv').length) maker.dropPlex();
  else { await maker.rescan(maker.found.roots); console.log(maker.scan.error ? `Films: ${maker.scan.error}` : `Films: found ${maker.found.got.length} of our titles`); }
}
const plexDown = (v) => { music.setAway(v); ahead.clear(); console.log(v ? 'Plex: can’t be reached' : 'Plex: connected'); };
plex.addListener('ready', () => { plexScan().catch((e) => console.error('Plex:', e.message)); }).addListener('away', plexDown).addListener('gone', () => { music.dropPlex(); maker.dropPlex(); ahead.clear(); });
if (plex.away) music.setAway(true);
plex.check().catch(() => {}); setInterval(() => plex.check().catch(() => {}), 30_000).unref();

let account = null;
// Everything worth making in advance: banter, written questions, regulars' names and the characters.
const everyLine = () => [...host.stock(), ...questions.written().map((q) => q.text), ...[...cfg.voice.names, ...CHARACTERS].flatMap((n) => host.forName(n))];
function voiceState() {
  const { names, ...v } = cfg.voice, need = voice.missing(everyLine());
  return { ...v, names: names.join(', '), voices: LOCAL_VOICES, local: { state: voice.state, pct: voice.pct, error: voice.error, waiting: voice.queue.length }, hasKey: voice.hasKey, account,
    need: need.length, chars: need.reduce((n, t) => n + t.length, 0), batch: { ...voice.batch } };
}
let trivia = { running: false, message: '' };

async function api(req, res, url) {
  if (!mayEdit(req)) return json(res, 401, { error: 'pin' });
  if (req.method === 'GET' && url.pathname === '/api/setup') return json(res, 200, setupState(req));
  if (req.method === 'GET' && url.pathname === '/api/family/media') {
    const f = family.media(url.searchParams.get('id'), url.searchParams.has('thumb')); if (!f) return json(res, 404, { error: 'Not found' });
    return serveFile(req, res, f, 'no-store');
  }
  if (req.method === 'GET' && url.pathname === '/api/missing.csv') {
    const q = (s) => `"${String(s).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
    const rows = music.coverage().missing.map((s) => ({ ...s, y: s.year })).sort((a, b) => a.y - b.y || a.artist.localeCompare(b.artist));
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="songs-to-find.csv"' });
    return res.end(`Year,Artist,Title\r\n${rows.map((r) => `${r.y},${q(r.artist)},${q(r.title)}`).join('\r\n')}\r\n`);
  }
  // Only our own pages can send this header, which stops other websites posting here.
  if (req.method !== 'POST' || req.headers['x-bigred'] !== '1') return json(res, 405, { error: 'Not allowed' });
  if (url.pathname === '/api/family/upload') {
    // Straight to disk: phone videos can be huge.
    fs.mkdirSync(DATA, { recursive: true }); const tmp = path.join(DATA, `upload-${crypto.randomBytes(6).toString('hex')}.part`); let size = 0;
    try {
      await pipeline(req, async function* (src) { for await (const c of src) { size += c.length; if (size > 3e9) throw Object.assign(new Error('That file is too big. The most is 3 GB'), { friendly: true }); yield c; } }, fs.createWriteStream(tmp));
      return json(res, 200, await family.take(tmp, +url.searchParams.get('start')));
    } catch (e) {
      if (req.destroyed && !res.writable) return;
      if (!e.friendly) console.error('Upload:', e.message);
      return json(res, 400, { error: e.friendly ? e.message : e.code === 'ENOSPC' ? 'The game machine is out of space' : /FFmpeg/.test(e.message) ? e.message : 'That didn’t work. Try again' });
    } finally { fs.rm(tmp, { force: true }, () => {}); }
  }
  let raw = '';
  for await (const c of req) { raw += c; if (raw.length > 20_000) return json(res, 413, { error: 'Too big' }); }
  let b; try { b = JSON.parse(raw || '{}'); } catch { return json(res, 400, { error: 'Bad request' }); }
  switch (url.pathname) {
    case '/api/scan':
      if (typeof b.root !== 'string' || !path.isAbsolute(b.root.trim())) return json(res, 400, { error: 'Enter the full path of the folder, such as D:\\Music or /home/me/Music' });
      if (music.scan.running) return json(res, 409, { error: 'A scan is already running' });
      music.rescan(b.root.trim()).then(() => { ahead.clear(); console.log(`Music: ${music.tracks.length} songs`); });
      break;
    case '/api/mix':
      for (const k of ['general', 'charts', 'music', 'films']) if (typeof b[k] === 'boolean') questions.mix[k] = b[k];
      if (typeof b.grownUp === 'boolean') films.grownUp = cfg.grownUp = b.grownUp;
      ahead.clear(); cfg.mix = { ...questions.mix }; saveCfg(); break;
    case '/api/films/scan': {
      const roots = {};
      for (const k of ['film', 'tv']) {
        const r = typeof b[k] === 'string' ? b[k].trim() : '';
        if (r && !path.isAbsolute(r)) return json(res, 400, { error: 'Enter the full path of the folder, such as D:\\Films or /home/me/Films' });
        roots[k] = r;
      }
      if (!roots.film && !roots.tv && !(plex.on && plex.libs('film').length + plex.libs('tv').length)) return json(res, 400, { error: 'Enter a folder first' });
      if (maker.scan.running || maker.batch.running) return json(res, 409, { error: 'Still busy with the last one' });
      maker.rescan(roots).then(() => console.log(maker.scan.error ? `Films: ${maker.scan.error}` : `Films: found ${maker.found.got.length} of our titles`));
      break; }
    case '/api/plex/start': case '/api/plex/find': case '/api/plex/server':
      if (plexBusy() && url.pathname.endsWith('server')) return json(res, 409, { error: 'Still busy with the last one' });
      try { if (url.pathname.endsWith('start')) await plex.begin(); else if (url.pathname.endsWith('find')) await plex.findServers(); else await plex.choose(b.id); }
      catch (e) { return json(res, 400, { error: plex.why(e) }); } break;
    case '/api/plex/cancel': plex.cancel(); break;
    case '/api/plex/library': if (typeof b.key === 'string') plex.tick(b.key, b.on === true); break;
    case '/api/plex/scan':
      if (!plex.on) return json(res, 400, { error: 'Connect Plex first' });
      if (plexBusy()) return json(res, 409, { error: 'Still busy with the last one' });
      plexScan().catch((e) => console.error('Plex:', e.message)); break;
    case '/api/plex/signout':
      if (plexBusy()) return json(res, 409, { error: 'Wait until it has finished looking, or stop the clips first' });
      await plex.signOut(); break;
    case '/api/films/make':
      if (maker.scan.running || maker.batch.running) return json(res, 409, { error: 'Still busy with the last one' });
      maker.make(b.maybe === true).then(() => console.log('Film clips:', maker.batch.message)); break;
    case '/api/films/stop': maker.stop(); break;
    case '/api/picker': if (PICKERS.includes(b.picker)) { cfg.picker = b.picker; game.setPicker(b.picker); saveCfg(); } break;
    case '/api/url':
      if (b.url && !/^https?:\/\/[^\s"'<>]+$/.test(b.url)) return json(res, 400, { error: 'That is not a web address' });
      cfg.url = b.url || ''; saveCfg(); await makeQr(); send(); break;
    case '/api/forget': questions.forget(); break;
    case '/api/family/save': try { family.save(b); ahead.clear(); } catch (e) { return json(res, 400, { error: e.friendly ? e.message : 'That couldn’t be saved' }); } break;
    case '/api/family/remove': if (typeof b.id === 'string') { family.remove(b.id); ahead.clear(); } break;
    case '/api/scores/remove': if (typeof b.name === 'string') scores.remove(b.name); send(); break;
    case '/api/scores/clear': scores.clear(); send(); break;
    case '/api/updates': cfg.updates = b.on === true; saveCfg(); if (cfg.updates) lookForUpdate(); else { update = null; send(); } break;
    case '/api/voice': {
      const v = cfg.voice;
      if (['both', 'local', 'off'].includes(b.mode)) v.mode = b.mode;
      if (Object.hasOwn(LOCAL_VOICES, b.localVoice ?? '')) { v.localVoice = b.localVoice; voice.queue = []; }
      if (typeof b.elevenVoice === 'string' && /^[A-Za-z0-9_-]{0,64}$/.test(b.elevenVoice)) v.elevenVoice = b.elevenVoice;
      if (typeof b.names === 'string') v.names = [...new Set(b.names.split(/[,\n]/).map(cleanName).filter(Boolean))].slice(0, 400);
      voice.retry(); saveCfg(); break; }
    case '/api/voice/key':
      // The key is only ever typed on the game machine itself, never sent across the network.
      if (!local(req)) return json(res, 403, { error: 'For safety the key can’t be sent over the network. Type it at http://localhost:' + PORT + '/setup on the game machine, or put ELEVENLABS_API_KEY in the .env file if it runs in a container.' });
      if (typeof b.key !== 'string' || (b.key && !/^[\w-]{10,200}$/.test(b.key.trim()))) return json(res, 400, { error: 'That does not look like an API key' });
      voice.setKey(b.key.trim()); account = null; break;
    case '/api/voice/account':
      try { account = await voice.account(); } catch (e) { return json(res, 502, { error: e.message }); } break;
    case '/api/voice/generate':
      if (voice.batch.running) return json(res, 409, { error: 'Already making lines' });
      voice.generate(everyLine()).catch((e) => { voice.batch.message = e.message; }); break;
    case '/api/voice/stop': voice.batch.stop = true; break;
    case '/api/voice/try': {
      const t = 'Welcome to Big Red! Fingers on buzzers, and no conferring.';
      voice.prepare(t, 0); for (let i = 0; i < 100 && !voice.clip(t) && voice.state !== 'failed'; i++) await new Promise((r) => setTimeout(r, 200));
      const c = voice.clip(t); if (!c) return json(res, 503, { error: voice.error ? `The local voice isn’t working: ${voice.error}` : 'The voice is still getting ready. Try again in a minute.' });
      const u = `/voice/${crypto.randomBytes(9).toString('base64url')}`; speech.set(u, c.file); return json(res, 200, { src: u }); }
    case '/api/voice/hello': {
      // A recorded line, so trying the sound never has to fetch the spare voice.
      const c = host.stock().filter((t) => /welcome to big red/i.test(t)).map((t) => voice.clip(t)).filter(Boolean);
      if (!c.length) return json(res, 503, { error: 'The host is switched off, or has no recordings yet' });
      const u = `/voice/${crypto.randomBytes(9).toString('base64url')}`; speech.set(u, c[crypto.randomInt(c.length)].file); return json(res, 200, { src: u }); }
    case '/api/welcomed': cfg.welcomed = true; saveCfg(); break;
    case '/api/packs': questions.loadPacks(); break;
    case '/api/trivia':
      if (trivia.running) return json(res, 409, { error: 'Already fetching' });
      trivia = { running: true, message: 'Fetching…' };
      questions.fetchTrivia().then((n) => { trivia = { running: false, message: `Added ${n} questions` }; }, (e) => { trivia = { running: false, message: `Could not fetch: ${e.message}` }; });
      break;
    default: return json(res, 404, { error: 'Not found' });
  }
  json(res, 200, setupState(req));
}
async function lookForUpdate() {
  if (!cfg.updates) return;
  try { const v = await check(VERSION); if (cfg.updates && v !== update) { update = v; send(); } } catch { /* no internet; try again tomorrow */ }
}

const server = http.createServer((req, res) => {
  try { page(req, res); } catch (e) { console.error('Page:', e.stack ?? e); if (!res.headersSent) res.writeHead(500); res.end(); }
});
function page(req, res) {
  let url; try { url = new URL(req.url, 'http://x'); } catch { res.writeHead(400, { 'Content-Type': 'text/plain' }); return res.end('Bad request'); }
  const p = url.pathname;
  if (p.startsWith('/api/')) return api(req, res, url).catch((e) => { console.error(e); if (!res.headersSent) json(res, 500, { error: 'Something went wrong' }); });
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  if (p === '/tv' && !cfg.welcomed && !url.search && local(req) && game.phase === 'lobby') { res.writeHead(302, { Location: '/welcome', 'Cache-Control': 'no-store' }); return res.end(); }
  if (PAGES[p]) {
    res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' ws: wss:");
    return serveFile(req, res, PAGES[p], /^\/(three|faces)/.test(p) ? 'max-age=604800' : 'no-cache');
  }
  if (FONTS[p]) return serveFile(req, res, FONTS[p], 'max-age=604800');
  if (p.startsWith('/media/') && clip && p.slice(7) === clip.token) return isPlex(clip.file) ? plex.serve(req, res, clip.file, TYPES[path.extname(clip.file).toLowerCase()]) : serveFile(req, res, clip.file, 'no-store');
  if (p.startsWith('/plex/') && local(req) && plex.local(p)) return plex.serve(req, res, plex.local(p));
  if (speech.has(p)) return serveFile(req, res, speech.get(p), 'no-store');
  res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found');
}

// ---- live connection ----
const wss = new WebSocketServer({ server, path: '/live', maxPayload: 4096,
  verifyClient: ({ req }) => { try { return !req.headers.origin || new URL(req.headers.origin).host === req.headers.host; } catch { return false; } } });
// Changes whenever the screens do, so pages left open know to refresh after an update.
const BUILD = crypto.createHash('sha256').update(fs.readdirSync(path.join(ROOT, 'public')).filter((f) => f.includes('.')).sort().map((f) => fs.readFileSync(path.join(ROOT, 'public', f), 'utf8')).join('')).digest('hex').slice(0, 10);
let qr = '', familyQr = '';
async function makeQr() { familyQr = await QRCode.toString(`${playUrl().replace(/\/$/, '')}/family#${cfg.pin}`, { type: 'svg', margin: 1, color: { dark: '#1a0b33', light: '#ffffff' } }); qr = await QRCode.toString(playUrl(), { type: 'svg', margin: 1, color: { dark: '#1a0b33', light: '#ffffff' } }); }

const captain = () => game.players.find((p) => p.kind === 'phone' && p.connected)?.id ?? null;
function send() {
  lights();
  const cap = captain(), board = ['lobby', 'final'].includes(game.phase) ? { ...scores.table(), news: game.phase === 'final' ? news : [] } : null;
  if (board) board.rows = board.rows.slice(0, 8);
  const tv = JSON.stringify({ t: 'state', ...game.view(), url: playUrl(), qr: game.phase === 'lobby' ? qr : null, usb: usbOn(), board, update: process.env.BIGRED_APP ? update : null,
    picture: clip && game.q?.picture ? `/media/${clip.token}` : null,
    clip: clip && game.q?.audio ? { src: `/media/${clip.token}`, at: clip.at, video: !!clip.video, trick: clip.trick ?? null } : null });
  for (const ws of wss.clients) {
    if (ws.readyState !== 1) continue;
    if (ws.role === 'tv') ws.send(tv);
    else if (ws.role === 'play') ws.send(JSON.stringify({ t: 'state', ...game.view(ws.pid), captain: cap === ws.pid, board, full: !game.player(ws.pid) && game.players.length >= 8 }));
  }
}
// One screen update per burst of changes, always after the state has settled.
let queued = false;
game.on('change', () => { if (!queued) { queued = true; queueMicrotask(() => { queued = false; safely('Screens', send); }); } });
game.on('sound', (name) => toTv({ t: 'sound', name }));
let known = '';
game.on('change', () => {
  const names = game.players.map((p) => p.name).join('|');
  if (names === known) return;
  known = names;
  if (game.players.length) { warmUp(); for (const p of game.players) for (const t of host.forName(p.name)) voice.prepare(t, 1); for (const t of host.stock()) voice.prepare(t, 5); }
});

const pidOf = (key) => `ph${crypto.createHash('sha256').update(key).digest('hex').slice(0, 12)}`;
const online = (pid) => [...wss.clients].some((w) => w.role === 'play' && w.pid === pid && w.readyState === 1);

function control(m) {
  if (m.do === 'start') game.start();
  else if (m.do === 'pause') game.pause();
  else if (m.do === 'skip') game.skip();
  else if (m.do === 'end') game.toLobby();
  else if (m.do === 'picker') { game.setPicker(m.value); cfg.picker = game.picker; saveCfg(); }
  // Never show this clip again, and move on.
  else if (m.do === 'bin') { if (clip?.video && game.q?.audio && !game.q.own) { films.bin(clip.file); game.skip(); } }
  else if (m.do === 'length') game.setLength(m.value);
  else if (m.do === 'rename') game.rename(m.id, m.name);
  else if (m.do === 'remove') game.leave(m.id);
  else if (m.do === 'kid') game.setKid(m.id, m.on === true);
}
wss.on('connection', (ws, req) => {
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('message', (raw) => safely('Message', () => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello' && !ws.role) {
      if (m.role === 'tv') {
        ws.role = 'tv';
        const at = req.headers.host ?? '';
        if (process.env.BIGRED_DOCKER && !seenAt && /^[\w.-]+(:\d+)?$/.test(at) && !/^(localhost|127\.)/.test(at)) { seenAt = `http://${at}/`; makeQr().then(send); }
      }
      else if (m.role === 'bridge') { ws.role = 'bridge'; ws.usb = false; }
      else if (m.role === 'play' && typeof m.key === 'string' && m.key.length >= 16) {
        ws.role = 'play'; ws.pid = pidOf(m.key);
        if (game.player(ws.pid)) game.setConnected(ws.pid, true);
      } else return;
      ws.send(JSON.stringify({ t: 'build', v: BUILD }));
      send();
    } else if (ws.role === 'play') {
      if (m.t === 'join') { if (!game.join({ id: ws.pid, kind: 'phone', name: m.name, kid: m.kid === true })) send(); }
      else if (m.t === 'press') game.press(ws.pid, m.b, Number.isInteger(m.qn) ? m.qn : null);
      else if (m.t === 'name') game.rename(ws.pid, m.name);
      else if (m.t === 'kid') game.setKid(ws.pid, m.on === true);
      else if (m.t === 'leave') game.leave(ws.pid);
      else if (m.t === 'control' && captain() === ws.pid) control(m);
    } else if (ws.role === 'bridge') {
      if (m.t === 'usbstate') { ws.usb = m.on === true; usbChanged(); }
      else if (m.t === 'usb' && ws.usb && Number.isInteger(m.slot) && m.slot >= 0 && m.slot < 4) usbPress(m.slot, m.b);
    } else if (ws.role === 'tv') {
      if (m.t === 'control') control(m);
      // The TV's own browser can read the buzzers when this server cannot.
      else if (m.t === 'usb' && !usbOn() && Number.isInteger(m.slot) && m.slot >= 0 && m.slot < 4) usbPress(m.slot, m.b);
    }
  }));
  ws.on('close', () => {
    if (ws.role === 'bridge') return usbChanged();
    if (ws.role !== 'play') return;
    // Phones blink off when the screen locks; give them a moment before benching anyone.
    setTimeout(() => safely('Leaving', () => { if (!online(ws.pid)) game.setConnected(ws.pid, false); }), 6000).unref();
  });
});
setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, 10_000).unref();

wss.on('error', () => {});   // it repeats the server's own errors, and would stop the line below from running
server.requestTimeout = 3600_000;   // a long phone video over slow Wi-Fi takes a while
server.on('error', (e) => { if (e.code === 'EADDRINUSE') tellApp({ t: 'busy' }); console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Is the game already running?` : e.message); process.exit(1); });
const tellApp = (m) => { if (process.env.BIGRED_APP) process.send?.(m); };
await findOutside(); await makeQr();
// Wi-Fi can come up late or change, and the code on the TV has to follow it.
let told = playUrl();
setInterval(async () => { await findOutside(); if (playUrl() !== told) { told = playUrl(); await makeQr(); send(); } }, 5000).unref();
server.listen(PORT, () => {
  tellApp({ t: 'ready', port: PORT });
  buzzers?.start();
  setTimeout(lookForUpdate, 5000).unref(); setInterval(lookForUpdate, 24 * 3600_000).unref();
  const c = questions.counts();
  console.log(`\nBig Red is running
  TV:      http://localhost:${PORT}/tv
  Phones:  ${playUrl()}
  Setup:   http://localhost:${PORT}/setup   (from another machine use PIN ${cfg.pin})
  ${c.own + c.opentdb} questions, ${c.weeks} chart weeks, ${c.tracks} songs\n`);
  for (const e of questions.errors) console.log('Question pack problem:', e);
});
const quit = () => { buzzers?.setLeds([false, false, false, false]); buzzers?.stop(); voice.stop(); maker.stop(); process.exit(0); };
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, quit);
// The desktop app runs this file. When the app closes, or dies, so does the game.
if (process.env.BIGRED_APP) {
  process.on('disconnect', quit);
  process.on('message', (m) => { if (m?.t === 'quit') quit(); else if (m?.t === 'url') tellApp({ t: 'url', url: playUrl() }); });
}
export { CHARACTERS };

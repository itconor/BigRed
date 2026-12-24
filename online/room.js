// One game, its screens and its phones. The rules, questions and host are the same ones the home game uses.
import crypto from 'node:crypto';
import { Game } from '../lib/game.js';
import { Host } from '../lib/host.js';
import { rude } from './limits.js';

const LIMIT = { screens: 8, phones: 16 };
export const LIFE = { empty: 2 * 60_000, idle: 20 * 60_000, lobby: 30 * 60_000, longest: 4 * 3600_000 };
const pidOf = (key) => `ph${crypto.createHash('sha256').update(key).digest('hex').slice(0, 12)}`;

export class Room {
  constructor({ code, stock, address, build, onClose }) {
    Object.assign(this, { code, build, onClose, address });
    this.key = crypto.randomBytes(18).toString('base64url');
    this.sockets = new Set(); this.banned = new Set(); this.closed = false; this.waiting = new Set();
    this.born = this.used = Date.now(); this.left = this.born;
    const clock = { now: () => Date.now(), set: (fn, ms) => setTimeout(() => this.safely(fn), ms), clear: (h) => clearTimeout(h) };
    const questions = stock.questions();
    this.host = Object.assign(Object.create(stock.host), { used: {}, play: (clips) => this.toScreens({ t: 'say', src: clips.map((c) => c.url) }) });
    this.game = new Game({ clock, draw: (w) => questions.draw(w), topics: (w) => questions.topics(w), music: () => false, host: (e, d) => Host.prototype.say.call(this.host, e, d) });
    let queued = false;
    this.game.on('change', () => { if (!queued && !this.closed) { queued = true; queueMicrotask(() => { queued = false; this.safely(() => this.send()); }); } });
    this.game.on('sound', (name) => this.toScreens({ t: 'sound', name }));
  }
  // A fault in one room ends that room, never the others.
  safely(fn) { if (this.closed) return; try { return fn(); } catch (e) { console.error('Room fault:', e.stack ?? e); this.close(); } }
  write(ws, text) {
    if (ws.readyState !== 1) return;
    if (ws.bufferedAmount > 256_000) return ws.terminate();     // a screen that has stopped listening
    ws.send(text);
  }
  toScreens(m) { const t = JSON.stringify(m); for (const ws of this.sockets) if (ws.role === 'tv') this.write(ws, t); }
  get captain() { return this.game.players.find((p) => p.kind === 'phone' && p.connected)?.id ?? null; }
  send() {
    const g = this.game, cap = this.captain, lobby = g.phase === 'lobby';
    let tv = null;
    for (const ws of this.sockets) {
      if (ws.role === 'tv') this.write(ws, tv ??= JSON.stringify({ t: 'state', ...g.view(), url: this.address.text, code: this.code, qr: lobby ? this.address.qr : null, usb: false, board: null, update: null, picture: null, clip: null }));
      else if (ws.role === 'play') this.write(ws, JSON.stringify({ t: 'state', ...g.view(ws.pid), captain: cap === ws.pid, board: null, full: !g.player(ws.pid) && g.players.length >= 8 }));
    }
  }
  room(role) { return [...this.sockets].filter((w) => w.role === role).length < (role === 'tv' ? LIMIT.screens : LIMIT.phones); }
  add(ws) {
    this.sockets.add(ws); this.left = null;
    ws.on('close', () => this.gone(ws));
  }
  gone(ws) {
    this.sockets.delete(ws); if (!this.sockets.size) this.left = Date.now();
    if (ws.role !== 'play' || this.closed) return;
    // Phones blink off when the screen locks; give them a moment before benching anyone.
    const h = setTimeout(() => { this.waiting.delete(h); this.safely(() => { if (![...this.sockets].some((w) => w.role === 'play' && w.pid === ws.pid)) this.game.setConnected(ws.pid, false); }); }, 6000);
    this.waiting.add(h);
  }
  message(ws, m) { this.safely(() => this._message(ws, m)); }
  _message(ws, m) {
    const g = this.game;
    if (m.t === 'hello' && !ws.role) {
      if (m.role === 'tv') {
        if (!this.room('tv')) return ws.close(4008, 'full');
        ws.role = 'tv';
        // Only the screen that started the game has its buttons. Any others just watch.
        const k = Buffer.from(typeof m.host === 'string' ? m.host : ''), mine = Buffer.from(this.key);
        ws.hosting = k.length === mine.length && crypto.timingSafeEqual(k, mine);
      } else if (m.role === 'play' && typeof m.key === 'string' && m.key.length >= 16 && m.key.length <= 100) {
        const pid = pidOf(m.key); if (this.banned.has(pid)) return this.goodbye(ws, 'removed');
        if (!this.room('play')) return ws.close(4008, 'full');
        ws.role = 'play'; ws.pid = pid;
        if (g.player(pid)) g.setConnected(pid, true);
      } else return;
      this.write(ws, JSON.stringify({ t: 'build', v: this.build })); this.send(); return;
    }
    if (!ws.role) return;
    if (ws.role === 'play') {
      this.used = Date.now();
      if (m.t === 'join') { if (!g.join({ id: ws.pid, kind: 'phone', name: tidy(m.name), kid: m.kid === true })) this.send(); }
      else if (m.t === 'press') g.press(ws.pid, m.b, Number.isInteger(m.qn) ? m.qn : null);
      else if (m.t === 'name') g.rename(ws.pid, tidy(m.name));
      else if (m.t === 'kid') g.setKid(ws.pid, m.on === true);
      else if (m.t === 'leave') g.leave(ws.pid);
      else if (m.t === 'control' && this.captain === ws.pid) this.control(m, ws.pid);
    } else if (ws.role === 'tv' && ws.hosting) {
      this.used = Date.now();
      if (m.t === 'control') this.control(m);
      else if (m.t === 'usb' && Number.isInteger(m.slot) && m.slot >= 0 && m.slot < 4) {
        const id = `usb${m.slot}`; if (g.player(id)?.connected) g.press(id, m.b); else if (m.b === 'red') g.join({ id, kind: 'usb', slot: m.slot });
      }
    }
  }
  control(m, by = null) {
    const g = this.game;
    switch (m.do) {
      case 'start': return g.start();
      case 'pause': return g.pause();
      case 'skip': return g.skip();
      case 'end': return g.toLobby();
      case 'picker': return g.setPicker(m.value);
      case 'length': return typeof m.value === 'string' && Object.hasOwn({ short: 1, medium: 1, long: 1 }, m.value) ? g.setLength(m.value) : undefined;
      case 'rename': return typeof m.id === 'string' ? g.rename(m.id, tidy(m.name)) : undefined;
      case 'kid': return typeof m.id === 'string' ? g.setKid(m.id, m.on === true) : undefined;
      case 'remove': {
        const p = typeof m.id === 'string' && m.id !== by ? g.player(m.id) : null; if (!p) return;
        g.leave(p.id); if (p.kind !== 'phone' || this.banned.size > 50) return;
        this.banned.add(p.id); for (const w of this.sockets) if (w.pid === p.id) this.goodbye(w, 'removed');
      }
    }
  }
  goodbye(ws, why) { this.write(ws, JSON.stringify({ t: 'gone', why })); setTimeout(() => ws.close(4004, why), 200).unref(); }
  // Rooms nobody is using make way for ones somebody would.
  tired(now = Date.now()) {
    if (this.left && now - this.left > LIFE.empty) return 'empty';
    if (now - this.used > (this.game.players.length ? LIFE.idle : LIFE.lobby)) return 'idle';
    if (now - this.born > LIFE.longest && ['lobby', 'final'].includes(this.game.phase)) return 'old';
    if (now - this.born > LIFE.longest * 1.5) return 'old';
    return null;
  }
  close(why = 'closed') {
    if (this.closed) return; this.closed = true;
    try { this.game._cancelAll(); this.game.clock.clear(this.game.emptyFor); } catch { /* it's going anyway */ }
    for (const h of this.waiting) clearTimeout(h);
    for (const ws of this.sockets) this.goodbye(ws, why);
    this.onClose?.(this, why);
  }
}
const tidy = (n) => (typeof n === 'string' && !rude(n.slice(0, 60)) ? n.slice(0, 60) : '');

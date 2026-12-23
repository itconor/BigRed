// Wired (054c:0002) and wireless (054c:1000) quiz buzzers over USB.
// Report: two axis bytes, then 20 bits: five per handset, red-yellow-green-orange-blue.
import { EventEmitter } from 'node:events';

const VID = 0x054c, PIDS = [0x0002, 0x1000];
const isBuzzer = (d) => (d.vendorId === VID && PIDS.includes(d.productId)) || /\bbuzz\b/i.test(d.product ?? '');

export function decode(data) {
  if (data.length < 5) return 0;
  return (data[2] | (data[3] << 8) | (data[4] << 16)) & 0xfffff;
}
// bit 0 red; bits 1-4 run bottom to top, and our colours run top to bottom
export const bitToButton = (bit) => (bit % 5 === 0 ? 'red' : 4 - (bit % 5));

export class Buzzers extends EventEmitter {
  constructor(hid, { every = 3000 } = {}) {
    super();
    this.hid = hid; this.dev = null; this.prev = 0; this.leds = [false, false, false, false]; this.lastError = null;
    this.every = every;
  }
  get connected() { return !!this.dev; }
  start() { this._look(); this.timer = setInterval(() => this._look(), this.every); this.timer.unref?.(); }
  stop() { clearInterval(this.timer); this._drop(); }
  _look() {
    if (this.dev) return;
    try {
      const info = this.hid.devices().find(isBuzzer);
      if (!info) { this.lastError = null; return; }
      const dev = new this.hid.HID(info.path);
      this.dev = dev; this.prev = 0; this.lastError = null;
      dev.on('data', (d) => this._data(d));
      dev.on('error', () => { if (this.dev === dev) this._drop(); });
      this.setLeds(this.leds, true);
      this.emit('connected', true);
    } catch (e) {
      const m = String(e.message ?? e);
      if (m !== this.lastError) { this.lastError = m; this.emit('problem', m); }
    }
  }
  _drop() {
    if (!this.dev) return;
    const d = this.dev; this.dev = null; this.prev = 0;
    try { d.close(); } catch { /* already gone */ }
    this.emit('connected', false);
  }
  _data(d) {
    const now = decode(d), fresh = now & ~this.prev;
    this.prev = now;
    for (let b = 0; b < 20; b++) if (fresh & (1 << b)) this.emit('press', Math.floor(b / 5), bitToButton(b));
  }
  setLeds(states, force = false) {
    if (!force && states.every((s, i) => s === this.leds[i])) return;
    this.leds = [...states];
    if (!this.dev) return;
    // Some early wired sets have no lights and refuse this; that must not matter.
    try { this.dev.write([0, 0, ...states.map((s) => (s ? 0xff : 0)), 0, 0]); } catch { /* no lights */ }
  }
}

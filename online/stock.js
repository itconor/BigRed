// Everything rooms share, read once: the questions, the host's lines and his recordings.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Questions } from '../lib/questions.js';
import { Songbook } from '../lib/songbook.js';
import { Host } from '../lib/host.js';

const keyOf = (text) => crypto.createHash('sha256').update(text).digest('hex').slice(0, 20);
const none = { tracks: [], ready: false, size: 0, topics: () => ({}), draw: () => null };

export class Stock {
  constructor(root) {
    // Recordings: name -> length. MP3s are all 128 kbps, so size gives length.
    this.voices = new Map(fs.readdirSync(path.join(root, 'voice')).filter((f) => /^[0-9a-f]{20}\.mp3$/.test(f)).map((f) => [f, Math.round(fs.statSync(path.join(root, 'voice', f)).size / 16)]));
    const clips = new Map();
    const voice = { prepare() {}, clip: (text) => {
      if (!text) return null; if (clips.has(text)) return clips.get(text);
      const f = `${keyOf(text)}.mp3`, c = this.voices.has(f) ? { file: f, url: `/voice/${f}`, text, ms: this.voices.get(f) } : null;
      if (c) clips.set(text, c);        // only real lines are kept, so made-up names can't fill the memory
      return c;
    } };
    this.host = new Host({ file: path.join(root, 'host/lines.txt'), names: path.join(root, 'host/names.txt'), voice, play() {} });
    // No songs, films or family photos: those are for playing at home.
    this.base = new Questions({ packDir: path.join(root, 'packs'), dataDir: '/nowhere', charts: none, music: none, book: new Songbook(path.join(root, 'library/songs.txt')) });
    this.base.mix = { general: true, charts: true, music: false, films: true };
    if (this.base.errors.length || this.base.pack.length < 100) throw new Error(`Questions did not load: ${this.base.errors.join('; ')}`);
  }
  // Each room remembers its own questions, in memory only.
  questions() { return Object.assign(Object.create(this.base), { used: new Set(), recent: [], _take: take }); }
}
function take(list) { for (const f of list) { const q = f(); if (q) { this.used.add(q.id); return q; } } return null; }

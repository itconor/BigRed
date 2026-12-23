// Decides what the host says and when. Returns how long the talking lasts so the game can wait for it.
import fs from 'node:fs';
import { shuffle } from './util.js';

export function parseLines(text) {
  const out = {};
  for (const l of text.split(/\r?\n/)) {
    if (!l.trim() || l.startsWith('#')) continue;
    const i = l.indexOf('|'); if (i < 0) continue;
    (out[l.slice(0, i).trim()] ??= []).push(l.slice(i + 1).trim());
  }
  return out;
}
const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
export class Host {
  constructor({ file, names, voice, play }) {
    this.sayAs = {};
    if (names) for (const l of fs.readFileSync(names, 'utf8').split(/\r?\n/)) { const [a, b] = l.split('='); if (b && !l.startsWith('#')) this.sayAs[fold(a)] = b.trim(); }
    this.voice = voice; this.play = play; this.bags = {};
    this.lines = parseLines(fs.readFileSync(file, 'utf8'));
  }
  stock() { return Object.entries(this.lines).filter(([e]) => !e.startsWith('name:')).flatMap(([, l]) => l); }
  // One spelling per name, so "conor", "CONOR" and "Conor" all share a clip.
  spoken(name) {
    const say = this.sayAs[fold(name)];
    if (say) return say;
    return name === name.toLowerCase() || (name === name.toUpperCase() && name.length > 3) ? name.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase()) : name;
  }
  forName(raw) { const name = this.spoken(raw); return Object.entries(this.lines).filter(([e]) => e.startsWith('name:')).flatMap(([, l]) => l.map((x) => x.replaceAll('{name}', name))); }
  // Written questions are read in full; music and chart ones get a short stock line.
  questionText(q) { return q.say ? null : q.text; }

  _pick(event) {
    const all = this.lines[event] ?? [];
    // Work through every line before repeating one, skipping any not made yet.
    for (let pass = 0; pass < 2; pass++) {
      const bag = this.bags[event]?.length ? this.bags[event] : (this.bags[event] = shuffle(all));
      for (let i = 0; i < bag.length; i++) { const c = this.voice.clip(bag[i]); if (c) { bag.splice(i, 1); return c; } }
      this.bags[event] = [];
    }
    return null;
  }
  _named(event, name) {
    const l = this.lines[`name:${event}`]?.[0]; if (!l || !name) return null;
    const t = l.replaceAll('{name}', this.spoken(name)); const c = this.voice.clip(t);
    if (!c) this.voice.prepare(t, 0);
    return c;
  }
  say(event, d = {}) {
    let clips;
    switch (event) {
      case 'question': clips = [d.q.say ? this._pick(d.q.say) ?? this._pick('tune:any') : this.voice.clip(d.q.text)]; break;
      case 'round': clips = [d.first ? this._pick('start') : null, this._pick(`round:${d.round}`)]; break;
      case 'solo': case 'steal': case 'join': clips = [this._named(event, d.name)]; break;
      case 'toss': clips = [this._named('solo', d.name), this._pick('toss')]; break;
      case 'pick': { const n = d.name ? this._named('solo', d.name) : null;
        clips = d.how === 'vote' ? [this._pick('pick:vote')] : [n, this._pick(d.level ? 'pick:first' : `pick:${d.how}`)]; break; }
      case 'topic': clips = [this._pick(`topic:${d.topic}`)]; break;
      case 'boom': clips = [this._pick('boom'), this._named('boom', d.name)]; break;
      case 'final': { const n = d.names.length === 1 ? this._named('win', d.names[0]) : null;
        // "The winner is..." with no name after it would hang, so it needs both halves.
        clips = d.names.length > 1 ? [this._pick('draw')] : n ? [this._pick('final'), n] : []; break; }
      default: clips = [this._pick(event)];
    }
    clips = clips.filter(Boolean);
    if (!clips.length) return 0;
    this.play(clips);
    return clips.reduce((n, c) => n + c.ms + 120, 0);
  }
}

// Decides what the host says and when. Returns how long the talking lasts so the game can wait for it.
import fs from 'node:fs';
import { shuffle } from './util.js';

export function parseLines(text) {
  const out = {};
  for (const l of text.split(/\r?\n/)) {
    if (!l.trim() || l.startsWith('#')) continue;
    const i = l.indexOf('|'); if (i < 0) continue;
    const [event, when = ''] = l.slice(0, i).split('?');
    (out[event.trim()] ??= []).push({ text: l.slice(i + 1).trim(), when: when.trim().split(/\s+/).filter(Boolean) });
  }
  return out;
}
// What a line can ask for. "nobody ? crowd | ..." is only said with three or more playing.
export const WHEN = {
  solo: (n) => n.players === 1, group: (n) => n.players > 1, duo: (n) => n.players === 2, crowd: (n) => n.players > 2,
  child: (n) => n.kids === 1, children: (n) => n.kids > 1, grownups: (n) => n.grownups > 0,
  fourrounds: (n) => n.rounds === 4, lastround: (n) => n.left === 1,
  wrong: (n) => n.wrong > 0, silence: (n) => n.right + n.wrong === 0, most: (n) => n.right > n.asked / 2 && n.right < n.asked,
  quick: (n) => n.took !== null && n.took < 2500, late: (n) => n.late, lost: (n) => n.lost > 0,
  // Moments: when one of these happens, a line about it is said ahead of the everyday ones.
  again: (n) => n.run.n === 2, three: (n) => n.run.n === 3, five: (n) => n.run.n === 5, atlast: (n) => n.run.n === 1 && n.run.after?.how === 'wrong' && n.run.after.n > 2,
  allin: (n) => n.bet === 500, newleader: (n) => n.overtook, tight: (n) => n.gap !== null && n.gap > 0 && n.gap <= 150, tied: (n) => n.gap === 0 && n.top > 0,
  runaway: (n) => n.gap >= 1000, nil: (n) => n.top === 0,
  clean: (n) => n.tally.asked - n.before.asked > 2 && n.tally.right - n.before.right === n.tally.asked - n.before.asked, blank: (n) => n.tally.asked - n.before.asked > 2 && n.tally.right === n.before.right,
  brilliant: (n) => n.tally.asked > 0 && n.tally.right / n.tally.asked >= 0.8, poor: (n) => n.tally.asked > 0 && n.tally.right / n.tally.asked < 0.35,
};
const MOMENTS = new Set(['again', 'three', 'five', 'atlast', 'allin', 'newleader', 'tight', 'tied', 'runaway', 'nil', 'clean', 'blank', 'brilliant', 'poor']);
const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
export class Host {
  constructor({ file, names, voice, play }) {
    this.sayAs = {};
    if (names) for (const l of fs.readFileSync(names, 'utf8').split(/\r?\n/)) { const [a, b] = l.split('='); if (b && !l.startsWith('#')) this.sayAs[fold(a)] = b.trim(); }
    this.voice = voice; this.play = play; this.used = {};
    this.lines = parseLines(fs.readFileSync(file, 'utf8'));
  }
  stock() { return Object.entries(this.lines).filter(([e]) => !e.startsWith('name:')).flatMap(([, l]) => l.map((x) => x.text)); }
  // One spelling per name, so "conor", "CONOR" and "Conor" all share a clip.
  spoken(name) {
    const say = this.sayAs[fold(name)];
    if (say) return say;
    return name === name.toLowerCase() || (name === name.toUpperCase() && name.length > 3) ? name.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase()) : name;
  }
  forName(raw) { const name = this.spoken(raw); return Object.entries(this.lines).filter(([e]) => e.startsWith('name:')).flatMap(([, l]) => l.map((x) => x.text.replaceAll('{name}', name))); }
  // Written questions are read in full; music and chart ones get a short stock line.
  questionText(q) { return q.say ? null : q.text; }

  // Only lines that are true right now, skipping any not made yet. Every one of those gets a turn before a repeat,
  // and a line about a moment waits until the everyday ones have been round.
  _pick(event, now = null) {
    const fits = (this.lines[event] ?? []).filter((l) => l.when.every((w) => now && WHEN[w]?.(now)));
    const special = (l) => l.when.some((w) => MOMENTS.has(w));
    for (const some of [fits.filter((l) => special(l) && !this.used[event]?.includes(l.text)), fits.filter((l) => !special(l)), fits]) {
      const ready = some.map((l) => ({ ...this.voice.clip(l.text), when: l.when })).filter((c) => c.file);
      if (!ready.length) continue;
      const used = this.used[event] ??= [];
      let fresh = ready.filter((c) => !used.includes(c.text));
      if (!fresh.length) { const last = used.at(-1); this.used[event] = last ? [last] : []; fresh = ready.filter((c) => c.text !== last); if (!fresh.length) fresh = ready; }
      const c = shuffle(fresh)[0]; this.used[event] = [...this.used[event].filter((t) => t !== c.text), c.text];
      return c;
    }
    return null;
  }
  _named(event, name) {
    const l = this.lines[`name:${event}`]?.[0]?.text; if (!l || !name) return null;
    const t = l.replaceAll('{name}', this.spoken(name)); const c = this.voice.clip(t);
    if (!c) this.voice.prepare(t, 0);
    return c;
  }
  say(event, d = {}) {
    let clips; const pick = (e) => this._pick(e, d.now);
    switch (event) {
      case 'question': clips = [d.q.say ? pick(d.q.say) ?? pick('tune:any') : this.voice.clip(d.q.text)]; break;
      case 'round': clips = [d.first ? pick('start') : null, pick(`round:${d.round}`)]; break;
      case 'solo': case 'steal': case 'join': clips = [this._named(event, d.name)]; break;
      case 'toss': clips = [this._named('solo', d.name), pick('toss')]; break;
      case 'pick': { const n = d.name ? this._named('solo', d.name) : null;
        clips = d.how === 'vote' ? [pick('pick:vote')] : [n, pick(`pick:${d.how}`)]; break; }
      case 'topic': clips = [pick(`topic:${d.topic}`)]; break;
      case 'boom': clips = [pick('boom'), this._named('boom', d.name)]; break;
      case 'scores': { const c = pick('scores'); clips = [c, c?.when.includes('newleader') ? this._named('solo', d.leader) : null]; break; }
      case 'final': { if (d.now?.players === 1) { const c = pick('final:solo'); if (c) { clips = [c]; break; } }
        const n = d.names.length === 1 ? this._named('win', d.names[0]) : null;
        // "The winner is..." with no name after it would hang, so it needs both halves.
        clips = d.names.length > 1 ? [pick('draw')] : n ? [pick('final'), n] : []; break; }
      default: clips = [pick(event)];
    }
    clips = clips.filter(Boolean);
    if (!clips.length) return 0;
    this.play(clips);
    return clips.reduce((n, c) => n + c.ms + 120, 0);
  }
}

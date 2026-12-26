// The songs most people know (library/songs.txt). Works without any music: it writes its own questions.
import fs from 'node:fs';
import { pick, shuffle, norm, sameArtist, make } from './util.js';

export const decade = (y) => (y < 1950 ? null : y < 2000 ? `${String(y).slice(2, 3)}0s Music` : `${String(y).slice(0, 3)}0s Music`);
export const MUSIC = /^(\d+s Music|Christmas Songs|Northern Irish Music|Songs from the Screen|Music|Chart Hits|Name That Tune)$/;
// "Mark Ronson and Amy Winehouse" is also a song by each of them; "Earth, Wind & Fire" is one act.
const lead = (a) => norm(a).replace(/ (and|with|vs|x) .*$/, '');
// Song names compared by sound, not spelling: "Rockin'" and "Rocking", "Pt. 2" and brackets don't matter.
export const songKey = (t) => norm(String(t).replace(/["“”]/g, '')).replace(/in\b/g, 'ing').replace(/\bxmas\b/g, 'christmas').replace(/\bu\b/g, 'you').replace(/ /g, '')
  || String(t).toLowerCase().replace(/[^a-z0-9]/g, '');

// Wrong years sit well clear of the right one, since a song and its album can be a year apart.
export function farYears(y, rnd, max = new Date().getFullYear()) {
  const out = [];
  for (const d of shuffle([-12, -9, -7, -5, -4, -3, 3, 4, 5, 7, 9, 12], rnd)) if (y + d <= max && out.every((o) => Math.abs(o - y - d) > 1)) out.push(y + d);
  return out;
}

// AC/DC and ACDC, P!nk and Pink, NSYNC and *NSYNC.
const act = (a) => norm(String(a).replace(/(?<=\w)!(?=\w)/g, 'i').replace(/\$/g, 's')).replace(/ /g, '');

export class Songbook {
  constructor(file) {
    this.songs = []; this.by = new Map(); this.acts = new Set();
    let text = ''; try { text = fs.readFileSync(file, 'utf8'); } catch { /* the game still works without it */ }
    for (const l of text.split(/\r?\n/)) {
      if (!l.trim() || l.startsWith('#')) continue;
      const [y, artist, title, tags = ''] = l.split(' | ').map((x) => x.trim());
      if (!/^\d{4}$/.test(y) || !artist || !title) continue;
      const t = tags.split(',').map((x) => x.trim()).filter(Boolean), s = { year: +y, artist, title, tags: t };
      const xmas = t.includes('christmas');
      s.topics = [xmas ? 'Christmas Songs' : decade(s.year), t.includes('ni') && 'Northern Irish Music', t.includes('screen') && !xmas && 'Songs from the Screen'].filter(Boolean);
      this.songs.push(s); this.acts.add(act(artist)); const k = songKey(title); this.by.set(k, [...(this.by.get(k) ?? []), s]);
    }
  }
  knows(artist) { return this.acts.has(act(artist)); }
  find(artist, title) {
    const c = this.by.get(songKey(title)) ?? [];
    return c.find((s) => act(s.artist) === act(artist)) ?? c.find((s) => sameArtist(s.artist, artist) || lead(s.artist) === lead(artist)) ?? null;
  }
  sung(title) { return this.by.get(songKey(title)) ?? []; }
  // Other acts from around the same time, so the wrong answers are believable.
  actsNear(s, rnd) {
    const far = (o) => (s.topics[0] === 'Christmas Songs' && o.topics[0] === 'Christmas Songs' ? 0 : Math.abs(o.year - s.year));
    return [...shuffle(this.songs.filter((o) => far(o) <= 4), rnd), ...shuffle(this.songs, rnd)].map((o) => o.artist);
  }
  topics() { const n = {}; for (const s of this.songs) for (const t of s.topics) n[t] = (n[t] ?? 0) + 1; return n; }
  draw(used, rnd = Math.random, topic = null) {
    const pool = this.songs.filter((s) => !topic || s.topics.includes(topic));
    if (pool.length < 5) return null;
    // The same song again with a different question is still the same song, so leave a gap.
    const lately = new Set([...used].filter((id) => id.startsWith('s:')).slice(-60).map((id) => id.slice(id.indexOf(':', 2) + 1)));
    for (let i = 0; i < 100; i++) {
      const s = pick(pool, rnd);
      if (i < 40 && lately.has(`${s.artist}|${s.title}`)) continue;
      const kind = pick(['who', 'who', 'year', 'which', 'first'], rnd), id = `s:${kind}:${s.artist}|${s.title}`;
      if (used.has(id)) continue;
      const base = { id, category: topic ?? s.topics[0], note: `${s.artist} – ${s.title} (${s.year})` };
      if (kind === 'who') {
        // A song more than one act is known for has more than one right answer.
        if (this.sung(s.title).length > 1) continue;
        const wrong = distinct(this.actsNear(s, rnd), [s.artist], same, 3);
        if (wrong) return make({ ...base, say: 'song:who', text: `Who sang “${s.title}”?`, right: s.artist, wrong }, rnd);
      } else if (kind === 'year') {
        if (s.tags.includes('noyear') || this.sung(s.title).length > 1) continue;
        const wrong = farYears(s.year, rnd); if (wrong.length >= 3) return make({ ...base, say: 'song:year', text: `What year did ${s.artist} release “${s.title}”?`, right: s.year, wrong }, rnd);
      } else if (kind === 'which') {
        const theirs = (o) => same(o.artist, s.artist);
        const wrong = distinct(shuffle(pool.filter((o) => !theirs(o) && !this.sung(o.title).some(theirs)), rnd).map((o) => o.title), [s.title], (a, b) => songKey(a) === songKey(b), 3);
        if (wrong) return make({ ...base, say: 'song:which', text: `Which of these is by ${s.artist}?`, right: s.title, wrong }, rnd);
      } else {
        const four = [s]; for (const o of shuffle(pool, rnd)) if (four.length < 4 && o.year - s.year >= 3 && !o.tags.includes('noyear') && this.sung(o.title).length === 1 && four.every((x) => songKey(x.title) !== songKey(o.title))) four.push(o);
        if (four.length === 4 && !s.tags.includes('noyear') && this.sung(s.title).length === 1) return make({ ...base, say: 'song:first', text: 'Which of these came out first?', right: s.title, wrong: four.slice(1).map((o) => o.title) }, rnd);
      }
    }
    return null;
  }
}
export const same = (a, b) => sameArtist(a, b) || lead(a) === lead(b);
export function distinct(cands, taken, eq, n) {
  const out = [];
  for (const c of cands) { if (c && ![...taken, ...out].some((t) => eq(t, c))) out.push(c); if (out.length === n) return out; }
  return null;
}

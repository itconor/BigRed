// Questions made from saved UK chart weeks (data/charts.json, if you have one).
import { readJson, pick, shuffle, norm, sameArtist, make } from './util.js';

const KEEP = new Set(['U2', 'EMF', 'KLF', 'ABBA', 'INXS', 'REM', 'R.E.M', 'R.E.M.', 'TLC', 'UB40', 'ABC', 'OMD', 'DJ', 'MC', 'LL', 'NWA', 'MN8', 'KWS', 'PJ', 'SL2', 'LMFAO', 'JLS', 'JLO', 'DNCE', 'MNEK', 'M83', 'EMF', 'LFO', 'PM', 'KT', 'BBC', 'UK', 'USA', 'DNA', 'BTS', 'M/A/R/R/S', 'II', 'III', 'YMCA', 'SWV', 'K7', 'XTC', 'RAYE', 'AC/DC', 'ELO', 'D:REAM', 'N-TRANCE', 'JX', 'QFX', 'CJ', 'KRS', 'DMX', 'NYC', 'TV', 'OK']);
const SMALL = new Set(['FT', 'FEAT', 'AND', 'OF', 'THE', 'A', 'IN', 'ON', 'TO', 'FOR', 'VS', 'WITH', 'AT', 'BY', 'OR']);
// "A/ B/ C" credits read better as "A / B / C"; AC/DC and friends stay as they are.
const t2 = (s) => (/\/ |\w{4,}\/\w{3,}/.test(s) ? ' / ' : '/');
export function tidy(s) {
  const t = String(s).replace(/&#0?39;/g, "'").replace(/&amp;/g, '&').replace(/\s*\{.*?\}/g, '').replace(/\s*\/\s*/g, t2(s)).trim();
  if (t !== t.toUpperCase()) return t;
  return t.split(/(\s+|\/)/).map((w, i) => {
    if (KEEP.has(t) || KEEP.has(w.replace(/[(),!?]/g, ''))) return w;
    if (/^([A-Z]\.){2,}$/.test(w)) return w;  // B.B.E., R.E.M.
    const l = w.toLowerCase();
    if (i > 0 && SMALL.has(w)) return l;
    return l.replace(/^([^a-z0-9]*)([a-z])/, (_, a, b) => a + b.toUpperCase()).replace(/^(Mc)([a-z])/, (_, a, b) => a + b.toUpperCase()).replace(/-([a-z])/g, (_, c) => `-${c.toUpperCase()}`);
  }).join('');
}

export class Charts {
  constructor(file) {
    const raw = readJson(file, {});
    this.weeks = Object.values(raw).map((w) => ({
      week: w.week, year: +w.week.slice(0, 4),
      singles: (w.singles ?? []).filter((s) => s.title && s.artist).map((s) => ({ pos: s.pos, title: tidy(s.title), artist: tidy(s.artist) })),
    })).filter((w) => w.singles.length >= 8);
    this.songs = new Map();  // norm artist|title -> {title, artist, years:Set}
    this.titles = new Map(); // norm title -> Set of artists
    for (const w of this.weeks) for (const s of w.singles) {
      const k = `${norm(s.artist)}|${norm(s.title)}`;
      if (!this.songs.has(k)) this.songs.set(k, { title: s.title, artist: s.artist, years: new Set() });
      this.songs.get(k).years.add(w.year);
      const t = norm(s.title);
      this.titles.set(t, (this.titles.get(t) ?? new Set()).add(s.artist));
    }
  }
  get size() { return this.weeks.length; }
  // Find a song from the music library in the charts, allowing for "X" vs "X ft Y".
  find(artist, title) {
    const direct = this.songs.get(`${norm(artist)}|${norm(title)}`);
    if (direct) return direct;
    const t = norm(title);
    if (!t || !this.titles.has(t)) return null;
    for (const s of this.songs.values()) if (norm(s.title) === t && sameArtist(s.artist, artist)) return s;
    return null;
  }
  artistsNear(year, span = 4) {
    const out = new Set();
    for (const w of this.weeks) if (Math.abs(w.year - year) <= span) for (const s of w.singles) out.add(s.artist);
    return [...out];
  }
  draw(used, rnd = Math.random) {
    if (!this.weeks.length) return null;
    for (let i = 0; i < 60; i++) {
      const q = pick([this._numberOne, this._highest, this._whichYear, this._whoHad], rnd).call(this, rnd);
      if (q && !used.has(q.id)) return q;
    }
    return null;
  }
  _numberOne(rnd) {
    const w = pick(this.weeks, rnd); const top = w.singles.find((s) => s.pos === 1);
    if (!top) return null;
    const wrong = distinct(shuffle(w.singles.filter((s) => s !== top), rnd).map((s) => s.artist), [top.artist], sameArtist, 3);
    return wrong && make({ id: `c1:${w.week}`, say: 'chart:number1', category: 'Chart Attack', text: `Who was at number one in the UK chart for the week of ${longDate(w.week)}?`,
      right: top.artist, wrong, note: `It was “${top.title}”.` }, rnd);
  }
  _highest(rnd) {
    const w = pick(this.weeks, rnd);
    const four = shuffle(w.singles, rnd).slice(0, 4).sort((a, b) => a.pos - b.pos);
    if (new Set(four.map((s) => s.pos)).size < 4 || new Set(four.map((s) => s.title)).size < 4) return null;
    const label = (s) => `${s.title} – ${s.artist}`;
    if (four.some((s) => label(s).length > 55)) return null;
    return make({ id: `c2:${w.week}:${four[0].pos}${four[3].pos}`, say: 'chart:highest', category: 'Chart Attack', text: `Which of these was highest in the UK chart for the week of ${longDate(w.week)}?`,
      right: label(four[0]), wrong: four.slice(1).map(label), note: `It was number ${four[0].pos}.` }, rnd);
  }
  _whichYear(rnd) {
    const w = pick(this.weeks, rnd);
    const three = shuffle(w.singles, rnd).slice(0, 3);
    // A wrong year must not also be right for all three songs.
    const alsoRight = (y) => three.every((s) => this.find(s.artist, s.title)?.years.has(y));
    const wrong = nearYears(w.year, rnd).filter((y) => !alsoRight(y));
    if (wrong.length < 3) return null;
    return make({ id: `c3:${w.week}:${three.map((s) => s.pos).join('')}`, category: 'Name That Year', say: 'chart:year',
      text: `Which year were these all in the UK top ten? ${three.map((s) => `“${s.title}”`).join(', ')}`, right: w.year, wrong }, rnd);
  }
  _whoHad(rnd) {
    const w = pick(this.weeks, rnd); const s = pick(w.singles, rnd);
    if ([...this.titles.get(norm(s.title))].length > 1) return null; // a cover would make two answers right
    const wrong = distinct(shuffle(this.artistsNear(w.year), rnd), [s.artist], sameArtist, 3);
    return wrong && make({ id: `c4:${norm(s.title)}`, say: 'chart:who', category: 'Chart Attack', text: `Who had a UK top ten hit with “${s.title}” in ${w.year}?`, right: s.artist, wrong }, rnd);
  }
}

export function distinct(cands, taken, same, n) {
  const out = [];
  for (const c of cands) {
    if (c && ![...taken, ...out].some((t) => same(t, c))) out.push(c);
    if (out.length === n) return out;
  }
  return null;
}
export function nearYears(y, rnd, max = new Date().getFullYear()) {
  const c = [];
  for (let d = -7; d <= 7; d++) if (d && y + d <= max) c.push(y + d);
  return shuffle(c, rnd);
}
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const longDate = (w) => `${+w.slice(6)} ${MONTHS[+w.slice(4, 6) - 1]} ${w.slice(0, 4)}`;

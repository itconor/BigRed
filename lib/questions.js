// Mixes every question source together and remembers what has been asked,
// so the same question doesn't come back until the pile runs out.
import fs from 'node:fs';
import path from 'node:path';
import { readJson, writeJson, pick, shuffle, make } from './util.js';
import { MUSIC } from './songbook.js';

// Pack format, one per line:  Category | Question | Right | Wrong | Wrong | Wrong
// Add  | easy  on the end if a child could get it.
export function parsePack(text, source) {
  const out = [];
  text.split(/\r?\n/).forEach((line, n) => {
    if (!line.trim() || line.startsWith('#')) return;
    const f = line.split('|').map((s) => s.trim());
    const easy = f.length === 7 && f[6].toLowerCase() === 'easy'; if (easy) f.pop();
    if (f.length !== 6 || f.some((s) => !s)) throw new Error(`${source} line ${n + 1}: needs 6 parts split by |`);
    if (new Set(f.slice(2)).size !== 4) throw new Error(`${source} line ${n + 1}: two answers are the same`);
    out.push({ id: `p:${f[1]}`, category: f[0], text: f[1], right: f[2], wrong: f.slice(3), ...(easy ? { easy } : {}) });
  });
  return out;
}

export const FAMILY = 'Our Family';
const SCREEN = /films|cartoons|superheroes|wizards|sci-fi|action heroes|musicals|tv shows|telly/i;
export class Questions {
  constructor({ packDir, dataDir, charts, music, films = null, book = null, family = null, rnd = Math.random }) {
    this.packDir = packDir; this.charts = charts; this.music = music; this.book = book; this.films = films; this.family = family; this.recent = []; this.rnd = rnd;
    this.usedFile = path.join(dataDir, 'used.json'); this.ownDir = path.join(dataDir, 'packs');
    this.tdbFile = path.join(dataDir, 'opentdb.json');
    this.used = new Set(readJson(this.usedFile, []));
    this.mix = { general: true, charts: true, music: true, films: true };
    this.tdb = readJson(this.tdbFile, []);
    this.errors = [];
    this.loadPacks();
  }
  loadPacks() {
    this.pack = []; this.errors = [];
    // The ones that come with the game, then any of your own in data/packs.
    for (const dir of [this.packDir, this.ownDir].filter((d) => fs.existsSync(d))) for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.txt')).sort()) {
      try { this.pack.push(...parsePack(fs.readFileSync(path.join(dir, f), 'utf8').replace(/^\uFEFF/, ''), f)); }
      catch (e) { this.errors.push(e.message); }
    }
  }
  counts() { return { own: this.pack.length, opentdb: this.tdb.length, tracks: this.music.tracks.length, songs: this.book?.songs.length ?? 0, weeks: this.charts.size, used: this.used.size }; }
  written() { return [...this.pack, ...this.tdb]; }
  forget() { this.used.clear(); writeJson(this.usedFile, []); }

  // Up to four categories to offer, from different corners so there's something for everyone.
  topics({ audio = true, music = false, easy = null } = {}) {
    if (music) {
      const got = shuffle([...Object.keys(this.music.topics()), 'Name That Tune'], this.rnd).sort((a, b) => this.recent.lastIndexOf(a) - this.recent.lastIndexOf(b)).slice(0, 4);
      this.recent = [...this.recent, ...got].slice(-12); return shuffle(got, this.rnd);
    }
    const n = {}; const add = (t, k) => { n[t] = (n[t] ?? 0) + k; };
    for (const q of this.pack) if (q.category === 'Chart Hits' ? this.mix.charts : SCREEN.test(q.category) ? this.mix.films : this.mix.general) add(q.category, 1);
    if (this.mix.films && audio) for (const c of this.films?.ok() ?? []) for (const t of c.topics) add(t, 1);
    if (this.mix.general && this.tdb.length) add('Pot Luck', this.tdb.length);
    if (this.mix.charts && this.charts.size) add('Chart Hits', 99);
    if (this.mix.charts && this.book) for (const [t, k] of Object.entries(this.book.topics())) add(t, k);
    if (this.mix.music && audio && this.music.ready) { add('Name That Tune', 99); for (const [t, k] of Object.entries(this.music.topics())) add(t, k + 5); }
    if (audio && this.family?.count) add(FAMILY, this.family.count);
    // With children playing, leave out the two that are hardest on them.
    if (easy) { delete n['Chart Hits']; delete n['Pot Luck']; }
    const corner = (t) => (SCREEN.test(t) ? 'screen' : MUSIC.test(t) ? 'music' : 'other');
    const old = (t) => this.recent.lastIndexOf(t);            // least recently offered first
    const all = shuffle(Object.keys(n).filter((t) => t !== FAMILY && n[t] >= 6), this.rnd).sort((a, b) => old(a) - old(b));
    // Your own photos and questions are what everybody wants, so they turn up every other time.
    const got = n[FAMILY] >= 3 && !this.recent.slice(-4).includes(FAMILY) ? [FAMILY] : []; const used = { screen: 0, music: 0, other: 0 }, max = { screen: 2, music: 1, other: 1 };
    for (const t of all) if (got.length < 4 && used[corner(t)] < max[corner(t)]) { got.push(t); used[corner(t)]++; }
    for (const t of all) if (got.length < 4 && !got.includes(t)) got.push(t);
    if (easy) {
      // At least two of the four have plenty a child can answer.
      const fine = (t) => t === FAMILY || this.pack.filter((q) => q.easy && q.category === t).length >= 4;
      const spare = all.filter((t) => fine(t) && !got.includes(t));
      while (got.filter(fine).length < 2 && spare.length) { const i = got.findLastIndex((t) => !fine(t)); if (i < 0) got.push(spare.shift()); else got[i] = spare.shift(); }
    }
    this.recent = [...this.recent, ...got].slice(-12);
    return shuffle(got, this.rnd);
  }
  // One nobody has had yet. easy: 'some' leans towards the easy ones, 'all' only wants those.
  // Out of easy ones, a harder one nobody has had beats an easy one they've all heard.
  _fresh(all, easy) {
    const simple = easy ? all.filter((q) => q.easy) : [], pool = easy === 'all' && simple.length ? simple : all;
    const from = (list) => { const left = list.filter((q) => !this.used.has(q.id)); return left.length ? make(pick(left, this.rnd), this.rnd) : null; };
    const ids = new Set(pool.map((q) => q.id));
    return this._again(() => (easy === 'some' && this.rnd() < 0.7 ? from(simple) : null) ?? from(pool), (id) => ids.has(id));
  }
  // Had them all? Let the half that was asked longest ago come round again, never the ones just heard.
  // (A Set keeps the order things were added, so the first ones are the oldest.)
  _again(draw, mine) {
    for (;;) {
      const q = draw(); if (q) return q;
      const had = [...this.used].filter(mine); if (!had.length) return null;
      for (const id of had.slice(0, Math.ceil(had.length / 2))) this.used.delete(id);
    }
  }
  _written(topic, easy) { return this._fresh(topic === 'Pot Luck' ? this.tdb : this.pack.filter((q) => q.category === topic), easy); }
  _clip(topic = null) {
    if (!this.films) return null;
    const ids = new Set(this.films.ok(topic).map((c) => `v:${c.file}`));
    return this._again(() => this.films.draw(this.used, this.rnd, topic), (id) => ids.has(id));
  }
  _general(easy) { return this._fresh([...this.pack, ...this.tdb], easy); }
  // A song you can hear when there is one, otherwise a written question about the same music,
  // from the song list or a pack.
  _song(topic, audio, easy) {
    const again = (src, prefix, t) => (src ? this._again(() => src.draw(this.used, this.rnd, t), (id) => id.startsWith(prefix)) : null);
    const hear = () => (audio && this.mix.music ? again(this.music, 'm:', topic) : null), own = () => (this.pack.some((q) => q.category === topic) ? this._written(topic, easy) : null), list = () => again(this.book, 's:', topic), read = () => (this.rnd() < 0.5 ? own() ?? list() : list() ?? own());
    return this.rnd() < 0.75 ? hear() ?? read() : read() ?? hear();
  }
  // Everything asked already? Let that kind come round again rather than vanish.
  _recycled(source, prefix) {
    return this._again(() => source.draw(this.used, this.rnd), (id) => id.startsWith(prefix));
  }
  draw(want) {
    let q = this._draw(want);
    // Nobody small knows what year anything came out.
    for (let i = 0; want.easy && i < 4 && /:year$/.test(q?.say ?? ''); i++) q = this._draw(want);
    return q;
  }
  _draw({ audio, short = false, topic = null, music = false, easy = null }) {
    const src = [];
    if (topic === FAMILY) {
      const mine = () => (audio && this.family ? this._recycled(this.family, 'f:') : null), words = () => this._written(topic, easy);
      return this._take([...(this.rnd() < 0.75 ? [mine, words] : [words, mine]), () => this._general(easy)]);
    }
    if (music) return this._take([() => this.music.draw(this.used, this.rnd, topic, true), () => this._recycled(this.music, 'm:'), () => this._song(null, false), () => this._general(easy)]);
    if (topic === 'Name That Tune') return this._take([() => this._recycled(this.music, 'm:'), () => this._general(easy)]);
    if (topic === 'Chart Hits') {
      // Ones made from saved chart weeks, for anybody who has some, share the category with the written ones.
      const weeks = () => this._recycled(this.charts, 'c'), words = () => this._written(topic);
      return this._take([...(this.rnd() < 0.5 ? [weeks, words] : [words, weeks]), () => this._general(easy)]);
    }
    if (topic && topic !== 'Music' && MUSIC.test(topic)) return this._take([() => this._song(topic, audio, easy), () => this._general(easy)]);
    if (topic) {
      // About two clips for every written question, when there are clips.
      const clip = () => (audio && this.mix.films ? this._clip(topic) : null), words = () => this._written(topic, easy);
      return this._take(this.rnd() < 0.65 ? [clip, words, () => this._general(easy)] : [words, clip, () => this._general(easy)]);
    }
    // General knowledge gets a double share: chart questions are the hard ones.
    if (this.mix.general) src.push(() => this._general(easy), () => this._general(easy));
    if (this.mix.charts && !short) src.push(() => this._recycled(this.charts, 'c'));
    if (this.mix.charts && this.book) src.push(() => this._song(null, false));
    if (this.mix.music && audio) { src.push(() => this._recycled(this.music, 'm:'), () => this._recycled(this.music, 'm:')); }
    // Every source is tried before giving up; general knowledge is the safety net.
    if (this.mix.films && audio) src.push(() => this._clip(), () => this._clip());
    return this._take([...shuffle(src, this.rnd), () => this._general(easy)]);
  }
  _take(list) {
    for (const f of list) {
      const q = f();
      if (q) { this.used.add(q.id); writeJson(this.usedFile, [...this.used]); return q; }
    }
    return null;
  }

  // Open Trivia Database: free, CC BY-SA 4.0. One request per five seconds is their limit.
  async fetchTrivia(rounds = 4, wait = 5500) {
    const have = new Set(this.tdb.map((q) => q.id));
    const un = (s) => Buffer.from(s, 'base64').toString('utf8').trim();
    let added = 0;
    for (let i = 0; i < rounds; i++) {
      if (i) await new Promise((r) => setTimeout(r, wait));
      const r = await fetch(`https://opentdb.com/api.php?amount=50&type=multiple&encode=base64&difficulty=${i % 2 ? 'medium' : 'easy'}`, { signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error(`Open Trivia DB answered ${r.status}`);
      for (const x of (await r.json()).results ?? []) {
        const q = { id: `t:${un(x.question)}`, category: un(x.category).replace(/^.*?: /, ''), text: un(x.question), right: un(x.correct_answer), wrong: x.incorrect_answers.map(un) };
        if (q.wrong.length !== 3 || new Set([q.right, ...q.wrong]).size !== 4 || have.has(q.id)) continue;
        have.add(q.id); this.tdb.push(q); added++;
      }
      writeJson(this.tdbFile, this.tdb);
    }
    return added;
  }
}

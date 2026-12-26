// "Which film is this?" from short clips cut out of the family's own films (tools/make-clips.py).
import fs from 'node:fs';
import path from 'node:path';
import { readJson, writeJson, pick, shuffle, make } from './util.js';

export class Films {
  constructor(dir, libDir) {
    this.dir = dir; this.indexFile = path.join(dir, 'index.json'); this.binFile = path.join(dir, 'binned.json');
    this.grownUp = false; this.stamp = null; this.clips = [];
    this.titles = { film: read(path.join(libDir, 'films.txt')), tv: read(path.join(libDir, 'shows.txt')) };
    this.load();
  }
  // The list grows while clips are being made, so look again whenever it changes.
  load() {
    let t = null; try { t = fs.statSync(this.indexFile).mtimeMs; } catch { /* none yet */ }
    if (t === this.stamp) return;
    this.stamp = t;
    const binned = new Set(readJson(this.binFile, []));
    this.clips = readJson(this.indexFile, []).filter((c) => /^[\w-]+\.mp4$/.test(c.file) && !binned.has(c.file) && fs.existsSync(path.join(this.dir, c.file)))
      // The lists are what counts, so changing a category or a rating there needs no new clips.
      .map((c) => ({ ...c, ...this.titles[c.kind]?.find((t) => t.folder === c.folder) }));
  }
  ok(topic = null) { this.load(); return this.clips.filter((c) => (this.grownUp || c.cert !== 'A') && (!topic || c.topics.includes(topic))); }
  counts() { this.load(); return { clips: this.clips.length, titles: new Set(this.clips.map((c) => c.title)).size, grownUp: this.clips.filter((c) => c.cert === 'A').length }; }
  bin(file) {
    const all = new Set(readJson(this.binFile, [])); all.add(path.basename(file)); writeJson(this.binFile, [...all]);
    this.stamp = undefined; this.load();
  }
  draw(used, rnd = Math.random, topic = null) {
    const left = this.ok(topic).filter((c) => !used.has(`v:${c.file}`));
    if (!left.length) return null;
    // Another scene from something they saw a few minutes ago feels like the same question again.
    const from = new Map(this.clips.map((c) => [`v:${c.file}`, c.folder]));
    const lately = new Set([...used].filter((id) => from.has(id)).slice(-60).map((id) => from.get(id)));
    const other = left.filter((c) => !lately.has(c.folder));
    const c = pick(other.length ? other : left, rnd);
    const base = { id: `v:${c.file}`, category: topic ?? (c.kind === 'tv' ? 'TV Shows' : 'Films'), audio: { file: path.join(this.dir, c.file), at: 0, video: true }, note: `${c.title}${c.year ? ` (${c.year})` : ''}` };
    if (c.year && rnd() < 0.2) {
      const now = new Date().getFullYear();
      const years = shuffle([-7, -5, -4, -3, 3, 4, 5, 7], rnd).map((d) => c.year + d).filter((y) => y <= now);
      return make({ ...base, say: 'clip:year', text: `What year did this film come out?`, note: base.note, right: c.year, wrong: years }, rnd);
    }
    // Wrong answers come from the same category, and never from the same series: a
    // random minute of one Harry Potter film can't fairly be told from another.
    const all = shuffle(this.titles[c.kind].filter((t) => t.series !== c.series && t.title !== c.title), rnd);
    const near = (t) => (topic && t.topics.includes(topic) ? 0 : t.topics.some((x) => c.topics.includes(x)) ? 1 : 2);
    const wrong = []; const seen = new Set();
    for (const t of all.sort((a, b) => near(a) - near(b))) { if (seen.has(t.series) || wrong.includes(t.title)) continue; seen.add(t.series); wrong.push(t.title); if (wrong.length === 3) break; }
    if (wrong.length < 3) return null;
    return make({ ...base, say: c.kind === 'tv' ? 'clip:tv' : 'clip:film', text: c.kind === 'tv' ? 'Which TV show is this?' : 'Which film is this?', right: c.title, wrong }, rnd);
  }
}
function read(file) {
  return fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#')).map((l) => {
    const [folder, topics, cert, series, shown, year, aka] = l.split('|').map((x) => x.trim());
    const y = year || folder.match(/\((\d{4})\)$/)?.[1];
    return { folder, cert, year: y && file.endsWith('films.txt') ? +y : null, topics: topics.split(','), series: series || folder, title: shown || folder.replace(/ \(\d*\)$/, ''), aka: aka ? aka.split(';').map((x) => x.trim()) : [] };
  });
}

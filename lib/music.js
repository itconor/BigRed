// Finds songs in a music folder, whatever state its tags are in, and turns them into questions you listen to.
import fs from 'node:fs/promises';
import path from 'node:path';
import { parseFile } from 'music-metadata';
import { readJson, writeJson, pick, shuffle, norm, sameArtist, make } from './util.js';
import { Songbook, songKey, farYears, distinct, same } from './songbook.js';

const EXT = new Set(['.mp3', '.m4a', '.aac', '.flac', '.ogg', '.opus', '.wav']);
// Copies by somebody else would make the right answer wrong.
const FAKE = /\b(karaoke|tribute|in the style of|originally performed|made famous|backing track|instrumental|8-?bit|lullaby|cover version|nightcore|interview|audiobook|podcast)\b/i;
const NOBODY = /^(various( artists)?|va|unknown( artist)?|artist|track ?\d*|soundtrack|ost|\d+)$/i;

export const cleanTitle = (t) => String(t).replace(/^[-–\s]+(?=\S)/, '').replace(/\s*[([][^)\]]*(remaster|edit|version|\bmix\b|remix|mono|stereo|live|explicit|feat|ft\.|with |deluxe|bonus|official|audio|video|lyric|hd|hq|\bfrom\b|session)[^)\]]*[)\]]/gi, '')
  .replace(/\s+-\s+.*(remaster|edit|version|mix|mono|stereo|live).*$/i, '').replace(/\s+(feat|ft)\.? .*$/i, '').trim();
const cleanArtist = (a) => String(a).replace(/\s*[([]?\b(feat|ft|featuring)\b\.? .*$/i, '').replace(/\s*[;/]\s*(?=\S+ ?\S*$).*$/, (x) => (/;/.test(x) ? '' : x)).trim();
const shouty = (s) => (s === s.toUpperCase() && /[A-Z]{4}/.test(s) ? s.toLowerCase().replace(/(^|[\s(-])\p{L}/gu, (c) => c.toUpperCase()) : s);

// Work out artist and title from "03 - Queen - Bohemian Rhapsody.mp3", or from the folder it is in.
export function fromName(file, book, root = '') {
  // "7 Years" and "50 Cent" start with numbers of their own, so try the name whole before taking a track number off.
  const whole = byName(file, book, root, false);
  return whole && book?.knows(whole.artist) && (/^\d/.test(whole.artist) || book.find(whole.artist, cleanTitle(whole.title))) ? whole : byName(file, book, root, true);
}
function byName(file, book, root, numbered) {
  const tidy = (s) => s.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  let s = tidy(path.basename(file, path.extname(file))); if (numbered) s = s.replace(/^(\d{1,3}|[A-D]\d{1,2})(\s*[-.)]+\s*|\s+(?=\S))/, '');
  const bits = s.split(/\s+[-–—]\s+/).map((x) => x.trim()).filter((x) => x && !/^\d{1,3}$/.test(x));
  if (bits.length === 1 && /^[^\s-]+(-[^\s-]+)+$/.test(tidy(path.basename(file, path.extname(file))).replace(/ /g, '')) && s.includes('-')) bits.splice(0, 1, ...s.split('-').map((x) => x.trim()));
  if (bits.length >= 2) {
    const [a, b] = [bits.at(-2), bits.at(-1)];
    // Some collections write it the other way round. The songbook settles it.
    if (book && !book.find(a, cleanTitle(b)) && book.find(b, cleanTitle(a))) return { artist: b, title: a };
    return { artist: bits.length > 2 && !NOBODY.test(bits[0]) && !book?.find(a, cleanTitle(b)) ? bits[0] : a, title: b };
  }
  const up = path.relative(root, path.dirname(file)).split(path.sep).filter((x) => x && x !== '..').map(tidy);
  // Artist/Album/Song, or "Artist - Album"/Song.
  for (const artist of [...up.map((d) => d.split(/\s+-\s+/)[0]), ...up]) if (book?.find(artist, cleanTitle(s))) return { artist, title: s };
  const guess = up.length >= 2 ? up.at(-2) : up[0]?.split(/\s+-\s+/)[0];
  return guess && up.length && /\s-\s/.test(up.at(-1)) ? { artist: up.at(-1).split(/\s+-\s+/)[0], title: s } : up.length >= 2 ? { artist: guess, title: s } : null;
}

const slashes = (s) => s.replace(/\\/g, '/');
// File names lose their apostrophes: "don_t_stop" is "don't stop" and "lola_s_theme" is "lola's theme".
export const apostrophes = (s) => (/['’]/.test(s) ? s : s.replace(/\b(can|don|won|isn|didn|doesn|ain|wasn|aren|couldn|wouldn|shouldn|haven|hasn|weren) t\b/gi, "$1't")
  .replace(/\b(i) (m|ve|ll|d)\b/gi, "$1'$2").replace(/\b(you|we|they|could|would|should) (re|ve|ll)\b/gi, "$1'$2").replace(/\b([a-z]{2,}) s\b(?! club)/gi, "$1's"));
const small = (s) => (s === s.toLowerCase() && /[a-z]/.test(s) ? s.replace(/(^|[\s("/.&-])\p{L}/gu, (c) => c.toUpperCase()) : shouty(s));
// "Jonas Blue/Dakota/Some Writer": the first is the one people would say. AC/DC stays whole.
const parts = (a) => { const p = a.split(/\s*\/\s*/).filter(Boolean); return p.length > 1 && p[0].length > 3 ? p : [a]; };

const era = (y) => (y < 2000 ? `${String(y).slice(2, 3)}0s Music` : `${String(y).slice(0, 3)}0s Music`);
// A song in a folder called "90s", "1990s" or "10s Hits" belongs with that decade.
function fromFolder(file) {
  const m = /(?:^|\/)(?:[^/]*\s)?(19|20)?([0-2]0|[5-9]0)'?s(?=[\s/]|$)[^/]*(?:\/[^/]+){0,2}$/i.exec(path.dirname(file).replace(/\\/g, '/'));
  return m ? [era(+m[2] >= 50 ? 1900 + +m[2] : 2000 + +m[2])] : [];
}

export class Music {
  constructor(cacheFile, charts, book = new Songbook('')) {
    this.cacheFile = cacheFile; this.charts = charts; this.book = book;
    const c = readJson(cacheFile, { root: '', tracks: [] });
    this.root = c.root; this.v = c.v; this.folder = c.tracks; this.plex = c.plex ?? []; this.away = false; this._both();
    this.scan = { running: false, found: 0, done: 0, skipped: 0, error: null };
  }
  // Songs from the folder and from Plex, leaving Plex out while it can't be reached.
  _both() { this._take([...this.folder, ...(this.away ? [] : this.plex)]); }
  setAway(v) { this.away = v; this._both(); }
  _save() {
    const slim = ({ file, mtime, from, artist, title, dur }) => ({ file, mtime, from, artist, title, dur });
    writeJson(this.cacheFile, { v: this.v, root: this.root, tracks: this.folder.map(slim), plex: this.plex.map(slim) });
  }
  // Too short, karaoke, or no way to tell what it is.
  fits(t) { return !!t.artist && !!t.title && !t.fake && !NOBODY.test(t.artist) && !NOBODY.test(t.title) && !(t.dur && (t.dur < 60 || t.dur > 1200)); }
  async rescanPlex(plex) {
    if (this.scan.running) return;
    this.scan = { running: true, found: 0, done: 0, skipped: 0, error: null };
    try {
      const all = await plex.songs((n) => { this.scan.found = n; }), out = [];
      this.scan.found = all.length;
      for (const x of all) {
        this.scan.done++;
        if (!EXT.has(path.extname(x.file).toLowerCase())) { this.scan.skipped++; continue; }
        let artist = cleanArtist(x.artist.trim()), title = cleanTitle(x.title);
        if (!artist || !title || NOBODY.test(artist) || NOBODY.test(title)) { const g = x.root ? fromName(slashes(x.from), this.book, slashes(x.root)) : fromName(path.posix.basename(slashes(x.from)), this.book); if (g) { artist = cleanArtist(g.artist); title = cleanTitle(g.title); } }
        const t = { file: x.file, from: x.from, artist, title, dur: x.dur, fake: FAKE.test(`${x.title} ${x.artist} ${x.albumArtist} ${x.album} ${path.posix.basename(slashes(x.from))}`) };
        if (this.fits(t)) out.push(t); else this.scan.skipped++;
      }
      this.plex = out; this._both(); this._save();
    } catch (e) { this.scan.error = e.friendly ? e.message : 'Plex sent something we couldn’t read'; if (!e.friendly) console.error('Plex music:', e.message); } finally { this.scan.running = false; }
  }
  dropPlex() { this.plex = []; this._both(); this._save(); }
  // Keep one copy of each song, preferring the best-known version of the facts.
  _take(list) {
    const by = new Map();
    for (const x of list) {
      const all = this.book.knows(x.artist) ? [x.artist] : parts(x.artist), title = apostrophes(x.title).replace(/^[-–\s]+(?=\S)/, '');
      const t = { ...x, title, artist: apostrophes(all[0]), others: all.slice(1) };
      const hit = this.book.find(all.slice(0, 2).join(' and '), title) ?? this.book.find(t.artist, title), chart = hit ? null : this.charts.find(t.artist, t.title);
      const k = hit ? `${norm(hit.artist)}|${songKey(hit.title)}` : `${norm(t.artist)}|${songKey(t.title)}`;
      if (by.has(k)) continue;
      const year = hit ? (hit.tags.includes('noyear') || this.book.sung(hit.title).length > 1 ? null : hit.year) : chart ? Math.min(...chart.years) : null;
      by.set(k, { ...t, name: hit ? { artist: hit.artist, title: hit.title } : { artist: small(t.artist), title: small(t.title) }, known: !!hit, year, chart: chart ? [...chart.years] : null,
        topics: hit ? hit.topics : year ? [era(year)] : fromFolder(t.from ?? t.file) });
    }
    this.tracks = [...by.values()];
    this.mine = {}; for (const t of this.tracks) for (const x of t.topics) this.mine[x] = (this.mine[x] ?? 0) + 1;
  }
  async rescan(root) {
    if (this.scan.running) return;
    this.scan = { running: true, found: 0, done: 0, skipped: 0, error: null };
    try {
      if (!(await fs.stat(root)).isDirectory()) throw new Error('That is a file, not a folder');
      const old = new Map(this.v === 2 ? this.folder.map((t) => [t.file, t]) : []);
      const files = [], seen = new Set();
      const walk = async (dir, deep = 0) => {
        if (deep > 10) return;
        let list;
        try { const real = await fs.realpath(dir); if (seen.has(real)) return; seen.add(real); list = await fs.readdir(dir, { withFileTypes: true }); }
        catch (e) { if (dir === root) throw e; return; }
        for (const e of list) {
          if (e.name.startsWith('.') || e.name.startsWith('$')) continue;
          const f = path.join(dir, e.name);
          let isDir = e.isDirectory();
          if (e.isSymbolicLink()) { try { isDir = (await fs.stat(f)).isDirectory(); } catch { continue; } }
          if (isDir) await walk(f, deep + 1);
          else if (EXT.has(path.extname(e.name).toLowerCase())) { files.push(f); this.scan.found++; }
        }
      };
      await walk(root);
      const out = [];
      let i = 0;
      const worker = async () => {
        while (i < files.length) {
          const n = i++, file = files[n];
          try {
            const mtime = (await fs.stat(file)).mtimeMs;
            let t = old.get(file);
            if (!t || t.mtime !== mtime) {
              let c = {}, dur = null, real = false;
              try { const m = await parseFile(file, { skipCovers: true }); c = m.common; dur = m.format.duration ?? null; real = !!m.format.sampleRate; } catch { /* the name may still tell us */ }
              let artist = cleanArtist(c.artist?.trim() ?? ''), title = cleanTitle(c.title ?? '');
              if (!artist || !title || NOBODY.test(artist) || NOBODY.test(title)) { const g = fromName(file, this.book, root); if (g) { artist = cleanArtist(g.artist); title = cleanTitle(g.title); } }
              t = { file, mtime, artist, title, dur, fake: !real || FAKE.test(`${c.title ?? ''} ${c.artist ?? ''} ${c.album ?? ''} ${path.basename(file)}`) };
            }
            if (this.fits(t)) out.push([n, t]);
            else this.scan.skipped++;
          } catch { this.scan.skipped++; }
          this.scan.done++;
        }
      };
      await Promise.all(Array.from({ length: 6 }, worker));
      this.root = root; this.v = 2;
      this.folder = out.sort((a, b) => a[0] - b[0]).map(([, t]) => t); this._both(); this._save();
    } catch (e) {
      this.scan.error = e.code === 'ENOENT' ? 'That folder was not found on this machine' : e.code === 'EACCES' || e.code === 'EPERM' ? 'This machine is not allowed to read that folder' : e.message;
    } finally { this.scan.running = false; }
  }
  coverage() {
    const have = new Set(this.tracks.filter((t) => t.known).map((t) => this.book.find(t.name.artist, t.name.title)));
    return { have: have.size, of: this.book.songs.length, other: this.tracks.length - have.size, missing: this.book.songs.filter((s) => !have.has(s)) };
  }
  get ready() { return this.tracks.length >= 8; }
  topics() { return Object.fromEntries(Object.entries(this.mine).filter(([, n]) => n >= 4)); }
  draw(used, rnd = Math.random, topic = null, intro = false) {
    const all = topic && topic !== 'Name That Tune' ? this.tracks.filter((t) => t.topics.includes(topic)) : this.tracks;
    if (all.length < 4 || this.tracks.length < 4) return null;
    const known = all.filter((t) => t.known);
    for (let i = 0; i < 80; i++) {
      // Songs everybody knows come up most, or it's just a memory test of somebody's hard drive.
      const t = known.length >= 4 && rnd() < 0.8 ? pick(known, rnd) : pick(all, rnd), { artist, title } = t.name;
      const id = `m:${norm(artist)}|${songKey(title)}`;
      if (used.has(id)) continue;
      const kind = pick(intro ? ['artist', 'title'] : t.year ? ['artist', 'artist', 'title', 'title', 'year', 'also', 'fast', 'slow', 'back'] : ['artist', 'artist', 'title', 'title', 'also', 'fast', 'slow', 'back'], rnd);
      const audio = { file: t.file, at: intro ? 0.004 : 0.2 + rnd() * 0.3, ...(['fast', 'slow', 'back'].includes(kind) ? { trick: kind } : {}) };
      const base = { id, audio, category: topic ?? t.topics[0] ?? 'Name That Tune', note: `${artist} – ${title}${t.year ? ` (${t.year})` : ''}` };
      if (kind === 'year') {
        const wrong = farYears(t.year, rnd).filter((y) => !t.chart?.includes(y));
        if (wrong.length >= 3) return make({ ...base, say: 'tune:year', text: 'What year is this from?', right: t.year, wrong }, rnd);
      } else if (kind === 'artist' || kind === 'fast') {
        const alsoBy = [artist, ...(t.others ?? []), ...this.book.sung(title).map((s) => s.artist)];
        const near = t.known ? this.book.actsNear(this.book.find(artist, title), rnd) : shuffle(this.tracks, rnd).map((o) => o.name.artist);
        const wrong = distinct([...near, ...shuffle(this.tracks, rnd).map((o) => o.name.artist)], alsoBy, same, 3);
        if (wrong) return make({ ...base, say: `tune:${kind}`, text: kind === 'fast' ? 'Who is this, in a terrible hurry?' : 'Who is this?', right: artist, wrong }, rnd);
      } else if (kind === 'also') {
        const theirs = (a) => sameArtist(a, artist), more = [...this.book.songs, ...this.tracks.map((o) => o.name)].filter((s) => theirs(s.artist) && songKey(s.title) !== songKey(title));
        if (!more.length) continue;
        const right = pick(more, rnd).title, near = this.book.songs.filter((s) => !t.year || Math.abs(s.year - t.year) < 9);
        const wrong = distinct(shuffle(near, rnd).filter((s) => !theirs(s.artist) && !this.book.sung(s.title).some((x) => theirs(x.artist))).map((s) => s.title), [right, title], (a, b) => songKey(a) === songKey(b), 3);
        if (wrong) return make({ ...base, say: 'tune:also', text: 'Which of these is by the same act?', right, wrong }, rnd);
      } else {
        const others = shuffle(this.tracks, rnd).map((o) => o.name), mates = others.filter((o) => sameArtist(o.artist, artist)).slice(0, 1);
        const like = this.book.songs.filter((s) => s.topics.some((x) => t.topics.includes(x)));
        const wrong = distinct([...mates, ...shuffle(like, rnd), ...others].map((o) => o.title), [title], (a, b) => songKey(a) === songKey(b), 3);
        const text = { title: 'What is this song called?', slow: 'Somebody’s flat battery. What’s the song?', back: 'It’s playing backwards! What’s the song?' }[kind];
        if (wrong) return make({ ...base, say: `tune:${kind}`, text, right: title, wrong }, rnd);
      }
    }
    return null;
  }
}

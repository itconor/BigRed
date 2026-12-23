// Scans a music folder for tagged songs and turns them into "name that tune" questions.
import fs from 'node:fs/promises';
import path from 'node:path';
import { parseFile } from 'music-metadata';
import { readJson, writeJson, pick, shuffle, norm, sameArtist, make } from './util.js';
import { distinct, nearYears } from './charts.js';

const EXT = new Set(['.mp3', '.m4a', '.aac', '.flac', '.ogg', '.opus', '.wav']);

export const cleanTitle = (t) => String(t).replace(/\s*[([][^)\]]*(remaster|edit|version|mix|mono|stereo|live|explicit|feat|ft\.|deluxe|bonus)[^)\]]*[)\]]/gi, '')
  .replace(/\s+-\s+.*(remaster|edit|version|mix|mono|stereo|live).*$/i, '').trim();

export class Music {
  constructor(cacheFile, charts) {
    this.cacheFile = cacheFile; this.charts = charts;
    const c = readJson(cacheFile, { root: '', tracks: [] });
    this.root = c.root; this.tracks = c.tracks;
    this.scan = { running: false, found: 0, done: 0, skipped: 0, error: null };
  }
  async rescan(root) {
    if (this.scan.running) return;
    this.scan = { running: true, found: 0, done: 0, skipped: 0, error: null };
    try {
      if (!(await fs.stat(root)).isDirectory()) throw new Error('That is a file, not a folder');
      const old = new Map(this.tracks.map((t) => [t.file, t]));
      const files = [];
      const walk = async (dir) => {
        let list;
        try { list = await fs.readdir(dir, { withFileTypes: true }); }
        catch (e) { if (dir === root) throw e; return; }
        for (const e of list) {
          if (e.name.startsWith('.')) continue;
          const f = path.join(dir, e.name);
          if (e.isDirectory()) await walk(f);
          else if (EXT.has(path.extname(e.name).toLowerCase())) { files.push(f); this.scan.found++; }
        }
      };
      await walk(root);
      const out = [];
      let i = 0;
      const worker = async () => {
        while (i < files.length) {
          const file = files[i++];
          try {
            const mtime = (await fs.stat(file)).mtimeMs;
            let t = old.get(file);
            if (!t || t.mtime !== mtime) {
              const m = await parseFile(file, { skipCovers: true });
              t = { file, mtime, artist: m.common.artist?.trim() ?? '', title: cleanTitle(m.common.title ?? ''), dur: m.format.duration ?? null };
            }
            if (t.artist && t.title && !/^(various|unknown)/i.test(t.artist) && !(t.dur && t.dur < 45)) out.push(t);
            else this.scan.skipped++;
          } catch { this.scan.skipped++; }
          this.scan.done++;
        }
      };
      await Promise.all(Array.from({ length: 6 }, worker));
      this.root = root; this.tracks = out;
      writeJson(this.cacheFile, { root, tracks: out });
    } catch (e) {
      this.scan.error = e.code === 'ENOENT' ? 'That folder was not found on this machine' : e.code === 'EACCES' || e.code === 'EPERM' ? 'This machine is not allowed to read that folder' : e.message;
    } finally { this.scan.running = false; }
  }
  // Chart hits we own, and the ones still to find.
  coverage() {
    const have = new Set();
    for (const t of this.tracks) { const s = this.charts.find(t.artist, t.title); if (s) have.add(s); }
    const missing = [...this.charts.songs.values()].filter((s) => !have.has(s));
    return { have: have.size, missing };
  }
  draw(used, rnd = Math.random) {
    if (this.tracks.length < 4) return null;
    for (let i = 0; i < 60; i++) {
      const t = pick(this.tracks, rnd);
      const key = `m:${norm(t.artist)}|${norm(t.title)}`;
      if (used.has(key)) continue;
      const hit = this.charts.find(t.artist, t.title);
      const year = hit ? Math.min(...hit.years) : null;
      const kinds = hit ? ['artist', 'title', 'year'] : ['artist', 'title'];
      const kind = pick(kinds, rnd);
      const audio = { file: t.file, at: 0.2 + rnd() * 0.3 };
      const note = `${t.artist} – ${t.title}${year ? ` (${year})` : ''}`;
      const base = { id: key, category: 'Name That Tune', audio, note };
      if (kind === 'year') {
        const wrong = nearYears(year, rnd).filter((y) => !hit.years.has(y));
        return make({ ...base, say: 'tune:year', category: 'Name That Year', text: 'What year was this in the UK top ten?', right: year, wrong }, rnd);
      }
      const others = shuffle(this.tracks, rnd);
      if (kind === 'artist') {
        // Same-era artists make harder wrong answers; the library is the fallback.
        const pool = [...(year ? shuffle(this.charts.artistsNear(year), rnd) : []), ...others.map((o) => o.artist), ...shuffle(this.charts.artistsNear(2004, 14), rnd)];
        const wrong = distinct(pool, [t.artist], sameArtist, 3);
        if (wrong) return make({ ...base, say: 'tune:artist', text: 'Who is this?', right: t.artist, wrong }, rnd);
      } else {
        const pool = [...others.filter((o) => sameArtist(o.artist, t.artist)).slice(0, 2), ...others].map((o) => o.title);
        const wrong = distinct(pool, [t.title], (a, b) => norm(a) === norm(b), 3);
        if (wrong) return make({ ...base, say: 'tune:title', text: 'What is this song called?', right: t.title, wrong }, rnd);
      }
    }
    return null;
  }
}

// Makes the "Which film is this?" clips on this machine, from films and shows found by finder.js.
// Everything it reads stays untouched; clips go in data/clips. tools/make-clips.py does the same over ssh.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { readJson, writeJson, pick, shuffle } from './util.js';
import { walk, sort } from './finder.js';
import { isPlex } from './plex.js';

// The copy that comes with the game, or else whatever is installed on the machine.
const own = await import('ffmpeg-static').then((m) => m.default, () => null);

const SECS = 12, EACH = { film: 2, tv: 4 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// What ffmpeg says about a file: how long it is, and its tracks.
export function describe(text) {
  const d = text.match(/Duration: (\d+):(\d\d):(\d\d(?:\.\d+)?)/);
  const streams = [...text.matchAll(/^\s*Stream #0:(\d+)(?:\[\w+\])?(?:\((\w+)\))?: (Video|Audio): (.*)$/gm)].map(([, i, lang, type, rest]) =>
    ({ index: +i, type: type.toLowerCase(), lang: lang ?? 'und', hdr: /\b(smpte2084|arib-std-b67)\b/.test(rest), picture: rest.includes('(attached pic)'), comment: rest.includes('(comment)') }));
  return { dur: d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : NaN, streams };
}
const why = (e) => (e.code === 'ENOENT' ? 'That folder was not found on this machine' : e.code === 'EACCES' || e.code === 'EPERM' ? 'This machine is not allowed to read that folder' : e.message);

export class ClipMaker {
  constructor({ dataDir, films, playing = () => false, minSize, plex = null, port = 0 }) {
    this.plex = plex; this.port = port;
    this.minSize = minSize; this.films = films; this.playing = playing; this.dir = path.join(dataDir, 'clips'); this.file = path.join(dataDir, 'films-found.json');
    const f = readJson(this.file, null);
    this.found = f?.v === 1 ? f : { v: 1, roots: { film: '', tv: '' }, got: [], maybe: [], other: 0, either: [], at: null };
    this.scan = { running: false, seen: 0, error: null };
    this.batch = { running: false, waiting: false, done: 0, total: 0, made: 0, now: '', message: '' };
    this.kids = new Set(); this.ready = null; this.halt = false;
  }
  async rescan(roots) {
    if (this.scan.running || this.batch.running) return;
    this.scan = { running: true, seen: 0, error: null };
    try {
      const r = { got: [], maybe: [], other: 0, either: [] };
      let before = 0;
      for (const kind of ['film', 'tv']) {
        const mine = this.plex?.on && this.plex.libs(kind).length;
        if (!roots[kind] && !mine) continue;
        let files = [];
        if (roots[kind]) try { files = await walk(roots[kind], { minSize: this.minSize, onFound: (n) => { this.scan.seen = before + n; }, stopped: () => this.halt }); }
        catch (e) { throw new Error(`${kind === 'film' ? 'Films' : 'TV shows'}: ${why(e)}`); }
        before += files.length;
        if (mine) try { const more = await this.plex.titles(kind, (n) => { this.scan.seen = before + n; }); files.push(...more); before += more.length; }
          catch (e) { throw new Error(`Plex: ${e.friendly ? e.message : 'sent something we couldn’t read'}`); }
        const s = sort(kind, files, this.films.titles[kind]);
        // Only now ask Plex for episodes, and only of shows we know.
        for (const list of kind === 'tv' && mine ? [s.got, s.maybe] : []) for (const e of list) {
          const ours = e.files.filter((f) => !f.startsWith('plex-show:'));
          if (!ours.length) for (const f of e.files) ours.push(...await this.plex.episodes(f.slice(10)));
          e.files = ours;
        }
        s.got = s.got.filter((e) => e.files.length); s.maybe = s.maybe.filter((e) => e.files.length);
        r.got.push(...s.got); r.maybe.push(...s.maybe); r.other += s.other; r.either.push(...s.either);
      }
      this.found = { v: 1, roots, ...r, at: Date.now() };
      writeJson(this.file, this.found);
    } catch (e) { this.scan.error = e.message; } finally { this.scan.running = false; }
  }
  dropPlex() {
    const keep = (l) => l.filter((e) => !e.files.some(isPlex));
    this.found.got = keep(this.found.got); this.found.maybe = keep(this.found.maybe); writeJson(this.file, this.found);
  }
  info(e) { return this.films.titles[e.kind].find((t) => t.folder === e.folder); }
  have() {
    const n = new Map();
    for (const c of readJson(path.join(this.dir, 'index.json'), [])) n.set(`${c.kind}:${c.folder}`, (n.get(`${c.kind}:${c.folder}`) ?? 0) + 1);
    return n;
  }
  // What pressing the button would do. Grown-up titles wait until Setup lets them in.
  plan(maybe = false) {
    const have = this.have(), all = [...this.found.got, ...(maybe ? this.found.maybe : [])].filter((e) => this.info(e));
    const allowed = all.filter((e) => this.films.grownUp || this.info(e).cert !== 'A');
    return { todo: allowed.map((e) => ({ ...e, need: EACH[e.kind] - (have.get(`${e.kind}:${e.folder}`) ?? 0) })).filter((e) => e.need > 0), held: all.length - allowed.length };
  }
  state() {
    const f = this.found, p = this.plan(), m = this.plan(true);
    const total = (k) => this.films.titles[k].length, got = (k) => f.got.filter((e) => e.kind === k).length;
    return { roots: f.roots, scanned: !!f.at, scan: this.scan, batch: this.batch, other: f.other, either: f.either ?? [], held: p.held,
      film: { got: got('film'), of: total('film') }, tv: { got: got('tv'), of: total('tv') },
      clips: p.todo.reduce((n, e) => n + e.need, 0), clipsWithMaybe: m.todo.reduce((n, e) => n + e.need, 0),
      maybe: f.maybe.map((e) => ({ title: e.title, file: isPlex(e.files[0]) ? 'on Plex' : path.basename(e.files[0]) })) };
  }
  run(cmd, args, limit = 300_000) {
    return new Promise((resolve, reject) => {
      const k = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
      this.kids.add(k);
      if (k.pid) try { os.setPriority(k.pid, os.constants.priority.PRIORITY_LOW); } catch { /* not vital */ }
      let out = '', err = '';
      const t = setTimeout(() => k.kill('SIGKILL'), limit);
      k.stdout.on('data', (d) => { out += d; }); k.stderr.on('data', (d) => { err += d; });
      const end = () => { clearTimeout(t); this.kids.delete(k); };
      k.on('error', (e) => { end(); reject(e); }); k.on('close', (code) => { end(); resolve({ code, out, err }); });
    });
  }
  async check() {
    if (this.ready) return;
    for (const c of [own, 'ffmpeg'].filter(Boolean)) {
      try {
        if ((await this.run(c, ['-version'], 15_000)).code) continue;
        this.zscale = / zscale /.test((await this.run(c, ['-hide_banner', '-filters'], 15_000)).out); this.ffmpeg = c; this.ready = true; return;
      } catch { /* try the next one */ }
    }
    throw new Error('FFmpeg didn’t install with the game. Run npm install again, or install it from ffmpeg.org, then restart the game.');
  }
  async make(maybe = false) {
    if (this.batch.running || this.scan.running) return;
    this.halt = false;
    const b = this.batch = { running: true, waiting: false, done: 0, total: 0, made: 0, now: '', message: '' };
    const failed = [];
    try {
      await this.check();
      fs.mkdirSync(this.dir, { recursive: true });
      const { todo } = this.plan(maybe);
      b.total = todo.reduce((n, e) => n + e.need, 0);
      // One from each title first, so there's variety long before it finishes.
      const jobs = [];
      for (let i = 0; i < Math.max(0, ...todo.map((e) => e.need)); i++) jobs.push(...shuffle(todo.filter((e) => e.need > i)));
      for (const e of jobs) {
        // Films are heavy going, so leave the machine alone while people are playing.
        while (this.playing() && !this.halt) { b.waiting = true; await sleep(2000); }
        b.waiting = false;
        if (this.halt) break;
        b.now = e.title;
        if (!failed.includes(e.title)) { if (await this.one(e)) b.made++; else if (!this.halt) failed.push(e.title); }
        if (!this.halt) b.done++;
      }
      const f = failed.length ? ` No usable clip from ${failed.slice(0, 5).join(', ')}${failed.length > 5 ? ` and ${failed.length - 5} more` : ''}.` : '';
      b.message = `${this.halt ? 'Stopped' : 'Finished'}. Made ${b.made} ${b.made === 1 ? 'clip' : 'clips'}.${f}`;
    } catch (e) { b.message = e.code === 'ENOSPC' ? 'The disk is full.' : e.message; } finally { b.running = false; b.waiting = false; b.now = ''; }
  }
  stop() { this.halt = true; for (const k of this.kids) k.kill('SIGKILL'); }
  async one(e) {
    const t = this.info(e), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bigred-'));
    try {
      for (let tries = 0; tries < 6 && !this.halt; tries++) {
        const from = pick(e.files), src = isPlex(from) ? this.plex.address(from, this.port) : from;
        if (isPlex(from) && (!this.plex.on || this.plex.away)) throw new Error('Lost touch with Plex. Make the rest when it’s back.');
        const { dur, streams } = describe((await this.run(this.ffmpeg, ['-hide_banner', '-i', src], 30_000)).err);
        const v = streams.find((s) => s.type === 'video' && !s.picture), sound = streams.filter((s) => s.type === 'audio' && !s.comment);
        const a = sound.find((s) => ['eng', 'en'].includes(s.lang)) ?? sound.find((s) => s.lang === 'und');
        if (!(dur > 120) || !v || !a) continue;
        const at = dur * (0.13 + Math.random() * 0.59);       // not the titles, not the ending
        // Some copies of FFmpeg can't convert HDR; the clip then looks a little pale but still plays.
        const hdr = this.zscale && v.hdr ? 'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,' : '';
        const f = path.join(tmp, 'a.mp4');
        const r = await this.run(this.ffmpeg, ['-v', 'error', '-y', '-threads', '2', '-ss', at.toFixed(1), '-i', src, '-t', String(SECS), '-map', `0:${v.index}`, '-map', `0:${a.index}`, '-sn', '-vf', `scale=-2:720,${hdr}format=yuv420p`,
          '-c:v', 'libx264', '-threads', '2', '-preset', 'veryfast', '-crf', '24', '-af', 'loudnorm=I=-18', '-c:a', 'aac', '-ar', '48000', '-ac', '2', '-b:a', '128k', '-map_metadata', '-1', '-map_chapters', '-1', '-movflags', '+faststart', f]);
        if (/No space left/i.test(r.err)) throw Object.assign(new Error('full'), { code: 'ENOSPC' });
        if (r.code || !(await this.good(f))) continue;
        const file = `${crypto.randomBytes(6).toString('hex')}.mp4`, idx = path.join(this.dir, 'index.json');
        fs.copyFileSync(f, path.join(this.dir, file));
        const { aka, ...keep } = t;
        writeJson(idx, [...readJson(idx, []), { kind: e.kind, ...keep, file, from: path.basename(from), at: Math.round(at) }]);
        return true;
      }
      return false;
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  }
  // Long enough, not too dark to make out, and not silent.
  async good(f) {
    const { err } = await this.run(this.ffmpeg, ['-hide_banner', '-i', f, '-vf', 'blackdetect=d=1:pix_th=0.12,signalstats,metadata=print:key=lavfi.signalstats.YAVG', '-af', 'volumedetect', '-f', 'null', '-'], 60_000);
    const all = (re) => [...err.matchAll(re)].map((m) => +m[1]), sum = (x) => x.reduce((n, y) => n + y, 0);
    const lum = all(/YAVG=([\d.]+)/g), dur = err.match(/Duration: 0+:0+:([\d.]+)/), vol = err.match(/mean_volume: (-?[\d.]+)/);
    return !!dur && +dur[1] > SECS - 1.5 && sum(all(/black_duration:([\d.]+)/g)) < 1.5 && lum.length > 0 && sum(lum) / lum.length > 34 && !!vol && +vol[1] > -45;
  }
}

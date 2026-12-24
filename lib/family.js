// The family's own photos and videos, each with a question. Copies are made here; what was uploaded isn't kept.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { readJson, writeJson, pick, make } from './util.js';
import { describe } from './clipmaker.js';

export const SECS = 12;
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const oops = (m) => Object.assign(new Error(m), { friendly: true });
// Look at the file itself, not its name. FFmpeg also opens playlists that point at other files, so only real pictures and films get near it.
export function sniff(b) {
  const s = b.toString('latin1');
  if (s.startsWith('\xff\xd8\xff') || s.startsWith('\x89PNG\r\n') || s.startsWith('GIF8') || (s.startsWith('RIFF') && s.slice(8, 12) === 'WEBP')) return 'photo';
  if (s.slice(4, 8) === 'ftyp') return /^(heic|heix|hevc|heim|heis|mif1|msf1|avif)/.test(s.slice(8, 12)) ? 'photo' : 'video';
  if (['moov', 'mdat', 'wide', 'free', 'skip'].includes(s.slice(4, 8)) || s.startsWith('\x1a\x45\xdf\xa3') || (s.startsWith('RIFF') && s.slice(8, 11) === 'AVI')) return 'video';
  return null;
}
export class Family {
  constructor(dataDir, maker) {
    this.dir = path.join(dataDir, 'family'); this.file = path.join(this.dir, 'index.json'); this.maker = maker; this.drafts = new Map();
    this.items = readJson(this.file, []).filter((x) => fs.existsSync(path.join(this.dir, x.file)));
  }
  get count() { return this.items.length; }
  list() { return this.items.map(({ id, kind, text, right, wrong }) => ({ id, kind, text, right, wrong })); }
  media(id, thumb = false) { const x = this.items.find((i) => i.id === id) ?? this.drafts.get(id); return x ? path.join(this.dir, thumb && x.thumb ? x.thumb : x.file) : null; }
  // Makes a tidy copy for the TV, with where and when it was taken removed.
  async take(tmp, start = 0) {
    const fd = fs.openSync(tmp, 'r'), head = Buffer.alloc(16); try { fs.readSync(fd, head, 0, 16, 0); } finally { fs.closeSync(fd); }
    const kind = sniff(head); if (!kind) throw oops('That isn’t a photo or video this can use');
    await this.maker.check(); const run = (a, t = 180_000) => this.maker.run(this.maker.ffmpeg, a, t);
    fs.mkdirSync(this.dir, { recursive: true });
    const id = crypto.randomBytes(8).toString('hex'), jpg = `${id}.jpg`, out = (f) => path.join(this.dir, f), safe = ['-v', 'error', '-y', '-protocol_whitelist', 'file'];
    const x = { id, kind, file: jpg };
    if (kind === 'photo') {
      // FFmpeg can't open iPhone HEIC photos. Macs can.
      const heic = head.toString('latin1', 4, 8) === 'ftyp' && !/^avif/.test(head.toString('latin1', 8, 12)), jpeg = out(`${id}.tmp.jpg`);
      if (heic) {
        const r = process.platform === 'darwin' ? await this.maker.run('/usr/bin/sips', ['-s', 'format', 'jpeg', tmp, '--out', jpeg], 60_000).catch(() => null) : null;
        if (!r || r.code || !fs.existsSync(jpeg)) { fs.rmSync(jpeg, { force: true }); throw oops('That’s an iPhone HEIC photo, which this computer can’t open. Add it from the phone instead, or save it as a JPG first'); }
      }
      const r = await run([...safe, '-i', heic ? jpeg : tmp, '-frames:v', '1', '-update', '1', '-vf', "scale='min(1600,iw)':'min(1000,ih)':force_original_aspect_ratio=decrease,format=yuvj420p", '-q:v', '3', '-map_metadata', '-1', out(jpg)]);
      if (heic) fs.rmSync(jpeg, { force: true });
      if (r.code || !fs.existsSync(out(jpg))) throw oops('That photo couldn’t be opened. Save it as a JPG and try again');
    } else {
      const { dur, streams } = describe((await run(['-hide_banner', '-protocol_whitelist', 'file', '-i', tmp])).err), v = streams.find((s) => s.type === 'video' && !s.picture), a = streams.find((s) => s.type === 'audio');
      if (!v || !(dur >= 2)) throw oops('That video couldn’t be opened, or is under two seconds long');
      const at = Math.max(0, Math.min(+start || 0, dur - 2)); x.file = `${id}.mp4`; x.thumb = jpg;
      const hdr = this.maker.zscale && v.hdr ? 'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,' : '';
      const r = await run([...safe, '-ss', at.toFixed(2), '-i', tmp, '-t', String(SECS), '-map', `0:${v.index}`, ...(a ? ['-map', `0:${a.index}`] : []), '-sn', '-dn', '-vf', `${hdr}scale=1280:720:force_original_aspect_ratio=decrease:force_divisible_by=2,format=yuv420p`,
        '-c:v', 'libx264', '-threads', '2', '-preset', 'veryfast', '-crf', '23', ...(a ? ['-af', 'loudnorm=I=-18', '-c:a', 'aac', '-ar', '48000', '-ac', '2', '-b:a', '128k'] : []), '-map_metadata', '-1', '-map_chapters', '-1', '-movflags', '+faststart', out(x.file)]);
      if (r.code) throw oops('That video couldn’t be converted');
      await run([...safe, '-i', out(x.file), '-frames:v', '1', '-update', '1', '-vf', 'scale=480:-2', '-q:v', '5', out(jpg)]);
      if (!fs.existsSync(out(jpg))) delete x.thumb;
    }
    this.drafts.set(id, x); return { id, kind };
  }
  save({ id, text, right, wrong }) {
    const x = this.items.find((i) => i.id === id) ?? this.drafts.get(id); if (!x) throw oops('Add the photo or video first');
    const q = clean(text, 160), r = clean(right, 60), w = (Array.isArray(wrong) ? wrong : []).map((s) => clean(s, 60));
    if (!q) throw oops('Type a question'); if (!r || w.length !== 3 || w.some((s) => !s)) throw oops('Fill in the right answer and all three wrong ones');
    if (new Set([r, ...w].map((s) => s.toLowerCase())).size !== 4) throw oops('Two of the answers are the same');
    Object.assign(x, { text: q, right: r, wrong: w });
    if (this.drafts.delete(id)) this.items.push(x);
    writeJson(this.file, this.items);
  }
  remove(id) {
    const x = this.items.find((i) => i.id === id) ?? this.drafts.get(id); if (!x) return;
    this.items = this.items.filter((i) => i !== x); this.drafts.delete(id); writeJson(this.file, this.items);
    for (const f of [x.file, x.thumb]) if (f) try { fs.unlinkSync(path.join(this.dir, f)); } catch { /* already gone */ }
  }
  draw(used, rnd = Math.random) {
    const left = this.items.filter((x) => !used.has(`f:${x.id}`)); if (!left.length) return null;
    const x = pick(left, rnd), file = path.join(this.dir, x.file);
    return make({ id: `f:${x.id}`, text: x.text, right: x.right, wrong: x.wrong, category: 'Our Family', own: true, ...(x.kind === 'video' ? { audio: { file, at: 0, video: true } } : { picture: { file } }) }, rnd);
  }
}

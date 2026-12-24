// Music, films and TV from the family's own Plex server. Sign-in is a short code typed at plex.tv/link, so we never see a password.
// The sign-in stays in data/plex.json. Browsers and FFmpeg fetch files through us, so it never appears in an address or a log.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { readJson, writeJson } from './util.js';

const KINDS = { artist: 'music', movie: 'film', show: 'tv' }, PART = /^\/library\/parts\/\d+\/[^?#]*$/;
const TV = 'https://plex.tv/api/v2';
export const isPlex = (f) => typeof f === 'string' && f.startsWith('plex:');
const oops = (m) => Object.assign(new Error(m), { friendly: true });

export class Plex extends EventEmitter {
  constructor({ file, version = '', tv = TV, every = 2000 }) {
    super();
    Object.assign(this, { file, version, tv, every });
    this.d = { id: crypto.randomUUID(), token: '', server: null, libs: [], ...readJson(file, {}) };
    this.pin = null; this.servers = []; this.busy = false; this.error = ''; this.away = !!this.d.server; this.secret = crypto.randomBytes(18).toString('base64url'); this.tried = 0;
  }
  save() { writeJson(this.file, this.d); try { fs.chmodSync(this.file, 0o600); } catch { /* Windows */ } }
  get on() { return !!this.d.server; }
  libs(kind) { return this.d.libs.filter((l) => l.on && l.kind === kind); }
  state() {
    return { signedIn: !!this.d.token, code: this.pin?.code ?? '', busy: this.busy, error: this.error, away: this.on && this.away,
      servers: this.servers.map(({ id, name }) => ({ id, name })), server: this.d.server && { id: this.d.server.id, name: this.d.server.name }, libs: this.d.libs.map(({ at, ...l }) => l) };
  }
  headers(token) { return { Accept: 'application/json', 'X-Plex-Product': 'Big Red quiz', 'X-Plex-Version': this.version || '1', 'X-Plex-Device-Name': 'Big Red quiz', 'X-Plex-Client-Identifier': this.d.id, ...(token ? { 'X-Plex-Token': token } : {}) }; }
  async get(url, token, { method = 'GET', wait = 15_000, headers = {} } = {}) {
    // Never follow a redirect: the sign-in would go with it.
    const r = await fetch(url, { method, redirect: 'error', signal: AbortSignal.timeout(wait), headers: { ...this.headers(token), ...headers } });
    if (!r.ok) throw Object.assign(new Error(`Plex said ${r.status}`), { status: r.status });
    const t = await r.text(); return t ? JSON.parse(t) : null;
  }

  // ---- signing in ----
  async begin() {
    this.cancel(); this.error = '';
    let p; try { p = await this.get(`${this.tv}/pins`, '', { method: 'POST' }); } catch { throw oops('Couldn’t reach plex.tv. Is the game machine online?'); }
    const pin = this.pin = { id: p.id, code: p.code, until: Date.now() + (p.expiresIn ?? 900) * 1000 };
    const look = async () => {
      if (this.pin !== pin) return;
      if (Date.now() > pin.until) { this.pin = null; this.error = 'That code ran out. Get a new one'; return; }
      try {
        const token = (await this.get(`${this.tv}/pins/${pin.id}`)).authToken;
        if (this.pin !== pin) return;
        if (token) { this.pin = null; this.d.token = token; this.save(); return await this.findServers(); }
      } catch (e) { if (e.status === 404 && this.pin === pin) { this.pin = null; this.error = 'That code ran out. Get a new one'; return; } }
      pin.timer = setTimeout(look, this.every); pin.timer.unref?.();
    };
    pin.timer = setTimeout(look, this.every); pin.timer.unref?.();
  }
  cancel() { clearTimeout(this.pin?.timer); this.pin = null; }
  async signOut() {
    const token = this.d.token; this.cancel();
    this.d = { id: this.d.id, token: '', server: null, libs: [] }; this.servers = []; this.error = ''; this.away = false; this.save(); this.emit('gone');
    if (token) await this.get(`${this.tv}/users/signout`, token, { method: 'DELETE' }).catch(() => {});
  }

  // ---- finding the server ----
  async findServers() {
    this.busy = true; this.error = '';
    try {
      const all = (await this.get(`${this.tv}/resources?includeHttps=1&includeIPv6=0`, this.d.token)).filter((r) => String(r.provides).split(',').includes('server'));
      const up = await Promise.all(all.map(async (r) => ({ id: r.clientIdentifier, name: r.name, token: r.accessToken || this.d.token, uri: await this.reach(r) })));
      this.servers = up.filter((s) => s.uri);
      if (!all.length) this.error = 'There’s no Plex server on that account';
      else if (!this.servers.length) this.error = `Found ${all.map((r) => r.name).join(', ')}, but couldn’t reach it on this home network`;
      else if (this.servers.length === 1 && !this.d.server) await this.choose(this.servers[0].id);
    } catch (e) { this.error = this.why(e); } finally { this.busy = false; }
  }
  why(e) { return e.friendly ? e.message : e.status === 401 ? 'Plex has signed the game out. Sign out here and connect again' : 'Couldn’t reach Plex. Try again in a minute'; }
  // Every address it might be at, best first. Ask who's there before showing anybody the sign-in.
  async reach(r) {
    const c = (r.connections ?? []).filter((x) => !x.relay && (x.local || r.publicAddressMatches)).sort((a, b) => !!b.local - !!a.local);
    const at = [...new Set([...c.map((x) => x.uri), ...c.map((x) => `http://${x.address}:${x.port}`)])].filter((u) => /^https?:\/\//.test(u));
    const ok = await Promise.all(at.map((u) => this.isIt(u, r.clientIdentifier)));
    return at.find((_, i) => ok[i]) ?? null;
  }
  async isIt(uri, id) { try { return (await this.get(`${uri}/identity`, '', { wait: 5000 }))?.MediaContainer?.machineIdentifier === id; } catch { return false; } }
  async choose(id) {
    const s = this.servers.find((x) => x.id === id); if (!s) throw oops('That server isn’t there any more');
    await this.readLibs(s); this.setAway(false); this.emit('ready');
  }
  // Libraries come and go. Keep the ones they've unticked that way.
  async readLibs(s = this.d.server) {
    const list = (await this.get(`${s.uri}/library/sections`, s.token)).MediaContainer.Directory ?? [];
    const off = new Set(this.d.server?.id === s.id ? this.d.libs.filter((l) => !l.on).map((l) => l.key) : []);
    this.d.server = s; this.d.libs = list.filter((l) => KINDS[l.type]).map((l) => ({ key: String(l.key), kind: KINDS[l.type], title: l.title, on: !off.has(String(l.key)), at: (l.Location ?? []).map((x) => x.path) }));
    this.save();
  }
  tick(key, on) { const l = this.d.libs.find((x) => x.key === key); if (l) { l.on = on; this.save(); } }
  setAway(v) { if (this.away !== v) { this.away = v; this.emit('away', v); } }
  // Is it still there? Its address can change, so look it up again now and then.
  async check() {
    const s = this.d.server; if (!s) return;
    let ok = await this.isIt(s.uri, s.id);
    if (!ok && Date.now() - this.tried > 300_000) {
      this.tried = Date.now();
      try { const r = (await this.get(`${this.tv}/resources?includeHttps=1&includeIPv6=0`, this.d.token)).find((x) => x.clientIdentifier === s.id), uri = r && await this.reach(r); if (uri && this.d.server === s) { s.uri = uri; s.token = r.accessToken || s.token; this.save(); ok = true; } } catch { /* later */ }
    }
    if (this.d.server === s) this.setAway(!ok);
  }

  // ---- what's on it ----
  async pages(url, onPage = () => {}) {
    const s = this.d.server, out = [];
    try {
      for (;;) {
        const m = (await this.get(s.uri + url, s.token, { wait: 60_000, headers: { 'X-Plex-Container-Start': String(out.length), 'X-Plex-Container-Size': '500' } })).MediaContainer, got = m.Metadata ?? [];
        out.push(...got); onPage(out.length);
        if (!got.length || out.length >= (m.totalSize ?? out.length)) return out;
      }
    } catch (e) { throw oops(this.why(e)); }
  }
  part(x) { return (x.Media ?? []).flatMap((m) => m.Part ?? []).filter((p) => PART.test(p.key ?? '')).sort((a, b) => (b.size ?? 0) - (a.size ?? 0))[0]; }
  async songs(onPage) {
    const out = [];
    for (const l of this.libs('music')) for (const t of await this.pages(`/library/sections/${encodeURIComponent(l.key)}/all?type=10`, (n) => onPage?.(out.length + n))) {
      const p = this.part(t); if (!p) continue;
      const from = p.file ?? p.key;
      out.push({ file: `plex:${p.key}`, from, root: (l.at ?? []).find((x) => from.startsWith(x)) ?? '', artist: t.originalTitle || t.grandparentTitle || '', albumArtist: t.grandparentTitle || '', album: t.parentTitle ?? '', title: t.title ?? '', dur: t.duration ? t.duration / 1000 : null });
    }
    return out;
  }
  // In the shape finder.js gives, so the same matching works. Plex already knows the year.
  async titles(kind, onPage) {
    const out = [];
    for (const l of this.libs(kind)) for (const x of await this.pages(`/library/sections/${encodeURIComponent(l.key)}/all?type=${kind === 'film' ? 1 : 2}`, (n) => onPage?.(out.length + n))) {
      const name = `${x.title}${x.year ? ` (${x.year})` : ''}`, p = kind === 'film' ? this.part(x) : null;
      // A copy in a folder is quicker to read, so ours always looks smaller.
      if (kind === 'film') { if (p) out.push({ path: `plex:${p.key}`, name, folders: [], size: (p.size ?? 0) / 1e9 }); }
      else out.push({ path: `plex-show:${x.ratingKey}`, name: 'episode', folders: [name], size: 0 });
    }
    return out;
  }
  async episodes(id) {
    return (await this.pages(`/library/metadata/${encodeURIComponent(id)}/allLeaves`)).filter((e) => e.parentIndex !== 0).map((e) => this.part(e)).filter(Boolean).map((p) => `plex:${p.key}`);
  }

  // ---- handing files over ----
  // Where FFmpeg should read from: us, on this machine only, at an address that changes every start.
  address(file, port) { return `http://127.0.0.1:${port}/plex/${this.secret}${file.slice(5)}`; }
  local(p) { const a = `/plex/${this.secret}`; return p.startsWith(`${a}/`) ? `plex:${p.slice(a.length)}` : null; }
  async serve(req, res, file, type) {
    const s = this.d.server, key = file.slice(5), stop = new AbortController();
    if (!s || !PART.test(key) || key.includes('..')) { res.writeHead(404); return res.end('Not found'); }
    res.on('close', () => stop.abort());
    const late = setTimeout(() => stop.abort(), 15_000);
    try {
      const r = await fetch(s.uri + key, { method: req.method, redirect: 'error', signal: stop.signal, headers: { ...this.headers(s.token), Accept: '*/*', ...(req.headers.range ? { Range: req.headers.range } : {}) } });
      clearTimeout(late);
      const head = { 'Content-Type': type ?? 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
      if (!r.ok && r.status !== 416) { await r.body?.cancel(); res.writeHead(r.status === 404 ? 404 : 502); return res.end('Not found'); }
      if (!r.headers.get('content-encoding')) for (const h of ['content-length', 'content-range']) if (r.headers.get(h)) head[h] = r.headers.get(h);
      res.writeHead(r.status, head);
      if (!r.body || req.method === 'HEAD') return res.end();
      const b = Readable.fromWeb(r.body); b.on('error', () => res.destroy()); b.pipe(res);
    } catch { clearTimeout(late); if (!res.headersSent && !res.destroyed) { res.writeHead(502); res.end('Plex didn’t answer'); this.check().catch(() => {}); } else res.destroy(); }
  }
}

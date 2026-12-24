// Speech clips. Each line is looked up in the ElevenLabs folder first; if it isn't
// there, the local voice makes it (and keeps it). A line that isn't ready is skipped.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readJson, writeJson } from './util.js';

export const LOCAL_VOICES = { bm_george: 'George', bm_fable: 'Fable', bm_lewis: 'Lewis', bm_daniel: 'Daniel', bf_emma: 'Emma', bf_isabella: 'Isabella', bf_alice: 'Alice', bf_lily: 'Lily' };
export const keyOf = (text) => crypto.createHash('sha256').update(text).digest('hex').slice(0, 20);
const API = 'https://api.elevenlabs.io';
// The ElevenLabs voice the game's own recordings were made with. Anyone using it already has those lines.
export const HOST_VOICE = 'keLVje3aBMuRpxuu0bqO';
const okId = (s) => /^[A-Za-z0-9_-]{1,64}$/.test(s);

export class Voice {
  constructor({ dataDir, cfg, bundled = null, spawn = spawnSpeaker, fetcher = fetch }) {
    this.dir = path.join(dataDir, 'voice'); this.models = path.join(dataDir, 'models');
    this.secret = path.join(dataDir, 'elevenlabs.json');
    this.cfg = cfg; this.bundled = bundled; this.spawn = spawn; this.fetcher = fetcher;
    this.queue = []; this.busy = null; this.child = null; this.state = 'off'; this.error = null; this.pct = null; this.failed = new Set();
    this.batch = { running: false, done: 0, total: 0, message: '' };
  }
  // ---- finding a clip ----
  _eleven(text) { return this.cfg.elevenVoice && path.join(this.dir, 'eleven', this.cfg.elevenVoice, `${keyOf(text)}.mp3`); }
  // The recordings that come with the game.
  _bundled(text) { return this.bundled && path.join(this.bundled, `${keyOf(text)}.mp3`); }
  _local(text) { return path.join(this.dir, 'local', this.cfg.localVoice, `${keyOf(text)}.wav`); }
  clip(text) {
    if (!text || this.cfg.mode === 'off') return null;
    const tries = this.cfg.mode === 'local' ? [this._local(text)] : [this._eleven(text), this._bundled(text), this._local(text)];
    for (const file of tries) {
      if (!file) continue;
      // Both formats are constant rate, so size gives length: 128 kbps MP3, 24 kHz 16-bit WAV.
      try { const { size } = fs.statSync(file); return { file, text, ms: Math.round(file.endsWith('.mp3') ? size / 16 : (size - 44) / 48) }; } catch { /* not made yet */ }
    }
    return null;
  }
  // ---- local voice ----
  prepare(text, priority = 1) {
    if (!text || this.cfg.mode === 'off' || this.state === 'failed' || this.failed.has(text) || this.clip(text) || this.busy?.text === text) return;
    const old = this.queue.find((q) => q.text === text);
    if (old) old.priority = Math.min(old.priority, priority); else this.queue.push({ text, priority });
    this._next();
  }
  _next() {
    if (!this.queue.length || this.busy) return;
    if (!this.child) return this._startChild();
    if (this.state !== 'ready') return;
    this.queue.sort((a, b) => a.priority - b.priority);
    const { text } = this.queue.shift();
    if (this.clip(text)) return this._next();
    this.busy = { text, id: keyOf(text) };
    this.child.send({ id: this.busy.id, text, voice: this.cfg.localVoice, file: this._local(text) });
  }
  _startChild() {
    this.state = 'loading'; this.error = null;
    const c = this.child = this.spawn(this.models);
    c.on('message', (m) => {
      if (m.t === 'loading') this.pct = m.pct;
      else if (m.t === 'ready') { this.state = 'ready'; this.pct = null; this._next(); }
      else if (m.t === 'failed') { this.state = 'failed'; this.error = m.error; this.queue = []; }
      else if (m.t === 'done') { if (m.error && this.busy) { this.failed.add(this.busy.text); this.error = m.error; } this.busy = null; this._next(); }
    });
    c.on('error', (e) => { this.state = 'failed'; this.error = e.message; });
    c.on('exit', () => { if (this.child !== c) return; this.child = null; this.busy = null; if (this.state !== 'failed') this.state = 'off'; });
  }
  retry() { this.failed.clear(); if (this.state === 'failed') this.state = 'off'; }
  stop() { const c = this.child; this.child = null; c?.kill(); }

  // ---- ElevenLabs, only ever used when someone presses the button ----
  get hasKey() { return !!(process.env.ELEVENLABS_API_KEY || readJson(this.secret, {}).key); }
  setKey(key) {
    if (!key) { writeJson(this.secret, {}); return; }
    writeJson(this.secret, { key }); fs.chmodSync(this.secret, 0o600);
  }
  async _call(url, init = {}) {
    const key = process.env.ELEVENLABS_API_KEY || readJson(this.secret, {}).key;
    if (!key) throw new Error('Add your ElevenLabs API key first');
    const r = await this.fetcher(API + url, { ...init, headers: { 'xi-api-key': key, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(60000) });
    if (r.ok) return r;
    let why = ''; try { const d = (await r.json()).detail; why = typeof d === 'string' ? d : d?.message ?? ''; } catch { /* no body */ }
    throw Object.assign(new Error(r.status === 401 && !why ? 'ElevenLabs did not accept that key' : `ElevenLabs: ${why || r.status}`), { status: r.status });
  }
  async account() {
    const voices = ((await (await this._call('/v1/voices')).json()).voices ?? []).map((v) => ({ id: v.voice_id, name: v.name })).filter((v) => okId(v.id));
    // Some keys are not allowed to read the balance. That's fine.
    let left = null; try { const s = await (await this._call('/v1/user/subscription')).json(); left = s.character_limit - s.character_count; } catch { /* unknown */ }
    return { voices, left };
  }
  // Picked another voice? Then the game's own recordings don't count, or the host would change voice mid-show.
  missing(texts) {
    const same = !this.cfg.elevenVoice || this.cfg.elevenVoice === HOST_VOICE;
    const have = (t) => [this._eleven(t), same && this._bundled(t)].some((f) => f && fs.existsSync(f));
    return [...new Set(texts)].filter((t) => t && !have(t));
  }
  async generate(texts) {
    if (this.batch.running) return;
    if (!okId(this.cfg.elevenVoice ?? '')) throw new Error('Choose a voice first');
    const todo = this.missing(texts), voice = this.cfg.elevenVoice, model = this.cfg.elevenModel;
    this.batch = { running: true, done: 0, total: todo.length, message: '', stop: false };
    let problem = null, i = 0;
    const worker = async () => {
      while (i < todo.length && !problem && !this.batch.stop) {
        const text = todo[i++], file = path.join(this.dir, 'eleven', voice, `${keyOf(text)}.mp3`);
        for (let go = 0; ; go++) {
          try {
            const r = await this._call(`/v1/text-to-speech/${voice}?output_format=mp3_44100_128`, { method: 'POST', body: JSON.stringify({ text, model_id: model, voice_settings: { stability: 0.4, similarity_boost: 0.75, style: 0.35 } }) });
            const b = Buffer.from(await r.arrayBuffer());
            if (b.length < 500) throw new Error('ElevenLabs sent back an empty clip');
            fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(`${file}.tmp`, b); fs.renameSync(`${file}.tmp`, file);
            this.batch.done++; break;
          } catch (e) {
            // Busy or a wobble: wait and retry. Bad key or no credit: stop the whole run.
            if ((e.status === 429 || e.status >= 500) && go < 4) { await new Promise((r) => setTimeout(r, 1500 * 2 ** go)); continue; }
            problem ??= e; break;
          }
        }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]); // plans allow five at once
    const { done, total, stop } = this.batch;
    this.batch = { running: false, done, total, message: problem ? `Stopped after ${done} of ${total}: ${problem.message}. What was made is kept.` : stop ? `Stopped after ${done} of ${total}. What was made is kept.` : `All ${done} lines made.` };
  }
}
function spawnSpeaker(models) {
  const c = fork(path.join(path.dirname(fileURLToPath(import.meta.url)), 'speaker.js'), { env: { ...process.env, BIGRED_MODELS: models }, stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
  try { os.setPriority(c.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* not important */ }
  return c;
}

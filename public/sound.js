// Every effect is made on the spot, so there are no sound files to license.
export const muted = new URLSearchParams(location.search).has('mute'); // /tv?mute for testing
let ctx = null, out = null;
export function wake() {
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  if (!out) { out = ctx.createGain(); out.gain.value = muted ? 0 : 0.35; out.connect(ctx.destination); }
  return ctx.resume().then(() => ctx.state === 'running');
}
export const awake = () => ctx?.state === 'running';
function tone(f, at, len, { type = 'square', vol = 0.5, to = f } = {}) {
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(out); o.start(t); o.stop(t + len + 0.02);
}
function noise(at, len, vol, from, to) {
  const b = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime + at;
  s.buffer = b; f.type = 'lowpass'; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  s.connect(f).connect(g).connect(out); s.start(t);
}
const FX = {
  join: () => [523, 659, 784].forEach((f, i) => tone(f, i * 0.07, 0.16, { type: 'triangle', vol: 0.7 })),
  pop: () => tone(300, 0, 0.09, { type: 'sine', to: 180 }),
  lock: () => tone(880, 0, 0.07, { type: 'triangle', to: 990 }),
  buzz: () => { tone(155, 0, 0.42, { type: 'sawtooth', vol: 0.55 }); tone(158, 0, 0.42, { vol: 0.35 }); },
  right: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.08, 0.3, { type: 'triangle', vol: 0.6 })),
  wrong: () => { tone(196, 0, 0.28, { type: 'sawtooth', vol: 0.4 }); tone(139, 0.22, 0.5, { type: 'sawtooth', vol: 0.4 }); },
  splat: () => { noise(0, 0.28, 1.2, 3500, 300); tone(240, 0, 0.3, { type: 'sine', vol: 0.8, to: 60 }); },
  out: () => [440, 370, 294, 196].forEach((f, i) => tone(f, i * 0.13, 0.22, { type: 'sawtooth', vol: 0.35 })),
  tick: () => tone(1200, 0, 0.035, { type: 'square', vol: 0.18 }),
  round: () => { [392, 392, 523, 659, 784].forEach((f, i) => tone(f, [0, 0.14, 0.28, 0.42, 0.56][i], i === 4 ? 0.7 : 0.13, { vol: 0.35 })); noise(0.56, 0.9, 0.3, 9000, 2000); },
  boom: () => { noise(0, 1.7, 1.5, 2600, 50); tone(110, 0, 1, { type: 'sine', vol: 1.2, to: 28 }); },
  final: () => { [523, 523, 523, 698, 880, 784, 698, 880, 1047].forEach((f, i) => tone(f, i * 0.15, i === 8 ? 1.2 : 0.18, { vol: 0.35 })); noise(1.2, 1.6, 0.35, 9000, 1500); },
};
// The buzzer noises, in the same order as NOISES in lib/game.js.
const wob = (f, at, len, depth, rate, o = {}) => { for (let i = 0; i < len * rate; i++) tone(f + (i % 2 ? depth : -depth), at + i / rate, 1.25 / rate, o); };
const NOISE = [
  () => FX.buzz(),
  () => { for (const [a, l] of [[0, 0.16], [0.2, 0.16], [0.4, 0.62]]) for (const f of [466, 470, 587, 698]) tone(f, a, l, { type: 'sawtooth', vol: 0.24, to: f * 0.985 }); },
  () => { for (const a of [0, 0.24]) { tone(620, a, 0.17, { type: 'sawtooth', vol: 0.5, to: 330 }); tone(1240, a, 0.12, { vol: 0.16, to: 700 }); noise(a, 0.1, 0.25, 2600, 900); } },
  () => { for (let i = 0; i < 9; i++) tone(170 + (i % 2 ? 210 : 0) * (1 - i / 9), i * 0.055, 0.09, { type: 'sine', vol: 0.95 - i * 0.08, to: 380 - i * 14 }); },
  () => { for (let i = 0; i < 2; i++) { tone(620, i * 0.44, 0.23, { type: 'triangle', vol: 0.7, to: 1180 }); tone(1180, i * 0.44 + 0.22, 0.23, { type: 'triangle', vol: 0.7, to: 620 }); } },
  () => { for (const a of [0, 0.13, 0.26]) tone(2300, a, 0.16, { type: 'sawtooth', vol: 0.4, to: 130 }); },
  () => { tone(165, 0, 0.3, { type: 'sawtooth', vol: 0.55, to: 228 }); tone(228, 0.26, 0.75, { type: 'sawtooth', vol: 0.6, to: 128 }); tone(114, 0.05, 0.9, { vol: 0.24, to: 80 }); },
  () => { for (const [f, a] of [[784, 0], [622, 0.34]]) { tone(f, a, 0.85, { type: 'sine', vol: 0.9 }); tone(f * 2.76, a, 0.3, { type: 'sine', vol: 0.25 }); } },
  () => { [294, 277, 262].forEach((f, i) => tone(f, i * 0.24, 0.25, { type: 'sawtooth', vol: 0.45 })); wob(245, 0.72, 0.7, 7, 14, { type: 'sawtooth', vol: 0.42 }); },
  () => { for (let i = 0; i < 17; i++) tone(125 - i * 3 + Math.random() * 45, i * 0.034, 0.05, { type: 'sawtooth', vol: 0.7 - i * 0.025, to: 62 }); noise(0, 0.6, 0.28, 700, 200); },
  () => { [440, 880, 330, 1175, 587, 988].forEach((f, i) => tone(f, i * 0.085, 0.09, { vol: 0.34 })); },
  () => { for (const a of [0, 0.27]) { tone(430, a, 0.15, { type: 'sawtooth', vol: 0.65, to: 175 }); noise(a, 0.12, 0.6, 1900, 500); } },
];
FX.clap = () => { for (let i = 0; i < 70; i++) { const a = Math.random() ** 1.3 * 2.1; noise(a, 0.045, 0.16 * (1 - a / 2.6), 5200, 1400); } };
// A drum roll that builds until the winner is named.
let roll = null;
export function stopRoll() { clearInterval(roll); roll = null; }
FX.drumroll = () => { stopRoll(); const from = ctx.currentTime; tone(65, 0, 0.9, { type: 'sine', vol: 0.9, to: 38 });
  roll = setInterval(() => { const t = ctx.currentTime - from; if (t > 10) return stopRoll(); const v = 0.1 + Math.min(0.24, t * 0.045); for (let i = 0; i < 3; i++) { noise(i * 0.045, 0.06, v * (0.8 + Math.random() * 0.4), 2300, 500); tone(118 + Math.random() * 10, i * 0.045, 0.05, { type: 'triangle', vol: v * 0.8, to: 80 }); } }, 135); };
FX.rocket = () => { tone(420, 0, 0.45, { type: 'sine', vol: 0.12, to: 1500 }); noise(0.45, 0.5, 0.45, 3200, 160); tone(120, 0.45, 0.3, { type: 'sine', vol: 0.4, to: 45 }); };
FX.whoosh = () => { noise(0, 0.42, 0.5, 400, 6500); };
FX.coins = () => { for (let i = 0; i < 9; i++) tone(1500 + Math.random() * 1400, i * 0.07, 0.12, { type: 'triangle', vol: 0.3 }); };
export function play(name) { if (!awake()) return; if (name.startsWith('noise:')) NOISE[+name.slice(6)]?.(); else FX[name]?.(); }

// A song played backwards. The browser can only do that with the whole thing in memory.
let back = null;
export function stopBackwards() { try { back?.node?.stop(); } catch { /* already over */ } back = null; }
export async function backwards(src, at) {
  stopBackwards(); const me = back = { src }; await wake();
  const b = await ctx.decodeAudioData(await (await fetch(src)).arrayBuffer()); if (back !== me) return;
  const n = Math.min(b.length, b.sampleRate * 26), from = Math.floor((b.length - n) * at), out2 = ctx.createBuffer(b.numberOfChannels, n, b.sampleRate);
  for (let c = 0; c < b.numberOfChannels; c++) { const x = b.getChannelData(c), y = out2.getChannelData(c); for (let i = 0; i < n; i++) y[i] = x[from + n - 1 - i]; }
  me.node = ctx.createBufferSource(); me.gain = ctx.createGain(); me.gain.gain.value = muted ? 0 : me.vol ?? 0.9; me.node.buffer = out2; me.node.connect(me.gain).connect(ctx.destination); me.node.start();
}
export function backVolume(v) { if (!back) return; back.vol = v; if (back.gain) back.gain.gain.value = muted ? 0 : v; }

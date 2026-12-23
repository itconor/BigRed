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
export function play(name) { if (awake()) FX[name]?.(); }

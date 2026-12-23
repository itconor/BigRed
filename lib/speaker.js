// Child process that turns text into speech, so the game never waits on it.
import fs from 'node:fs';
import path from 'node:path';

let tts = null;
const say = (m) => { try { process.send?.(m); } catch { process.exit(0); } };
process.on('disconnect', () => process.exit(0));
try {
  const { env } = await import('@huggingface/transformers');
  env.cacheDir = process.env.BIGRED_MODELS;
  const { KokoroTTS } = await import('kokoro-js');
  let last = 0;
  tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'q8', device: 'cpu',
    progress_callback: (p) => { if (p.status === 'progress' && p.file?.endsWith('.onnx') && Date.now() - last > 500) { last = Date.now(); say({ t: 'loading', pct: Math.round(p.progress) }); } } });
  say({ t: 'ready' });
} catch (e) { say({ t: 'failed', error: e.message }); process.exit(1); }

process.on('message', async ({ id, text, voice, file }) => {
  try {
    const a = await tts.generate(text, { voice, speed: 1.1 });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, wav16(a.audio, a.sampling_rate));
    fs.renameSync(`${file}.tmp`, file);
    say({ t: 'done', id });
  } catch (e) { say({ t: 'done', id, error: e.message }); }
});
// 16-bit is half the size of what the model hands back.
function wav16(f, rate) {
  const b = Buffer.alloc(44 + f.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + f.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(f.length * 2, 40);
  for (let i = 0; i < f.length; i++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(f[i] * 32767))), 44 + i * 2);
  return b;
}

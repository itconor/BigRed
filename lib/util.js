import fs from 'node:fs';
import path from 'node:path';

export function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
// Write beside, then swap in: a power cut never leaves half a file.
export function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, file);
}
export const pick = (a, rnd = Math.random) => a[Math.floor(rnd() * a.length)];
export function shuffle(a, rnd = Math.random) {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}
// Compare song titles and artists loosely: case, brackets, "feat." and punctuation don't count.
export function norm(s) {
  return String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[([{].*?[)\]}]/g, ' ').replace(/\b(feat|ft|featuring)\b.*$/, ' ')
    .replace(/&/g, ' and ').replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, ' ').replace(/^\s*the /, '').trim();
}
export const sameArtist = (a, b) => {
  const x = ` ${norm(a)} `, y = ` ${norm(b)} `;
  return x.includes(y) || y.includes(x);
};
// Build a four-option question with the options shuffled.
export function make({ id, text, right, wrong, category, audio, picture, own, note, say }, rnd = Math.random) {
  const options = shuffle([right, ...wrong.slice(0, 3)].map(String), rnd);
  return { id, text, options, correct: options.indexOf(String(right)), category, audio, picture, own, note, say };
}

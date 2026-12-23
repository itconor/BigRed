// Finds which of our films and shows somebody already has, whatever their files are called.
import fs from 'node:fs/promises';
import path from 'node:path';

const VIDEO = new Set(['.mkv', '.mp4', '.avi', '.m4v', '.mov', '.wmv', '.ts', '.m2ts', '.mpg', '.mpeg', '.webm']);
const EXTRA = /\b(sample|trailers?|featurettes?|deleted scenes?|behind the scenes|interviews?|bloopers|gag reel)\b/i;
const EXTRA_DIR = /^(extras?|samples?|trailers?|featurettes?|bonus.*|deleted scenes?|behind the scenes|interviews?|shorts|scenes|other|specials|season 0+)$/i;
const JUNK = /\b(480[ip]|576[ip]|720p|1080[ip]|2160p|4k|uhd|blu-? ?ray|b[dr]rip|web-? ?dl|web-? ?rip|hdtv|hdrip|dvd ?rip|dvd|x ?26[45]|h ?26[45]|hevc|xvid|divx|remux)\b/i;
const EPISODE = /\b(s\d{1,2} ?e\d{1,3}|\d{1,2}x\d{2,3}|season \d+|series \d+)\b/i;

// Compare titles by letters and digits only, with sequel numerals written one way.
export const key = (t) => String(t).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/['’`]/g, '')
  .replace(/[^a-z0-9]+/g, ' ').trim().replace(/^the /, '').replace(/ the$/, '').replace(/(?<= )(ii|iii|iv)\b/g, (x) => ({ ii: 2, iii: 3, iv: 4 })[x]).replace(/ part i$/, ' part 1').replace(/ and(?= )/g, '').replace(/ /g, '');

export function parse(name, thisYear = new Date().getFullYear()) {
  let s = name.replace(/[._]+/g, ' ').replace(/\(\s*\)/g, ' ').replace(/\s+/g, ' ').trim();
  s = s.replace(/^\[[^\]]*\]\s*(?=\S)/, '');
  const ep = s.search(EPISODE); if (ep > 0) s = s.slice(0, ep);
  const junk = s.search(JUNK); if (junk > 0) s = s.slice(0, junk);
  const years = [...s.matchAll(/(?<=[\s([{])((?:19|20)\d\d)(?=[\s)\]},]|$)/g)].filter((m) => +m[1] >= 1900 && +m[1] <= thisYear + 1);
  const y = years.findLast((m) => /[([{]/.test(s[m.index - 1])) ?? years.at(-1);
  return { title: (y ? s.slice(0, y.index) : s).replace(/[\s([{,-]+$/, ''), year: y ? +y[1] : null, episode: ep >= 0 };
}

const index = (list) => {
  const by = new Map();
  for (const x of list) {
    const own = x.folder.match(/\((\d{4})\)$/)?.[1];
    const t = { ...x, years: [own && +own, x.year].filter(Boolean) };
    for (const k of new Set([t.folder.replace(/ \(\d*\)$/, ''), t.title.replace(/ \((?:cartoon|Jim Carrey)\)$/, ''), ...(t.aka ?? [])].map(key))) by.set(k, [...(by.get(k) ?? []), t]);
  }
  return by;
};
const near = (t, y) => t.years.some((x) => Math.abs(x - y) <= 1);

// Films: the year decides, because remakes share a name. Without one it's only a maybe.
export function matchFilm(by, file, folders) {
  const me = parse(file); if (me.episode) return null;
  const look = (p) => {
    const c = by.get(key(p.title)) ?? [];
    if (p.year) { const t = c.find((x) => near(x, p.year)) ?? c.find((x) => !x.years.length); return t && { t, sure: true }; }
    return c.length === 1 ? { t: c[0], sure: !c[0].years.length } : c.length ? { unclear: true } : null;
  };
  const mine = look(me); if (mine?.sure) return mine;
  const up = folders.length && parse(folders.at(-1));
  // A file with a different year from its folder is another film that happens to be in there.
  const parent = up && !(me.year && up.year && Math.abs(me.year - up.year) > 1) && !(me.year && !up.year) ? look(up) : null;
  return parent?.sure ? parent : mine ?? parent;
}
export function matchShow(by, file, folders) {
  const names = [...folders, file];
  let best = null;
  for (const n of names) {
    const p = parse(n), c = by.get(key(p.title)) ?? []; if (!c.length) continue;
    const t = p.year ? c.find((x) => near(x, p.year)) : c.find((x) => !x.years.length);
    if (t) return { t, sure: true, exact: true };
    // Another version of the same show: the answer is still right.
    if (new Set(c.map((x) => x.title)).size === 1) best ??= { t: c.find((x) => !x.years.length) ?? c[0], sure: true, exact: false };
  }
  return best;
}

// List every video under a folder. Only names and sizes are looked at.
export async function walk(root, { minSize = 40e6, onFound = () => {}, stopped = () => false } = {}) {
  const out = [], seen = new Set();
  const go = async (dir, folders) => {
    if (stopped() || folders.length > 8) return;
    let list;
    try { const real = await fs.realpath(dir); if (seen.has(real)) return; seen.add(real); list = await fs.readdir(dir, { withFileTypes: true }); }
    catch (e) { if (!folders.length) throw e; return; }
    for (const e of list) {
      if (stopped()) return;
      if (e.name.startsWith('.')) continue;
      const f = path.join(dir, e.name), ext = path.extname(e.name).toLowerCase();
      let st = null, isDir = e.isDirectory();
      if (e.isSymbolicLink()) { try { st = await fs.stat(f); isDir = st.isDirectory(); } catch { continue; } }
      if (isDir) { if (!EXTRA_DIR.test(e.name)) await go(f, [...folders, e.name]); continue; }
      const name = path.basename(e.name, path.extname(e.name));
      if (!VIDEO.has(ext) || EXTRA.test(name.replace(/[._]/g, ' ').replace(/^.*?(?=\b(19|20)\d\d\b|$)/, ''))) continue;
      try { st ??= await fs.stat(f); } catch { continue; }
      if (st.size < minSize) continue;
      out.push({ path: f, name, folders, size: st.size }); onFound(out.length);
    }
  };
  if (!(await fs.stat(root)).isDirectory()) throw new Error('That is a file, not a folder');
  await go(root, []);
  return out;
}

export function sort(kind, files, titles) {
  const by = index(titles), got = new Map(), maybe = new Map(), other = new Set(), either = new Set();
  for (const f of files) {
    const m = kind === 'film' ? matchFilm(by, f.name, f.folders) : matchShow(by, f.name, f.folders);
    if (m?.unclear) { either.add(parse(f.name).title); continue; }
    if (!m?.t) { other.add(kind === 'film' ? parse(f.name).title : f.folders[0] ?? f.name); continue; }
    const into = m.sure ? got : maybe, k = m.t.folder, had = into.get(k);
    if (kind === 'film') { if (!had || f.size > had.size) into.set(k, { kind, folder: k, title: m.t.title, files: [f.path], size: f.size }); }
    else if (!had || (m.exact && !had.exact)) into.set(k, { kind, folder: k, title: m.t.title, files: [f.path], exact: m.exact });
    else if (had.exact === m.exact) had.files.push(f.path);
  }
  for (const k of got.keys()) maybe.delete(k);
  const clean = (m) => [...m.values()].map(({ size, exact, ...x }) => x);
  return { got: clean(got), maybe: clean(maybe), other: other.size, either: [...either] };
}

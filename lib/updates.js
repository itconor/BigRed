// Is there a newer Big Red? Asks GitHub for the latest version number and sends nothing about anybody.
const LATEST = 'https://api.github.com/repos/itconor/BigRed/releases/latest';
const parts = (v) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(v ?? '').trim())?.slice(1).map(Number) ?? null;
export function newer(theirs, mine) {
  const a = parts(theirs), b = parts(mine); if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}
export async function check(mine, get = fetch) {
  const r = await get(LATEST, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'BigRed' }, signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
  const v = (await r.json()).tag_name;
  return newer(v, mine) ? String(v).trim().replace(/^v/, '') : null;
}

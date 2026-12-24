// Who may do how much. Everything here is counted in memory and forgotten within minutes.
export class Bucket {
  constructor(burst, perSecond, now = Date.now) { this.burst = burst; this.rate = perSecond; this.now = now; this.all = new Map(); }
  take(key, n = 1) {
    const t = this.now(), b = this.all.get(key) ?? { left: this.burst, at: t };
    b.left = Math.min(this.burst, b.left + ((t - b.at) / 1000) * this.rate); b.at = t; this.all.set(key, b);
    if (b.left < n) return false;
    b.left -= n; return true;
  }
  empty(key) { const b = this.all.get(key); return !!b && b.left + ((this.now() - b.at) / 1000) * this.rate < 1; }
  sweep() { const t = this.now(); for (const [k, b] of this.all) if (b.left + ((t - b.at) / 1000) * this.rate >= this.burst) this.all.delete(k); }
}
// A home with IPv6 has billions of addresses, so it counts as one by its first half.
export function visitor(ip = '') {
  ip = String(ip).trim().toLowerCase();
  if (!/^[0-9a-f:.]{3,45}$/.test(ip)) return 'unknown';
  if (ip.startsWith('::ffff:') && ip.includes('.')) return ip.slice(7);
  if (!ip.includes(':')) return ip;
  const [a, b = ''] = ip.split('::'), head = a ? a.split(':') : [], tail = b ? b.split(':') : [];
  const full = ip.includes('::') ? [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail] : head;
  return full.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':');
}
// Names go up on everybody's screen. A rude one is swapped for the character's name.
const RUDE = ['fuck', 'fuk', 'shit', 'cunt', 'bitch', 'bastard', 'wank', 'twat', 'bollock', 'dickhead', 'arsehole', 'asshole', 'pussy', 'whore', 'slut', 'nigger', 'nigga', 'faggot', 'paki', 'chink', 'retard', 'spastic', 'rapist', 'pedo', 'paedo', 'hitler', 'nazi', 'penis', 'vagina', 'taig', 'fenian', 'kys'];
const WHOLE = new Set(['cock', 'dick', 'arse', 'ass', 'tit', 'tits', 'cum', 'rape', 'fag', 'hun', 'huns', 'prick', 'knob', 'spic', 'coon', 'piss', 'porn', 'sex', 'anal', 'nonce']);
const FINE = /shiitake|shitake|scunthorpe|pakistani?|torpedo|therapist|penistone|thenazir|nazir/g;
export function rude(name) {
  const plain = String(name).toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[@4]/g, 'a').replace(/[1!|]/g, 'i').replace(/3/g, 'e').replace(/0/g, 'o').replace(/[$5]/g, 's').replace(/7/g, 't');
  if (plain.split(/[^a-z]+/).some((w) => WHOLE.has(w))) return true;
  const run = plain.replace(/[^a-z]/g, '').replace(FINE, '-');
  const once = run.replace(/(.)\1+/g, '$1');
  return WHOLE.has(run) || RUDE.some((w) => run.includes(w) || once.includes(w.replace(/(.)\1+/g, '$1')));
}

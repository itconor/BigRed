export const COLOURS = ['blue', 'orange', 'green', 'yellow'];
export const NAMES = ['Turbo Granny', 'Captain Crisps', 'DJ Soda', 'Professor Pasty', 'Disco Dave', 'Lord Biscuit', 'Neon Nora', 'Big Shuggie'];
export const TINTS = ['#ff7ac0', '#ffb01f', '#39d5ff', '#b7e34a', '#ff6a3d', '#e9c9a0', '#c58bff', '#46e0a8'];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const money = (n) => Number(n).toLocaleString('en-GB');

const INK = '#1a0b33';
// Each contestant: a head shape plus the one or two props that make them recognisable from the sofa.
const PROPS = [
  // Turbo Granny: grey bun and racing goggles
  `<circle cx="50" cy="13" r="12" fill="#dcd6ea"/><path d="M16 44C14 18 86 18 84 44c-8-12-60-12-68 0z" fill="#dcd6ea"/>`,
  `<path d="M14 34h72l-8-20H22z" fill="#d92b3a"/><rect x="12" y="32" width="76" height="8" rx="4" fill="#fff"/><path d="M50 16l3 6 6 1-4 5 1 6-6-3-6 3 1-6-4-5 6-1z" fill="#ffd21f"/>`,
  `<path d="M15 50C13 12 87 12 85 50" fill="none" stroke="#fff" stroke-width="7"/><rect x="6" y="44" width="15" height="24" rx="7" fill="#ff2d3f"/><rect x="79" y="44" width="15" height="24" rx="7" fill="#ff2d3f"/>`,
  `<path d="M12 32l38-18 38 18-38 14z" fill="${INK}"/><path d="M84 33v20" stroke="#ffd21f" stroke-width="4"/><circle cx="84" cy="56" r="5" fill="#ffd21f"/>`,
  `<circle cx="24" cy="30" r="18" fill="#3a1c10"/><circle cx="50" cy="20" r="20" fill="#3a1c10"/><circle cx="76" cy="30" r="18" fill="#3a1c10"/>`,
  `<rect x="28" y="0" width="44" height="27" rx="3" fill="${INK}"/><rect x="28" y="19" width="44" height="6" fill="#ff2d3f"/><rect x="16" y="25" width="68" height="7" rx="3.5" fill="${INK}"/>`,
  `<path d="M50 0l9 16 14-12 0 18 16-3-9 20H20L11 19l16 3 0-18 14 12z" fill="#ff3fa4"/>`,
  `<path d="M18 36C18 8 82 8 82 36z" fill="#2f7bff"/><circle cx="50" cy="10" r="8" fill="#fff"/><rect x="14" y="31" width="72" height="10" rx="5" fill="#fff"/>`,
];
const EYES = {
  0: `<circle cx="35" cy="53" r="13" fill="#bff1ff" stroke="${INK}" stroke-width="5"/><circle cx="65" cy="53" r="13" fill="#bff1ff" stroke="${INK}" stroke-width="5"/><circle cx="36" cy="54" r="5" fill="${INK}"/><circle cx="64" cy="54" r="5" fill="${INK}"/>`,
  4: `<path d="M20 46h26l-3 15H25zM54 46h26l-5 15H57z" fill="${INK}"/><path d="M44 49h12" stroke="${INK}" stroke-width="4"/>`,
  5: `<circle cx="36" cy="53" r="5" fill="${INK}"/><circle cx="64" cy="53" r="5" fill="${INK}"/><circle cx="64" cy="53" r="12" fill="none" stroke="#ffd21f" stroke-width="4"/>`,
};
export function face(i, mood = 'ok') {
  const eyes = EYES[i] ?? `<circle cx="36" cy="53" r="${mood === 'sad' ? 5 : 6.5}" fill="${INK}"/><circle cx="64" cy="53" r="${mood === 'sad' ? 5 : 6.5}" fill="${INK}"/><circle cx="38" cy="51" r="2" fill="#fff"/><circle cx="66" cy="51" r="2" fill="#fff"/>`;
  const mouth = mood === 'happy' ? `<path d="M32 69c4 18 32 18 36 0z" fill="${INK}"/><path d="M41 79c4 5 14 5 18 0-5-4-13-4-18 0z" fill="#ff5c6c"/>`
    : mood === 'sad' ? `<path d="M36 81c6-9 22-9 28 0" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>`
      : `<path d="M35 72c7 8 23 8 30 0" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>`;
  const tash = i === 5 ? `<path d="M50 66c-6-6-18-3-22 5 8 2 16 2 22-3 6 5 14 5 22 3-4-8-16-11-22-5z" fill="${INK}"/>` : '';
  return `<svg class="face" viewBox="0 0 100 100" aria-hidden="true"><path d="M14 52c0-26 72-26 72 0v14c0 40-72 40-72 0z" fill="${TINTS[i]}"/>${PROPS[i]}${eyes}${mouth}${tash}</svg>`;
}

// A socket that keeps coming back.
export function live(hello, onMessage, onLink = () => {}) {
  let ws, wait = 500, build = null;
  const open = () => {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/live`);
    ws.onopen = () => { wait = 500; ws.send(JSON.stringify(hello)); onLink(true); };
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.t === 'build') { if (build && build !== m.v) location.reload(); build = m.v; return; }
      onMessage(m);
    };
    ws.onclose = () => { onLink(false); setTimeout(open, wait); wait = Math.min(wait * 1.6, 4000); };
  };
  open();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ws.readyState > 1) wait = 100; });
  return (m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
}

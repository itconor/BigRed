export const COLOURS = ['blue', 'orange', 'green', 'yellow'];
export const NAMES = ['Turbo Granny', 'Captain Crisps', 'DJ Soda', 'Professor Pasty', 'Disco Dave', 'Lord Biscuit', 'Neon Nora', 'Big Shuggie'];
export const TINTS = ['#ff7ac0', '#ffb01f', '#39d5ff', '#b7e34a', '#ff6a3d', '#e9c9a0', '#c58bff', '#46e0a8'];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const money = (n) => Number(n).toLocaleString('en-GB');

// Same order as NOISES in lib/game.js.
export const NOISES = ['Buzzer', 'Air horn', 'Duck', 'Boing', 'Police siren', 'Laser', 'Cow', 'Doorbell', 'Sad trombone', 'Whoopee cushion', 'Robot', 'Dog'];
// Photos of the 3D contestants, taken by tools/faces.mjs.
export const face = (i, mood = 'ok') => `<img class="face" src="/faces/${i}-${mood}.webp" alt="" draggable="false">`;

// A socket that keeps coming back.
export function live(hello, onMessage, onLink = () => {}) {
  let ws, wait = 500, build = null, again = null, hid = 0;
  const open = () => {
    clearTimeout(again); ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/live`);
    ws.onopen = () => { wait = 500; ws.send(JSON.stringify(hello)); onLink(true); };
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.t === 'build') { if (build && build !== m.v) location.reload(); build = m.v; return; }
      onMessage(m);
    };
    ws.onclose = () => { onLink(false); again = setTimeout(open, wait); wait = Math.min(wait * 1.6, 4000); };
  };
  open();
  // Back from a locked screen or another app: connect again at once. After a while away the old line
  // can be dead without the browser having noticed, so it's swapped for a new one.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hid = Date.now(); return; }
    if (ws.readyState === 0 || (ws.readyState === 1 && Date.now() - hid < 5000)) return;
    ws.onclose = ws.onmessage = null; ws.close(); wait = 500; open();
  });
  return (m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
}

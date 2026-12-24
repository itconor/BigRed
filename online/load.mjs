// Fake players, for finding out how many games a machine can hold.
//   node online/load.mjs <address> <site> <rooms> <players each> <seconds>
// The server must be started with LOAD_TEST=1, which a public one never should be.
import WebSocket from 'ws';
const [at, site, R, P, S] = [process.argv[2], process.argv[3], ...process.argv.slice(4).map(Number)], ws0 = at.replace(/^http/, 'ws');
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), rtt = [], bad = [], stats = { states: 0, presses: 0, bytes: 0, dropped: 0, started: 0, finals: 0, leaks: 0 };
let done = false;
function link(room, hello, on) {
  const ws = new WebSocket(`${ws0}/live?room=${room}`, { headers: { origin: site }, perMessageDeflate: false }); let sent = 0;
  ws.on('open', () => ws.send(JSON.stringify(hello))); ws.on('error', (e) => bad.push(e.message)); ws.on('close', () => { if (!done) stats.dropped++; });
  ws.on('pong', () => rtt.push(performance.now() - sent));
  const h = setInterval(() => { if (ws.readyState === 1) { sent = performance.now(); ws.ping(); } }, 1500 + Math.random() * 1000); ws.on('close', () => clearInterval(h));
  ws.on('message', (d) => { stats.bytes += d.length; const m = JSON.parse(d); if (m.t === 'state') { stats.states++; if (['read', 'answer', 'buzz', 'solo'].includes(m.phase) && m.question?.correct != null) stats.leaks++; } on?.(m, ws); });
  return ws;
}
async function game(i) {
  const r = await fetch(`${at}/new`, { method: 'POST', headers: { 'X-BigRed': '1' } }); if (!r.ok) { bad.push(`new ${r.status}`); return; }
  const { code, key } = await r.json(); let last = '';
  link(code, { t: 'hello', role: 'tv', host: key }, (m, ws) => { if (m.t !== 'state' || m.phase === last) return; if (last === 'lobby') stats.started++; last = m.phase; if (last === 'final') stats.finals++; });
  for (let p = 0; p < P; p++) {
    let tag = '', joined = false;
    link(code, { t: 'hello', role: 'play', key: `load-player-${i}-${p}-00000000` }, (m, ws) => {
      if (m.t !== 'state') return;
      const me = m.players.find((x) => x.id === m.me); if (!me) { if (!joined) { joined = true; ws.send(JSON.stringify({ t: 'join', name: `P${p}` })); } return; }
      const now = `${m.phase}${m.qn}${me.ready}`; if (now === tag) return; tag = now;
      const b = m.phase === 'lobby' ? (me.ready ? null : 'red') : m.phase === 'buzz' || m.phase === 'final' ? 'red' : Math.floor(Math.random() * 4); if (b === null) return;
      setTimeout(() => { if (ws.readyState === 1) { stats.presses++; ws.send(JSON.stringify({ t: 'press', b, qn: ['lobby', 'final'].includes(m.phase) ? null : m.qn })); } }, 700 + Math.random() * 2500);
    });
  }
}
for (let i = 0; i < R; i++) { game(i).catch((e) => bad.push(e.message)); await wait(Math.min(60, 12000 / R)); }
await wait(8000); rtt.length = 0; const b0 = stats.bytes, t0 = Date.now(); await wait(S * 1000);
rtt.sort((a, b) => a - b); const q = (x) => +(rtt[Math.floor(rtt.length * x)] ?? NaN).toFixed(1);
console.log(JSON.stringify({ rooms: R, people: R * (P + 1), reply_ms: { half: q(0.5), p95: q(0.95), p99: q(0.99), worst: q(0.9999) }, mbit: +(((stats.bytes - b0) * 8) / (Date.now() - t0) / 1000).toFixed(1), ...stats, bad: [...new Set(bad)].slice(0, 5), badCount: bad.length }));
done = true; process.exit(0);

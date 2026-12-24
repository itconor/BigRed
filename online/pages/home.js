const $ = (id) => document.getElementById(id);
const tell = (t) => { $('note').textContent = t; $('note').hidden = !t; if (t) $('note').scrollIntoView({ block: 'nearest' }); };
const why = location.search.slice(1);
if (why) {
  tell({ wrong: 'There’s no game with that code. Check the TV and try again.', over: 'That game has finished and closed. Start another?', removed: 'You were taken out of that game.' }[why] ?? '');
  history.replaceState(null, '', '/');
}
const code = () => $('code').value.toUpperCase().replace(/[^A-Z]/g, '');
const go = (to) => { if (code().length === 4) location.href = `${to}/${code()}`; else { tell('The code is four letters. It’s on the TV.'); $('code').focus(); } };
$('code').addEventListener('input', () => { $('code').value = code(); });
$('join').addEventListener('submit', (e) => { e.preventDefault(); go(''); });
$('watch').addEventListener('click', () => go('/tv'));
$('new').addEventListener('click', async () => {
  const b = $('new'); b.disabled = true; tell('');
  try {
    const r = await fetch('/new', { method: 'POST', headers: { 'X-BigRed': '1' } }), d = await r.json();
    if (!r.ok) throw new Error(d.error);
    try { localStorage.setItem('bigred-host', `${d.code}:${d.key}`); } catch { /* the phones can still run the game */ }
    location.href = `/tv/${d.code}`;
  } catch (e) { tell(e instanceof TypeError || e instanceof SyntaxError ? 'Couldn’t reach the game. Try again in a moment.' : e.message); b.disabled = false; }
});

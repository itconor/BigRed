const $ = (id) => document.getElementById(id);
let pin = sessionStorage.getItem('pin') ?? '', first = true, busy = null;
async function call(path, body) {
  const r = await fetch(path, { method: body ? 'POST' : 'GET', headers: { 'X-Pin': pin, ...(body ? { 'Content-Type': 'application/json', 'X-BigRed': '1' } : {}) }, body: body && JSON.stringify(body) });
  if (r.status === 401) { $('pin').hidden = false; $('all').hidden = true; clearInterval(busy); busy = null; throw new Error('pin'); }
  const d = await r.json(); if (!r.ok) throw new Error(d.error); return d;
}
const n = (x) => x.toLocaleString('en-GB');
function show(d) {
  $('pin').hidden = true; $('all').hidden = false;
  const c = d.counts, s = d.scan;
  $('mstat').textContent = s.running ? `Scanning: ${n(s.done)} of ${n(s.found)} files` : s.error ? `Scan failed: ${s.error}.` : c.tracks ? `${n(c.tracks)} songs ready${s.skipped ? `, ${n(s.skipped)} skipped (no artist or title tag, or under 45 seconds)` : ''}.` : 'No music added yet.';
  $('cov').textContent = c.weeks ? `You have ${n(d.coverage.have)} of the ${n(d.coverage.have + d.coverage.missing)} chart hits the game knows about.` : 'No chart data on this machine.';
  $('csv').disabled = !c.weeks;
  $('qstat').textContent = `${n(c.own)} built in, ${n(c.opentdb)} from Open Trivia DB, ${n(c.weeks)} chart weeks. ${n(c.used)} already asked.`;
  $('qerr').textContent = d.errors.join(' · '); $('tstat').textContent = d.trivia.message; $('trivia').disabled = d.trivia.running;
  $('usb').textContent = d.usb.connected ? 'USB buzzers are connected.' : `No USB buzzers found${d.usb.note ? ` (${d.usb.note})` : ''}. Plug them in and they’ll be picked up within a few seconds.`;
  $('urlnow').textContent = `Phones are told to use ${d.url}`;
  document.querySelectorAll('[data-mix]').forEach((x) => { x.checked = d.mix[x.dataset.mix]; });
  const v = d.voice, L = v.local, B = v.batch;
  $('vstat').textContent = v.mode === 'off' ? 'The host is switched off.' : L.state === 'failed' ? `The local voice isn’t working: ${L.error}` : L.state === 'loading' ? `Local voice loading${L.pct === null ? '…' : `: ${L.pct}% (a one-time download)`}` : L.waiting ? `Local voice ready, ${n(L.waiting)} lines still to make.` : 'Host ready.';
  if (document.activeElement?.tagName !== 'SELECT') {
    $('vmode').value = v.mode;
    if (!$('vlocal').options.length) $('vlocal').append(...Object.entries(v.voices).map(([k, t]) => new Option(t, k)));
    $('vlocal').value = v.localVoice;
    const list = v.account?.voices ?? (v.elevenVoice ? [{ id: v.elevenVoice, name: 'Current voice' }] : []);
    $('velw').hidden = !list.length; $('vel').replaceChildren(new Option('Choose a voice', ''), ...list.map((x) => new Option(x.name, x.id))); $('vel').value = v.elevenVoice;
  }
  $('fstat').textContent = d.films.clips ? `${n(d.films.clips)} clips from ${n(d.films.titles)} films and shows, ${n(d.films.grownUp)} of them for grown-ups.` : 'No film clips yet. See the README to make them.';
  $('grown').checked = d.grownUp; if (document.activeElement !== $('picker')) $('picker').value = d.picker;
  $('vkeyv').placeholder = v.hasKey ? 'A key is saved' : ''; $('vacct').disabled = !v.hasKey;
  $('vneed').textContent = v.need ? `${n(v.need)} lines to make, ${n(v.chars)} characters.${v.account && v.account.left !== null ? ` Your plan has ${n(v.account.left)} credits left.` : ''}` : 'Every line is made.';
  $('vgo').disabled = B.running || !v.hasKey || !v.elevenVoice || !v.need; $('vstop').hidden = !B.running;
  $('vmsg').textContent = B.running ? `Making ${n(B.done)} of ${n(B.total)}…` : B.message;
  if (first) {
    $('vnamesv').value = v.names; $('root').value = d.root; $('urlv').value = d.customUrl; first = false; }
}
const say = (t, bad = false) => { $('msg').textContent = t; $('msg').className = bad ? 'bad' : ''; };
const act = (path, body, done) => call(path, body).then((d) => { show(d); say(done); }, (e) => { if (e.message !== 'pin') say(e.message, true); });
const load = () => call('/api/setup').then((d) => { show(d); busy ??= setInterval(load, 2000); }, () => {});
$('pin').onsubmit = (e) => { e.preventDefault(); pin = $('pinv').value; sessionStorage.setItem('pin', pin); load(); };
$('scan').onsubmit = (e) => { e.preventDefault(); act('/api/scan', { root: $('root').value }, 'Scan started.'); };
$('url').onsubmit = (e) => { e.preventDefault(); act('/api/url', { url: $('urlv').value.trim() }, 'Address saved.'); };
$('trivia').onclick = () => act('/api/trivia', {}, 'Fetching, about 20 seconds.');
$('forget').onclick = () => act('/api/forget', {}, 'Every question can come up again.');
$('packs').onclick = () => act('/api/packs', {}, 'Question packs reloaded.');
$('grown').onchange = (e) => act('/api/mix', { grownUp: e.target.checked }, 'Saved.');
$('picker').onchange = (e) => act('/api/picker', { picker: e.target.value }, 'Saved.');
$('vmode').onchange = (e) => act('/api/voice', { mode: e.target.value }, 'Saved.');
$('vlocal').onchange = (e) => act('/api/voice', { localVoice: e.target.value }, 'Saved.');
$('vel').onchange = (e) => act('/api/voice', { elevenVoice: e.target.value }, 'Saved.');
$('vnames').onsubmit = (e) => { e.preventDefault(); act('/api/voice', { names: $('vnamesv').value }, 'Names saved.'); };
$('vkey').onsubmit = (e) => { e.preventDefault(); act('/api/voice/key', { key: $('vkeyv').value }, 'Key saved.'); $('vkeyv').value = ''; };
$('vacct').onclick = () => act('/api/voice/account', {}, 'Voices loaded.');
$('vgo').onclick = () => act('/api/voice/generate', {}, 'Started. You can leave this page open or come back later.');
$('vstop').onclick = () => act('/api/voice/stop', {}, 'Stopping after the current lines.');
$('vtry').onclick = () => { say('Getting the voice ready…'); call('/api/voice/try', {}).then((d) => { say(''); new Audio(d.src).play(); }, (e) => { if (e.message !== 'pin') say(e.message, true); }); };
document.querySelectorAll('[data-mix]').forEach((x) => { x.onchange = () => act('/api/mix', { [x.dataset.mix]: x.checked }, 'Saved.'); });
$('csv').onclick = async () => {
  const r = await fetch('/api/missing.csv', { headers: { 'X-Pin': pin } }); if (!r.ok) return say('Could not make the list', true);
  const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = 'chart-hits-to-find.csv'; a.click();
};
load();

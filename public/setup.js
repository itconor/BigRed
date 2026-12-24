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
  const m = d.coverage;
  $('mscan').disabled = s.running; $('mstat').className = s.error ? 'bad' : '';
  $('mstat').textContent = s.running ? `Looking: ${n(s.done)} of ${n(s.found)} files` : s.error ? `${s.error}.` : c.tracks ? `You have ${n(m.have)} of our ${n(m.of)} well-known songs${m.other ? `, plus ${n(m.other)} others the game can still play` : ''}.${s.skipped ? ` ${n(s.skipped)} files were left out: too short, karaoke, or no way to tell what they are.` : ''}${c.tracks < 8 ? ' It needs at least 8 to start playing music.' : ''}` : 'No music added yet.';
  showPlex(d);
  $('cov').textContent = 'Name files “Artist - Title” if they have no tags.'; $('csv').disabled = m.have === m.of;
  $('qstat').textContent = `${n(c.own)} built in, ${n(c.opentdb)} from Open Trivia DB, ${n(c.songs)} songs, ${n(c.weeks)} chart weeks. ${n(c.used)} already asked.`;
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
  $('fstat').textContent = d.films.clips ? `${n(d.films.clips)} clips from ${n(d.films.titles)} films and shows${d.films.grownUp ? `, ${n(d.films.grownUp)} of them for grown-ups` : ''}.` : 'No clips yet.';
  showFinder(d.finder);
  $('grown').checked = d.grownUp; if (document.activeElement !== $('picker')) $('picker').value = d.picker;
  $('vkeyv').placeholder = v.hasKey ? 'A key is saved' : ''; $('vacct').disabled = !v.hasKey;
  $('vneed').textContent = v.need ? `${n(v.need)} lines to make, ${n(v.chars)} characters.${v.account && v.account.left !== null ? ` Your plan has ${n(v.account.left)} credits left.` : ''}` : 'Every line is made.';
  $('vgo').disabled = B.running || !v.hasKey || !v.elevenVoice || !v.need; $('vstop').hidden = !B.running;
  $('vmsg').textContent = B.running ? `Making ${n(B.done)} of ${n(B.total)}…` : B.message;
  $('famstat').textContent = d.family.length ? `${n(d.family.length)} added.${d.family.length < 3 ? ' Add at least three and “Our Family” becomes a category.' : ' “Our Family” is a category in the game.'}` : 'None yet.';
  if (d.pin) $('fpin').textContent = d.pin;
  if (d.familyQr && $('famqr').hidden) { $('famqr').hidden = false; $('famqr').lastElementChild.append(document.importNode(new DOMParser().parseFromString(d.familyQr, 'image/svg+xml').documentElement, true)); }
  const S = d.scores; $('sstat').textContent = S.rows.length ? `${n(S.games)} ${S.games === 1 ? 'game' : 'games'} played.${S.fastest ? ` Fastest buzz: ${S.fastest.name}, ${(S.fastest.ms / 1000).toFixed(2)} seconds.` : ''}` : 'Finish a game and it’ll show here. Only players who’ve typed a name count.';
  $('stab').hidden = $('sclear').hidden = !S.rows.length; const sk = JSON.stringify(S.rows);
  if ($('stab').dataset.k !== sk) { $('stab').dataset.k = sk; $('stab').tBodies[0].replaceChildren(...S.rows.map((r) => { const tr = document.createElement('tr'); for (const x of [r.name, r.wins, r.games, n(r.best)]) tr.append(Object.assign(document.createElement('td'), { textContent: x })); const td = document.createElement('td'); td.append(Object.assign(document.createElement('button'), { textContent: 'Remove', ariaLabel: `Remove ${r.name}`, onclick: () => { if (confirm(`Take ${r.name} off the scoreboard? This can’t be undone.`)) act('/api/scores/remove', { name: r.name }, 'Removed.'); } })); tr.append(td); return tr; })); }
  $('upd').checked = d.updates; const V = $('vers'), vt = d.update ? `Big Red ${d.update} is out. You have ${d.version}. ` : `This is Big Red ${d.version}.`; if (V.dataset.t !== vt) { V.dataset.t = vt; V.textContent = vt; if (d.update) V.append(Object.assign(document.createElement('a'), { href: window.bigRedApp ? 'https://bigredquiz.com/#download' : 'https://github.com/itconor/BigRed/releases/latest', textContent: 'Get it', target: '_blank', rel: 'noopener' })); }
  if (first) {
    $('vnamesv').value = v.names; $('root').value = d.root; $('urlv').value = d.customUrl; $('ffilm').value = d.finder.roots.film; $('ftv').value = d.finder.roots.tv; first = false; }
}
function showPlex(d) {
  const p = d.plex, from = d.finder, on = !!p.server;
  $('pstat').className = p.error || p.away ? 'bad' : '';
  $('pstat').textContent = p.error ? `${p.error}.` : p.busy ? 'Looking for your server…' : p.away ? `${p.server.name} can’t be reached just now, so its songs are left out. They’ll come back by themselves.` : on ? `Connected to ${p.server.name}.${p.looking ? ' Looking through it now.' : ''}` : p.signedIn ? 'Signed in. Choose your server.' : '';
  $('pintro').hidden = p.signedIn; $('pcode').hidden = !p.code; $('pcode').querySelector('.code').textContent = p.code;
  $('pgo').hidden = p.signedIn || !!p.code; $('pfind').hidden = !p.signedIn || (on && !p.away); $('pfind').disabled = p.busy; $('pscan').hidden = !on; $('pout').hidden = !p.signedIn;
  $('pscan').disabled = $('pout').disabled = p.looking || d.scan.running || from.scan.running || from.batch.running;
  $('pon').hidden = !p.signedIn || !(on || p.servers.length);
  const k = JSON.stringify([p.servers, p.server, p.libs]); if ($('pon').dataset.k === k) return; $('pon').dataset.k = k;
  $('pserverw').hidden = p.servers.length < 2 && on;
  $('pserver').replaceChildren(...(on ? [] : [new Option('Choose your server', '')]), ...p.servers.map((s) => new Option(s.name, s.id))); $('pserver').value = p.server?.id ?? '';
  $('plibs').hidden = !p.libs.length;
  $('plibs').replaceChildren($('plibs').firstElementChild, ...p.libs.map((l) => { const w = Object.assign(document.createElement('label'), { className: 'tick' }), i = Object.assign(document.createElement('input'), { type: 'checkbox', checked: l.on }); i.onchange = () => act('/api/plex/library', { key: l.key, on: i.checked }, 'Saved. Press “Look through Plex” to use the change.'); w.append(i, ` ${l.title} (${{ music: 'music', film: 'films', tv: 'TV' }[l.kind]})`); return w; }));
}
let maybes = '';
function showFinder(f) {
  const s = f.scan, B = f.batch, on = s.running || B.running;
  $('fscan').disabled = on; $('fmake').hidden = B.running || !f.scanned; $('fstop').hidden = !B.running;
  $('ffound').className = s.error ? 'bad' : '';
  $('ffound').textContent = s.running ? `Looking: ${n(s.seen)} videos so far` : s.error ? `${s.error}.` : !f.scanned ? ''
    : `You have ${[(f.roots.film || f.film.got) && `${n(f.film.got)} of our ${n(f.film.of)} films`, (f.roots.tv || f.tv.got) && `${n(f.tv.got)} of our ${n(f.tv.of)} shows`].filter(Boolean).join(' and ') || 'none of the films we know'}.${f.other ? ` ${n(f.other)} other titles aren’t on our list, so they’re left out.` : ''}${f.either.length ? ` ${n(f.either.length)} could be one of two films, such as ${f.either[0]}: add the year to the name to use ${f.either.length === 1 ? 'it' : 'them'}.` : ''}`;
  const names = JSON.stringify(f.maybe);
  if (names !== maybes) {
    maybes = names; $('fuse').checked = false; $('fmaybe').querySelector('summary').textContent = `${n(f.maybe.length)} more with no year in the name`;
    $('fmaybe').querySelector('ul').replaceChildren(...f.maybe.map((m) => Object.assign(document.createElement('li'), { textContent: `${m.title}: ${m.file}` })));
  }
  $('fmaybe').hidden = !f.maybe.length || on;
  $('fheld').textContent = f.scanned && f.held ? `${n(f.held)} are for grown-ups. To make clips from those too, tick the grown-ups box under Questions.` : '';
  const c = $('fuse').checked ? f.clipsWithMaybe : f.clips;
  $('fmake').textContent = c ? `Make ${n(c)} ${c === 1 ? 'clip' : 'clips'}` : 'All clips made'; $('fmake').disabled = on || !c;
  $('fmsg').textContent = B.running ? `${B.waiting ? 'Waiting for the game to finish.' : `Making clips${B.now ? `: ${B.now}` : ''}.`} ${n(B.done)} of ${n(B.total)} done. You can close this page.` : B.message;
}
const say = (t, bad = false) => { $('msg').textContent = t; $('msg').className = bad ? 'bad' : ''; };
const act = (path, body, done) => call(path, body).then((d) => { show(d); say(done); }, (e) => { if (e.message !== 'pin') say(e.message, true); });
const load = () => call('/api/setup').then((d) => { show(d); busy ??= setInterval(load, 2000); }, () => {});
$('pin').onsubmit = (e) => { e.preventDefault(); pin = $('pinv').value; sessionStorage.setItem('pin', pin); load(); };
$('pgo').onclick = () => act('/api/plex/start', {}, ''); $('pcancel').onclick = () => act('/api/plex/cancel', {}, '');
$('pfind').onclick = () => act('/api/plex/find', {}, ''); $('pscan').onclick = () => act('/api/plex/scan', {}, 'Looking through Plex.');
$('pserver').onchange = (e) => { if (e.target.value) act('/api/plex/server', { id: e.target.value }, 'Connected.'); };
$('pout').onclick = () => { if (confirm('Sign out of Plex? Its songs leave the game. Film clips already made stay.')) act('/api/plex/signout', {}, 'Signed out of Plex.'); };
$('scan').onsubmit = (e) => { e.preventDefault(); act('/api/scan', { root: $('root').value }, 'Looking for music.'); };
$('url').onsubmit = (e) => { e.preventDefault(); act('/api/url', { url: $('urlv').value.trim() }, 'Address saved.'); };
$('find').onsubmit = (e) => { e.preventDefault(); act('/api/films/scan', { film: $('ffilm').value, tv: $('ftv').value }, 'Looking for films.'); };
$('fmake').onclick = () => act('/api/films/make', { maybe: $('fuse').checked }, 'Started.');
$('fstop').onclick = () => act('/api/films/stop', {}, 'Stopping.');
$('fuse').onchange = load;
$('trivia').onclick = () => act('/api/trivia', {}, 'Fetching, about 20 seconds.');
$('forget').onclick = () => act('/api/forget', {}, 'Every question can come up again.');
$('packs').onclick = () => act('/api/packs', {}, 'Question packs reloaded.');
$('upd').onchange = (e) => act('/api/updates', { on: e.target.checked }, 'Saved.');
$('sclear').onclick = () => { if (confirm('Wipe every win and score? This can’t be undone.')) act('/api/scores/clear', {}, 'The scoreboard is empty.'); };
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
  const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = 'songs-to-find.csv'; a.click();
};
load();

// The desktop app can show a normal folder window instead of asking for a typed path.
if (window.bigRedApp) {
  for (const id of ['root', 'ffilm', 'ftv']) {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Choose…', className: 'choose' });
    b.onclick = async () => { const f = await window.bigRedApp.pickFolder({ root: 'music', ffilm: 'film', ftv: 'tv' }[id]); if (f) $(id).value = f; };
    $(id).closest('label').after(b); $(id).placeholder = 'Choose a folder';
  }
  $('opacks').hidden = false; $('opacks').onclick = () => window.bigRedApp.openPacks();
}

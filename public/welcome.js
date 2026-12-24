// The first thing anybody sees: folders, clips, sound and phones, one screen at a time.
const $ = (id) => document.getElementById(id), n = (x) => x.toLocaleString('en-GB'), some = (x, one, many) => `${n(x)} ${x === 1 ? one : many}`;
const app = window.bigRedApp; if (app) document.body.classList.add('app');
const order = ['hello', 'plex', 'music', 'films', 'clips', 'sound', 'rules', 'phones'];
let step = 'hello', d = null, timer = 0, leaving = false;

async function call(path, body) {
  const r = await fetch(path, { method: body ? 'POST' : 'GET', headers: body ? { 'Content-Type': 'application/json', 'X-BigRed': '1' } : {}, body: body && JSON.stringify(body) });
  if (r.status === 401) { location.replace('/setup'); throw new Error('This has to be done on the game machine'); }
  const j = await r.json(); if (!r.ok) throw new Error(j.error); return j;
}
const el = (tag, text, cls = '') => Object.assign(document.createElement(tag), { textContent: text, className: cls });
const bar = (part, whole) => { const b = el('div', '', whole ? 'bar' : 'bar look'), i = el('i', ''); if (whole) i.style.width = `${100 * part / whole}%`; b.append(i); return b; };
// Rebuilt only when it says something new, so nothing flickers.
const fill = (box, key, make) => { if (box.dataset.key === key) return; box.dataset.key = key; box.replaceChildren(...make()); };
const filmsFound = () => d.finder.film.got + d.finder.tv.got + d.finder.maybe.length;
const steps = () => order.filter((s) => s !== 'clips' || (d && (d.finder.scan.running || (d.finder.scanned && filmsFound()))));

function draw() {
  const list = steps(), at = list.indexOf(step);
  $('dots').replaceChildren(...list.map((_, i) => el('li', '', i < at ? 'done' : i === at ? 'on' : '')));
  for (const s of document.querySelectorAll('[data-step]')) s.hidden = s.dataset.step !== step;
  $('back').style.visibility = at ? '' : 'hidden'; $('skip').hidden = step === 'phones';
  const m = d.scan, f = d.finder, B = f.batch;

  // Plex
  const p = d.plex; $('pgo').hidden = p.signedIn || !!p.code; $('pgo').textContent = p.error ? 'Get a new code' : 'Connect Plex';
  fill($('pone'), JSON.stringify([p.servers, p.server]), () => p.signedIn && !p.server ? p.servers.map((s) => { const b = el('button', s.name); b.onclick = () => act('/api/plex/server', { id: s.id }); return b; }) : []);
  fill($('cplex'), JSON.stringify([p, m.running, d.counts.tracks, f.scan.running, filmsFound()]), () => p.code ? [el('h2', 'On your phone, go to plex.tv/link'), el('p', 'and type'), el('p', p.code, 'pin'), el('p', 'This changes by itself once you’ve done it.')]
    : p.busy ? [el('h2', 'Looking for your server…'), bar(0, 0)]
    : p.error ? [el('h2', 'That didn’t work', 'bad'), el('p', `${p.error}.`)]
    : p.server ? [el('h2', `Connected to ${p.server.name}`), ...(p.looking ? [bar(0, 0)] : []), el('p', p.looking ? 'Looking through it now. You can carry on.' : `${some(d.counts.tracks, 'song', 'songs')} and ${some(filmsFound(), 'film or show', 'films and shows')} we know`)]
    : p.signedIn ? [el('h2', 'Which server?'), el('p', 'Choose the one at home.')]
    : [el('h2', 'Not connected'), el('p', 'That’s fine. You can add it later in Setup.')]);

  // music
  const c = d.coverage;
  fill($('cmusic'), JSON.stringify([m, c, d.root]), () => m.running ? [el('h2', 'Listening through your collection…'), bar(m.done, m.found), el('p', m.found ? `${n(m.done)} of ${n(m.found)} files` : 'Looking for songs')]
    : m.error ? [el('h2', 'That didn’t work', 'bad'), el('p', `${m.error}.`)]
    : d.counts.tracks ? [el('p', n(d.counts.tracks), 'n'), el('h2', d.counts.tracks === 1 ? 'song ready to play' : 'songs ready to play'), el('p', `${n(c.have)} are ones everybody should know.`), el('p', [d.root, p.server && 'Plex'].filter(Boolean).join(' and '), 'where')]
    : d.root ? [el('h2', 'No songs in there'), el('p', m.found ? `${some(m.found, 'file', 'files')}, but none we can use. Songs need to be over a minute long, with the artist and title in the file or its name.` : 'Try the folder one level up, or carry on without.'), el('p', d.root, 'where')]
    : [el('h2', 'No music yet'), el('p', 'That’s fine. There are written music questions too.')]);

  // films and shows
  fill($('cfilms'), JSON.stringify([f.scan, f.scanned, f.film, f.tv, f.roots, f.maybe.length]), () => f.scan.running ? [el('h2', 'Looking for films and shows…'), bar(0, 0), el('p', `${some(f.scan.seen, 'video', 'videos')} so far`)]
    : f.scan.error ? [el('h2', 'That didn’t work', 'bad'), el('p', `${f.scan.error}.`)]
    : f.scanned && filmsFound() ? [el('p', n(filmsFound()), 'n'), el('h2', filmsFound() === 1 ? 'title we know' : 'titles we know'), el('p', [some(f.film.got, 'film', 'films'), some(f.tv.got, 'show', 'shows'), f.maybe.length && `${n(f.maybe.length)} to check`].filter(Boolean).join(', ')), el('p', [f.roots.film, f.roots.tv, p.server && 'Plex'].filter(Boolean).join(' and '), 'where')]
    : f.scanned ? [el('h2', 'Nothing we know in there'), el('p', 'Names like “Grease (1978)” work best. You can carry on without.')]
    : [el('h2', 'No films yet'), el('p', 'That’s fine. There are written film and TV questions too.')]);

  // clips
  const clips = $('maybe').checked ? f.clipsWithMaybe : f.clips;
  $('cliptext').textContent = B.running ? 'They’re being made now, quietly in the background. You can start playing: it waits while a game is on and carries on afterwards.' : 'This can take a while with a big collection, but it runs in the background. You can play straight away, and new clips join in as they’re ready.';
  $('grown').checked = d.grownUp; $('grown').disabled = $('maybe').disabled = B.running;
  $('maybewrap').hidden = $('maybelist').hidden = !f.maybe.length;
  $('maybewrap').querySelector('span').textContent = `Also use ${some(f.maybe.length, 'title', 'titles')} with no year in the name. Remakes share names, so have a look first.`;
  fill($('maybelist').querySelector('ul'), JSON.stringify(f.maybe), () => f.maybe.map((x) => el('li', `${x.title}: ${x.file}`)));
  fill($('cclips'), JSON.stringify([B, clips, d.films, f.held, d.grownUp]), () => {
    if (B.running) return [el('h2', 'Making clips…'), bar(B.done, B.total), el('p', `${n(B.done)} of ${n(B.total)}`), el('p', B.now || '', 'where')];
    const out = [];
    if (clips) { const b = el('button', `Make ${some(clips, 'clip', 'clips')}`); b.onclick = () => act('/api/films/make', { maybe: $('maybe').checked }); out.push(el('p', n(clips), 'n'), el('h2', clips === 1 ? 'clip to make' : 'clips to make'), b); }
    else out.push(el('h2', d.films.clips ? 'All clips made' : 'Nothing to make'));
    if (d.films.clips) out.push(el('p', `${some(d.films.clips, 'clip', 'clips')} ready.`));
    if (B.message && !clips) out.push(el('p', B.message));
    if (f.held && !d.grownUp) out.push(el('p', `${n(f.held)} left out because they’re for grown-ups.`));
    return out;
  });

  // sound, questions, phones
  for (const b of $('picker').children) { b.classList.toggle('on', b.dataset.v === d.picker); b.setAttribute('aria-pressed', b.dataset.v === d.picker); }
  $('trivia').disabled = d.trivia.running; $('tstat').textContent = d.trivia.message || (d.counts.opentdb ? `You have ${n(d.counts.opentdb)} of these already.` : '');
  fill($('qr'), d.qr, () => [...new DOMParser().parseFromString(d.qr, 'image/svg+xml').childNodes].map((x) => document.importNode(x, true)));
  $('addr').textContent = d.url.replace(/^http:\/\//, '').replace(/\/$/, '');
  $('joined').textContent = d.players.length ? `${new Intl.ListFormat('en-GB').format(d.players)} ${d.players.length === 1 ? 'is' : 'are'} in!` : 'Waiting for the first phone…';
  $('usb').textContent = d.usb.connected ? 'USB buzzers are plugged in and ready.' : 'Got USB quiz buzzers? Plug them in any time.';
  $('help').hidden = !app;

  const busy = step === 'music' ? m.running : ['films', 'clips'].includes(step) && f.scan.running;
  $('next').textContent = step === 'hello' ? 'Let’s go' : step === 'phones' ? 'Start playing' : (step === 'plex' && !p.signedIn && !p.code) || (step === 'music' && !d.counts.tracks && !busy) || (step === 'films' && !filmsFound() && !busy) ? 'I’ll skip this' : 'Next';
  $('busy').textContent = step !== 'music' && m.running ? 'Still reading your music in the background' : step === 'music' && busy ? 'You can carry on while it looks' : !['clips'].includes(step) && B.running ? `Making clips in the background: ${n(B.done)} of ${n(B.total)}` : $('busy').dataset.err ?? '';
}
const oops = (e) => { $('busy').dataset.err = e.message; $('busy').textContent = e.message; };
async function load() {
  clearTimeout(timer);
  try {
    d = await call('/api/setup'); if (leaving) return;
    if (d.playing) return finish();   // somebody pressed ready on every phone
    if (!steps().includes(step)) step = 'films';
    draw();
  } catch (e) { oops(e); }
  timer = setTimeout(load, d?.plex.code || d?.plex.busy || d?.plex.looking || d?.scan.running || d?.finder.scan.running ? 500 : 1200);
}
const act = (path, body) => { delete $('busy').dataset.err; return call(path, body).then((x) => { d = x; draw(); load(); }, oops); };
async function finish() {
  if (leaving) return; leaving = true;
  try { await call('/api/welcomed', {}); location.replace('/tv'); } catch (e) { leaving = false; oops(e); }
}
function go(by) {
  const list = steps(), to = list[list.indexOf(step) + by];
  delete $('busy').dataset.err; host.pause();
  if (!to) { if (by > 0) finish(); return; }
  step = to; draw(); $('next').focus({ preventScroll: true }); scrollTo(0, 0);
}
$('next').onclick = () => go(1); $('back').onclick = () => go(-1); $('skip').onclick = finish;

async function find(kind) {
  const box = $(`f${kind}`);
  if (app) { const f = await app.pickFolder(kind); if (!f) return; box.value = f; }
  if (!box.value.trim()) return box.focus();
  if (kind === 'music') return act('/api/scan', { root: box.value });
  return act('/api/films/scan', { film: $('ffilm').value || d.finder.roots.film, tv: $('ftv').value || d.finder.roots.tv });
}
for (const f of document.querySelectorAll('.pick')) {
  f.onsubmit = (e) => { e.preventDefault(); find(f.dataset.for); };
  if (app) f.querySelector('button').textContent = { music: 'Choose my music folder', film: 'Choose my films folder', tv: 'Choose my TV shows folder' }[f.dataset.for];
}
$('pgo').onclick = () => act('/api/plex/start', {});
$('grown').onchange = (e) => act('/api/mix', { grownUp: e.target.checked }); $('maybe').onchange = draw;
$('picker').onclick = (e) => { if (e.target.dataset.v) act('/api/picker', { picker: e.target.dataset.v }); };
$('trivia').onclick = () => act('/api/trivia', {}); $('help').onclick = () => app.help();
const host = new Audio(); host.muted = new URLSearchParams(location.search).has('mute');
$('hear').onclick = async () => {
  try { host.src = (await call('/api/voice/hello', {})).src; await host.play(); $('heard').textContent = 'Nothing? Check the volume, and which speakers this computer is using.'; }
  catch (e) { $('heard').textContent = e.message; }
};
$('cast').append(...[0, 1, 2, 3, 4, 5].map((i) => Object.assign(new Image(), { src: `/faces/${i}-happy.webp`, alt: '' })));
load().then(() => { if (!d) return; $('fmusic').value = d.root; $('ffilm').value = d.finder.roots.film; $('ftv').value = d.finder.roots.tv; $('next').focus(); });

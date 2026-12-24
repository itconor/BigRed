const $ = (id) => document.getElementById(id), wrongs = [...document.querySelectorAll('.wrong')];
// A phone that scanned the code in Setup brings the PIN with it.
if (/^#\d{4}$/.test(location.hash)) { sessionStorage.setItem('pin', location.hash.slice(1)); history.replaceState(null, '', location.pathname); }
let pin = sessionStorage.getItem('pin') ?? '', editing = null, items = [], blob = null;
const head = () => ({ 'X-Pin': pin, 'X-BigRed': '1' });
async function call(path, body) {
  const r = await fetch(path, { method: body ? 'POST' : 'GET', headers: { ...head(), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
  if (r.status === 401) { $('pin').hidden = false; $('all').hidden = true; throw new Error('pin'); }
  const d = await r.json(); if (!r.ok) throw new Error(d.error); return d;
}
const say = (t, bad = false) => { $('msg').textContent = t; $('msg').className = bad ? 'bad' : ''; };
const fail = (e) => { if (e.message !== 'pin') say(e.message, true); };
async function show(d) {
  $('pin').hidden = true; $('all').hidden = false; items = d.family;
  $('stat').textContent = !items.length ? 'Nothing yet.' : items.length < 3 ? `${items.length} so far. Add at least three and “Our Family” becomes a category.` : `${items.length} added. “Our Family” is now a category.`;
  const old = new Map([...$('list').children].map((li) => [li.dataset.id, li]));
  $('list').replaceChildren(...[...items].reverse().map((x) => {
    const li = old.get(x.id) ?? document.createElement('li'); const img = li.querySelector('img') ?? Object.assign(new Image(), { alt: '' });
    if (!li.dataset.id) { li.dataset.id = x.id; fetch(`/api/family/media?thumb&id=${x.id}`, { headers: head() }).then((r) => r.blob()).then((b) => { if (b.type.startsWith('image/')) img.src = URL.createObjectURL(b); }, () => {}); }
    const t = document.createElement('div'), b = (txt, fn) => Object.assign(document.createElement('button'), { type: 'button', textContent: txt, ariaLabel: `${txt}: ${x.text}`, onclick: fn });
    t.append(Object.assign(document.createElement('b'), { textContent: x.text }), Object.assign(document.createElement('p'), { textContent: `${x.kind === 'video' ? 'Video. ' : ''}Answer: ${x.right}` }), b('Change', () => edit(x)), b('Delete', () => { if (confirm('Delete this from the game? Your own copy isn’t touched.')) call('/api/family/remove', { id: x.id }).then((d2) => { if (editing === x.id) clear(); show(d2); }, fail); }));
    li.replaceChildren(img, t); return li;
  }));
}
function clear() { editing = null; $('new').reset(); if (blob) URL.revokeObjectURL(blob); blob = null; $('vid').removeAttribute('src'); $('look').hidden = true; $('file').hidden = false; $('cancel').hidden = true; $('save').textContent = 'Add it to the game'; document.querySelector('label[for=file]').hidden = false; }
function edit(x) { clear(); editing = x.id; $('text').value = x.text; $('right').value = x.right; wrongs.forEach((w, i) => { w.value = x.wrong[i]; }); $('file').hidden = true; document.querySelector('label[for=file]').hidden = true; $('cancel').hidden = false; $('save').textContent = 'Save changes'; say(''); $('text').focus(); scrollTo(0, 0); }
$('cancel').onclick = () => { clear(); say(''); };
// Asked for JPGs, an iPhone turns its own HEIC photos into one. Anything else may have HEIC files lying about.
if (!/iPhone|iPad/.test(navigator.userAgent) && !(/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) $('file').accept += ',.heic,.heif';
$('pic').onerror = () => { $('pic').hidden = true; };
$('file').onchange = () => {
  const f = $('file').files[0]; if (blob) URL.revokeObjectURL(blob); blob = null; $('look').hidden = !f; if (!f) return;
  blob = URL.createObjectURL(f); const v = f.type.startsWith('video/'); $('vid').hidden = $('vhelp').hidden = !v; $('pic').hidden = v; if (v) $('vid').src = blob; else { $('vid').removeAttribute('src'); $('pic').src = blob; } say('');
};
// fetch can't say how far an upload has got, and a phone video can take a while.
const upload = (f, start) => new Promise((ok, no) => {
  const x = new XMLHttpRequest(); x.open('POST', `/api/family/upload?start=${start.toFixed(2)}`); for (const [k, v] of Object.entries(head())) x.setRequestHeader(k, v);
  x.upload.onprogress = (e) => { if (e.lengthComputable) say(e.loaded < e.total ? `Copying it over: ${Math.round((e.loaded / e.total) * 100)}%` : 'Getting it ready for the TV…'); };
  x.onload = () => { let d = {}; try { d = JSON.parse(x.responseText); } catch { /* below */ } if (x.status === 200) ok(d); else no(new Error(d.error ?? 'That didn’t work. Try again')); };
  x.onerror = () => no(new Error('Lost touch with the game machine. Try again')); x.setRequestHeader('Content-Type', 'application/octet-stream'); x.send(f);
});
$('new').onsubmit = async (e) => {
  e.preventDefault(); const f = $('file').files[0], q = { text: $('text').value.trim(), right: $('right').value.trim(), wrong: wrongs.map((w) => w.value.trim()) };
  if (!editing && !f) return say('Choose a photo or video first', true);
  if (!q.text || !q.right || q.wrong.some((w) => !w)) return say('Fill in the question, the right answer and all three wrong ones', true);
  if (new Set([q.right, ...q.wrong].map((w) => w.toLowerCase())).size < 4) return say('Two of the answers are the same', true);
  $('save').disabled = true;
  try { const was = editing, id = was ?? (await upload(f, $('vid').hidden ? 0 : $('vid').currentTime)).id; const d = await call('/api/family/save', { id, ...q }); clear(); await show(d); say(was ? 'Saved.' : 'Added. Got another?'); } catch (err) { fail(err); } finally { $('save').disabled = false; }
};
const load = () => call('/api/setup').then(show, fail);
$('pin').onsubmit = (e) => { e.preventDefault(); pin = $('pinv').value; sessionStorage.setItem('pin', pin); load(); };
load();

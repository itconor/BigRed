import { COLOURS, NOISES, esc, money, face, live } from '/shared.js';
import { wake, play } from '/sound.js';
import { stayAwake } from '/awake.js';
const $ = (id) => document.getElementById(id);
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
let id = store.get('bigred-key');
if (!id) { id = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''); store.set('bigred-key', id); }

let s = null, key = '';
const send = live({ t: 'hello', role: 'play', key: id }, (m) => { if (m.t === 'state') { s = m; draw(); settle(m.settling); } }, (on) => { $('lost').hidden = on; });
const me = () => s.players.find((p) => p.id === s.me);
const nm = (x) => esc(s.players.find((p) => p.id === x)?.name ?? 'Somebody');
// Your noise comes out of your own phone the instant you hit the button, as well as the TV.
const loud = () => store.get('bigred-quiet') !== '1';
const noise = (n) => { const i = NOISES.indexOf(n); if (loud() && i >= 0) play(`noise:${i}`); };
// Phones only allow sound after a tap, and each kind of browser counts a different part of the tap.
for (const e of ['pointerdown', 'touchend', 'click']) addEventListener(e, () => { if (loud()) wake().catch(() => {}); }, { passive: true });
// While the new buttons settle they look asleep, so nobody picks an answer mid-hammer.
let settled = null;
function settle(ms) { clearTimeout(settled); $('pad').classList.toggle('settling', ms > 0); if (ms > 0) settled = setTimeout(() => $('pad').classList.remove('settling'), ms); }
const press = (b) => { const p = me();
  if (p && s.phase === 'lobby') { if (b === 'red' && !p.ready) noise(p.noise); else if (b === 2 || b === 3) noise(NOISES[(NOISES.indexOf(p.noise) + (b === 3 ? 1 : NOISES.length - 1)) % NOISES.length]); }
  if (p && b === 'red' && s.phase === 'buzz' && !p.out) noise(p.noise);
  navigator.vibrate?.(b === 'red' ? 60 : 25); send({ t: 'press', b, qn: s.phase === 'lobby' || s.phase === 'final' ? null : s.qn }); };

const dome = (label, off = false) => `<button class="dome" data-b="red" ${off ? 'disabled' : ''}><i>${label}</i></button>`;
const keys = (labels, mine = null) => `<div class="keys ${mine !== null ? 'done' : ''}">${labels.map((l, i) => `<button class="key c-${COLOURS[i]} ${mine === i ? 'mine' : ''}" data-b="${i}" ${mine !== null ? 'disabled' : ''}>${esc(l)}</button>`).join('')}</div>`;
const mid = (title, text = '', mood = 'ok') => `<div class="mid">${face(me().avatar, mood)}<h1>${title}</h1><p>${text}</p></div>`;

const mySwitch = (p) => `<button class="kid ${p.kid ? 'on' : ''}" data-kid aria-pressed="${p.kid}">${p.kid ? 'Playing as a child' : 'Playing as a child? Tap here'}</button>`;
function view() {
  const p = me();
  if (!p) return s.full ? '<div class="mid"><h1>All eight places are taken</h1><p>You’ll be able to join when someone leaves.</p></div>'
    : `<form><h1>Big <em>Red</em></h1><label for="n">Your name</label><input id="n" maxlength="14" autocomplete="nickname" enterkeyhint="go" value="${esc(store.get('bigred-name') ?? '')}"><button class="go">Join the game</button></form>`;
  if (s.paused) return mid('Paused', s.captain ? 'Open the menu to carry on.' : 'Back in a minute.');
  const mine = s.buzzer === p.id;
  if (p.late && p.out && s.round && !['scores', 'final'].includes(s.phase)) return mid('You’re in!', s.round.id === 'countdown' ? 'This is the last round, so watch the finish. You’ll be in the next game.' : 'This round has already started. You’ll play from the next one.');
  switch (s.phase) {
    case 'lobby': return `<div class="swap"><button data-b="0" aria-label="Previous character">‹</button>${face(p.avatar, p.ready ? 'happy' : 'ok')}<button data-b="1" aria-label="Next character">›</button></div><div class="swap noise"><button data-b="2" aria-label="Previous buzzer noise">‹</button><b><small>Your buzzer</small>${esc(p.noise)}</b><button data-b="3" aria-label="Next buzzer noise">›</button></div>${dome(p.ready ? 'Ready!' : 'I’m ready')}<p>${p.ready ? 'Waiting for everyone else' : 'Pick a character and a noise, then hit the button'}</p>${mySwitch(p)}`;
    case 'intro': return mid(esc(s.round.name), esc(s.round.how));
    case 'read': return s.round.id === 'intro' ? mid('Listen…', 'The points drop as it plays') : s.round.id === 'robbery' ? dome('Wait…', true) : mid(s.question.hasPicture ? 'Look…' : s.question.hasVideo ? 'Watch…' : s.question.hasAudio ? 'Listen…' : 'Get ready…', 'Eyes on the TV');
    case 'pick': return !s.chooser || s.chooser === p.id ? `<p>${s.chooser ? 'You choose the category' : 'Vote for a category'}</p>${keys(s.choices, s.mine)}` : mid(`${nm(s.chooser)} is choosing`, 'Hope it’s a good one.');
    case 'picked': return mid(esc(s.topic), 'Eyes on the TV');
    case 'bet': return `<p>${esc(s.topic ?? 'Pot Luck')}: how sure are you?</p>${keys(s.bets.map(money), p.answered ? s.betIndex : null)}`;
    case 'toss': return mine ? `<p>Who gets the pie?</p>${keys(s.victims.map((v) => s.players.find((o) => o.id === v)?.name ?? ''))}` : mid('Duck!', `${nm(s.buzzer)} has a pie.`, 'sad');
    case 'drain': return p.out ? mid('Out of time', 'Watch the rest from here.', 'sad') : keys(s.question.options, s.mine);
    case 'answer': return p.out ? mid('Covered in pie', 'You’re out until the next round.', 'sad') : s.extra && !p.kid && s.mine === null ? mid('Time’s up', 'The children get a bit longer.') : keys(s.question.options, s.mine);
    case 'buzz': return p.out ? mid('You’ve had your go', 'Someone else gets a chance.', 'sad') : `${s.question.options ? '' : '<p>Know it? You’ll get the answers when you buzz</p>'}${dome('Buzz!')}`;
    case 'solo': return mine ? keys(s.question.options) : mid(`${nm(s.buzzer)} buzzed`, 'Fingers crossed they’re wrong.');
    case 'steal': return mine ? `<p>Who do you want to rob?</p>${keys(s.victims.map((v) => { const x = s.players.find((o) => o.id === v); return `${x?.name}: ${money(x?.score ?? 0)}`; }))}` : mid('Hide your points!', `${nm(s.buzzer)} is choosing who to rob.`, 'sad');
    case 'potato': return s.holder === p.id ? keys(s.question.options) : mid(`${nm(s.holder)} has the bomb`, 'You could be next.');
    case 'passed': return s.holder === p.id ? mid('You’ve got the bomb!', '', 'sad') : mid('Phew', 'Not you. Yet.');
    case 'boom': return s.result?.by === p.id ? mid('Bang!', 'You were holding it.', 'sad') : mid('Safe!', '', 'happy');
    case 'reveal': if (s.result?.kind === 'splat') return s.result.from === p.id ? mid('Splat!', s.result.out ? 'That’s you out.' : 'One more and you’re out.', 'sad') : mid('Missed you!', `${nm(s.result.from)} got the pie.`, 'happy');
      if (s.round.id === 'countdown') return p.out ? mid('Out of time', '', 'sad') : s.mine === s.question.correct ? mid('Right!', `${(p.fuel / 1000).toFixed(1)} seconds left`, 'happy') : mid('Wrong!', `${(p.fuel / 1000).toFixed(1)} seconds left`, 'sad');
      return p.delta > 0 ? mid(`+${money(p.delta)}`, '', 'happy') : p.delta < 0 ? mid(`−${money(-p.delta)}`, s.result?.from === p.id ? `${nm(s.result.by)} robbed you!` : '', 'sad') : mid('No points', `It was ${esc(s.question.options[s.question.correct])}.`, 'sad');
    case 'scores': { const r = 1 + s.players.filter((o) => o.score > p.score).length; return mid(s.players.length > 1 ? `You’re ${ord(r)}` : 'So far', `${money(p.score)} points`, r === 1 ? 'happy' : 'ok'); }
    case 'final': if (s.drum) return mid('And the winner is…', 'Eyes on the TV');
      { const r = p.place ?? 1; return `<h1>${r === 1 ? (s.players.filter((o) => o.place === 1).length > 1 ? 'It’s a draw!' : s.players.length > 1 ? 'You win!' : 'Well played!') : `You came ${ord(r)}`}</h1>${dome('Play again')}`; }
  }
  return '';
}
const ord = (n) => `${n}${['th', 'st', 'nd', 'rd'][n] ?? 'th'}`;

function draw() {
  const p = me();
  $('me').hidden = !p; stayAwake(!!p);
  if (p) $('me').innerHTML = `${face(p.avatar)}<b>${esc(p.name)}</b>${s.phase === 'lobby' ? '' : `<span class="score">${money(p.score)}</span>`}<button data-menu>Menu</button>`;
  const html = view();
  // Leave the page alone unless it really changed, so typing and held buttons survive.
  if (html !== key) { key = html; $('pad').innerHTML = html; }
  if ($('menu').open && !$('menu').contains(document.activeElement?.closest?.('input'))) menu();
}
document.addEventListener('submit', (e) => {
  e.preventDefault(); const n = $('n').value.trim(); store.set('bigred-name', n); send({ t: 'join', name: n, kid: store.get('bigred-kid') === '1' });
});
const setKid = (on) => { store.set('bigred-kid', on ? '1' : '0'); send({ t: 'kid', on }); };
$('pad').addEventListener('click', (e) => { if (e.target.closest('[data-kid]')) setKid(!me().kid); });
// Pointer down, not click: a buzzer has to go off when you hit it, not when you let go.
$('pad').addEventListener('pointerdown', (e) => {
  const b = e.target.closest('[data-b]'); if (!b || b.disabled) return;
  e.preventDefault(); press(b.dataset.b === 'red' ? 'red' : +b.dataset.b);
});
$('pad').addEventListener('keydown', (e) => { const b = e.target.closest('[data-b]'); if (b && !e.repeat && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); press(b.dataset.b === 'red' ? 'red' : +b.dataset.b); } });
$('me').addEventListener('click', (e) => { if (e.target.closest('[data-menu]')) { board = false; menu(); $('menu').showModal(); } });

let board = false;
function menu() {
  if (board && s.board) { $('menu').innerHTML = `<h2>Family scoreboard</h2><div class="list"><table><tr><th>Name</th><th>Wins</th><th>Best score</th></tr>${s.board.rows.map((r) => `<tr><td>${esc(r.name)}</td><td>${r.wins}</td><td>${money(r.best)}</td></tr>`).join('')}</table>${s.board.fastest ? `<p>Fastest buzz: ${esc(s.board.fastest.name)}, ${(s.board.fastest.ms / 1000).toFixed(2)} seconds</p>` : ''}<button data-do="back">Back</button></div>`; return; }
  const lobby = s.phase === 'lobby', c = s.captain, b = (act, t, cls = '') => `<button class="${cls}" data-do="${act}">${t}</button>`;
  $('menu').innerHTML = `<h2>${c ? 'You’re the captain' : 'Menu'}</h2><div class="list">
  ${c && lobby ? `<p>Game length</p><div class="seg">${['short', 'medium', 'long'].map((l) => `<button data-len="${l}" class="${s.length === l ? 'on' : ''}">${l[0].toUpperCase() + l.slice(1)}</button>`).join('')}</div><p>Who picks the category?</p><div class="seg">${[['last', 'Last place'], ['winner', 'Winner'], ['vote', 'Vote']].map(([v, t]) => `<button data-pick="${v}" class="${s.picker === v ? 'on' : ''}">${t}</button>`).join('')}</div>${b('start', 'Start now')}` : ''}
  ${c && !lobby && s.phase !== 'final' ? b('pause', s.paused ? 'Carry on' : 'Pause') + b('skip', 'Skip this bit') + (s.question?.hasVideo && !s.question.own ? b('bin', 'Never show this clip again') : '') : ''}
  ${s.players.filter((p) => p.id === s.me || (c && (p.kind === 'usb' || !p.connected))).map((p) => `<div class="p"><input aria-label="Name for ${esc(p.name)}" maxlength="14" value="${esc(p.name)}" data-name="${esc(p.id)}">${lobby ? `<button data-kidof="${esc(p.id)}" class="${p.kid ? 'on' : 'off'}" aria-pressed="${p.kid}">Child</button>` : ''}${p.id === s.me ? '' : `<button data-remove="${esc(p.id)}">Remove</button>`}</div>`).join('')}
  ${c && !lobby ? b('end', 'End this game', 'warn') : ''}
  ${s.board?.rows.length ? b('board', 'Family scoreboard') : ''}
  ${b('noise', loud() ? 'Buzzer noise on this phone: on' : 'Buzzer noise on this phone: off')}
  ${b('leave', 'Leave', 'warn')}${b('close', 'Close')}</div>`;
}
$('menu').addEventListener('click', (e) => {
  const t = e.target; if (t === $('menu')) return $('menu').close();
  if (t.dataset.len) send({ t: 'control', do: 'length', value: t.dataset.len });
  if (t.dataset.pick) send({ t: 'control', do: 'picker', value: t.dataset.pick });
  if (t.dataset.remove) send({ t: 'control', do: 'remove', id: t.dataset.remove });
  const k = s.players.find((p) => p.id === t.dataset.kidof); if (k) { if (k.id === s.me) setKid(!k.kid); else send({ t: 'control', do: 'kid', id: k.id, on: !k.kid }); }
  const d = t.dataset.do; if (!d) return;
  if (d === 'back') { board = false; return menu(); } if (d === 'board') { board = true; return menu(); }
  if (d === 'noise') { store.set('bigred-quiet', loud() ? '1' : '0'); menu(); return; }
  if (d === 'leave') send({ t: 'leave' }); else if (d !== 'close') send({ t: 'control', do: d });
  $('menu').close();
});
$('menu').addEventListener('change', (e) => {
  const n = e.target.dataset.name; if (!n) return;
  if (n === s.me) { store.set('bigred-name', e.target.value.trim()); send({ t: 'name', name: e.target.value }); } else send({ t: 'control', do: 'rename', id: n, name: e.target.value });
});

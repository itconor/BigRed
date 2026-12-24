import { COLOURS, TINTS, NAMES, esc, money, face, live } from '/shared.js';
import { wake, awake, play, stopRoll, muted, backwards, stopBackwards, backVolume } from '/sound.js';

const $ = (id) => document.getElementById(id);
const [bar, scene, pods, clip] = [$('bar'), $('scene'), $('podiums'), $('clip')];
const talk = $('host'), film = $('film');
clip.muted = talk.muted = film.muted = muted;
let s = null, got = 0, key = '', lastSec = null;
const PIE = '<svg class="pie" viewBox="0 0 60 60"><path d="M30 6c8 0 10 5 16 8s9 10 7 17 2 9-4 15-11 5-18 8-13-2-18-6-9-9-7-17-1-12 5-17 11-8 19-8z" fill="#fff6e0"/><circle cx="24" cy="27" r="4" fill="#ffcf1a"/><circle cx="37" cy="34" r="3" fill="#ffcf1a"/><path d="M20 48c0 5-1 8 1 9s3-3 3-7" fill="#fff6e0"/></svg>';
const BOMB = `<svg class="bomb" viewBox="0 0 60 60"><path d="M36 14c4-9 12-9 14-3" fill="none" stroke="#ffcf1a" stroke-width="4"/><circle cx="51" cy="10" r="5" fill="#ff8213"/><circle cx="28" cy="35" r="21" fill="#0d0519"/><rect x="29" y="10" width="13" height="10" rx="2" transform="rotate(35 35 15)" fill="#0d0519"/><path d="M15 31c1-6 5-10 10-11" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round"/></svg>`;

// The 3D studio. Without it (an old TV browser, or /tv?flat) the simpler screen carries on as before.
let stage = null;
if (!new URLSearchParams(location.search).has('flat')) {
  try {
    const { makeStage } = await import('/stage.js');
    stage = makeStage($('stage'), { talking: () => talking(), sound: (n) => play(n), musicOn: () => (!clip.paused || !!s?.clip?.trick) && !!s?.clip && !s.clip.video && !s.paused });
    document.body.classList.add('three'); stage.onFrame(tags); window.stage = stage;
  } catch (e) { console.warn('No 3D here:', e.message); }
}
// Names and scores ride on the front of each desk.
function tags() {
  for (const el of pods.children) {
    const a = stage.project(el.dataset.id, 0.6), b = stage.project(el.dataset.id, 1.6); if (!a || !b) continue;
    const unit = (a.y - b.y) * innerHeight; el.style.setProperty('--u', `${(unit * 0.108).toFixed(2)}px`); el.style.transform = `translate(${(a.x * innerWidth).toFixed(1)}px,${(a.y * innerHeight).toFixed(1)}px) translate(-50%,-50%)`;
  }
}

const send = live({ t: 'hello', role: 'tv' }, (m) => {
  if (m.t === 'say') { lines = m.src; nextLine(); return; }
  if (m.t === 'sound') { play(m.name); if (m.name === 'final') stopRoll(); if (m.name === 'final' || (m.name === 'right' && s?.phase !== 'pick')) play('clap'); if (m.name === 'round') play('whoosh'); if (m.name === 'boom') { document.body.classList.add('shake'); setTimeout(() => document.body.classList.remove('shake'), 700); } return; }
  if (m.t !== 'state') return;
  s = m; got = s.got = performance.now(); stage?.update(s); draw();
}, (on) => { $('lost').hidden = on; if (!on) { clip.pause(); film.pause(); stopBackwards(); } });

const who = (id) => s.players.find((p) => p.id === id);
const nm = (id) => esc(who(id)?.name ?? 'Somebody');

function draw() {
  $('paused').hidden = !s.paused; document.body.dataset.phase = s.phase; document.body.dataset.round = s.round?.id ?? ''; document.body.classList.toggle('drum', !!s.drum);
  bar.innerHTML = s.round && s.phase !== 'intro' ? `<h2>${esc(s.round.name)}</h2><span class="step">${s.phase === 'scores' ? `Round ${s.round.no} of ${s.round.of}` : s.round.id === 'potato' ? `Bomb ${s.step.no} of ${s.step.of}` : s.round.id === 'countdown' ? 'Last one standing wins' : s.round.id === 'pies' ? 'Two pies and you’re out' : ['pick', 'picked', 'bet'].includes(s.phase) ? `Round ${s.round.no} of ${s.round.of}` : `Question ${s.step.no} of ${s.step.of}`}</span>` : '';
  const k = ['read', 'answer', 'buzz', 'solo', 'steal', 'reveal', 'potato', 'passed', 'toss', 'drain'].includes(s.phase) ? `q${s.qn}` : `${s.phase}${s.round?.id ?? ''}${s.step.no}${s.drum ? 'drum' : ''}`;
  if (k !== key) { key = k; film.hidden = true; document.body.append(film); boardUp = false; scene.innerHTML = SCENES[k[0] === 'q' ? 'ask' : s.phase]?.() ?? ''; if (k[0] === 'q' && s.question.hasVideo) { scene.querySelector('.screen').append(film); film.hidden = false; } }
  if (k[0] === 'q') askUpdate();
  if (s.phase === 'pick' || s.phase === 'picked') pickUpdate();
  if (s.phase === 'lobby') lobbyUpdate();
  podiums(); music();
}
const SCENES = {
  lobby: () => `<div class="lobby"><div><h1>Big <em>Red</em></h1><div class="swap"><ol><li><kbd>Phones:</kbd> scan the code to join</li><li><kbd>Buzzers:</kbd> hit the red button to join, blue and orange change character, green and yellow change your noise</li><li><kbd>Ready?</kbd> Hit red. When everyone’s lit up, we’re off.</li></ol><div class="board"></div></div><p class="count"></p></div><div class="ticket">${s.qr ?? ''}<p>${esc(s.url.replace(/^http:\/\//, '').replace(/\/$/, ''))}</p></div></div>`,
  intro: () => `<div class="intro"><small>Round ${s.round.no} of ${s.round.of}</small><h1>${esc(s.round.name)}</h1><p>${esc(s.round.how)}</p></div>`,
  ask: () => `<div class="ask ${s.question.hasVideo || s.question.hasPicture ? 'film' : s.question.hasAudio ? 'song' : ''}"><div class="q"><div class="cat">${esc(s.question.category)}</div><h1 class="${s.question.text.length > 95 ? 'long' : s.question.text.length > 24 ? 'mid' : ''}">${esc(s.question.text)}</h1></div>${s.question.hasAudio ? `<div class="tune ${s.question.trick ?? ''}"><div class="record"></div><div class="eq">${'<i></i>'.repeat(14)}</div></div>` : ''}${s.question.hasVideo ? '<div class="screen"></div>' : s.picture ? `<div class="screen"><img src="${esc(s.picture)}" alt=""></div>` : ''}<div class="status ${s.round?.id === 'potato' ? 'fuse' : ''}"><div class="clock"><i></i></div><p></p></div><div class="opts">${COLOURS.map((c) => `<div class="opt wait c-${c}"><span></span><div class="who"></div></div>`).join('')}</div></div>`,
  pick: () => `<div class="pick"><h1></h1><div class="topics">${COLOURS.map((c, i) => s.choices[i] ? `<div class="topic c-${c}"><b>${esc(s.choices[i])}</b><span class="who"></span></div>` : '').join('')}</div><div class="status"><div class="clock"><i></i></div><p></p></div></div>`,
  picked: () => SCENES.pick(),
  bet: () => `<div class="pick"><small>The category is</small><h1>${esc(s.topic ?? 'Pot Luck')}</h1><div class="topics bets">${COLOURS.map((c, i) => `<div class="topic c-${c}"><b>${money(s.bets[i])}</b></div>`).join('')}</div><div class="status"><div class="clock"><i></i></div><p>Place your bets</p></div></div>`,
  boom: () => `<div class="big boom"><h1>Bang!</h1><p>${s.result?.by ? `${nm(s.result.by)} was holding it${s.result.amount ? ` and loses ${money(-s.result.amount)}` : ''}.` : 'Nobody was holding it.'}</p></div>`,
  scores: () => table('Scores so far'),
  final: () => { if (s.drum) return '<div class="big hush"><h1>And the winner is…</h1></div>'; const w = ranked()[0], ties = s.players.filter((p) => p.place === 1); if (ties.length > 1) return `<div class="big champ" style="--n:14"><h1><span>It’s a draw!</span></h1><div class="under"><p>${ties.map((p) => esc(p.name)).join(' and ')} on ${money(w.score)} points. Hit red to play again.</p>${fame()}</div></div>`; return w ? `<div class="big ${s.players.length > 1 ? 'champ' : ''}" style="--n:${w.name.length + 6}">${face(w.avatar, 'happy')}<h1>${s.players.length > 1 ? `<span>${esc(w.name)}</span> wins!` : `Well played, ${esc(w.name)}!`}</h1><div class="under"><p>${s.players.length > 1 && s.players.some((p) => p.score > w.score) ? 'Outlasted everyone' : `${money(w.score)} points`}. Hit red to play again.</p>${fame()}</div></div>` : ''; },
};
const fame = () => (s.board?.news ?? []).map((n) => `<p class="fame">${esc(n)}</p>`).join('');
const ranked = () => [...s.players].sort((a, b) => (a.place ?? 0) - (b.place ?? 0) || b.score - a.score);
function pickUpdate() {
  const done = s.phase === 'picked';
  scene.querySelector('h1').textContent = done ? s.topic : s.chooser ? `${who(s.chooser)?.name ?? 'Somebody'}, pick a category` : 'Vote for a category';
  scene.querySelectorAll('.topic').forEach((el, i) => {
    el.classList.toggle('no', done && s.choices[i] !== s.topic); el.classList.toggle('yes', done && s.choices[i] === s.topic);
    el.lastChild.innerHTML = s.players.filter((p) => p.vote === i).map((p) => face(p.avatar)).join('');
  });
  scene.querySelector('.status').style.visibility = done ? 'hidden' : '';
  const low = Math.min(...s.players.map((p) => p.score));
  scene.querySelector('.status p').textContent = !s.chooser ? 'Everybody press a colour' : s.players.every((p) => p.score === low) ? s.players.length > 1 ? 'All level, so picked at random' : 'Press a colour' : s.why === 'winner' ? 'Last round’s winner chooses' : 'Last place gets to choose';
}
const table = (t) => `<div class="table"><h1>${t}</h1>${ranked().map((p, i) => `<div class="row"><span class="n">${i + 1}</span>${face(p.avatar)}<span>${esc(p.name)}</span><span class="n">${money(p.score)}</span></div>`).join('')}</div>`;

// While everyone's joining, the how-to and the family scoreboard take turns.
let boardUp = false;
setInterval(() => { if (s?.phase === 'lobby' && s.board?.rows.length) { boardUp = !boardUp; lobbyUpdate(); } }, 9000);
function lobbyUpdate() {
  const b = scene.querySelector('.board'), on = boardUp && !!s.board?.rows.length, B = s.board;
  b.parentElement.classList.toggle('on', on);
  // Filled in while it's hidden too, so the panel is always its full size and the code never moves mid-scan.
  if (B?.rows.length) { const html = `<header><h2>Family scoreboard</h2>${B.champion ? `<p>Champion: ${esc(B.champion)}</p>` : ''}</header>${B.rows.slice(0, 3).map((r) => `<div><b>${esc(r.name)}</b><span>${r.wins} ${r.wins === 1 ? 'win' : 'wins'}</span><span>${money(r.best)}</span></div>`).join('')}<p>${B.fastest ? `Fastest buzz: ${esc(B.fastest.name)}, ${(B.fastest.ms / 1000).toFixed(2)} seconds` : ''}</p>`; if (b.dataset.h !== html) { b.dataset.h = html; b.innerHTML = html; } }
  const n = s.players.length, ready = s.players.filter((p) => p.ready).length;
  scene.querySelector('.count').dataset.go = s.time ? 1 : '';
  if (!s.time) scene.querySelector('.count').textContent = n ? `${ready} of ${n} ready` : 'Waiting for the first contestant';
}
function askUpdate() {
  const q = s.question, up = !!q.options, shown = q.correct !== null;
  scene.querySelectorAll('.opt').forEach((el, i) => {
    el.classList.toggle('wait', !up);
    const txt = up ? q.options[i] : '';
    const sp = el.firstChild; if (sp.textContent !== txt) sp.textContent = txt;
    el.classList.toggle('small', txt.length > 30);
    el.classList.toggle('yes', shown && i === q.correct); el.classList.toggle('no', shown && i !== q.correct);
    el.lastChild.innerHTML = shown ? s.players.filter((p) => p.choice === i).map((p) => face(p.avatar, i === q.correct ? 'happy' : 'sad')).join('') : '';
  });
  const left = s.players.filter((p) => p.connected && !p.answered && !p.out).length, r = s.result, alone = s.players.length === 1;
  const text = {
    read: q.hasPicture ? 'Take a good look…' : q.hasVideo ? 'Watch…' : q.hasAudio ? 'Listen…' : 'Get ready…',
    answer: s.extra ? 'A bit longer for the children' : s.round.id === 'intro' ? '<b class="worth">500</b> points' : alone ? 'What’s your answer?' : left === 1 ? 'Waiting for one more' : `Waiting for ${left}`,
    buzz: up ? 'Hit the red button!' : 'Know it? Hit the red button!',
    solo: `${nm(s.buzzer)}, what’s the answer?`,
    steal: `${nm(s.buzzer)} is right! Who gets robbed?`,
    toss: `${nm(s.buzzer)} gets a pie! Who’s it for?`,
    drain: 'Answer to stop your clock!',
    potato: `${nm(s.holder)} has the bomb`,
    passed: r?.kind === 'passed' ? `Right! Over to ${nm(s.holder)}` : `Wrong! ${nm(s.holder)} keeps it`,
    reveal: r?.kind === 'splat' ? `Splat! ${nm(r.from)} ${r.out ? 'is out!' : 'takes a pie'}` : r?.kind === 'stolen' ? (r.amount ? `${nm(r.by)} takes ${money(r.amount)} from ${nm(r.from)}` : 'Nothing there to steal!') : alone ? (r?.kind === 'nobody' ? 'Not this time' : 'Right!') : r?.kind === 'nobody' ? 'Nobody got it' : r?.count === s.players.length && r.count > 1 ? 'Everybody got it!' : `${r?.count} got it right`,
  }[s.phase] ?? '';
  const say = scene.querySelector('.status p'), html = text + (shown && q.note ? `<br><span class="note">${esc(q.note)}</span>` : '');
  if (say.dataset.h !== html) { say.dataset.h = html; say.innerHTML = html; }
}
function podiums() {
  pods.innerHTML = s.players.map((p) => {
    const lit = s.phase === 'lobby' ? p.ready : ['answer', 'bet', 'drain'].includes(s.phase) ? p.answered : s.phase === 'buzz' ? false : p.id === s.buzzer;
    const turn = p.id === s.holder && ['potato', 'passed', 'boom'].includes(s.phase) || (p.id === s.buzzer && ['solo', 'steal', 'toss'].includes(s.phase)) || (p.id === s.chooser && s.phase === 'pick');
    const v = s.victims.indexOf(p.id);
    const d = ['reveal', 'boom', 'passed'].includes(s.phase) ? p.delta : 0;
    const mood = d > 0 || (s.phase === 'final' && !s.drum && p === ranked()[0]) ? 'happy' : d < 0 ? 'sad' : 'ok';
    const place = s.phase === 'scores' || (s.phase === 'final' && !s.drum) ? `<i class="place">${p.place ?? 1 + s.players.filter((o) => o.score > p.score).length}</i>` : '';
    return `<div data-id="${esc(p.id)}" class="pod ${lit ? 'lit' : ''} ${turn ? 'turn' : ''} ${p.connected ? '' : 'away'} ${p.out ? 'dim' : ''}" style="--t:${TINTS[p.avatar]}">${d ? `<span class="delta ${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : '−'}${money(Math.abs(d))}</span>` : ''}${p.id === s.holder && ['potato', 'passed'].includes(s.phase) ? BOMB : ''}<div class="head">${face(p.avatar, mood)}${PIE.repeat(p.hits)}</div><div class="stand" ${p.fuel !== null ? `data-fuel="${p.fuel}" data-run="${p.draining ? 1 : ''}"` : ''}><i class="lamp"></i>${place}<b>${esc(p.name)}</b><div class="score">${s.phase === 'lobby' ? `<small style="font-size:.6em">${p.kid ? 'Child' : esc(p.noise)}</small>` : p.fuel !== null && s.round?.id === 'countdown' && s.phase !== 'intro' ? (p.out ? 'Out' : '<span class="fuel"></span>') : s.drum ? '???' : money(p.score)}</div>${v >= 0 ? `<span class="victim c-${COLOURS[v]}">${COLOURS[v]}</span>` : ''}</div></div>`;
  }).join('');
  fuel(); if (stage) tags();
}
// Podiums sink as each player's time runs out.
let low = Infinity, ticked = 0;
function fuel() {
  const on = s?.round?.id === 'countdown' && s.phase !== 'intro';
  document.body.classList.toggle('sinking', on);
  low = Infinity;
  if (!on) return;
  for (const el of pods.querySelectorAll('[data-fuel]')) {
    const left = Math.max(0, +el.dataset.fuel - (el.dataset.run && !s.paused ? performance.now() - got : 0));
    el.style.setProperty('--h', Math.min(1, left / 32000).toFixed(4));
    const t = el.querySelector('.fuel'); if (t) t.textContent = (left / 1000).toFixed(1);
    if (el.dataset.run && !s.paused && left > 0) low = Math.min(low, left);
  }
  // Tick while anybody's clock is running, faster as the shortest one gets close.
  if (low === Infinity) { ticked = 0; return; }
  const gap = low < 2500 ? 200 : low < 6000 ? 400 : 800;
  if (performance.now() - ticked >= gap - 25) { ticked = performance.now(); play('tick'); }
}
setInterval(() => { if (s) fuel(); }, 50);

// ---- the host ----
let lines = [];
function nextLine() {
  const src = lines.shift();
  if (!src) { talk.removeAttribute('src'); music(); return; }
  talk.src = src; talk.play().catch(() => {}); music();
}
talk.onended = talk.onerror = () => { if (talk.getAttribute('src')) nextLine(); };
const talking = () => !!talk.getAttribute('src') && !talk.ended;

// ---- song clips ----
let clipSrc = null, fade = null;
function music() {
  if (!s) return;
  if (s.paused) talk.pause(); else if (talking() && talk.paused) talk.play().catch(() => {});
  const el = s.clip?.video ? film : clip, other = el === film ? clip : film;
  if (!other.paused) other.pause();
  const on = s.clip && !s.paused && ['read', 'answer', 'buzz', 'solo', 'steal', 'toss', 'reveal'].includes(s.phase);
  if (s.clip?.trick === 'back') {
    const going = on; if (going && s.clip.src !== clipSrc) { clipSrc = s.clip.src; backwards(clipSrc, s.clip.at).catch(() => {}); }
    if (!going) { stopBackwards(); if (!s.paused) clipSrc = null; else clipSrc = ''; } else backVolume(talking() ? 0.2 : 0.9);
    if (!clip.paused) clip.pause(); return;
  }
  stopBackwards();
  if (s.clip && s.clip.src !== clipSrc) {
    clipSrc = s.clip.src; const at = s.clip.at; el.src = clipSrc; el.volume = 0.9; clearInterval(fade);
    el.onloadedmetadata = () => { if (at && Number.isFinite(el.duration)) el.currentTime = el.duration * at; const r = { fast: 1.75, slow: 0.62 }[s?.clip?.trick] ?? 1; el.preservesPitch = r === 1; el.playbackRate = r; };
  }
  if (on) {
    if (el.paused) el.play().catch((e) => {
      if (e.name !== 'NotAllowedError') return;
      blocked = true; $('wake').hidden = false;
      // Browsers always allow silent video, so at least show the picture.
      if (el === film && !film.muted) { film.muted = true; film.play().catch(() => {}); }
    });
    // Someone has buzzed: duck the song so they can think.
    el.volume = s.phase === 'solo' || talking() ? 0.2 : 0.9;
  } else if (!el.paused) el.pause();
  if (!s.clip) clipSrc = null;
}

// ---- clocks ----
setInterval(() => {
  if (!s?.time) { $('panic').style.opacity = low < 3200 ? 0.35 + 0.65 * (1 - (low % 1000) / 1000) : 0; return; }
  const left = Math.max(0, s.time.left - (s.paused ? 0 : performance.now() - got)), sec = Math.ceil(left / 1000);
  const c = scene.querySelector('.clock');
  if (c) { c.style.setProperty('--p', `${(left / s.time.total) * 100}%`); c.classList.toggle('low', left < 4000 && s.phase !== 'read'); if (c.dataset.n !== String(sec)) { c.dataset.n = sec; c.classList.remove('beat'); void c.offsetWidth; c.classList.add('beat'); } c.firstChild.textContent = s.phase === 'read' ? '' : sec; }
  const w = scene.querySelector('.worth'); if (w && !s.extra) w.textContent = 100 + Math.round((left / s.time.total) * 40) * 10;
  $('panic').style.opacity = !s.paused && ['answer', 'solo', 'buzz', 'potato', 'steal', 'toss'].includes(s.phase) && left < 3200 ? 0.35 + 0.65 * (1 - (left % 1000) / 1000) : 0;
  const go = scene.querySelector('.count'); if (go?.dataset.go) go.textContent = `Starting in ${sec}…`;
  if (sec !== lastSec) {
    lastSec = sec;
    if (!s.paused && (s.phase === 'potato' || (['answer', 'buzz', 'solo', 'steal', 'pick', 'bet', 'toss'].includes(s.phase) && sec <= 4 && !s.clip) || (s.phase === 'lobby'))) play('tick');
  }
}, 80);

// ---- keyboard and sound permission ----
let blocked = false;
const tryWake = () => wake().then((ok) => { $('wake').hidden = ok && !blocked; if (ok && s) music(); });
// Safari gives permission to each player separately, and only during a click or key press.
function unlock() {
  blocked = false;
  for (const el of [film, clip, talk]) {
    el.muted = muted;
    if (el.paused) { el.play().catch(() => {}); el.pause(); }
  }
  tryWake();
}
tryWake(); setTimeout(() => { if (!awake()) $('wake').hidden = false; }, 700);
addEventListener('pointerdown', unlock); addEventListener('click', unlock);
addEventListener('keydown', (e) => {
  unlock();
  const k = e.key.toLowerCase();
  const act = { enter: 'start', p: 'pause', n: 'skip', b: 'bin', escape: null }[k];
  if (act && !e.repeat) send({ t: 'control', do: act });
  // 1 to 4 make that wired buzzer a child, for when there's no phone to do it from.
  const w = /^[1-4]$/.test(k) && s?.phase === 'lobby' && s.players.find((p) => p.kind === 'usb' && p.slot === +k - 1); if (w && !e.repeat) send({ t: 'control', do: 'kid', id: w.id, on: !w.kid });
  if (k === 'f') full();
});
const root = document.documentElement, canFull = document.fullscreenEnabled || document.webkitFullscreenEnabled, isFull = () => document.fullscreenElement || document.webkitFullscreenElement;
function full() {
  if (window.bigRedApp) return window.bigRedApp.full();
  if (isFull()) (document.exitFullscreen ?? document.webkitExitFullscreen).call(document);
  else (root.requestFullscreen ?? root.webkitRequestFullscreen)?.call(root)?.catch?.(() => {});
}
let gone;
const peek = () => { document.body.classList.add('mouse'); clearTimeout(gone); gone = setTimeout(() => document.body.classList.remove('mouse'), 4000); };
// In a browser: there while people join, then out of the way until the mouse moves.
if (!window.bigRedApp && canFull) {
  const b = Object.assign(document.createElement('button'), { id: 'full', textContent: 'Full screen', tabIndex: -1, onclick: () => { b.blur(); full(); } }); document.body.append(b);
  const label = () => { b.textContent = isFull() ? 'Leave full screen' : 'Full screen'; document.body.classList.toggle('isfull', !!isFull()); };
  for (const e of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(e, label);
  addEventListener('pointermove', peek);
}

// ---- the desktop app: a few buttons where a mouse is handy ----
if (window.bigRedApp) {
  const bar = document.createElement('nav'); bar.id = 'appbar';
  for (const [label, go] of [['Setup', 'setup'], ['Phones can’t join?', 'help'], ['Full screen', 'full']]) bar.append(Object.assign(document.createElement('button'), { textContent: label, tabIndex: -1, onclick: (e) => { e.currentTarget.blur(); window.bigRedApp[go](); } }));
  document.body.append(bar);
  const fresh = Object.assign(document.createElement('button'), { id: 'fresh', hidden: true, tabIndex: -1, onclick: () => window.open('https://bigredquiz.com/#download') }); document.body.append(fresh);
  setInterval(() => { fresh.hidden = !(s?.update && s.phase === 'lobby'); if (s?.update) fresh.textContent = `Big Red ${s.update} is out. Get it`; }, 1000);
  addEventListener('pointermove', peek); peek();
}

// ---- buzzers read by this browser, for when the server is another machine ----
const held = new Set();
setInterval(() => {
  if (!s || s.usb) return;
  for (const g of navigator.getGamepads?.() ?? []) {
    if (!g || !/buzz|054c.*(0002|1000)/i.test(g.id) || g.buttons.length < 20) continue;
    for (let b = 0; b < 20; b++) {
      const k = `${g.index}:${b}`, on = g.buttons[b].pressed;
      if (on && !held.has(k)) { held.add(k); send({ t: 'usb', slot: Math.floor(b / 5), b: b % 5 === 0 ? 'red' : 4 - (b % 5) }); } else if (!on) held.delete(k);
    }
  }
}, 12);

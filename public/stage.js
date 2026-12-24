// The studio: a 3D set behind the questions, with the contestants, the host, the bomb and the pies.
// It only ever draws what the game says; if a browser can't manage it, tv.js carries on without it.
import * as THREE from '/three.js';
import { contestant, host as makeHost, bomb as makeBomb, pie as makePie, crown as makeCrown, put, mat } from '/cast.js';
import { TINTS } from '/shared.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), lerp = (a, b, k) => a + (b - a) * k, ease = (x) => 1 - (1 - x) ** 3, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const LOOKS = { // wall colours and pattern for each round: 0 rays, 1 equaliser, 2 danger, 3 clock rings, 4 falling dots, 5 checks
  lobby: ['#3d1178', '#ff2d55', 0], everyone: ['#43148a', '#ffb31a', 0], quick: ['#0b3fae', '#22e0ff', 0], intro: ['#6a0f8f', '#ff3fa4', 1], potato: ['#4a0b12', '#ff5a1f', 2], robbery: ['#083c3a', '#ffd21f', 5],
  pies: ['#8a1660', '#ffd9a8', 4], stakes: ['#0c4a24', '#ffd21f', 5], countdown: ['#3a0a5e', '#ff2a3f', 3], final: ['#6a3a00', '#ffd21f', 0],
};

export function makeStage(canvas, { talking = () => false, musicOn = () => false, sound = () => {} } = {}) {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap; gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.12;
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#12061f'); scene.fog = new THREE.Fog('#1a0a30', 20, 38);
  const cam = new THREE.PerspectiveCamera(28, 16 / 9, 0.1, 80);

  // ---- light ----
  const sky = new THREE.HemisphereLight('#c9b6ff', '#3a1450', 1.15); scene.add(sky);
  const key = new THREE.DirectionalLight('#fff0dc', 2.5); key.position.set(-4, 9, 9); key.castShadow = true; key.shadow.mapSize.set(1536, 1536); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03;
  Object.assign(key.shadow.camera, { left: -9, right: 9, top: 7, bottom: -3, near: 1, far: 28 }); scene.add(key);
  const rimA = new THREE.PointLight('#ff3fa4', 60, 16), rimB = new THREE.PointLight('#27b7ff', 60, 16); rimA.position.set(-6, 5, -4); rimB.position.set(6, 5, -4); scene.add(rimA, rimB);
  const spot = new THREE.SpotLight('#fff6d8', 0, 18, 0.2, 0.5, 1.2); spot.position.set(0, 9, 6); scene.add(spot, spot.target);
  const flash = new THREE.PointLight('#ffb03a', 0, 20); scene.add(flash);

  // ---- set ----
  const wallU = { t: { value: 0 }, a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, m: { value: 0 }, dim: { value: 1 }, beat: { value: 0 }, pulse: { value: 0 } };
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(12, 12, 10.5, 72, 1, true, Math.PI - 1.35, 2.7), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: wallU,
    vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 u;uniform float t,m,dim,beat,pulse;uniform vec3 a,b;
      float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
      void main(){vec2 g=vec2(190.,62.),c=floor(u*g)/g,f=fract(u*g)-.5;vec2 p=(c-vec2(.5,.46))*vec2(3.1,1.);float r=length(p),an=atan(p.y,p.x),v=0.;
        if(m<.5){v=smoothstep(-.15,.25,sin(an*14.+t*.55))*(.35+.65*smoothstep(1.7,.1,r));v+=.7*smoothstep(.05,.0,abs(fract(r*1.1-t*.22)-.5)-.02)*smoothstep(1.6,.2,r);}
        else if(m<1.5){float k=floor(c.x*34.);float e=.18+.62*abs(sin(t*(2.2+h(vec2(k,1.))*3.5)+k))*(.45+.55*beat);v=step(abs(c.y-.45),e*.5)*(.55+.45*step(.25,fract(c.y*24.)));}
        else if(m<2.5){float s=step(.5,fract(c.x*9.+c.y*3.-t*.35));float n=sin(p.x*7.+t*2.)*sin(p.y*9.-t*3.1);v=mix(.22,.85,s)*(.55+.45*sin(t*(4.+pulse*14.)))+.25*n;}
        else if(m<3.5){float q=fract(r*2.6-t*.6);v=smoothstep(.5,.0,abs(q-.5))*.8*smoothstep(1.7,.0,r);v+=step(.985,cos(an-floor(t)*.5236+1.57))*step(r,.8);}
        else if(m<4.5){vec2 q=c*vec2(26.,9.);q.y+=t*(.6+h(vec2(floor(q.x),2.))*1.1);v=.16+smoothstep(.42,.2,length(fract(q)-.5))*step(.45,h(floor(q)));}
        else{vec2 q=floor(vec2(c.x*22.+t*.4,c.y*7.));v=.12+.75*mod(q.x+q.y,2.)*(.6+.4*sin(t*1.6+h(q)*6.28));}
        float d=smoothstep(.52,.3,length(f));vec3 col=mix(a*.55,b,clamp(v,0.,1.))*d*1.35;col*=smoothstep(0.,.12,u.y)*(.5+.5*smoothstep(1.,.75,u.y));gl_FragColor=vec4(col*dim,1.);}` }));
  wall.position.set(0, 4.4, 4); scene.add(wall);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(15, 72), new THREE.ShaderMaterial({ uniforms: wallU, vertexShader: 'varying vec2 u;varying vec3 w;void main(){u=uv;vec4 q=modelMatrix*vec4(position,1.);w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}',
    fragmentShader: 'varying vec3 w;uniform float t,dim;uniform vec3 a,b;void main(){float r=length(w.xz-vec2(0.,.5));float ring=smoothstep(.07,.0,abs(fract(r*.42-t*.05)-.5)-.44+.4);float gl=exp(-pow((w.z+6.)*.34,2.))*.55;vec3 c=mix(vec3(.05,.02,.1),a*.5,.6)+b*(gl*.45+.12*smoothstep(.5,.46,abs(fract(r*.42)-.5)*1.06));c*=smoothstep(14.,5.,r);gl_FragColor=vec4(c*(.4+.6*dim),1.);}' }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.02; scene.add(floor);
  const shade = new THREE.Mesh(new THREE.CircleGeometry(12, 48), new THREE.ShadowMaterial({ opacity: 0.45 })); shade.rotation.x = -Math.PI / 2; shade.receiveShadow = true; scene.add(shade);
  // Arches of bulbs that chase round the set.
  const bulbs = []; { const n = 46, list = []; for (const [R, z] of [[7.4, -4.5], [8.6, -2.8]]) for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI; list.push([Math.cos(a) * R, Math.sin(a) * R * 0.86 - 0.2, z]); } const im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 10, 8), new THREE.MeshBasicMaterial({ toneMapped: false }), list.length); const o = new THREE.Object3D(); list.forEach((p, i) => { o.position.set(...p); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, new THREE.Color('#fff')); }); scene.add(im); bulbs.push(im);
    for (const [R, z] of [[7.4, -4.7], [8.6, -3]]) { const m = new THREE.Mesh(new THREE.TorusGeometry(R, 0.17, 10, 64, Math.PI), mat('#2b1450', { metalness: 0.6, roughness: 0.35 })); m.scale.y = 0.86; m.position.set(0, -0.2, z); scene.add(m); } }
  const beams = [-6, -3.6, -1.2, 1.2, 3.6, 6].map((x, i) => { const g = new THREE.ConeGeometry(1.15, 10, 24, 1, true); g.translate(0, -5, 0); const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(i % 2 ? '#ff4fb0' : '#5ab8ff') }, o: { value: 0.2 } }, vertexShader: 'varying float y;void main(){y=-position.y/10.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float y;uniform vec3 c;uniform float o;void main(){gl_FragColor=vec4(c,o*(1.-y)*(1.-y)*smoothstep(0.,.05,y));}' })); m.position.set(x, 7.8, -3.4); scene.add(m); return m; });
  // The bench everyone stands on.
  const riser = put(scene, new THREE.BoxGeometry(1, 0.24, 2.3), mat('#24103f', { roughness: 0.3, metalness: 0.4 }), [0, 0.02, -0.25]); riser.receiveShadow = true; const strip = put(scene, new THREE.BoxGeometry(1, 0.06, 0.05), new THREE.MeshBasicMaterial({ color: '#ffcf1a', toneMapped: false }), [0, 0.09, 0.91]);

  // ---- things that fly about ----
  const N = 420, bits = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.11, 0.07), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), N), bit = Array.from({ length: N }, () => ({ life: 0 })); bits.frustumCulled = false; scene.add(bits);
  const puffs = Array.from({ length: 46 }, () => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffMap(), transparent: true, depthWrite: false, opacity: 0 })); m.visible = false; scene.add(m); return { m, life: 0 }; });
  const coins = Array.from({ length: 16 }, () => { const m = put(scene, 'cyl', mat('#ffc629', { metalness: 0.75, roughness: 0.25, emissive: '#7a4a00', emissiveIntensity: 0.4 }), [0, -9, 0], [0.15, 0.035, 0.15]); m.visible = false; return m; });
  // Fireworks behind the winners: a rocket goes up, then a ball of sparks.
  const F = 480, fire = new THREE.InstancedMesh(new THREE.SphereGeometry(0.055, 6, 5), new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), F), sparks = Array.from({ length: F }, () => ({ life: 0 })); fire.frustumCulled = false; fire.visible = false; fire.setColorAt(0, new THREE.Color('#fff')); scene.add(fire); let nextSpark = 0;
  function burst(p, colour) { const c = new THREE.Color(colour), white = new THREE.Color('#fff'); for (let i = 0; i < 80; i++) { const y = 1 - (2 * (i + 0.5)) / 80, a = i * 2.39996, r = Math.sqrt(1 - y * y), v = 3.6 + Math.random() * 1.2, life = 1.1 + Math.random() * 0.7; fire.setColorAt(nextSpark, i % 6 ? c : white); Object.assign(sparks[nextSpark], { p: p.clone(), v: V(Math.cos(a) * r * v, y * v, Math.sin(a) * r * v * 0.5), life, full: life }); nextSpark = (nextSpark + 1) % F; } fire.instanceColor.needsUpdate = true; }
  function rocket(x, y) { const from = V(x * 0.8, 0.2, -3.2), to = V(x, y, -3.2); run(0.45, (q) => { if (Math.random() < 0.8) puff(from.clone().lerp(to, ease(q)), { c: '#ffd36a', size: 0.16, grow: 0.1, life: 0.35, glow: true, v: V(0, -0.6, 0) }); }, () => burst(to, ['#ff3b5c', '#39d5ff', '#ffd21f', '#5dff9b', '#ff7ae0'][Math.floor(Math.random() * 5)])); }
  const colours = ['#f2263a', '#2b78ff', '#ff8213', '#17b862', '#ffcf1a', '#ff5fc0', '#ffffff'].map((c) => new THREE.Color(c)), dummy = new THREE.Object3D(); let nextBit = 0, nextPuff = 0;
  function confetti(n, at, spread, up) { for (let i = 0; i < n; i++) { const b = bit[nextBit]; bits.setColorAt(nextBit, colours[i % colours.length]); nextBit = (nextBit + 1) % N; Object.assign(b, { p: at.clone().add(V((Math.random() - 0.5) * spread, Math.random(), (Math.random() - 0.5) * 2)), v: V((Math.random() - 0.5) * 3.4, up * (0.5 + Math.random() * 0.7), (Math.random() - 0.3) * 2.4), r: Math.random() * 6, w: 4 + Math.random() * 8, life: 5 + Math.random() * 3 }); } bits.instanceColor.needsUpdate = true; }
  function puff(at, o) { const p = puffs[nextPuff]; nextPuff = (nextPuff + 1) % puffs.length; Object.assign(p, { life: o.life, full: o.life, v: o.v, grow: o.grow, size: o.size, o: o.o ?? 0.9 }); p.m.position.copy(at); p.m.material.color.set(o.c); p.m.material.blending = o.glow ? THREE.AdditiveBlending : THREE.NormalBlending; p.m.visible = true; }

  // ---- people ----
  const host = makeHost(); host.root.position.set(-9, 0, 3); scene.add(host.root);
  const bomb = makeBomb(); bomb.visible = false; scene.add(bomb);
  const crowns = Array.from({ length: 8 }, () => { const m = makeCrown(); m.visible = false; scene.add(m); return { m, id: null, drop: 0 }; });
  const spark = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffMap(), blending: THREE.AdditiveBlending, depthWrite: false, color: '#ffd36a' })); spark.visible = false; scene.add(spark);
  const cast = new Map(); let order = [], s = null, prev = null, shot = 'wide', focus = null, shake = 0, now = 0, tasks = [], look = LOOKS.lobby, beat = 0, bombAt = null;
  const after = (sec, fn) => tasks.push({ at: now + sec, fn });
  const run = (sec, fn, done) => tasks.push({ from: now, sec, step: fn, done });

  function join(p) {
    const root = new THREE.Group(), lift = new THREE.Group(); root.add(lift); scene.add(root);
    const tint = mat(TINTS[p.avatar], { roughness: 0.35 }), dark = mat('#1a0b33', { roughness: 0.3, metalness: 0.4 });
    const desk = new THREE.Group(); lift.add(desk);
    const front = put(desk, new THREE.CylinderGeometry(0.66, 0.56, 1, 28, 1, false, -Math.PI / 2 - 0.25, Math.PI + 0.5), tint, [0, 0.5, 0.05], [1, 1, 0.72]); front.receiveShadow = true;
    put(desk, new THREE.CylinderGeometry(0.72, 0.72, 0.09, 32), dark, [0, 1.03, 0.05], [1, 1, 0.72]); put(desk, new THREE.BoxGeometry(1.12, 6, 0.5), dark, [0, -3, 0.06]);
    put(desk, new THREE.CylinderGeometry(0.21, 0.24, 0.09, 24), mat('#ffc629', { metalness: 0.5, roughness: 0.3 }), [0.32, 1.1, 0.17]);
    const button = put(desk, 'dome', new THREE.MeshStandardMaterial({ color: '#ff1f35', roughness: 0.22, emissive: '#ff1430', emissiveIntensity: 0.15 }), [0.32, 1.13, 0.17], [0.17, 0.14, 0.17]);
    const c = { id: p.id, root, lift, desk, button, avatar: -1, x: 0, drop: 1, fall: 0, height: 0, glow: 0, away: 1 };
    root.position.y = 0.12; cast.set(p.id, c); return c;
  }
  function dress(c, i) { if (c.avatar === i) return; if (c.who) c.lift.remove(c.who.root); c.avatar = i; c.lid = undefined; c.who = contestant(i); c.who.root.position.z = -0.5; c.lift.add(c.who.root); c.desk.children[0].material = mat(TINTS[i], { roughness: 0.35 }); c.spin = 1; }
  const at = (id, y = 0) => { const c = cast.get(id); return c ? V(c.x, 0.12 + c.lift.position.y + y, -0.1) : V(0, y, 0); };
  const arc = (a, b, h) => (q) => V(lerp(a.x, b.x, q), lerp(a.y, b.y, q) + Math.sin(q * Math.PI) * h, lerp(a.z, b.z, q) + Math.sin(q * Math.PI) * 0.7);

  // ---- what the game says ----
  function update(state) {
    prev = s; s = state; const P = s.phase, was = prev?.phase;
    for (const [id, c] of cast) if (!s.players.some((p) => p.id === id)) { scene.remove(c.root); cast.delete(id); }
    order = s.players.map((p) => { const c = cast.get(p.id) ?? join(p); dress(c, p.avatar); return c; });
    const n = Math.max(1, order.length), gap = Math.min(n <= 4 ? 2.05 : 1.9, 11 / n); order.forEach((c, i) => { c.tx = (i - (n - 1) / 2) * gap; if (c.placed === undefined) { c.placed = 1; c.x = c.tx; } });
    riser.scale.x = strip.scale.x = Math.max(4, n * gap + 0.7);
    look = LOOKS[P === 'final' ? 'final' : s.round?.id ?? 'lobby'] ?? LOOKS.lobby;
    shot = P === 'lobby' ? 'lobby' : P === 'pick' && s.chooser ? 'chooser' : P === 'intro' || P === 'pick' || P === 'picked' || P === 'bet' ? 'host' : P === 'scores' ? 'scores' : P === 'boom' ? 'close' : s.drum ? 'hush' : P === 'final' ? 'winner' : s.question?.hasVideo || s.question?.hasAudio || s.round?.id === 'countdown' ? 'clip' : 'ask';
    const win = P === 'final' && !s.drum ? s.players.find((p) => p.place === 1) ?? s.players[0] : null;
    focus = P === 'boom' ? s.result?.by : win?.id ?? (['solo', 'steal', 'toss'].includes(P) ? s.buzzer : ['potato', 'passed'].includes(P) ? s.holder : P === 'pick' ? s.chooser : null);
    const top = Math.max(1, ...s.players.map((p) => p.score)), changed = was !== P || prev?.qn !== s.qn || prev?.drum !== s.drum, party = P === 'final' && !s.drum && s.players.length > 1;
    for (const p of s.players) {
      const c = cast.get(p.id), w = c.who, before = prev?.players.find((o) => o.id === p.id);
      c.away = p.connected ? 1 : 0.25; c.on = P === 'lobby' ? p.ready : p.answered && ['answer', 'bet', 'drain', 'pick'].includes(P) || (['buzz', 'solo', 'steal', 'toss'].includes(P) && p.id === s.buzzer);
      c.want = P === 'scores' ? 0.1 + 1.9 * (p.score / top) : party ? [0, 1.15, 0.6, 0.3][p.place] ?? 0 : 0; c.fuel = p.fuel !== null && s.round?.id === 'countdown' && P !== 'intro' ? { ms: p.fuel, run: p.draining && !s.paused, at: performance.now() } : null;
      c.falling = s.round?.id === 'countdown' && p.out && P !== 'intro'; w.pie.forEach((x, i) => { if (i >= p.hits) x.visible = false; else if (P !== 'reveal' || s.result?.kind !== 'splat' || s.result.from !== p.id) x.visible = true; });
      if (P !== 'boom' && !(was === 'boom' && P === 'potato')) w.soot.visible = P === 'potato' || P === 'passed' ? w.soot.visible : false;
      let pose = 'rest', mood = 'ok'; const r = s.result, d = p.delta;
      if (P === 'lobby') { pose = p.ready ? 'cheer' : 'rest'; mood = p.ready ? 'happy' : 'ok'; }
      else if (P === 'reveal' && r?.kind === 'splat') { mood = r.from === p.id ? 'sad' : 'happy'; pose = r.from === p.id ? 'sad' : r.by === p.id ? 'cheer' : 'clap'; }
      else if (P === 'reveal') { const ok = d > 0 || (p.choice !== null && p.choice === s.question?.correct); pose = ok ? 'cheer' : d < 0 || p.choice !== null ? 'sad' : 'rest'; mood = ok ? 'happy' : pose === 'sad' ? 'sad' : 'ok'; }
      else if (P === 'boom') { pose = r?.by === p.id ? 'sad' : 'cheer'; mood = r?.by === p.id ? 'sad' : 'happy'; }
      else if (P === 'potato' || P === 'passed') { pose = p.id === s.holder ? 'hold' : 'scared'; mood = p.id === s.holder ? 'sad' : 'ok'; if (P === 'passed' && r?.kind === 'passed' && r.by === p.id) { pose = 'cheer'; mood = 'happy'; } else if (p.id !== s.holder) pose = 'rest'; }
      else if (P === 'steal' || P === 'toss') { pose = p.id === s.buzzer ? 'point' : 'scared'; mood = p.id === s.buzzer ? 'happy' : 'sad'; }
      else if (P === 'solo') pose = p.id === s.buzzer ? 'think' : 'rest';
      else if (P === 'final') { pose = s.drum ? 'scared' : p.place === 1 ? (party ? 'dance' : 'cheer') : 'clap'; mood = s.drum ? 'ok' : 'happy'; }
      else if (P === 'scores') { const r1 = p.score === top && top > 0; pose = r1 ? 'cheer' : 'clap'; mood = r1 ? 'happy' : 'ok'; }
      else if (P === 'answer' || P === 'drain') pose = p.answered ? 'rest' : 'think';
      if (c.falling) { pose = 'fall'; mood = 'sad'; }
      // A hand comes down on the button the moment they press.
      if ((c.on && !c.was) || (P === 'solo' && was === 'buzz' && p.id === s.buzzer)) { w.pose = 'slam'; c.press = 1; after(0.3, () => { w.pose = c.pose; }); } else if (w.pose !== 'slam' || changed) w.pose = pose;
      c.was = c.on; c.pose = pose; w.mood = mood;
      if (!before && prev) c.drop = 1;
    }
    if (changed) scenes(P, was);
    if (P !== 'final') for (const k of crowns) k.id = null;
    // The bomb: in the holder's hands, and it flies when it's passed.
    const armed = ['potato', 'passed'].includes(P);
    if (armed && s.holder && s.holder !== bombAt) { const from = bombAt ? at(bombAt, 1.75) : V(at(s.holder).x, 7, 0), to = s.holder; bombAt = to; bomb.flying = true; const a = from; run(from.y > 5 ? 0.9 : 0.62, (q) => { bomb.position.copy(arc(a, hands(to), from.y > 5 ? 0 : 1.5)(from.y > 5 ? q * q : q)); bomb.inner.rotation.z = q * 9; }, () => { bomb.flying = false; bomb.inner.rotation.z = 0; }); }
    if (!armed) bombAt = null; bomb.visible = spark.visible = armed && !!bombAt;
  }
  const hands = (id) => at(id, 1.42).setZ(0.12);
  function scenes(P, was) {
    if (P === 'intro') { confetti(60, V(0, 6, 1), 12, 1); wallU.pulse.value = 1; }
    if (P === 'reveal' && s.result?.kind === 'splat' && s.result.from) throwPie(s.result.by, s.result.from);
    if (P === 'reveal' && s.result?.kind === 'stolen' && s.result.amount) coins.forEach((m, i) => after(i * 0.05, () => { const a = at(s.result?.from, 1.5), b = at(s.result?.by, 1.7), f = arc(a, b, 1.3 + Math.random() * 0.7); m.visible = true; run(0.75, (q) => { m.position.copy(f(q)); m.rotation.set(q * 14, i, q * 9); }, () => { m.visible = false; }); }));
    if (P === 'reveal') for (const p of s.players) if (p.delta > 0) confetti(16, at(p.id, 2.6), 0.6, 3);
    if (P === 'boom') explode(s.result?.by);
    if (P === 'final' && !s.drum) {
      const on = (fn) => () => { if (s.phase === 'final' && !s.drum) fn(); }, many = s.players.length > 1;
      flash.position.set(at(focus).x, 3, 3); flash.intensity = many ? 55 : 0; wonAt = now;
      if (many) s.players.filter((p) => p.place === 1).forEach((p, i) => { crowns[i].id = p.id; crowns[i].drop = 1; });
      // Cannons from both sides, then showers and fireworks for as long as people are looking.
      const first = at(focus).x; for (const side of many ? [-1, 1] : []) confetti(80, V(first + side * 3, 0.6, 1), 0.8, 8);
      for (let i = 0; i < 6; i++) after(0.5 + i * 0.7, on(() => confetti(50, V(-5 + Math.random() * 10, 6.5, 0), 6, 1.2)));
      if (many) { for (let i = 0; i < 26; i++) after(0.6 + i * (i < 10 ? 0.42 : 0.95), on(() => { rocket(-5.5 + Math.random() * 11, 4.4 + Math.random() * 2.2); if (i % 3 === 0) sound('rocket'); })); for (let i = 0; i < 5; i++) after(2.4 + i * 2.6, on(() => { for (const p of s.players) if (p.place === 1) { const c = cast.get(p.id); if (c) c.spin = 1; } })); }
    }
    if (P === 'lobby' && was) bits.count = N;
  }
  function throwPie(by, from) {
    const m = makePie(); scene.add(m); const thrower = cast.get(by), v = cast.get(from); if (!v) return; if (thrower && thrower !== v) { thrower.who.pose = 'throw'; after(0.32, () => { thrower.who.pose = 'cheer'; }); }
    m.position.copy(at(by, 2.2)); after(0.18, () => { const f = arc(at(by, 2.3), at(from, 2.05).setZ(0), 1.1); run(0.42, (q) => { m.position.copy(f(q)); m.rotation.set(q * 6 + 1, 0, q * 9); }, () => {
      scene.remove(m); const p = s.players.find((x) => x.id === from); v.who.pie.forEach((x, i) => { x.visible = i < (p?.hits ?? 1); x.scale.setScalar(1.35); }); run(0.3, (q) => v.who.pie.forEach((x) => x.scale.setScalar(1.35 - 0.35 * ease(q)))); shake = 0.25; v.jolt = 1;
      for (let i = 0; i < 12; i++) puff(at(from, 2.05).setZ(0.3), { c: '#fff4dc', size: 0.12 + Math.random() * 0.16, grow: 0.3, life: 0.7, v: V((Math.random() - 0.5) * 4, Math.random() * 3, 1 + Math.random() * 2), o: 1 }); }); });
  }
  function explode(id) {
    const p = id ? hands(id) : V(0, 1.6, 0); shake = 1; flash.position.copy(p).setZ(1.5); flash.intensity = 70; const c = cast.get(id); if (c) { c.who.soot.visible = true; c.jolt = 1.6; }
    for (let i = 0; i < 11; i++) puff(p, { c: i % 2 ? '#ffd23a' : '#ff6a1a', size: 0.4, grow: 2.2, o: 0.5, life: 0.4 + Math.random() * 0.35, glow: true, v: V((Math.random() - 0.5) * 5, (Math.random() - 0.3) * 4, Math.random() * 2) });
    for (let i = 0; i < 22; i++) after(0.12 + Math.random() * 0.3, () => puff(p.clone().add(V((Math.random() - 0.5) * 1.4, Math.random() * 0.8, 0)), { c: '#51465f', size: 0.5, grow: 1.1, life: 1.8 + Math.random(), v: V((Math.random() - 0.5) * 1.3, 0.8 + Math.random(), 0.2), o: 0.6 }));
    confetti(40, p, 0.5, 5);
  }

  // ---- camera ----
  const pos = V(0, 5, 20), aim = V(0, 3, 0), goal = V(0, 0, 0), goalAim = V(0, 0, 0); let cut = true, lastShot = '', wonAt = 0;
  function camera(t, dt) {
    const x = focus && cast.get(focus) ? cast.get(focus).x : 0, sway = Math.sin(t * 0.32), wide = cam.aspect < 1.7 ? 1.7 / cam.aspect : 1; let k = 2.6;
    if (shot === 'ask') { goal.set(sway * 0.25 + x * 0.05, 3.5, 15.6 * wide); goalAim.set(sway * 0.06 + x * 0.03, 3.86, 0); }
    else if (shot === 'clip') { goal.set(sway * 0.2, 3.7, 18.6 * wide); goalAim.set(sway * 0.05, 4.72, 0); }
    else if (shot === 'lobby') { goal.set(sway * 0.5, 3.5, 15.6 * wide); goalAim.set(0, 3.9, 0); }
    else if (shot === 'chooser') { goal.set(x + 2.0 + sway * 0.2, 2.5, 8.6 * wide); goalAim.set(x + 1.75, 2.15, 0); k = 3; }
    else if (shot === 'host') { goal.set(2.1 + sway * 0.35, 2.5, 10.4 * wide); goalAim.set(1.9, 2.15, 2.4); k = 3.4; }
    else if (shot === 'scores') { goal.set(sway * 0.8, 3.7, 14.5 * wide); goalAim.set(0, 2.75, 0); }
    else if (shot === 'close') { goal.set(x * 0.75 + sway * 0.2, 2.2, 7.6); goalAim.set(x * 0.97, 3.05, 0); k = 6; }
    else if (shot === 'hush') { goal.set(sway * 0.4, 2.9, 12.6 * wide); goalAim.set(0, 2.7, 0); k = 0.5; }
    else if ((s.players?.length ?? 1) < 2) { goal.set(x + sway * 0.8, 2.5, 8.6); goalAim.set(x, 2.95, 0); k = 1.8; }
    else if (t - wonAt < 3.4) { goal.set(x + Math.sin((t - wonAt) * 0.5) * 1.6, 3.0, 10.4 * wide); goalAim.set(x, 4.3, 0); k = 3; }
    else { goal.set(x * 0.3 + Math.sin(t * 0.3) * 2.2, 3.4, 15.4 * wide); goalAim.set(x * 0.25, 3.85, 0); k = 0.9; }
    if (shot !== lastShot) { cut = lastShot !== '' && !(['ask', 'clip'].includes(shot) && ['lobby', 'ask', 'clip'].includes(lastShot)); lastShot = shot; if (cut) { pos.copy(goal).add(V(shot === 'close' ? 0 : 1.2, 0.5, shot === 'close' ? 1.4 : 1.6)); aim.copy(goalAim); } }
    pos.lerp(goal, 1 - Math.exp(-dt * k)); aim.lerp(goalAim, 1 - Math.exp(-dt * k)); cam.position.copy(pos);
    if (shake > 0) { cam.position.add(V(Math.sin(t * 71) * shake * 0.22, Math.sin(t * 83) * shake * 0.2, 0)); shake = Math.max(0, shake - dt * 1.4); } cam.lookAt(aim);
  }

  const asking = () => shot === 'ask' || shot === 'clip';
  // ---- every frame ----
  const tmp = V(0, 0, 0), ca = new THREE.Color(), cb = new THREE.Color(), dark = new THREE.Color('#5a2a12'), lit = new THREE.Color('#ffe9a8'); let bulbStep = -1;
  function frame(t, dt) {
    now = t; if (!s) return;
    for (const k of [...tasks]) { if (k.fn) { if (t >= k.at) { tasks.splice(tasks.indexOf(k), 1); k.fn(); } } else { const q = clamp((t - k.from) / k.sec); k.step(q); if (q >= 1) { tasks.splice(tasks.indexOf(k), 1); k.done?.(); } } }
    const paused = s.paused;
    wallU.t.value = paused ? wallU.t.value : t; ca.set(look[0]); cb.set(look[1]); wallU.a.value.lerp(ca, dt * 3); wallU.b.value.lerp(cb, dt * 3); wallU.m.value = musicOn() && look[2] !== 2 ? 1 : look[2]; beat = musicOn() ? 0.5 + 0.5 * Math.abs(Math.sin(t * 6.2)) : 0.3; wallU.beat.value = beat;
    const clock = s.time ? 1 - clamp((s.time.left - (performance.now() - s.got)) / s.time.total) : 0; wallU.pulse.value = lerp(wallU.pulse.value, s.phase === 'potato' ? clock : 0, dt * 4);
    wallU.dim.value = lerp(wallU.dim.value, shot === 'hush' ? 0.1 : asking() ? 0.42 : shot === 'host' || shot === 'chooser' ? 0.7 : 0.95, dt * 3); strip.material.color.copy(wallU.b.value);
    const step = Math.floor(t * 9); if (step !== bulbStep) { bulbStep = step; const im = bulbs[0]; for (let i = 0; i < im.count; i++) im.setColorAt(i, (i + step) % 4 < 2 ? lit : dark); im.instanceColor.needsUpdate = true; }
    { const d = shot === 'hush' ? 0.12 : 1, q = dt * (shot === 'hush' ? 3 : 9); sky.intensity = lerp(sky.intensity, 1.15 * d, q); key.intensity = lerp(key.intensity, 2.5 * d, q); }
    const wild = shot === 'winner' && s.players.length > 1; beams.forEach((b, i) => { b.rotation.z = Math.sin(t * (wild ? 2.1 : 0.7) + i * 1.3) * (wild ? 0.6 : 0.42); b.rotation.x = -0.12 + Math.sin(t * 0.5 + i) * 0.16; b.material.uniforms.o.value = shot === 'hush' ? 0.04 : asking() ? 0.1 : wild ? 0.42 : 0.26; });
    camera(t, dt);
    // Host: centre stage between questions, off to the side while people think.
    const hx = shot === 'host' ? 0.0 : shot === 'lobby' ? -9 : -10; const away = Math.abs(host.root.position.x - hx) > 0.05; host.root.position.x = shot === 'host' && host.root.position.x < -5 ? hx : lerp(host.root.position.x, hx, dt * 5); host.root.position.z = 3.1; host.root.rotation.y = 0.16; host.root.visible = shot === 'host' || (away && host.root.position.x > -7 && !asking() && shot !== 'chooser'); riser.visible = strip.visible = shot !== 'host';
    host.talking = talking(); host.pose = host.talking ? (Math.sin(t * 1.1) > 0.1 ? 'mic' : 'point') : 'mic'; host.mood = 'happy'; host.update(t, dt);
    for (const c of order) {
      c.x = lerp(c.x, c.tx, 1 - Math.exp(-dt * 7)); c.root.position.x = c.x; c.drop = Math.max(0, c.drop - dt * 1.9);
      let y = c.want ?? 0; if (c.fuel) y = Math.min(0.75, ((c.fuel.ms - (c.fuel.run ? performance.now() - c.fuel.at : 0)) / 32000) * 0.8) - 0.12;
      c.height = lerp(c.height, y, 1 - Math.exp(-dt * (s.phase === 'scores' || s.phase === 'final' ? 2.2 : 8))); c.lift.position.y = c.height;
      c.fall = c.falling ? Math.min(6, c.fall + dt * (1.5 + c.fall * 6)) : Math.max(0, c.fall - dt * 12);
      const w = c.who; c.jolt = Math.max(0, (c.jolt ?? 0) - dt * 2.4); c.spin = Math.max(0, (c.spin ?? 0) - dt * 2.4); const d = c.drop; w.root.position.y = (d > 0 ? 7 * d * d - Math.sin(clamp(1 - d) * Math.PI) * 0.1 : 0) - c.fall; w.root.position.z = -0.5 - Math.sin(c.jolt * 5) * 0.12 * c.jolt; w.root.rotation.y = ease(1 - c.spin) * Math.PI * 2 + (focus && focus !== c.id && asking() ? clamp((cast.get(focus)?.x ?? 0) - c.x, -1, 1) * 0.32 : 0); w.root.visible = c.fall < 5.5;
      c.root.visible = shot !== 'host' && !(shot === 'chooser' && focus !== c.id);
      w.update(t, dt); c.press = Math.max(0, (c.press ?? 0) - dt * 3); c.button.scale.y = 0.14 * (1 - 0.6 * Math.sin(Math.min(1, c.press) * Math.PI)); c.glow = lerp(c.glow, c.on ? 2.4 + Math.sin(t * 9) * 0.6 : 0.15, dt * 12); c.button.material.emissiveIntensity = c.glow; c.root.position.z = lerp(c.root.position.z, asking() && focus === c.id ? 0.55 : 0, dt * 6);
    }
    if (bomb.visible) {
      const heat = clamp(clock * 0.75 + 0.1); if (!bomb.flying && bombAt) { bomb.position.lerp(hands(bombAt).setZ(0.62), dt * 14); bomb.position.x += Math.sin(t * 47) * 0.012 * heat; }
      const p = 1 + Math.sin(t * (6 + heat * 16)) * 0.05 * (1 + heat); bomb.scale.setScalar(p * 1.12); bomb.shell.material.emissiveIntensity = Math.max(0, Math.sin(t * (5 + heat * 14))) ** 3 * (0.12 + heat * 0.75);
      tmp.copy(bomb.tip); bomb.inner.localToWorld(tmp); spark.position.copy(tmp).setZ(tmp.z + 0.1); spark.scale.setScalar(0.35 + Math.random() * 0.4); spark.material.rotation = Math.random() * 6; if (Math.random() < 0.5) puff(tmp, { c: '#ffc04a', size: 0.09, grow: 0.05, life: 0.4, glow: true, v: V((Math.random() - 0.5) * 2, Math.random() * 1.6, 0.6) });
    }
    for (const k of crowns) {
      const c = k.id && cast.get(k.id); k.m.visible = !!c; if (!c) continue; k.drop = Math.max(0, k.drop - dt * 0.62);
      const head = c.who.head, lid = c.lid ??= (() => { const b = new THREE.Box3().setFromObject(head), o = head.getWorldPosition(V(0, 0, 0)); return b.max.y - o.y; })();
      head.getWorldPosition(tmp); const q = k.drop; k.m.position.set(tmp.x, tmp.y + lid + 0.2 + Math.sin(t * 2.4) * 0.03 + q * q * 5.5, tmp.z); k.m.rotation.set(0.12, t * (1.1 + q * 9), 0); k.m.scale.setScalar(1.15);
    }
    if (shot === 'hush' && order.length) { const n = order.length, x = Math.sin(t * 1.9) * Math.max(0.6, order[n - 1].x) + Math.sin(t * 3.1) * 0.5; spot.target.position.set(x, 1.4, 0); spot.position.x = x * 0.6; spot.intensity = lerp(spot.intensity, 120, dt * 5); }
    let lit2 = false; sparks.forEach((b, i) => { if (b.life > 0) { lit2 = true; b.life -= dt; b.v.y -= dt * 2.2; b.v.multiplyScalar(1 - dt * 1.7); b.p.addScaledVector(b.v, dt); dummy.position.copy(b.p); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(Math.max(0.001, 1.5 * (b.life / b.full))); } else { dummy.position.set(0, -50, 0); dummy.scale.setScalar(0.001); } dummy.updateMatrix(); fire.setMatrixAt(i, dummy.matrix); }); fire.visible = lit2; fire.instanceMatrix.needsUpdate = true;
    const f = focus && cast.get(focus); if (shot !== 'hush') spot.intensity = lerp(spot.intensity, f ? 75 : 0, dt * 6); if (f) { spot.target.position.set(f.x, 1.4, 0); spot.position.x = f.x * 0.6; }
    flash.intensity = Math.max(0, flash.intensity - dt * 130);
    let any = false; bit.forEach((b, i) => { if (b.life > 0) { any = true; b.life -= dt; b.v.y -= dt * 4.4; b.v.multiplyScalar(1 - dt * 1.3); b.p.addScaledVector(b.v, dt); if (b.p.y < 0.03) { b.p.y = 0.03; b.v.set(0, 0, 0); } b.r += dt * (b.p.y > 0.05 ? b.w : 0); dummy.position.copy(b.p); dummy.rotation.set(b.r, b.r * 0.7, b.r * 0.3); dummy.scale.setScalar(Math.min(1, b.life)); } else { dummy.position.set(0, -50, 0); dummy.scale.setScalar(0.001); } dummy.updateMatrix(); bits.setMatrixAt(i, dummy.matrix); }); bits.visible = any; bits.instanceMatrix.needsUpdate = true;
    for (const p of puffs) if (p.life > 0) { p.life -= dt; const q = 1 - p.life / p.full; p.m.position.addScaledVector(p.v, dt); p.m.scale.setScalar(p.size + p.grow * ease(clamp(q))); p.m.material.opacity = p.o * (1 - q); if (p.life <= 0) p.m.visible = false; }
    gl.render(scene, cam); after3d?.();
  }
  let after3d = null;
  // Where a contestant is on the screen, so names and scores can sit on their desks.
  function project(id, y, z = 0.55) { const c = cast.get(id); if (!c) return null; tmp.set(c.x, c.root.position.y + c.lift.position.y + y, c.root.position.z + z).project(cam); return { x: (tmp.x + 1) / 2, y: (1 - tmp.y) / 2 }; }
  // Slower machines get a softer picture rather than a jerky one.
  let scale = Math.min(devicePixelRatio || 1, 1.5), slow = 0, last = 0, quick = 0;
  function size() { const w = innerWidth, h = innerHeight; gl.setPixelRatio(scale); gl.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
  addEventListener('resize', size); size();
  gl.setAnimationLoop((ms) => {
    const dt = Math.min(0.1, (ms - last) / 1000 || 0.016); last = ms;
    if (!document.hidden) { if (dt > 0.024) slow++; else slow = Math.max(0, slow - 0.5); if (slow > 60 && scale > 0.5) { scale *= 0.8; slow = 0; if (scale < 0.65 && gl.shadowMap.enabled) { key.castShadow = false; } size(); } }
    frame(ms / 1000, dt); quick++;
  });
  canvas.addEventListener('webglcontextlost', () => { gl.setAnimationLoop(null); document.body.classList.remove('three'); });
  return { update, project, onFrame: (f) => { after3d = f; }, get frames() { return quick; }, get scale() { return scale; }, scene, cam, gl };
}
let map = null;
function puffMap() { if (map) return map; const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(0.45, '#ffffffc0'); r.addColorStop(1, '#ffffff00'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); map = new THREE.CanvasTexture(c); return map; }

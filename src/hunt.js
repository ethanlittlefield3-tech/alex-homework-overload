// ---------- the hunt: ALEX catches toys, the jar, the rescue, being eaten, and the tricks both sides have ----------
// The host decides who is free, held, in the jar or eaten (st), and tells everyone. Each player still moves their own body.
//   ALEX:  grab what he is looking at within arm's reach · carry it to the jar on the kitchen island · a toy caught before
//          is eaten on the spot · stomp knocks nearby toys over · yell shakes every toy's screen and reveals the ones running
//   toys:  freeze (stand like the decoy toys around the house, while the bar lasts) · running and hard landings make
//          noise ALEX sees as a ripple · moving in his flashlight beam gets you spotted · twist the jar's lid to free friends
import * as THREE from 'three';
import { lib, animator, fitHeight } from './kit/assets.js';
import { sfx, defineSfx } from './kit/audio.js';
import { showResults } from './kit/ui.js';
import { GROUPS } from './furniture.js';
import { ROOMS } from './house.js';

// the jar stands in the middle of the kitchen island (its top is 0.42 x 19.4 high)
export const JAR = { x: 36, y: 8.15, z: 24, r: 1.7, h: 3.2 };
export const RULES = {
  head: 20,         // seconds ALEX rants at his desk, unable to move, while the toys get out of the chest (?head=0 in the address: none)
  reach: 10,        // how far from his feet ALEX can grab, units (1 m)
  hold: 30,         // seconds ALEX has to get a toy to the jar before it wriggles free
  jarReach: 14,     // how near the jar he has to stand
  twist: 3,         // seconds to twist the lid open
  freeze: 8, refill: 14, // seconds a full freeze bar lasts, and takes to come back
  stompR: 16, stompCd: 7, stun: 1.7,
  yellCd: 30, grabCd: 0.9, spotCd: 2.5, mark: 3.5,
  sprint: 3, sprintCd: 8, sprintX: 2.5, // ALEX's burst: seconds it lasts, seconds to recharge from empty, and its speed as times a toy's run
  decoys: 22,
  hear: [0, 60, 110, 2000], // how far ALEX hears a quiet noise, a loud one, and a smash or an alarm (the whole house)
};
{ const q = new URLSearchParams(location.search); if (q.has('head')) RULES.head = Math.max(0, +q.get('head') || 0); }
const SEE = 0xffff0002; // a ray that walls and furniture stop, but no player's body and none of ALEX's own plain boxes
const FREE = { s: 'free', k: 0 };
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

defineSfx('whoosh', [['sawtooth', 900, 120, 0.16, 0.12]]);
defineSfx('roar', [['sawtooth', 170, 55, 1.1, 0.5], ['square', 96, 40, 1.0, 0.25], ['sawtooth', 260, 90, 0.7, 0.2]]);
defineSfx('crunch', [['square', 240, 40, 0.12, 0.45], ['sawtooth', 120, 30, 0.2, 0.35]]);
defineSfx('pop', [['sine', 300, 1100, 0.09, 0.5], ['triangle', 900, 500, 0.2, 0.2]]);
defineSfx('sting', [['triangle', 990, 440, 0.35, 0.35], ['square', 495, 220, 0.3, 0.12]]);
defineSfx('clink', [['sine', 1500, 1300, 0.25, 0.3], ['sine', 2300, 2100, 0.15, 0.15]]);
defineSfx('tick', [['square', 420, 380, 0.04, 0.12]]);

export function createHunt({ G, scene, cam, physics, net, input, hud, renderer, SIZE, TOYS, TEST, toPick }) {
  const { world, RAPIER } = physics;
  const H = { st: {}, decoys: [], stamina: 1, frozen: false, stun: 0, grabT: 0, stompT: 0, yellT: 0, twist: 0, spotT: 0, noiseT: 0, loud: 0, eatT: 0, heldAt: 0, watchId: null, marks: new Map(), ripples: [], bits: [], eating: new Map(), over: false, resc: {}, holdEnd: 0, lidT: 0, decoySent: false, swing: 0, seen: 0 };
  const of = id => H.st[id] || FREE, my = () => of(net.myId), alexId = () => G.roles.alex;
  const name = id => esc((net.players.get(id) || {}).name || G.names[id] || 'A toy');
  const heldId = () => Object.keys(H.st).find(id => H.st[id].s === 'held') || null;
  const V = new THREE.Vector3(), V2 = new THREE.Vector3(), head = new THREE.Vector3(), hand = new THREE.Vector3(), mouth = new THREE.Vector3(), E = new THREE.Euler(0, 0, 0, 'YXZ');
  // what a sight line from o along d runs into within max, or null. My own body never blocks it
  const see = (o, d, max) => world.castRay(new RAPIER.Ray(o, d), Math.max(0.1, max), true, undefined, SEE, G.me ? G.me.col : undefined);
  H.of = of; H.rules = RULES; H.jar = JAR; H.aim = () => aim(); H.mine = my; // (aim and mine are for the tests)
  // for the tricks (src/tricks.js): who and where, a noise ALEX hears from anywhere, a fist that opens, and ALEX stuck for a while
  H.alexId = alexId; H.name = name; H.heldId = heldId; H.stallEnd = 0; H.headEnd = 0; H.stalled = () => performance.now() < H.stallEnd || (G.role === 'alex' && performance.now() < H.headEnd);
  H.boom = (x, y, z) => { const A = alexId(); if (net.host && A) net.sendTo(A, { t: 'fx', k: 'noise', x, y, z, l: 3 }); };
  H.release = id => { if (!net.host || of(id).s !== 'held') return; H.st[id] = { s: 'free', k: H.st[id].k }; cast({ k: 'slip', id }); push(); };

  // ---------- things in the scene: the jar, ripples, marks, bits of stuffing (all made before the shaders are prepared) ----------
  H.build = () => {
    const g = new THREE.Group(); g.position.set(JAR.x, JAR.y, JAR.z); scene.add(g);
    const glass = new THREE.MeshStandardMaterial({ color: 0xcfeaff, transparent: true, opacity: 0.2, roughness: 0.08, side: THREE.DoubleSide, depthWrite: false });
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(JAR.r, JAR.r, JAR.h, 24, 1, true), glass); wall.position.y = JAR.h / 2; wall.renderOrder = 3; g.add(wall);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(JAR.r, 0.06, 6, 24), new THREE.MeshStandardMaterial({ color: 0xe8f6ff, roughness: 0.2 })); rim.rotation.x = Math.PI / 2; rim.position.y = JAR.h; g.add(rim);
    const lid = new THREE.Group(), red = new THREE.MeshStandardMaterial({ color: 0xc23b2e, roughness: 0.5 });
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(JAR.r * 1.05, JAR.r * 1.05, 0.4, 24), red); cap.castShadow = true; lid.add(cap);
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 0.4, 12), red); knob.position.y = 0.4; lid.add(knob);
    lid.position.y = JAR.h + 0.2; g.add(lid); H.lid = lid;
    // glass a toy cannot walk through, from either side: a ring of thin boxes and the lid (ALEX's hands go straight in)
    const n = 12, w = 2 * JAR.r * Math.tan(Math.PI / n) + 0.05;
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; physics.staticBox({ size: [w, JAR.h, 0.12], pos: [JAR.x + Math.sin(a) * JAR.r, JAR.y + JAR.h / 2, JAR.z + Math.cos(a) * JAR.r], rot: [0, a, 0], groups: GROUPS.toyOnly }); }
    physics.staticBox({ size: [JAR.r * 2.1, 0.4, JAR.r * 2.1], pos: [JAR.x, JAR.y + JAR.h + 0.2, JAR.z], groups: GROUPS.toyOnly });
    physics.staticBox({ size: [JAR.r * 2, 0.2, JAR.r * 2], pos: [JAR.x, JAR.y - 0.1, JAR.z], groups: GROUPS.toyOnly }); // and a bottom
    // noise ripples and "there it is" marks: drawn over everything, only ever on ALEX's screen
    const ringTex = canvasTex(c => { c.strokeStyle = '#fff'; c.lineWidth = 5; c.beginPath(); c.arc(64, 64, 54, 0, 7); c.stroke(); c.globalAlpha = 0.35; c.lineWidth = 3; c.beginPath(); c.arc(64, 64, 36, 0, 7); c.stroke(); });
    const markTex = canvasTex(c => { c.fillStyle = '#ffd23f'; c.beginPath(); c.moveTo(64, 120); c.lineTo(24, 40); c.lineTo(104, 40); c.closePath(); c.fill(); c.fillStyle = '#0e1512'; c.font = '900 56px sans-serif'; c.textAlign = 'center'; c.fillText('!', 64, 86); });
    for (let i = 0; i < 8; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringTex, color: 0xffd23f, transparent: true, depthTest: false, opacity: 0 })); s.renderOrder = 6; s.visible = false; scene.add(s); H.ripples.push({ s, t: 0, size: 1 }); }
    H.markPool = []; for (let i = 0; i < 6; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: markTex, transparent: true, depthTest: false })); s.renderOrder = 7; s.visible = false; scene.add(s); H.markPool.push(s); }
    // springs and stuffing
    const bitGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16), bitMat = [0xf3ead7, 0xf3ead7, 0xb9c2c9, 0xffd23f].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 }));
    for (let i = 0; i < 28; i++) { const m = new THREE.Mesh(bitGeo, bitMat[i % 4]); m.visible = false; scene.add(m); H.bits.push({ m, v: new THREE.Vector3(), t: 0 }); }
    H.decoyGroup = new THREE.Group(); scene.add(H.decoyGroup);
    // words over the middle of the screen, and the dark when a toy is eaten
    H.banner = document.createElement('div'); H.banner.id = 'ax-banner'; H.banner.innerHTML = '<h2></h2><p></p>'; document.body.appendChild(H.banner);
    H.black = document.createElement('div'); H.black.id = 'ax-black'; document.body.appendChild(H.black);
    H.note = document.createElement('div'); H.note.id = 'ax-note'; document.body.appendChild(H.note); // a quiet line that stays while it is true
    H.bars = { freeze: hud.bar('freeze', { label: 'Freeze', color: '#7fd4ff', warn: 0.2 }), noise: hud.bar('noise', { label: 'Noise', color: '#ffd23f', warn: 0.3, high: true }), stomp: hud.bar('stomp', { label: 'Stomp', color: '#ff8a4c', warn: 0 }), yell: hud.bar('yell', { label: 'Yell', color: '#ff5a5a', warn: 0 }), sprint: hud.bar('sprint', { label: 'Sprint', color: '#9dff6a', warn: 0.2 }) };
  };
  function canvasTex(draw) { const c = document.createElement('canvas'); c.width = c.height = 128; draw(c.getContext('2d')); return new THREE.CanvasTexture(c); }
  let bannerT = 0;
  H.say = (...a) => banner(...a);
  function banner(title, text = '', secs = 3.2, cls = '') { if (!H.banner) return; H.banner.className = 'on ' + cls; H.banner.querySelector('h2').textContent = title; H.banner.querySelector('p').textContent = text; bannerT = secs; }

  // ---------- the host's side ----------
  const holdLeft = () => Math.max(0, Math.ceil((H.holdEnd - performance.now()) / 1000));
  const headLeft = () => Math.max(0, (H.headEnd - performance.now()) / 1000);
  const push = () => net.broadcast({ t: 'hunt', st: H.st, hold: holdLeft(), head: +headLeft().toFixed(1) });
  // a round begins: ALEX is stuck ranting for a while
  H.onBegin = () => { if (!net.host) return; H.headEnd = performance.now() + RULES.head * 1000; push(); };
  const cast = m => net.broadcast({ t: 'fx', ...m });
  const posOf = H.posOf = id => id === net.myId ? (G.me ? G.me.feet() : null) : (G.players.get(id) || {}).last || null;
  // Where a player was when they pressed: their own message says so (players move themselves, so the host already trusts where they
  // are), which beats the last position update when the two travel on different channels and the update comes in second.
  const posIn = H.posIn = (from, m) => (Array.isArray(m.p) && m.p.length === 3 && m.p.every(Number.isFinite) ? { x: m.p[0], y: m.p[1], z: m.p[2] } : posOf(from));
  H.here = () => { const f = G.me && G.me.feet(); return f ? { p: [+f.x.toFixed(2), +f.y.toFixed(2), +f.z.toFixed(2)] } : {}; };
  const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  function check() {
    const toys = [...net.players.keys()].filter(id => id !== alexId());
    if (H.over || !alexId() || !toys.length || !toys.every(id => of(id).s === 'jar' || of(id).s === 'eaten')) return;
    H.finish('caught');
  }
  // the round is over, for one of three reasons: every toy caught, the sun came up, or the chopper lifted off (the host only)
  const ENDS = { caught: ['ALEX caught everyone', 'Round over'], sunrise: ['The sun came up', 'ALEX\'s mom called him down for breakfast. The toys are stuck.'], flown: ['The toys escaped!', 'The chopper lifted off the lawn with ALEX swiping just short.'] };
  H.finish = why => {
    if (!net.host || H.over) return; H.over = true;
    const toys = [...net.players.keys()].filter(id => id !== alexId()), extra = id => (H.rowStats ? H.rowStats(id) : {});
    const rows = [...net.players.values()].map(p => p.id === alexId()
      ? { id: p.id, name: p.name, color: p.color, score: toys.reduce((n, id) => n + of(id).k, 0), stats: { Role: 'ALEX' } }
      : { id: p.id, name: p.name, color: p.color, score: (H.resc[p.id] || 0) + (extra(p.id).Parts || 0) + (why === 'flown' && of(p.id).s === 'free' ? 3 : 0), stats: { Role: 'Toy', ...extra(p.id), Caught: of(p.id).k, Ended: of(p.id).s === 'eaten' ? 'eaten' : of(p.id).s === 'jar' ? 'in the jar' : why === 'flown' ? 'flew off' : 'free' } });
    setTimeout(() => net.broadcast({ t: 'over', rows, why }), why === 'caught' ? 3200 : 1500);
  };
  H.ping = (x, y, z, l) => { const A = alexId(); if (net.host && A) net.sendTo(A, { t: 'fx', k: 'noise', x, y, z, l }); };
  // ALEX's sprint: holding run spends the bar for a burst of speed; once it runs dry it has to fill all the way before the next one
  H.dashBar = 1; H.dashLock = false;
  H.dash = (dt, want) => {
    if (!want || H.dashLock) { H.dashBar = Math.min(1, H.dashBar + dt / RULES.sprintCd); if (H.dashBar >= 1) H.dashLock = false; return false; }
    H.dashBar = Math.max(0, H.dashBar - dt / RULES.sprint); if (H.dashBar <= 0) H.dashLock = true; return true;
  };
  H.onMsg = (from, m) => { // only the host gets here
    const A = alexId();
    if (m.t === 'grab' && from === A) {
      cast({ k: 'act', a: m.low ? 'Grab' : 'Punch' }); // bends down for a toy at his feet, swipes at one higher up
      if (m.i != null) { cast({ k: 'decoy', i: m.i }); return; }
      const s = of(m.id), a = posIn(from, m), b = posOf(m.id);
      if (!m.id || !G.players.has(m.id) || m.id === A || s.s !== 'free' || heldId() || !a || !b || flat(a, b) > RULES.reach + 7) return;
      if (s.k >= 1) { H.st[m.id] = { s: 'eaten', k: s.k + 1 }; cast({ k: 'eat', id: m.id }); }
      else { H.st[m.id] = { s: 'held', k: 1 }; H.holdEnd = performance.now() + RULES.hold * 1000; cast({ k: 'caught', id: m.id }); }
      push(); check();
    }
    if (m.t === 'jar' && from === A) { const id = heldId(), a = posIn(from, m); if (!id || !a || flat(a, JAR) > RULES.jarReach + 4) return; H.st[id] = { s: 'jar', k: of(id).k }; cast({ k: 'jar', id }); push(); check(); }
    if (m.t === 'rescue') {
      const a = posIn(from, m), ids = Object.keys(H.st).filter(id => H.st[id].s === 'jar');
      if (of(from).s !== 'free' || from === A || !a || flat(a, JAR) > JAR.r + 3.5 || !ids.length || H.over) return;
      for (const id of ids) H.st[id] = { s: 'free', k: H.st[id].k }; H.resc[from] = (H.resc[from] || 0) + ids.length; cast({ k: 'pop', by: from }); push();
    }
    if (m.t === 'noise' && A && A !== from) net.sendTo(A, { t: 'fx', k: 'noise', x: m.x, y: m.y, z: m.z, l: m.l });
    if (m.t === 'spot' && A && of(from).s === 'free') cast({ k: 'spot', id: from });
    if (m.t === 'stomp' && from === A) { const a = posIn(from, m); if (a) cast({ k: 'stomp', x: a.x, y: a.y, z: a.z }); }
    if (m.t === 'yell' && from === A) cast({ k: 'yell' });
  };
  H.onJoin = id => { net.sendTo(id, { t: 'hunt', st: H.st, hold: holdLeft(), head: +headLeft().toFixed(1) }); if (H.decoys.length) net.sendTo(id, { t: 'decoys', d: H.decoys.map(d => d.raw) }); };
  H.onLeave = id => { if (H.st[id]) { delete H.st[id]; push(); } check(); };
  // ALEX changed or left: nobody stays in a hand that is gone
  H.onRoles = () => { if (!net.host) return; const id = heldId(); if (id && !alexId()) { H.st[id] = { s: 'free', k: H.st[id].k }; push(); } };
  function hostTick(dt) {
    const id = heldId(); if (id && performance.now() > H.holdEnd) /* by the clock, not by frames: a slow machine gives no longer */ { H.st[id] = { s: 'free', k: H.st[id].k }; cast({ k: 'slip', id }); push(); }
    // (the places are found with rays, and the physics world answers none before its first step: on a screen faster than 60 Hz the round's first frame is shorter than a step, the list came back empty and was sent as it was, for good)
    if (!H.decoySent && G.loaded && G.phase === 'play' && G.me) { const d = makeDecoys(G.seed); H.decoyTry = (H.decoyTry || 0) + 1; if (d.length || H.decoyTry >= 20) { H.decoySent = true; net.broadcast({ t: 'decoys', d }); } }
  }
  // decoy toys: the same figures the players are, standing about the house, so a frozen player looks like one more of them
  function makeDecoys(seed) {
    const rnd = rng((seed | 0) ^ 0x5eed), out = [], rooms = ROOMS.filter(r => !/hideout|walls|Attic|yard/i.test(r[0]) && r[1] !== 'Secret'), col = new THREE.Color();
    for (let tries = 0; out.length < RULES.decoys && tries < 900; tries++) {
      const r = rooms[Math.floor(rnd() * rooms.length)], x = r[2] + 2.5 + rnd() * (r[3] - r[2] - 5), z = r[4] + 2.5 + rnd() * (r[5] - r[4] - 5), y0 = r[6] + 9.5;
      const hit = world.castRayAndGetNormal(new RAPIER.Ray({ x, y: y0, z }, { x: 0, y: -1, z: 0 }), 11, true, undefined, SEE, G.me ? G.me.col : undefined);
      if (!hit || hit.timeOfImpact < 0.6 || hit.normal.y < 0.95) continue; const y = y0 - hit.timeOfImpact;
      if (y < r[6] - 0.3 || Math.hypot(x - JAR.x, z - JAR.z) < 4 || out.some(d => Math.hypot(d[0] - x, d[2] - z) < 5 && Math.abs(d[1] - y) < 4)) continue;
      out.push([+x.toFixed(2), +y.toFixed(2), +z.toFixed(2), +(rnd() * 6.28).toFixed(2), Math.floor(rnd() * TOYS.length), col.setHSL(rnd(), 0.55, 0.55).getHex()]);
    }
    return out;
  }
  async function buildDecoys(list) {
    H.decoyGroup.clear(); H.decoys = list.map(raw => ({ raw, x: raw[0], y: raw[1], z: raw[2], fall: 0, g: null }));
    const made = new THREE.Group();
    for (const d of H.decoys) {
      const g = new THREE.Group(); g.position.set(d.x, d.y, d.z); g.rotation.y = d.raw[3]; d.g = g; made.add(g);
      if (TEST) { const m = new THREE.Mesh(new THREE.CapsuleGeometry(SIZE.toy.r, SIZE.toy.h - SIZE.toy.r * 2, 4, 8), new THREE.MeshStandardMaterial({ color: d.raw[5], roughness: 0.6 })); m.position.y = SIZE.toy.h / 2; g.add(m); continue; }
      try {
        const o = await lib(`kenney-mini-characters/${TOYS[d.raw[4]]}.glb`); fitHeight(o, SIZE.toy.h); o.rotation.y = Math.PI;
        o.traverse(m => { if (m.isMesh) { m.material = m.material.clone(); m.material.color.lerp(new THREE.Color(d.raw[5]), 0.35); } });
        const an = animator(o); an.play('static', 0); an.update(0.1); g.add(o);
      } catch (e) { console.warn('[hunt] decoy', e); }
    }
    if (!TEST) await renderer.compileAsync(made, cam, scene);
    while (made.children.length) H.decoyGroup.add(made.children[0]);
  }

  // ---------- everyone's side ----------
  H.onHost = m => {
    // (what I was is kept from the last message: the host changes its list in place before it sends it, so on the host "before" already was "after", and a host playing a toy was never put in the jar on its own machine)
    if (m.t === 'hunt') { H.st = m.st || {}; const now = my(), was = H.mySeen || FREE; H.mySeen = now; if (!net.host) H.headEnd = performance.now() + (m.head || 0) * 1000; if (m.head > 1 && !H.headSaid) headStart(); if (heldId()) H.heldAt = performance.now() - (RULES.hold - (m.hold || RULES.hold)) * 1000; mine(was, now); return true; }
    if (m.t === 'decoys') { buildDecoys(m.d); return true; }
    if (m.t === 'fx') { fx(m); return true; }
    if (m.t === 'over') { over(m); return true; }
    if (m.t === 'reset') { H.reset(); toPick(); return true; }
    return false;
  };
  function headStart() {
    H.headSaid = true; const AP = alexId() && G.players.get(alexId()); if (AP) AP.act = { a: 'Yell', t: 2.5 }; sfx('roar', 0.8);
    if (G.role === 'alex') banner('HOMEWORK?!', 'You are too angry to move. Your toys are getting away.', 5, 'bad'); else banner('ALEX IS FURIOUS', 'Climb out of the chest and hide before he comes.', 5);
  }
  // my own state changed
  function mine(was, now) {
    if (was.s === now.s || !G.me) return;
    const seat = Math.max(0, [...net.players.keys()].indexOf(net.myId)), a = seat * 1.05;
    if (now.s === 'held') { banner('CAUGHT!', 'ALEX is carrying you to the jar.', 3.5, 'bad'); sfx('sting'); input.rumble(1, 0.6, 300); }
    if (now.s === 'jar') { G.me.teleport(JAR.x + Math.sin(a) * 0.8, JAR.y + 0.08, JAR.z + Math.cos(a) * 0.8); banner('IN THE JAR', 'A friend has to climb the kitchen island and twist the lid.', 5, 'bad'); }
    if (now.s === 'free' && was.s === 'jar') { const b = Math.PI / 2 + (seat % 2 ? 1 : -1) * (0.25 + 0.3 * Math.floor(seat / 2)); G.me.teleport(JAR.x + Math.sin(b) * (JAR.r + 0.9) * (seat % 4 < 2 ? 1 : -1), JAR.y + 0.1, JAR.z + Math.cos(b) * (JAR.r + 0.9)); banner('FREE!', 'Run.', 2.5, 'good'); }
    if (now.s === 'free' && was.s === 'held') banner('YOU SLIPPED FREE', 'Run.', 2.5, 'good');
    if (now.s === 'eaten') { H.eatT = 2.6; input.rumble(1, 1, 600); }
    H.frozen = false; H.stun = 0; H.twist = 0;
  }
  function fx(m) {
    const A = alexId(), AP = A && G.players.get(A), iAmAlex = G.role === 'alex' && G.phase === 'play';
    if (m.k === 'act' && AP) AP.act = { a: m.a, t: 1.1, s: m.a === 'Grab' ? 2.2 : 1 };
    if (m.k === 'decoy') { const d = H.decoys[m.i]; if (d) d.fall = 3; if (iAmAlex) { hud.feed('Just a toy.'); sfx('back', 0.6); } }
    if (m.k === 'caught') { hud.feed(`<b>${name(m.id)}</b> was caught`); if (iAmAlex) { sfx('ding'); input.rumble(0.6, 0.4, 150); } }
    if (m.k === 'jar') { hud.feed(`<b>${name(m.id)}</b> is in the jar`); sfx('clink'); }
    if (m.k === 'slip') hud.feed(`<b>${name(m.id)}</b> wriggled free`);
    if (m.k === 'pop') { H.lidT = 4; sfx('pop'); hud.feed(`<b>${name(m.by)}</b> opened the jar`); }
    if (m.k === 'eat') { H.eating.set(m.id, 2.6); if (AP) AP.act = { a: 'Bite', t: 2.6 }; hud.feed(`<b>${name(m.id)}</b> was eaten`); }
    if (m.k === 'noise' && iAmAlex) { const d = Math.hypot(m.x - cam.position.x, m.y - cam.position.y, m.z - cam.position.z); if (d < RULES.hear[m.l] * (G.hear || 1)) { ripple(m.x, m.y, m.z, m.l, d); sfx('tick', clamp(1.2 - d / 90, 0.15, 1)); H.seen++; } }
    if (m.k === 'spot') { if (iAmAlex) { H.marks.set(m.id, RULES.mark); sfx('ding', 0.7); } if (m.id === net.myId) { banner('SPOTTED', '', 1.4, 'bad'); sfx('sting', 0.7); } }
    if (m.k === 'stomp') {
      if (AP) AP.act = { a: 'Stomp', t: 1.1 };
      if (!G.me || G.phase !== 'play') return; const f = G.me.feet(), d = Math.hypot(f.x - m.x, f.z - m.z), same = Math.abs(f.y - m.y) < 9;
      sfx('stomp', clamp(1.3 - d / 60, 0.1, 1), 0.6); if (same && d < 60) G.shake = Math.max(G.shake || 0, clamp(1.2 - d / 50, 0, 1));
      if (G.role === 'toy' && (my().s === 'free') && same && d < RULES.stompR) { H.stun = RULES.stun; H.frozen = false; G.mv.teleported(); banner('KNOCKED OVER', '', 1.4, 'bad'); input.rumble(1, 0.8, 250); }
    }
    if (m.k === 'yell') {
      if (AP) AP.act = { a: 'Yell', t: 2 }; sfx('roar', iAmAlex ? 0.7 : 1);
      if (G.phase === 'play' && G.role === 'toy' && G.me) { G.shake = 1.2; input.rumble(0.8, 0.8, 500); if (my().s === 'free' && H.running) net.send({ t: 'spot' }); }
    }
  }
  function over(m) {
    if (G.phase !== 'play') return; H.over = true; input.unlockPointer(); input.wantLock = false;
    const end = ENDS[m.why] || ENDS.caught;
    showResults({ title: end[0], subtitle: end[1], rows: m.rows, input, canReplay: net.host, mvpLabel: 'Top of the table', you: net.myId })
      .then(v => { if (v === 'again' && net.host) net.broadcast({ t: 'reset' }); else if (v === 'leave') { net.leave(); location.href = location.pathname; } });
  }
  H.reset = () => {
    if (H.note) { H.noteText = ''; H.note.classList.remove('on'); }
    H.stallEnd = 0; H.headEnd = 0; H.headSaid = false; H.dashBar = 1; H.dashLock = false; if (H.alsoReset) H.alsoReset();
    H.st = {}; H.mySeen = null; H.over = false; H.resc = {}; H.stamina = 1; H.frozen = false; H.stun = 0; H.twist = 0; H.eatT = 0; H.grabT = H.stompT = H.yellT = 0; H.marks.clear(); H.eating.clear(); H.watchId = null; H.holdEnd = 0;
    for (const P of G.players.values()) if (P.id !== net.myId) P.g.visible = true;
    if (H.black) H.black.classList.remove('on'); if (showResults.close) showResults.close(); hud.timer(null); hud.prompt(null);
  };

  // ---------- where ALEX's head, hand and mouth are, on any screen ----------
  function alexPose() {
    const A = alexId(); if (!A) return false;
    if (A === net.myId) { if (G.role !== 'alex' || !G.me) return false; head.copy(cam.position); E.set(G.pitch, G.yaw, 0, 'YXZ'); }
    else { const P = G.players.get(A), s = P && P.s; if (!s) return false; head.set(s.x, s.y + (P.crouch ? SIZE.alex.crouchEye : SIZE.alex.eye), s.z); E.set(s.pitch, s.yaw, 0, 'YXZ'); }
    hand.set(1.5, -2.3, -4.8).applyEuler(E).add(head); mouth.set(0, -1.1, -1.2).applyEuler(E).add(head); return true;
  }

  // ---------- ALEX: what is he looking at, within reach? ----------
  function aim() {
    const f = G.me.feet(), fwd = V.set(0, 0, -1).applyEuler(cam.rotation), list = [];
    const tryOne = (x, y, z, ref) => {
      if (Math.hypot(x - f.x, z - f.z) > RULES.reach || y < f.y - 2 || y > f.y + 21) return;
      V2.set(x - cam.position.x, y + 0.45 - cam.position.y, z - cam.position.z); const d = V2.length(), ang = Math.acos(clamp(V2.dot(fwd) / d, -1, 1));
      if (ang < 0.13 + Math.atan(0.8 / d)) list.push({ ang, d, ref, dir: V2.clone().divideScalar(d) });
    };
    for (const P of G.players.values()) if (P.id !== net.myId && P.role === 'toy' && of(P.id).s === 'free' && P.s) tryOne(P.s.x, P.s.y, P.s.z, { id: P.id });
    H.decoys.forEach((d, i) => { if (d.fall <= 0) tryOne(d.x, d.y, d.z, { i }); });
    list.sort((a, b) => a.ang - b.ang);
    for (const c of list) { if (!see(cam.position, c.dir, c.d - 0.5)) return c.ref; }
    return null;
  }
  function ripple(x, y, z, l, d) { const r = H.ripples.find(r => r.t <= 0) || H.ripples[0]; r.s.position.set(x, y + 0.5, z); r.t = 1.4; r.size = (l > 2 ? 8 : l > 1 ? 5 : 3) + d * 0.05; r.s.visible = true; }
  H.burst = at => burst(at);
  function burst(at) { for (const b of H.bits) { b.m.position.copy(at); b.v.set((Math.random() - 0.5) * 9, 3 + Math.random() * 8, (Math.random() - 0.5) * 9); b.t = 1.6 + Math.random(); b.m.visible = true; } }

  // a toy calls this when it makes a sound (1 quiet, 2 loud)
  H.noise = (l, f) => { if (G.role !== 'toy' || my().s !== 'free' || H.noiseT > 0 || !alexId()) return; H.noiseT = 0.3; H.loud = Math.max(H.loud, l / 2); net.send({ t: 'noise', x: +f.x.toFixed(1), y: +f.y.toFixed(1), z: +f.z.toFixed(1), l }); };
  // how my body may move this frame: 'play' as usual, 'still' no walking (frozen, knocked over), 'held' in ALEX's hand, 'gone' eaten: watching
  H.mode = () => { const s = my().s; return G.role === 'toy' && s === 'eaten' ? (H.eatT > 0 ? 'held' : 'gone') : G.role === 'toy' && s === 'held' ? 'held' : H.frozen || H.stun > 0 || H.stalled() ? 'still' : 'play'; };
  H.flags = () => (H.frozen ? 2 : 0) | (H.stun > 0 ? 4 : 0);

  // ---------- every frame of a round, for my own player. f: my feet, sp: my speed ----------
  H.update = (dt, f, sp) => {
    const toy = G.role === 'toy', s = my().s, tick = (k) => { H[k] = Math.max(0, H[k] - dt); };
    tick('grabT'); tick('stompT'); tick('yellT'); tick('spotT'); tick('noiseT'); tick('stun'); tick('swing'); H.loud = Math.max(0, H.loud - dt * 1.5);
    if (net.host) hostTick(dt);
    for (const k of ['freeze', 'noise']) H.bars[k].el.style.display = toy && s !== 'eaten' ? '' : 'none';
    for (const k of ['stomp', 'yell', 'sprint']) H.bars[k].el.style.display = toy ? 'none' : '';
    let prompt = null, text = '';
    if (toy) {
      H.running = s === 'free' && G.me.grounded && sp > SIZE.toy.walk * 1.15;
      // freeze: hold to stand like a decoy, while the bar lasts
      const want = s === 'free' && input.down('freeze') && H.stun <= 0 && !G.climbing;
      H.frozen = want && H.stamina > (H.frozen ? 0 : 0.15); H.stamina = clamp(H.stamina + (H.frozen ? -dt / RULES.freeze : dt / RULES.refill), 0, 1);
      H.bars.freeze.set(H.stamina); H.bars.noise.set(Math.max(H.loud, H.frozen || !G.me.grounded ? 0 : sp > SIZE.toy.walk * 1.15 ? 1 : sp > SIZE.toy.sneak * 1.2 ? 0.35 : 0));
      // moving in the flashlight's beam: spotted
      if (s === 'free' && G.torchOn && !H.frozen && sp > 0.8 && H.spotT <= 0) {
        const T = G.torch.position, d = V.set(f.x - T.x, f.y + 0.45 - T.y, f.z - T.z).length(), ax = V2.copy(G.torchTarget.position).sub(T).normalize();
        if (d < 170 && V.divideScalar(d).dot(ax) > Math.cos(0.36) && !see(T, V, d - 0.6)) { H.spotT = RULES.spotCd; net.send({ t: 'spot' }); }
      }
      // the jar: twist the lid to let friends out
      const jarred = Object.values(H.st).some(x => x.s === 'jar');
      if (s === 'free' && jarred && Math.hypot(f.x - JAR.x, f.z - JAR.z) < JAR.r + 2 && f.y > JAR.y - 0.6) {
        prompt = 'grab'; text = 'Hold to twist the lid';
        if (input.down('grab')) { H.twist += dt / RULES.twist; if ((H.twistN = (H.twistN || 0) + dt) > 0.6) { H.twistN = 0; H.noiseT = 0; H.noise(1, f); sfx('tick'); } if (H.twist >= 1) { H.twist = 0; net.send({ t: 'rescue', ...H.here() }); } } else H.twist = Math.max(0, H.twist - dt);
      } else H.twist = 0;
      if (s === 'jar') { prompt = null; }
      if (s === 'free' && !prompt && H.frozen) { prompt = 'freeze'; text = 'Frozen'; }
      hud.timer(s === 'held' ? RULES.hold - (performance.now() - H.heldAt) / 1000 : headLeft() > 0 ? headLeft() : null);
    } else {
      H.bars.stomp.set(1 - H.stompT / RULES.stompCd); H.bars.yell.set(1 - H.yellT / RULES.yellCd); H.bars.sprint.set(H.dashBar);
      const holding = heldId(), nearJar = Math.hypot(f.x - JAR.x, f.z - JAR.z) < RULES.jarReach;
      const target = holding ? null : aim();
      if (holding) { prompt = 'grab'; text = nearJar ? 'Put it in the jar' : 'Carry it to the jar on the kitchen island'; }
      else if (target) { prompt = 'grab'; text = 'Grab'; }
      hud.timer(holding ? RULES.hold - (performance.now() - H.heldAt) / 1000 : headLeft() > 0 ? headLeft() : null);
      if (H.stalled()) { prompt = null; } else if (input.pressed('grab') && H.grabT <= 0) {
        if (holding) { if (nearJar) { net.send({ t: 'jar', ...H.here() }); H.grabT = 0.5; } }
        else { H.grabT = RULES.grabCd; H.swing = 0.25; sfx('whoosh'); net.send({ t: 'grab', ...(target || {}), ...H.here(), low: G.pitch < -0.55 ? 1 : 0 }); if (!target) G.dip = Math.max(G.dip, 0.6); }
      }
      if (!H.stalled() && input.pressed('stomp') && H.stompT <= 0) { H.stompT = RULES.stompCd; G.dip = 1.8; net.send({ t: 'stomp', ...H.here() }); }
      if (!H.stalled() && input.pressed('yell') && H.yellT <= 0) { H.yellT = RULES.yellCd; net.send({ t: 'yell' }); G.shake = 0.5; }
    }
    const note = toy && s === 'jar' ? 'In the jar. A friend can twist the lid to let you out.' : ''; if (note !== H.noteText) { H.noteText = note; H.note.textContent = note; H.note.classList.toggle('on', !!note); }
    H.prompt = prompt; H.text = text; H.twistBar = H.twist;
  };

  // ---------- every frame, for everything on screen (after the others have been placed) ----------
  H.after = dt => {
    const known = alexPose(), iAmAlex = G.role === 'alex' && G.phase === 'play', A = alexId();
    for (const P of G.players.values()) {
      const s = of(P.id).s, me = P.id === net.myId;
      if (P.tag) P.tag.visible = !(iAmAlex && P.role === 'toy') && !(P.role === 'alex' && (my().s === 'held' || my().s === 'eaten')); // ALEX gets no name floating over a toy, and a toy in his fist does not get his name across its whole view
      if (P.role !== 'toy') continue;
      const eat = H.eating.get(P.id);
      if (eat != null) { // lifted to his mouth, then gone in a puff of stuffing
        const t = eat - dt; if (known) P.g.position.copy(hand).lerp(mouth, clamp(1 - (t - 0.9) / 1.7, 0, 1));
        if (t <= 0.9 && eat > 0.9) { if (known) burst(mouth); sfx('crunch'); setTimeout(() => sfx('crunch', 0.8, 0.8), 180); if (!me) P.g.visible = false; }
        if (t <= 0) H.eating.delete(P.id); else H.eating.set(P.id, t);
      } else if (s === 'held' && known) { P.g.position.copy(hand); P.g.rotation.y = E.y + Math.PI; }
      if (!me && s === 'eaten' && eat == null) P.g.visible = false;
    }
    // me, in his hand: carried along, looking up at his face
    const mode = H.mode();
    if (mode === 'held' && known && G.me) {
      const eat = H.eating.get(net.myId), k = eat != null ? clamp(1 - (eat - 0.9) / 1.7, 0, 1) : 0;
      V.copy(hand).lerp(mouth, k); if (my().s === 'held') G.me.teleport(V.x, V.y, V.z);
      cam.position.copy(V).y += 0.7; cam.lookAt(V2.copy(head).lerp(mouth, 0.5 + k * 0.5));
    }
    if (H.eatT > 0) { H.eatT -= dt; if (H.black) H.black.classList.toggle('on', H.eatT < 1.0); if (H.eatT <= 0) { banner('EATEN', 'You are watching now.', 4, 'bad'); setTimeout(() => H.black && H.black.classList.remove('on'), 900); } }
    // decoys knocked over by a grab stand back up
    for (const d of H.decoys) if (d.g) { if (d.fall > 0) d.fall -= dt; const want = d.fall > 0.4 ? 1.45 : 0; d.g.rotation.x += (want - d.g.rotation.x) * Math.min(1, dt * 9); }
    // the lid pops, then drops back
    if (H.lid) { if (H.lidT > 0) H.lidT -= dt; const up = H.lidT > 0.5 ? 2.4 : 0; H.lid.position.y += (JAR.h + 0.2 + up - H.lid.position.y) * Math.min(1, dt * 7); H.lid.rotation.z += ((up ? 0.5 : 0) - H.lid.rotation.z) * Math.min(1, dt * 7); }
    for (const r of H.ripples) if (r.t > 0) { r.t -= dt; const k = 1 - r.t / 1.4; r.s.scale.setScalar(r.size * (0.3 + k)); r.s.material.opacity = (1 - k) * 0.9; if (r.t <= 0) r.s.visible = false; }
    for (const b of H.bits) if (b.t > 0) { b.t -= dt; b.v.y -= 30 * dt; b.m.position.addScaledVector(b.v, dt); b.m.rotation.x += dt * 9; b.m.rotation.z += dt * 7; if (b.t <= 0) b.m.visible = false; }
    // "there it is" marks over spotted toys, on ALEX's screen only
    let n = 0; for (const [id, t] of H.marks) { const P = G.players.get(id), left = t - dt; if (left <= 0 || !P || of(id).s !== 'free' || !iAmAlex) { H.marks.delete(id); continue; } H.marks.set(id, left); const s = H.markPool[n++]; if (!s) break; const d = cam.position.distanceTo(P.g.position); s.position.copy(P.g.position).y += 1.5 + d * 0.012; s.scale.setScalar(0.5 + d * 0.045); s.visible = true; }
    for (; n < H.markPool.length; n++) H.markPool[n].visible = false;
    if (bannerT > 0 && (bannerT -= dt) <= 0) H.banner.className = '';
  };

  // ---------- eaten: watch the others. Jump switches who ----------
  H.spectate = dt => {
    const ids = [...G.players.keys()].filter(id => id !== net.myId && of(id).s !== 'eaten' && G.players.get(id).s);
    if (!ids.length) { const a = G.t * 0.05 + 2.4; cam.position.set(26 + Math.sin(a) * 150, 105, Math.cos(a) * 130); cam.lookAt(20, 12, 0); hud.prompt(null); return; }
    if (input.pressed('jump') || !ids.includes(H.watchId)) H.watchId = ids[(ids.indexOf(H.watchId) + 1) % ids.length];
    const P = G.players.get(H.watchId), big = P.role === 'alex', h = big ? SIZE.alex.h : SIZE.toy.h;
    G.yaw -= input.look.x; G.pitch = clamp(G.pitch - input.look.y, -1.2, 0.5);
    V.copy(P.g.position); V.y += h * (big ? 0.85 : 1.1);
    V2.set(Math.sin(G.yaw) * Math.cos(G.pitch), -Math.sin(G.pitch), Math.cos(G.yaw) * Math.cos(G.pitch)); let dist = big ? 30 : 3.4;
    const hit = see(V, V2, dist); if (hit) dist = Math.max(0.5, hit.timeOfImpact - 0.3);
    cam.position.copy(V).addScaledVector(V2, dist); cam.lookAt(V);
    hud.prompt('jump', `Watching ${(net.players.get(H.watchId) || {}).name || 'a player'} · next`); hud.timer(null);
    for (const k of ['freeze', 'noise', 'stomp', 'yell', 'sprint']) H.bars[k].el.style.display = 'none';
    if (net.host) hostTick(dt);
  };
  return H;
}

// ---------- tricks: what the toys can set off to pull ALEX away, and what stops him for a moment ----------
//   distract:  knock a cup off its table (a smash he hears from anywhere) · set off a toy car's alarm · ring the phone ·
//              pull the fuse box lever in the basement (the house lamps go out for 20 s)
//   stall:     pepper thrown up at him (a sneezing fit, and he drops the toy he is holding) · a mousetrap left where he walks
// The host decides everything: each item's state is in T.st and is sent whole whenever it changes. Times that players feel
// (an alarm, the dark, a stall) run on the wall clock, so a slow machine gives nobody longer.
import * as THREE from 'three';
import { sfx, defineSfx } from './kit/audio.js';

export const TRICK = {
  reach: 2.6,                 // how near a toy has to stand to use a thing
  alarm: 8, alarmCd: 40,      // seconds a car alarm or the phone goes on, and before it can be set off again
  dark: 20, darkCd: 90,       // the fuse box
  sneeze: 4, snap: 5,         // seconds ALEX is stuck
  immune: 8,                  // and how long after a stall nothing can stall him again
  pepperR: 13, trapR: 3, arm: 1.5,
};
// [kind, x, y (about: the host finds the real surface), z, extra]
export const SPOTS = [
  ['cup', -36.6, 9, 29.8], ['cup', 27, 8.2, 21.2], ['cup', -51, 4.5, -22], ['cup', -35, 36.1, -41.2], ['cup', 21.6, 6.4, 5],
  ['car', -41, 28.6, -6, 1.5], ['car', 27.5, 28.6, 30, 1.05], // the two toy cars already in the house; extra = how tall the car is
  ['phone', 10.2, 7.5, -39.6, -1.57], ['phone', -10.2, 36.1, -40, 1.57], // on the two hall side tables; extra = which way it faces
  ['fuse', 12, -24.4, -47.7],
  ['pepper', 45, 8.2, 26.6], ['pepper', -43.3, 9, 29.8], ['pepper', 62, 8.8, 26],
  ['trap', -57, -26, 17], ['trap', 84, 0, 0.5], ['trap', 37, 0, 41.5],
];
const SEE = 0xffff0002;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const WORDS = { cup: 'Knock the cup off', car: 'Set off the car alarm', phone: 'Ring the phone', fuse: 'Pull the lever: lights out', pepper: 'Take the pepper', trap: 'Take the mousetrap' };

defineSfx('smash', [['square', 2400, 300, 0.09, 0.4], ['sawtooth', 1700, 200, 0.22, 0.3], ['sine', 3100, 900, 0.3, 0.2]]);
defineSfx('beep', [['square', 1250, 1250, 0.16, 0.3], ['square', 940, 940, 0.16, 0.2]]);
defineSfx('ring', [['sine', 1400, 1400, 0.3, 0.3], ['sine', 1750, 1750, 0.3, 0.22], ['triangle', 2100, 2100, 0.3, 0.1]]);
defineSfx('achoo', [['sawtooth', 300, 900, 0.18, 0.3], ['square', 700, 90, 0.4, 0.5]]);
defineSfx('snap', [['square', 1800, 200, 0.05, 0.6], ['sawtooth', 500, 80, 0.18, 0.4]]);
defineSfx('clunk', [['square', 160, 60, 0.16, 0.5], ['sine', 90, 50, 0.3, 0.4]]);

export function createTricks({ G, scene, cam, physics, net, input, hud, hunt }) {
  const { world, RAPIER } = physics;
  const now = () => performance.now();
  const T = { st: SPOTS.map(() => ({ s: 0 })), pos: SPOTS.map(s => [s[1], s[2], s[3]]), items: [], prompt: null, text: '', darkEnd: 0, sent: false, immuneEnd: 0, noiseT: 0, soundT: 0, carryText: '' };
  const V = new THREE.Vector3();
  const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...o });
  const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m), cyl = (a, b, h, m, n = 14) => new THREE.Mesh(new THREE.CylinderGeometry(a, b, h, n), m);
  const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };
  T.rules = TRICK; T.spots = SPOTS;
  T.dark = () => now() < T.darkEnd;
  T.carried = id => T.st.findIndex(x => x.s === 1 && x.by === id);

  // ---------- the things themselves, made here so their shaders are ready before the round (plain colors only) ----------
  T.build = () => {
    const white = mat(0xf2efe6, { roughness: 0.3 }), wood = mat(0xb98a55), steel = mat(0xaab3ba, { roughness: 0.35, metalness: 0.6 }), dark = mat(0x2a2f33), red = mat(0xc23b2e), grey = mat(0x8b949b);
    SPOTS.forEach(([kind], i) => {
      const g = new THREE.Group(), it = { kind, g, fall: 0, blink: null, lever: null, bar: null };
      if (kind === 'cup') { const c = cyl(0.42, 0.32, 0.9, white); c.position.y = 0.45; const h = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.06, 6, 10), white); h.position.set(0.5, 0.45, 0); g.add(c, h); }
      if (kind === 'car') { it.blink = mat(0xd98a1c, { emissive: 0xffa000, emissiveIntensity: 0 }); const b = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), it.blink); g.add(b); }
      if (kind === 'phone') {
        g.add(at(box(1.7, 0.5, 1.2, red), 0, 0.25, 0), at(box(1.9, 0.28, 0.4, dark), 0, 0.72, 0), at(box(0.3, 0.3, 0.4, dark), -0.75, 0.58, 0), at(box(0.3, 0.3, 0.4, dark), 0.75, 0.58, 0));
        const dial = cyl(0.3, 0.3, 0.06, white); dial.rotation.x = Math.PI / 2; dial.position.set(0, 0.3, 0.61); g.add(dial);
      }
      if (kind === 'fuse') {
        g.add(at(box(3.2, 4.2, 0.5, grey), 0, 2.1, 0), at(box(2.6, 3.4, 0.1, dark), 0, 2.2, 0.26));
        it.lever = new THREE.Group(); it.lever.position.set(0, 1.5, 0.35); it.lever.add(at(box(0.3, 1.5, 0.3, red), 0, 0.75, 0), at(box(0.9, 0.35, 0.5, red), 0, 1.5, 0.1)); g.add(it.lever);
      }
      if (kind === 'pepper') { g.add(at(cyl(0.3, 0.34, 0.7, white), 0, 0.35, 0), at(cyl(0.3, 0.3, 0.22, dark), 0, 0.81, 0)); }
      if (kind === 'trap') {
        g.add(at(box(1.5, 0.1, 0.9, wood), 0, 0.05, 0), at(box(0.25, 0.08, 0.25, mat(0xffd23f)), 0.35, 0.14, 0));
        it.bar = new THREE.Group(); it.bar.position.set(0, 0.12, 0); it.bar.add(at(box(0.06, 0.06, 0.8, steel), -0.6, 0, 0), at(box(0.6, 0.06, 0.06, steel), -0.3, 0, 0.4), at(box(0.6, 0.06, 0.06, steel), -0.3, 0, -0.4)); g.add(it.bar);
      }
      g.traverse(m => { if (m.isMesh) m.castShadow = false; });
      scene.add(g); T.items.push(it);
    });
    T.carry = document.createElement('div'); T.carry.id = 'ax-carry'; document.body.appendChild(T.carry);
    place();
  };
  // put every thing where its state says it is
  function place() {
    T.items.forEach((it, i) => {
      const s = T.st[i], p = T.pos[i], g = it.g;
      g.position.set(p[0], p[1], p[2]); g.rotation.set(0, it.kind === 'phone' ? SPOTS[i][4] || 0 : 0, 0); g.visible = true;
      if (it.kind === 'cup') g.visible = s.s === 0 || it.fall > 0;
      if (it.kind === 'car') g.position.y = p[1] + (SPOTS[i][4] || 1.2);
      if (it.kind === 'pepper') g.visible = s.s === 0;
      if (it.kind === 'trap') { g.visible = s.s !== 1; if (s.s >= 2) g.position.set(s.x, s.y, s.z); it.bar.rotation.z = s.s === 3 ? Math.PI : 0; }
    });
  }

  // ---------- the host's side ----------
  const A = () => hunt.alexId();
  const flat = (a, x, z) => Math.hypot(a.x - x, a.z - z);
  const wire = () => T.st.map(x => { const o = { s: x.s }; if (x.by) o.by = x.by; if (x.s >= 2 && x.x != null) { o.x = x.x; o.y = x.y; o.z = x.z; } if (x.on > now()) o.a = +((x.on - now()) / 1000).toFixed(1); if (x.ready > now()) o.cd = +((x.ready - now()) / 1000).toFixed(1); return o; });
  const push = () => net.broadcast({ t: 'tricks', pos: T.pos, st: wire() });
  const cast = m => net.broadcast({ t: 'tfx', ...m });
  function settle() { // where each thing really rests: on the table or floor under its spot
    T.pos = SPOTS.map(([kind, x, y, z]) => {
      if (kind === 'fuse' || kind === 'car') return [x, y, z];
      const hit = world.castRay(new RAPIER.Ray({ x, y: y + 1.6, z }, { x: 0, y: -1, z: 0 }), 4, true, undefined, SEE, G.me ? G.me.col : undefined);
      return [x, hit ? +(y + 1.6 - hit.timeOfImpact).toFixed(2) : y, z];
    });
  }
  function stall(k, secs, extra = {}) {
    T.immuneEnd = now() + (secs + TRICK.immune) * 1000;
    const held = hunt.heldId(); if (held && k === 'sneeze') hunt.release(held); // a sneeze opens his fist
    cast({ k, secs, ...extra });
  }
  T.onMsg = (from, m) => { // only the host gets here
    if (m.t !== 'trick' && m.t !== 'trickuse') return;
    const a = hunt.posIn(from, m); if (!a || from === A() || hunt.of(from).s !== 'free' || G.phase !== 'play') return;
    if (m.t === 'trick') {
      const i = m.i | 0, sp = SPOTS[i], x = T.st[i], p = T.pos[i]; if (!sp || !x) return;
      const where = sp[0] === 'trap' && x.s >= 2 ? x : { x: p[0], y: p[1], z: p[2] };
      if (flat(a, where.x, where.z) > TRICK.reach + 3 || Math.abs(a.y - where.y) > 6) return;
      if (sp[0] === 'cup' && x.s === 0) { x.s = 1; cast({ k: 'smash', i, by: from }); hunt.boom(p[0], p[1], p[2]); }
      else if ((sp[0] === 'car' || sp[0] === 'phone') && !(x.ready > now())) { x.on = now() + TRICK.alarm * 1000; x.ready = now() + TRICK.alarmCd * 1000; cast({ k: 'on', i, by: from }); }
      else if (sp[0] === 'fuse' && !(x.ready > now())) { x.on = now() + TRICK.dark * 1000; x.ready = now() + TRICK.darkCd * 1000; cast({ k: 'on', i, by: from }); }
      else if ((sp[0] === 'pepper' || sp[0] === 'trap') && x.s === 0 && T.carried(from) < 0) { x.s = 1; x.by = from; cast({ k: 'take', i, by: from }); }
      else return;
      push();
    } else {
      const i = T.carried(from); if (i < 0) return; const x = T.st[i], al = A() && hunt.posOf(A());
      if (SPOTS[i][0] === 'pepper') {
        if (!al || flat(a, al.x, al.z) > TRICK.pepperR + 3 || a.y < al.y - 3 || a.y > al.y + 24 || now() < T.immuneEnd) return;
        x.s = 2; delete x.by; stall('sneeze', TRICK.sneeze, { by: from });
      } else { x.s = 2; delete x.by; x.x = +a.x.toFixed(2); x.y = +a.y.toFixed(2); x.z = +a.z.toFixed(2); x.arm = now() + TRICK.arm * 1000; cast({ k: 'set', i, by: from }); }
      push();
    }
  };
  T.onJoin = id => net.sendTo(id, { t: 'tricks', pos: T.pos, st: wire() });
  function hostTick(dt) {
    if (!T.sent && G.loaded && G.phase === 'play' && G.me) { T.sent = true; settle(); push(); }
    let changed = false; const al = A() && hunt.posOf(A()), t = now();
    const ping = t >= T.noiseT; if (ping) T.noiseT = t + 900; // a ringing alarm tells ALEX where it is every 0.9 s of wall time, like the alarm itself
    T.st.forEach((x, i) => {
      const kind = SPOTS[i][0], p = T.pos[i];
      if (x.s === 1 && x.by && (!net.players.has(x.by) || hunt.of(x.by).s !== 'free')) { x.s = 0; delete x.by; changed = true; } // dropped: back where it was
      if ((kind === 'car' || kind === 'phone') && x.on > t && ping) hunt.boom(p[0], p[1], p[2]);
      if (kind === 'trap' && x.s === 2 && t > x.arm && al && t > T.immuneEnd && flat(al, x.x, x.z) < TRICK.trapR && Math.abs(al.y - x.y) < 4) { x.s = 3; changed = true; hunt.boom(x.x, x.y, x.z); stall('snap', TRICK.snap, { i }); }
    });
    if (changed) push();
  }

  // ---------- everyone's side ----------
  T.onHost = m => {
    if (m.t === 'tricks') {
      const t = now(); // (the host keeps its own copy: it holds things this message leaves out, like when a trap is armed)
      if (!net.host) { T.pos = m.pos || T.pos; T.st = m.st.map(x => ({ ...x, on: x.a ? t + x.a * 1000 : 0, ready: x.cd ? t + x.cd * 1000 : 0 })); }
      T.darkEnd = 0; T.st.forEach((x, i) => { if (SPOTS[i][0] === 'fuse' && x.on) T.darkEnd = x.on; });
      place(); return true;
    }
    if (m.t !== 'tfx') return false;
    const iAmAlex = G.role === 'alex' && G.phase === 'play', who = id => hunt.name(id), p = m.i != null ? T.pos[m.i] : null, near = p ? vol(p[0], p[1], p[2]) : 1;
    if (m.k === 'smash') { const it = T.items[m.i]; it.fall = 0.55; it.g.visible = true; if (!iAmAlex) hud.feed(`<b>${who(m.by)}</b> knocked a cup off`); }
    if (m.k === 'on') { const kind = SPOTS[m.i][0]; if (kind === 'fuse') { sfx('clunk', near); hud.feed(iAmAlex ? 'The lights went out' : `<b>${who(m.by)}</b> cut the lights`); } else if (!iAmAlex) hud.feed(`<b>${who(m.by)}</b> ${kind === 'car' ? 'set off a car alarm' : 'rang the phone'}`); }
    if (m.k === 'take' && m.by === net.myId) sfx('click', 0.5);
    if (m.k === 'set') { sfx('click', near * 0.6); if (!iAmAlex) hud.feed(`<b>${who(m.by)}</b> set a mousetrap`); }
    if (m.k === 'sneeze' || m.k === 'snap') {
      const AP = A() && G.players.get(A()); if (AP) AP.act = { a: m.k === 'snap' ? 'Kneel' : 'Yell', t: m.secs };
      const ap = A() === net.myId ? (G.me && G.me.feet()) : AP && AP.s; sfx(m.k === 'snap' ? 'snap' : 'achoo', ap ? Math.max(0.25, vol(ap.x, ap.y, ap.z)) : 0.5);
      if (iAmAlex) { hunt.stallEnd = now() + m.secs * 1000; hunt.say(m.k === 'snap' ? 'SNAP!' : 'ACHOO!', m.k === 'snap' ? 'A mousetrap has your toe.' : 'Pepper. You can\'t see a thing.', m.secs, 'bad'); G.shake = 1.4; input.rumble(1, 1, 500); }
      else hud.feed(m.k === 'snap' ? 'ALEX stepped on a mousetrap' : `<b>${who(m.by)}</b> peppered ALEX`);
    }
    return true;
  };
  // how loud something at x, y, z is for me (1 beside it, 0 far away)
  const vol = (x, y, z) => clamp(1.15 - Math.hypot(x - cam.position.x, (y - cam.position.y) * 1.5, z - cam.position.z) / 110, 0, 1);

  // ---------- every frame of a round, for my own player (f: my feet) ----------
  T.update = (dt, f) => {
    if (net.host) hostTick(dt);
    T.prompt = null; T.text = '';
    const toy = G.role === 'toy', free = toy && hunt.mine().s === 'free' && hunt.mode() === 'play', mine = T.carried(net.myId), kind = mine >= 0 ? SPOTS[mine][0] : '';
    const carry = !toy || mine < 0 ? '' : kind === 'pepper' ? 'Carrying pepper: throw it when ALEX is close' : 'Carrying a mousetrap: set it where ALEX will walk';
    if (carry !== T.carryText) { T.carryText = carry; T.carry.textContent = carry; T.carry.classList.toggle('on', !!carry); }
    if (!free || hunt.prompt) return;
    // the nearest thing in reach that can be used now
    let best = -1, bd = TRICK.reach; const t = now();
    T.st.forEach((x, i) => {
      const k = SPOTS[i][0], p = T.pos[i], px = k === 'trap' && x.s >= 2 ? x.x : p[0], py = k === 'trap' && x.s >= 2 ? x.y : p[1], pz = k === 'trap' && x.s >= 2 ? x.z : p[2];
      const ok = k === 'cup' ? x.s === 0 : k === 'pepper' || k === 'trap' ? x.s === 0 && mine < 0 : !(x.ready > t);
      const d = Math.hypot(f.x - px, f.z - pz); if (ok && d < bd && Math.abs(f.y - py) < 2.6) { bd = d; best = i; }
    });
    if (best >= 0) { T.prompt = 'grab'; T.text = WORDS[SPOTS[best][0]]; if (input.pressed('grab')) net.send({ t: 'trick', i: best, ...hunt.here() }); return; }
    if (mine < 0) return;
    if (kind === 'trap') { if (G.me.grounded && !G.climbing) { T.prompt = 'grab'; T.text = 'Set the mousetrap here'; if (input.pressed('grab')) net.send({ t: 'trickuse', ...hunt.here() }); } return; }
    const AP = A() && G.players.get(A()), a = AP && AP.s;
    if (a && Math.hypot(f.x - a.x, f.z - a.z) < TRICK.pepperR && f.y > a.y - 3 && f.y < a.y + 24) { T.prompt = 'grab'; T.text = 'Throw the pepper at ALEX'; if (input.pressed('grab')) net.send({ t: 'trickuse', ...hunt.here() }); }
  };
  // ---------- every frame, for everything on screen ----------
  T.after = dt => {
    const t = now(); T.soundT -= dt; const beat = T.soundT <= 0; if (beat) T.soundT = 0.42;
    T.items.forEach((it, i) => {
      const x = T.st[i], p = T.pos[i], on = x.on > t;
      if (it.kind === 'cup' && it.fall > 0) { // tips off the edge, drops, and is gone in bits
        const was = it.fall; it.fall -= dt; const k = 0.55 - it.fall; it.g.position.set(p[0] + k * 2.6, p[1] + k * 1.5 - k * k * 30, p[2]); it.g.rotation.z = -k * 9;
        if (it.fall <= 0 && was > 0) { it.g.visible = false; hunt.burst(it.g.position); sfx('smash', Math.max(0.2, vol(p[0], p[1], p[2]))); }
      }
      if (it.kind === 'car') { it.blink.emissiveIntensity = on ? (Math.floor(t / 210) % 2 ? 6 : 0.4) : 0; if (on && beat) sfx('beep', vol(p[0], p[1], p[2])); }
      if (it.kind === 'phone') { it.g.rotation.z = on ? Math.sin(t / 28) * 0.05 : 0; if (on && beat && Math.floor(t / 1300) % 2 === 0) sfx('ring', vol(p[0], p[1], p[2])); }
      if (it.kind === 'fuse') it.lever.rotation.x += ((on ? 2.2 : 0) - it.lever.rotation.x) * Math.min(1, dt * 10);
    });
  };
  T.reset = () => {
    T.st = SPOTS.map(() => ({ s: 0 })); T.darkEnd = 0; T.immuneEnd = 0; T.items.forEach(it => { it.fall = 0; }); place();
    if (T.carry) { T.carryText = ''; T.carry.classList.remove('on'); }
    if (net.host && T.sent) push();
  };
  return T;
}

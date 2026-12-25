// ---------- parts and build: the RC chopper's eight parts, hidden about the house, carried home and built in the hideout ----------
//   Each round every part (and the drawer key) is put at one of its spots, picked at random by the host.
//   Side tasks: the motor sits in a running fan until someone pulls its plug at the power strip; the battery is in a locked
//   drawer whose key is somewhere in the bathroom; the circuit board is inside a broken robot in the attic (hold to pry it open).
//   Light parts ride on one toy's back. The motor and the body shell need two toys: one alone can hold on but not move it.
//   A part brought into the hideout lands beside the build pad; toys hold the build button at the pad to fit it, and the chopper grows.
//   The round clock runs from 1 AM to sunrise. The host decides everything and sends the whole state whenever it changes.
import * as THREE from 'three';
import { sfx, defineSfx } from './kit/audio.js';
import { Y, SPOTS as HOUSE } from './house.js';

export const PART = {
  reach: 2.6,                // how near a toy has to stand to take or use something
  heavyN: 2,                 // toys a heavy part needs before it moves
  heavyR: 4.5,               // a carrier further than this from a heavy part lets go
  heavySpeed: 0.55,          // carriers of a heavy part move at this times their walk, and can't sprint
  build: 16,                 // toy-seconds of holding the build button for one part (two toys build twice as fast)
  pry: 4,                    // toy-seconds to pry the robot open
  padR: 9,                   // how near the pad a builder stands
  round: 20 * 60,            // seconds from 1 AM to sunrise
  noise: 1.2,                // building or prying tells ALEX where, every this many seconds
};
// [x, y, z, facing]: y is the floor under the spot (the host finds the real surface). facing turns a drawer.
export const PARTS = [
  { id: 'rotor', name: 'rotor blades', spots: [[-54, 0, -19], [95, 0, -32], [42, Y.UF, 28]] },
  { id: 'tail', name: 'tail rotor', spots: [[-42, 0, 30], [-62, Y.UF, -20], [48, Y.BF, 15]] },
  { id: 'motor', name: 'motor', heavy: true, side: 'fan', spots: [[40, Y.UF, -32], [24, 0, -20], [108, 0, -24]] },
  { id: 'battery', name: 'battery', side: 'drawer', spots: [[58.4, 0, 27, -Math.PI / 2], [-35.7, Y.UF, 41.2, Math.PI], [63.2, Y.UF, -32.4, -Math.PI / 2]] },
  { id: 'board', name: 'circuit board', side: 'robot', spots: [[8, Y.AF, 22], [-8, Y.AF, 8], [12, Y.AF, 10]] },
  { id: 'shell', name: 'body shell', heavy: true, spots: [[104, 0, -16], [0, Y.BF, 30], [55, 0, 12]] },
  { id: 'skids', name: 'landing skids', spots: [[32, 0, -40], [56, Y.UF, -20], [50, Y.BF, -5]] },
  { id: 'remote', name: 'remote', spots: [[10, 0, -38], [30, Y.UF, 22], [84, 0, 6]] },
  { id: 'key', name: 'drawer key', key: true, spots: [[-50, Y.UF, 20], [-30, Y.UF, 22], [-20, Y.UF, 44]] },
];
export const CHOP = 0.5; // the finished chopper's size against the blueprint's numbers (a rotor 7 units, 70 cm, across)
const KEY = PARTS.length - 1, MOTOR = 2, BATTERY = 3, BOARD = 4;
const HUB = { x0: -68, x1: -44, z0: 24, z1: 48, y0: Y.BF - 1, y1: Y.GS[0] - 0.5 };
const SEE = 0xffff0002;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const inHub = p => p.x > HUB.x0 && p.x < HUB.x1 && p.z > HUB.z0 && p.z < HUB.z1 && p.y > HUB.y0 && p.y < HUB.y1;

defineSfx('whirr', [['sawtooth', 95, 105, 0.32, 0.12], ['sine', 190, 210, 0.32, 0.08]]);
defineSfx('ratchet', [['square', 900, 600, 0.04, 0.25], ['square', 1100, 700, 0.04, 0.2]]);
defineSfx('fit', [['sine', 520, 1040, 0.18, 0.4], ['triangle', 780, 1560, 0.3, 0.3]]);
defineSfx('home', [['sine', 660, 990, 0.16, 0.35]]);
defineSfx('unplug', [['square', 300, 120, 0.08, 0.4], ['sine', 120, 40, 0.4, 0.3]]);

export function createParts({ G, scene, cam, physics, net, input, hud, hunt }) {
  const { world, RAPIER } = physics;
  const now = () => performance.now();
  const P = { prompt: null, text: '', sent: false, items: [], built: [], pos: PARTS.map(p => p.spots[0].slice(0, 3)), pick: PARTS.map(() => 0), holdOn: null, holdKeep: 0, noiseT: 0, soundT: 0, endAt: 0, label: '', clockText: '' };
  const fresh = () => ({ it: PARTS.map(() => ({ s: 'spot', by: [], b: 0 })), fan: 1, drawer: 0, robot: 0, credit: {} });
  P.st = fresh(); P.rules = PART; P.parts = PARTS;
  const A = () => hunt.alexId();
  const flat = (a, x, z) => Math.hypot(a.x - x, a.z - z);
  P.carrying = id => P.st.it.findIndex(x => x.s === 'held' && x.by.includes(id));
  P.speedK = () => { const i = P.carrying(net.myId); return i >= 0 && PARTS[i].heavy ? PART.heavySpeed : 1; };
  P.heavy = () => { const i = P.carrying(net.myId); return i >= 0 && !!PARTS[i].heavy; };
  P.left = () => (P.endAt ? Math.max(0, (P.endAt - now()) / 1000) : PART.round);
  P.builtN = () => P.st.it.filter((x, i) => i !== KEY && x.s === 'built').length;
  P.homeN = () => P.st.it.filter((x, i) => i !== KEY && (x.s === 'hub' || x.s === 'built')).length;

  // ---------- the things: each part as it is carried, the chopper on the pad, the fan, the drawers, the robot ----------
  const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, ...o });
  const M = {};
  const mesh = (geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = false; return o; };
  const box = (w, h, d, m, x, y, z, rx, ry, rz) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z, rx, ry, rz);
  const cyl = (a, b, h, m, x, y, z, rx, ry, rz, n = 12) => mesh(new THREE.CylinderGeometry(a, b, h, n), m, x, y, z, rx, ry, rz);
  // one part, about its own middle, at full chopper size (the same layout as the blueprint on the pad)
  function partShape(id) {
    const g = new THREE.Group();
    if (id === 'rotor') g.add(cyl(0.2, 0.2, 1.6, M.steel, 0, 0, 0), box(14, 0.12, 0.8, M.blade, 0, 0.8, 0), box(0.8, 0.12, 14, M.blade, 0, 0.8, 0), cyl(0.5, 0.5, 0.3, M.red, 0, 0.8, 0));
    if (id === 'tail') g.add(cyl(0.4, 0.9, 8, M.red, 0, 0, 0, Math.PI / 2), box(0.3, 2.4, 0.5, M.red, 0, 0.4, 4), box(0.12, 3.2, 0.5, M.blade, 0.35, 0.6, 4.1));
    if (id === 'motor') g.add(cyl(0.9, 0.9, 1.4, M.steel, 0, 0, 0, 0, 0, 0, 16), cyl(0.95, 0.95, 0.2, M.copper, 0, 0.3, 0, 0, 0, 0, 16), cyl(0.95, 0.95, 0.2, M.copper, 0, -0.3, 0, 0, 0, 0, 16), cyl(0.2, 0.2, 0.8, M.steel, 0, 1.0, 0));
    if (id === 'battery') g.add(box(2.4, 1, 1.4, M.battery, 0, 0, 0), box(0.3, 0.3, 0.3, M.red, 0.7, 0.6, 0), box(0.3, 0.3, 0.3, M.dark, -0.7, 0.6, 0));
    if (id === 'board') { g.add(box(2, 0.12, 1.5, M.board, 0, 0, 0)); for (let i = 0; i < 4; i++) g.add(box(0.36, 0.2, 0.3, M.dark, -0.6 + i * 0.4, 0.15, 0.2)); g.add(box(0.5, 0.25, 0.5, M.steel, 0.5, 0.17, -0.35)); }
    if (id === 'shell') g.add(mesh(new THREE.SphereGeometry(3, 18, 12), M.red), mesh(new THREE.SphereGeometry(1.9, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2.2), M.window, 0, 0.6, -1.6, -1.1));
    if (id === 'skids') { for (const s of [-1, 1]) { g.add(box(0.3, 0.3, 8, M.dark, s * 2.2, 0, 0)); for (const z of [-2, 2]) g.add(box(0.2, 1.6, 0.2, M.dark, s * 2.2, 0.8, z)); } }
    if (id === 'remote') g.add(box(2.6, 0.5, 1.7, M.dark, 0, 0, 0), cyl(0.25, 0.25, 0.3, M.steel, -0.7, 0.4, 0), cyl(0.25, 0.25, 0.3, M.steel, 0.7, 0.4, 0), cyl(0.05, 0.05, 2.2, M.steel, 0.9, 1.3, -0.6, 0.3, 0, 0), box(0.4, 0.2, 0.2, M.red, 0, 0.3, 0.6));
    if (id === 'key') g.add(mesh(new THREE.TorusGeometry(0.28, 0.08, 6, 12), M.gold, 0, 0.1, 0, Math.PI / 2), box(0.12, 0.12, 0.8, M.gold, 0, 0.1, 0.62), box(0.12, 0.12, 0.25, M.gold, 0.12, 0.1, 0.9));
    return g;
  }
  // where each part sits on the finished chopper, from the pad's middle
  const ON = { rotor: [0, 7.2, 0], tail: [0, 3.8, 6], motor: [0, 6.2, 0], battery: [0, 1.2, 0.6], board: [0, 2.6, -2.6, 0.9], shell: [0, 3.6, 0], skids: [0, 0.4, 0], remote: [6, 0.5, -6] };
  const SCALE = { rotor: 0.26, tail: 0.32, motor: 0.5, battery: 0.45, board: 0.5, shell: 0.45, skids: 0.32, remote: 0.5, key: 1 };
  P.build = () => {
    Object.assign(M, { steel: mat(0xb8c0c8, { metalness: 0.6, roughness: 0.3 }), blade: mat(0x2b2f36), red: mat(0xd2452f), copper: mat(0xc7793a, { metalness: 0.5 }), battery: mat(0x2f6fd6), dark: mat(0x23272c),
      board: mat(0x2f8a4a), window: mat(0x9fd8ff, { roughness: 0.15 }), gold: mat(0xffc531, { metalness: 0.6, roughness: 0.3 }), white: mat(0xeeeae0), grey: mat(0x8d969e), robot: mat(0x7b8794, { metalness: 0.3 }), wood: mat(0xb98a55), lock: mat(0xffd23f, { emissive: 0x6a4a00 }) });
    PARTS.forEach((p, i) => { const g = new THREE.Group(), s = partShape(p.id); s.scale.setScalar(SCALE[p.id]); g.add(s); g.visible = false; scene.add(g); P.items.push({ g, shape: s, bob: Math.random() * 6 }); });
    // the chopper on the pad, one piece per part, shown as each is fitted
    P.chopper = new THREE.Group(); P.chopper.position.set(HOUSE.pad.x, Y.BF + 1.1, HOUSE.pad.z); P.chopper.rotation.y = Math.PI * 1.5; P.chopper.scale.setScalar(CHOP); scene.add(P.chopper); // on the trailer's deck (src/haul.js moves it)
    PARTS.forEach((p, i) => { if (i === KEY) { P.built.push(null); return; } const s = partShape(p.id), o = ON[p.id]; s.position.set(o[0], o[1], o[2]); if (o[3]) s.rotation.x = o[3]; s.visible = false; P.chopper.add(s); P.built.push(s); });
    // side things: one fan (with its power strip), one locked drawer front, one robot; moved to this round's spots
    const fan = new THREE.Group(); fan.add(cyl(1.4, 1.6, 0.3, M.grey, 0, 0.15, 0, 0, 0, 0, 16), cyl(0.15, 0.15, 3.2, M.steel, 0, 1.7, 0), mesh(new THREE.TorusGeometry(1.9, 0.08, 6, 24), M.steel, 0, 3.6, -0.6), mesh(new THREE.TorusGeometry(1.9, 0.08, 6, 24), M.steel, 0, 3.6, 0.6));
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; fan.add(box(0.06, 0.06, 1.2, M.steel, Math.cos(a) * 1.9, 3.6 + Math.sin(a) * 1.9, 0)); }
    P.blades = new THREE.Group(); P.blades.position.set(0, 3.6, 0.5); for (let k = 0; k < 3; k++) { const b = box(0.5, 1.6, 0.06, M.white, 0, 0.8, 0); const h = new THREE.Group(); h.rotation.z = k * Math.PI * 2 / 3; h.add(b); P.blades.add(h); } fan.add(P.blades);
    P.fan = fan; P.strip = new THREE.Group(); P.strip.add(box(2.2, 0.35, 0.8, M.white, 0, 0.17, 0), box(0.3, 0.12, 0.3, M.red, 0.8, 0.38, 0)); P.plug = box(0.5, 0.4, 0.4, M.dark, -0.4, 0.5, 0); P.strip.add(P.plug);
    P.cord = box(0.08, 0.08, 1, M.dark); scene.add(fan, P.strip, P.cord);
    P.drawer = new THREE.Group(); P.drawerSlab = box(4.2, 2, 3, M.wood, 0, 3, -1.4); P.lock = box(0.7, 0.9, 0.12, M.lock, 0, 3.2, 0.16); P.drawer.add(P.drawerSlab, P.lock); scene.add(P.drawer);
    P.robot = new THREE.Group(); const tor = new THREE.Group(); tor.add(box(3, 3.6, 2.2, M.robot, 0, 2.6, 0), box(0.7, 2.4, 0.7, M.robot, -2, 2.6, 0, 0, 0, 0.6), box(0.7, 2.4, 0.7, M.robot, 2.2, 1.4, 0.4, 0.4, 0, 1.4), box(0.9, 1, 0.9, M.robot, -0.8, 0.5, 0), box(0.9, 1, 0.9, M.robot, 0.8, 0.5, 0));
    const head = box(2, 1.6, 1.8, M.robot, 0.4, 5.1, 0.2, 0.3, 0.4, -0.5); const eye = box(0.4, 0.3, 0.1, M.red, 0.6, 5.2, 1.1, 0.3, 0.4, -0.5); tor.add(head, eye); tor.rotation.z = 0.12; P.robot.add(tor);
    P.panel = box(2.2, 2.4, 0.2, M.grey, 0, 2.6, 1.2); P.robot.add(P.panel); scene.add(P.robot);
    P.clock = document.createElement('div'); P.clock.id = 'ax-round'; document.body.appendChild(P.clock);
    P.note = document.createElement('div'); P.note.id = 'ax-pnote'; document.body.appendChild(P.note);
    place();
  };
  // where every thing stands this round
  const spotOf = i => PARTS[i].spots[P.pick[i]] || PARTS[i].spots[0];
  function place() {
    const fs = spotOf(MOTOR), fp = P.pos[MOTOR], ds = spotOf(BATTERY), dp = P.pos[BATTERY], rp = P.pos[BOARD];
    if (P.fan) {
      P.fan.position.set(fp[0], fp[1], fp[2]); P.strip.position.set(fp[0] + 5, fp[1], fp[2] + 3); P.plug.visible = !!P.st.fan;
      const dx = 5, dz = 3, len = Math.hypot(dx, dz); P.cord.position.set(fp[0] + dx / 2, fp[1] + 0.06, fp[2] + dz / 2); P.cord.scale.set(1, 1, len); P.cord.rotation.y = Math.atan2(dx, dz);
      const df = front(BATTERY, -0.7); P.drawer.position.set(df[0], dp[1], df[2]); P.drawer.rotation.y = ds[3] || 0; P.drawerSlab.position.z = P.st.drawer ? 1.4 : -1.4; P.lock.visible = !P.st.drawer;
      P.robot.position.set(rp[0], rp[1], rp[2]); P.panel.visible = P.st.robot < 1;
    }
    PARTS.forEach((p, i) => { const b = P.built[i]; if (b) b.visible = P.st.it[i].s === 'built'; });
  }
  // a thing's resting place in the world (not carried): its spot, or where it was dropped, or its place by the pad
  const front = (i, d) => { const p = P.pos[i], a = spotOf(i)[3] || 0; return [+(p[0] + Math.sin(a) * d).toFixed(2), p[1], +(p[2] + Math.cos(a) * d).toFixed(2)]; };
  function restAt(i) {
    const x = P.st.it[i], p = P.pos[i];
    if (x.s === 'down' || (x.s === 'held' && PARTS[i].heavy && x.x != null)) return [x.x, x.y, x.z];
    if (x.s === 'hub') return [-65 + i * 2.7, Y.BF, 41.5];          // in a row by the hideout's back wall
    if (i === MOTOR) return [p[0], p[1] + 3.2, p[2] + 0.1];            // in the fan's middle
    if (i === BATTERY) return front(i, 1.4);                             // on the floor in front of its drawer
    if (i === BOARD) return [p[0], p[1], p[2] + 2.4];                    // fallen out of the robot's chest
    return p;
  }
  // the floor point a toy stands near to take it
  const reachAt = i => { const x = P.st.it[i]; return x.s === 'spot' ? (i === BATTERY ? front(i, 1.4) : P.pos[i]) : restAt(i); };

  // ---------- the host's side ----------
  const wire = () => ({ it: P.st.it.map(x => { const o = { s: x.s }; if (x.by.length) o.by = x.by; if (x.b) o.b = +x.b.toFixed(3); if (x.x != null) { o.x = x.x; o.y = x.y; o.z = x.z; } return o; }), fan: P.st.fan, drawer: P.st.drawer, robot: +P.st.robot.toFixed(3) });
  const push = () => { P.pushed = now(); net.broadcast({ t: 'parts', pick: P.pick, pos: P.pos, st: wire(), left: P.endAt ? +P.left().toFixed(1) : null }); };
  const cast = m => net.broadcast({ t: 'pfx', ...m });
  const holds = new Map(); // id -> { k: 'build' | 'pry', t: last heard }
  function settle(x, y, z, down = 4) {
    const hit = world.castRay(new RAPIER.Ray({ x, y: y + 1.6, z }, { x: 0, y: -1, z: 0 }), down + 1.6, true, undefined, SEE, G.me ? G.me.col : undefined);
    return [+x.toFixed(2), hit ? +(y + 1.6 - hit.timeOfImpact).toFixed(2) : y, +z.toFixed(2)];
  }
  function shuffle() { P.pick = PARTS.map(p => Math.floor(Math.random() * p.spots.length)); P.pos = PARTS.map((p, i) => { const s = spotOf(i); return settle(s[0], s[1], s[2]); }); }
  function drop(i, at, by) {
    const x = P.st.it[i]; const p = settle(at.x, at.y + 0.2, at.z, 60), fell = at.y - p[1];
    x.s = 'down'; x.by = []; x.x = p[0]; x.y = p[1]; x.z = p[2];
    if (inHub({ x: p[0], y: p[1] + 0.5, z: p[2] })) home(i, by); else if (fell > 8) { hunt.boom(p[0], p[1], p[2]); cast({ k: 'thud', i }); }
  }
  function home(i, by) {
    const x = P.st.it[i]; if (i === KEY) return; x.s = 'hub'; x.by = []; delete x.x; delete x.y; delete x.z;
    for (const id of [].concat(by || [])) P.st.credit[id] = (P.st.credit[id] || 0) + 1;
    cast({ k: 'home', i, by: [].concat(by || [])[0] });
  }
  P.onMsg = (from, m) => {
    if (!m.t || m.t[0] !== 'p' || !['ptake', 'pdrop', 'pplug', 'punlock', 'phold'].includes(m.t)) return;
    const a = hunt.posIn(from, m); if (!a || from === A() || hunt.of(from).s !== 'free' || G.phase !== 'play' || hunt.over) return;
    const near = (q, r = PART.reach + 3) => flat(a, q[0], q[2]) < r && Math.abs(a.y - q[1]) < 6;
    const mine = P.carrying(from);
    if (m.t === 'ptake') {
      const i = m.i | 0, x = P.st.it[i]; if (!x || mine >= 0) return;
      if (!(x.s === 'spot' || x.s === 'down' || (x.s === 'held' && PARTS[i].heavy))) return;
      if (!near(reachAt(i))) return;
      if (x.s === 'spot' && ((i === MOTOR && P.st.fan) || (i === BATTERY && !P.st.drawer) || (i === BOARD && P.st.robot < 1))) return;
      if (PARTS[i].heavy) { if (x.x == null) { const r = restAt(i); x.x = r[0]; x.y = reachAt(i)[1]; x.z = r[2]; } x.s = 'held'; if (!x.by.includes(from)) x.by.push(from); }
      else { x.s = 'held'; x.by = [from]; delete x.x; delete x.y; delete x.z; }
      cast({ k: 'take', i, by: from }); push();
    }
    if (m.t === 'pdrop' && mine >= 0) {
      const x = P.st.it[mine];
      if (PARTS[mine].heavy) { x.by = x.by.filter(id => id !== from); if (!x.by.length) drop(mine, { x: x.x, y: x.y + 0.5, z: x.z }, from); }
      else drop(mine, a, from);
      push();
    }
    if (m.t === 'pplug' && P.st.fan) { const f = P.pos[MOTOR]; if (near([f[0] + 5, f[1], f[2] + 3])) { P.st.fan = 0; cast({ k: 'unplug', by: from }); hunt.ping(f[0], f[1], f[2], 2); push(); } }
    if (m.t === 'punlock' && !P.st.drawer && mine === KEY && near(P.pos[BATTERY])) { P.st.drawer = 1; const k = P.st.it[KEY]; k.s = 'used'; k.by = []; cast({ k: 'unlock', by: from }); push(); }
    if (m.t === 'phold') { if (m.on && (m.k === 'build' || m.k === 'pry')) holds.set(from, { k: m.k, t: now(), p: hunt.posIn(from, m) }); else holds.delete(from); }
  };
  P.onJoin = id => { if (P.sent) net.sendTo(id, { t: 'parts', pick: P.pick, pos: P.pos, st: wire(), left: P.endAt ? +P.left().toFixed(1) : null }); };
  function hostTick(dt) {
    if (!P.sent && G.loaded && G.phase === 'play' && G.me) { P.sent = true; shuffle(); P.endAt = now() + PART.round * 1000; place(); push(); }
    if (!P.sent || hunt.over) return;
    let changed = false; const t = now();
    // carriers who were caught, left, or wandered off let go
    P.st.it.forEach((x, i) => {
      if (x.s !== 'held') return;
      const keep = x.by.filter(id => net.players.has(id) && hunt.of(id).s === 'free' && hunt.posOf(id));
      if (PARTS[i].heavy) {
        const near = keep.filter(id => { const q = hunt.posOf(id); return flat(q, x.x, x.z) < PART.heavyR + 1.5 && Math.abs(q.y - x.y) < 5; });
        if (near.length !== x.by.length) { x.by = near; changed = true; if (!near.length) { drop(i, { x: x.x, y: x.y + 0.5, z: x.z }); return; } }
        if (near.length >= PART.heavyN) { // it moves: to the middle of its carriers
          let cx = 0, cy = 0, cz = 0; for (const id of near) { const q = hunt.posOf(id); cx += q.x; cy += q.y; cz += q.z; }
          x.x = +(cx / near.length).toFixed(2); x.y = +(cy / near.length).toFixed(2); x.z = +(cz / near.length).toFixed(2);
          if (inHub({ x: x.x, y: x.y + 0.5, z: x.z })) { home(i, near); changed = true; }
        }
      } else {
        if (keep.length !== x.by.length) { const last = x.by[0] && hunt.posOf(x.by[0]); if (last) drop(i, last, x.by[0]); else { const r = reachAt(i); /* (asked while it still counts as carried: put down first, it had no place, and the part was gone for the round) */ x.s = 'down'; x.by = []; x.x = r[0]; x.y = r[1]; x.z = r[2]; } changed = true; return; }
        const q = hunt.posOf(x.by[0]); if (i !== KEY && q && inHub({ x: q.x, y: q.y + 0.5, z: q.z })) { home(i, x.by); changed = true; }
      }
    });
    // holding the button: prying the robot, building at the pad
    let noisy = null;
    for (const [id, h] of holds) {
      const q = h.p || hunt.posOf(id); if (t - h.t > 1600 || !q || hunt.of(id).s !== 'free' || P.carrying(id) >= 0) { holds.delete(id); continue; }
      if (h.k === 'pry' && P.st.robot < 1) { const r = P.pos[BOARD]; if (flat(q, r[0], r[2]) < PART.reach + 3 && Math.abs(q.y - r[1]) < 6) { P.st.robot = Math.min(1, P.st.robot + dt / PART.pry); noisy = r; changed = true; if (P.st.robot >= 1) cast({ k: 'pried', by: id }); } }
      if (h.k === 'build' && flat(q, HOUSE.pad.x, HOUSE.pad.z) < PART.padR + 3 && inHub({ x: q.x, y: q.y + 0.5, z: q.z })) {
        const i = P.st.it.findIndex(x => x.s === 'hub'); if (i < 0) continue; const x = P.st.it[i];
        x.b = Math.min(1, (x.b || 0) + dt / PART.build); noisy = [HOUSE.pad.x, Y.BF, HOUSE.pad.z]; changed = true;
        if (x.b >= 1) { x.s = 'built'; P.st.credit[id] = (P.st.credit[id] || 0) + 1; cast({ k: 'built', i, by: id, n: P.builtN() }); }
      }
    }
    if (noisy && (P.noiseT -= dt) <= 0) { P.noiseT = PART.noise; hunt.ping(noisy[0], noisy[1], noisy[2], 2); }
    if (changed && t - (P.pushed || 0) > 200) push(); else if (changed) P.dirty = true; else if (P.dirty && t - (P.pushed || 0) > 200) { P.dirty = false; push(); }
    // the sun comes up: the toys lose (a whole chopper is src/haul.js's business)
    // (not once the chopper is lifting off: the bar was full, the toys have won, and the six seconds of lift-off are only the picture of it)
    if (t > P.endAt && !(G.haul && G.haul.ph === 'lift')) hunt.finish('sunrise');
  }
  P.rowStats = id => ({ Parts: P.st.credit[id] || 0 });

  // ---------- everyone's side ----------
  P.onHost = m => {
    if (m.t === 'parts') {
      if (!net.host) { P.pick = m.pick || P.pick; P.pos = m.pos || P.pos; P.st = { ...fresh(), ...m.st, it: m.st.it.map(x => ({ by: [], b: 0, ...x })) }; if (m.left != null) P.endAt = now() + m.left * 1000; }
      P.sent = true; place(); return true;
    }
    if (m.t !== 'pfx') return false;
    const who = id => hunt.name(id), nm = i => PARTS[i] ? PARTS[i].name : '', toy = G.role === 'toy';
    if (m.k === 'take' && m.by === net.myId) sfx('click', 0.5);
    if (m.k === 'home') { sfx('home', toy ? 0.7 : 0.25); if (toy) hud.feed(`${m.by ? `<b>${who(m.by)}</b> brought` : 'Got'} the ${nm(m.i)} home`); }
    if (m.k === 'built') { sfx('fit', toy ? 0.8 : 0.3); hud.feed(`The ${nm(m.i)} is on the chopper (${m.n || P.builtN()} of 8)`); }
    if (m.k === 'unplug') { sfx('unplug', 0.6); if (toy) hud.feed(`<b>${who(m.by)}</b> stopped the fan`); }
    if (m.k === 'unlock') { sfx('clunk', 0.6); if (toy) hud.feed(`<b>${who(m.by)}</b> unlocked the drawer`); }
    if (m.k === 'pried') { sfx('clunk', 0.6); if (toy) hud.feed(`<b>${who(m.by)}</b> pried the robot open`); }
    if (m.k === 'thud') sfx('stomp', 0.6, 0.9);
    return true;
  };
  const vol = (x, y, z) => clamp(1.15 - Math.hypot(x - cam.position.x, (y - cam.position.y) * 1.5, z - cam.position.z) / 70, 0, 1);

  // ---------- every frame of a round, for my own player (f: my feet) ----------
  P.update = (dt, f) => {
    if (net.host) hostTick(dt);
    P.prompt = null; P.text = '';
    const toy = G.role === 'toy', free = toy && hunt.mine().s === 'free' && hunt.mode() === 'play', mine = P.carrying(net.myId);
    let note = '', hold = null;
    if (mine >= 0) { const x = P.st.it[mine]; note = PARTS[mine].heavy ? (x.by.length >= PART.heavyN ? `Carrying the ${PARTS[mine].name} with ${x.by.length - 1 === 1 ? 'a friend' : `${x.by.length - 1} friends`}` : `The ${PARTS[mine].name} is too heavy: it needs one more toy`) : `Carrying the ${PARTS[mine].name}${mine === KEY ? ': it opens a drawer' : ': take it to the hideout'}`; }
    if (free && !hunt.prompt) {
      if (mine >= 0) {
        if (mine === KEY && !P.st.drawer && near(f, P.pos[BATTERY])) { P.prompt = 'grab'; P.text = 'Unlock the drawer'; if (input.pressed('grab')) net.send({ t: 'punlock', ...hunt.here() }); }
        else { P.prompt = 'grab'; P.text = PARTS[mine].heavy ? `Let go of the ${PARTS[mine].name}` : `Drop the ${PARTS[mine].name}`; if (input.pressed('grab')) net.send({ t: 'pdrop', ...hunt.here() }); }
      } else {
        // the nearest thing to take, or to do
        let best = -1, bd = PART.reach;
        P.st.it.forEach((x, i) => {
          if (!(x.s === 'spot' || x.s === 'down' || (x.s === 'held' && PARTS[i].heavy))) return;
          if (x.s === 'spot' && ((i === MOTOR && P.st.fan) || (i === BATTERY && !P.st.drawer) || (i === BOARD && P.st.robot < 1))) return;
          const q = reachAt(i), d = Math.hypot(f.x - q[0], f.z - q[2]); if (d < bd + (PARTS[i].heavy ? 1.6 : 0) && Math.abs(f.y - q[1]) < 2.6) { bd = d; best = i; }
        });
        const fp = P.pos[MOTOR], strip = [fp[0] + 5, fp[1], fp[2] + 3];
        if (best >= 0) { const x = P.st.it[best], hv = PARTS[best].heavy; P.prompt = 'grab'; P.text = hv ? (x.by.length ? `Help carry the ${PARTS[best].name}` : `Lift the ${PARTS[best].name} (needs 2 toys)`) : `Take the ${PARTS[best].name}`; if (input.pressed('grab')) net.send({ t: 'ptake', i: best, ...hunt.here() }); }
        else if (P.st.fan && near(f, strip)) { P.prompt = 'grab'; P.text = 'Pull the fan\'s plug'; if (input.pressed('grab')) net.send({ t: 'pplug', ...hunt.here() }); }
        else if (P.st.robot < 1 && near(f, P.pos[BOARD], 3.4)) { P.prompt = 'grab'; P.text = `Hold to pry the robot open ${Math.round(P.st.robot * 100)}%`; hold = 'pry'; }
        else if (inHub({ x: f.x, y: f.y + 0.5, z: f.z }) && Math.hypot(f.x - HOUSE.pad.x, f.z - HOUSE.pad.z) < PART.padR) {
          const i = P.st.it.findIndex(x => x.s === 'hub');
          if (i >= 0) { P.prompt = 'grab'; P.text = `Hold to build the ${PARTS[i].name} ${Math.round((P.st.it[i].b || 0) * 100)}%`; hold = 'build'; }
          else if (P.builtN() < 8) note = note || 'Bring parts here to build the chopper';
        }
        else if (P.st.fan && near(f, P.pos[MOTOR], 3.4)) note = 'The motor is in the fan. Pull the plug at the power strip first';
        else if (!P.st.drawer && near(f, P.pos[BATTERY], 3.4)) note = 'The battery is locked in this drawer. The key is somewhere in the bathroom';
      }
    }
    // the hold button: tell the host when it starts and stops, and keep reminding it while held
    const on = hold && input.down('grab') ? hold : null;
    if (on !== P.holdOn || (on && now() - P.holdKeep > 500)) { P.holdOn = on; P.holdKeep = now(); net.send({ t: 'phold', k: on || hold || 'build', on: on ? 1 : 0, ...hunt.here() }); } // reminders on wall time: a slow machine still keeps its hold alive
    if (on && (P.soundT -= dt) <= 0) { P.soundT = 0.3; sfx('ratchet', 0.4); }
    if (note !== P.label) { P.label = note; P.note.textContent = note; P.note.classList.toggle('on', !!note); }
  };
  const near = (f, q, r = PART.reach) => Math.hypot(f.x - q[0], f.z - q[2]) < r && Math.abs(f.y - q[1]) < 2.6;

  // ---------- every frame, for everything on screen ----------
  const at = new THREE.Vector3();
  function bodyOf(id) { if (id === net.myId) return G.me ? G.me.feet() : null; const Pl = G.players.get(id); return Pl && Pl.g.visible !== false ? Pl.g.position : null; }
  P.after = dt => {
    const t = now(), play = G.phase === 'play' && P.sent;
    P.items.forEach((it, i) => {
      const x = P.st.it[i]; let show = play && x.s !== 'built' && x.s !== 'used';
      if (show && x.s === 'held') {
        if (PARTS[i].heavy) {
          const bodies = x.by.map(bodyOf).filter(Boolean);
          if (bodies.length >= PART.heavyN) { at.set(0, 0, 0); for (const b of bodies) at.add(b); at.divideScalar(bodies.length); it.g.position.set(at.x, at.y + 1.3 + SCALE[PARTS[i].id] * 2.4, at.z); }
          else { const r = restAt(i); it.g.position.set(r[0], r[1] + 0.9, r[2]); }
          it.g.rotation.set(0, 0, 0);
        } else {
          const id = x.by[0], b = bodyOf(id); if (!b || id === net.myId) show = false;
          else { const Pl = G.players.get(id), yaw = Pl ? Pl.g.rotation.y : 0; it.g.position.set(b.x + Math.sin(yaw) * 0.32, b.y + 0.62, b.z + Math.cos(yaw) * 0.32); it.g.rotation.set(0.5, yaw, 0); }
        }
      } else if (show) {
        const r = restAt(i), lift = x.s === 'spot' && (i === MOTOR || (i === BATTERY && !P.st.drawer) || (i === BOARD && P.st.robot < 1)) ? 0 : 0.15 + Math.sin(t / 500 + it.bob) * 0.08;
        it.g.position.set(r[0], r[1] + lift + (i === MOTOR && x.s === 'spot' ? 0 : SCALE[PARTS[i].id] * 0.9), r[2]); it.g.rotation.set(0, i === MOTOR && x.s === 'spot' ? 0 : t / 1400 + it.bob, 0);
        if (x.s === 'spot' && ((i === BATTERY && !P.st.drawer) || (i === BOARD && P.st.robot < 1))) show = false;   // inside the locked drawer, inside the robot
      }
      it.g.visible = show;
    });
    if (P.blades) { if (P.st.fan) P.blades.rotation.z += dt * 22; const fp = P.pos[MOTOR]; if (play && P.st.fan && (P.soundT2 = (P.soundT2 || 0) - dt) <= 0) { P.soundT2 = 0.3; const v = vol(fp[0], fp[1], fp[2]); if (v > 0.05) sfx('whirr', v * 0.6); } }
    // the chopper's half-fitted part shakes while it is being built
    P.st.it.forEach((x, i) => { const b = P.built[i]; if (!b) return; const going = x.s === 'hub' && x.b > 0; b.visible = x.s === 'built' || going; if (going) { const o = ON[PARTS[i].id]; b.position.set(o[0] + Math.sin(t / 40) * 0.05, o[1] + (1 - x.b) * 3, o[2]); } else if (x.s === 'built') { const o = ON[PARTS[i].id]; b.position.set(o[0], o[1], o[2]); } });
    // the round clock: 1 AM to sunrise at 6, and how much of the chopper is done
    if (P.clock) {
      const txt = play && G.phase === 'play' ? (() => { const left = P.left(), gone = 1 - left / PART.round, mins = Math.floor(gone * 300), h = 1 + Math.floor(mins / 60), m = mins % 60; return `<b>${h}:${String(m).padStart(2, '0')} AM</b> sunrise at 6 <i>·</i> chopper <b>${P.builtN()}/8</b> built${P.homeN() > P.builtN() ? `, ${P.homeN() - P.builtN()} waiting` : ''}`; })() : '';
      if (txt !== P.clockText) { P.clockText = txt; P.clock.innerHTML = txt; P.clock.classList.toggle('on', !!txt); P.clock.classList.toggle('late', play && P.left() < 120); }
    }
  };
  P.reset = () => {
    P.st = fresh(); P.sent = false; P.endAt = 0; holds.clear(); P.holdOn = null; place();
    if (P.note) { P.label = ''; P.note.classList.remove('on'); }
    if (P.clock) { P.clockText = ''; P.clock.classList.remove('on'); }
  };
  // for the tests: put every thing at chosen spots (host), and how far each spot's real surface is from where it was meant to be
  P.force = pick => { if (!net.host) return; P.pick = pick.slice(); P.pos = PARTS.map((p, i) => { const s = spotOf(i); return settle(s[0], s[1], s[2]); }); P.st = fresh(); place(); push(); };
  P.check = () => PARTS.map(p => p.spots.map(s => +(settle(s[0], s[1], s[2])[1] - s[1]).toFixed(2)));
  P.push = () => { place(); push(); };
  P.restAt = restAt; P.reachAt = reachAt; P.spotOf = spotOf; P.inHub = inHub; P.hub = HUB;
  return P;
}

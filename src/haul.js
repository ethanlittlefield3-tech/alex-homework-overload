// ---------- the drop and the haul: the finished chopper rides a toy trailer, the toys pull it out to the lawn like horses ----------
//   When all eight parts are on, the toys hitch up at the front of the trailer. Once every free toy is hitched, the hideout's
//   loose wall panel crashes over into the basement (ALEX hears it anywhere) and the trailer can move. Each hitched toy pulls the
//   way its stick points: pulls add up, so the team steers together, and more pullers go faster. The trailer climbs the
//   basement stairs, crosses the house and bumps the front door open. Outside under the sky the solar bar fills; when it is full
//   the chopper lifts off and the toys win. ALEX can pick pullers off the harness one by one.
// The host moves the trailer and sends its pose; each hitched toy keeps its own body at its place in the harness.
import * as THREE from 'three';
import { sfx, defineSfx } from './kit/audio.js';
import { Y, SPOTS as HOUSE, PANEL } from './house.js';

export const PULL = {
  per: 2.4, max: 9,          // trailer speed for each toy pulling the same way, and its top speed (units a second)
  turn: 1.5, accel: 4,       // how fast it swings round to where the team pulls, and speeds up or slows down
  solar: 75,                 // seconds under the sky to fill the solar bar
  hitchR: 3.2,               // how near the front of the trailer a toy has to be to hitch up
  W: 3.6, L: 6.4, deck: 1.1, // the trailer: width, length, deck height
  climb: 2.3, drop: 3,       // the most it rolls up (a stair) or down in one go; more than that stops it
  lift: 6.5,                 // seconds of lift-off before the results
};
const SEE = 0xffff0002;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const inside = (x, z) => (x > -70 && x < 70 && z > -50 && z < 50) || (x > 70 && x < 122 && z > -50 && z < 12); // the house and the garage

defineSfx('crash', [['sawtooth', 140, 40, 0.6, 0.6], ['square', 900, 120, 0.35, 0.4], ['sine', 60, 30, 0.9, 0.6]]);
defineSfx('creak', [['sawtooth', 180, 140, 0.25, 0.12]]);
defineSfx('hitch', [['square', 700, 900, 0.06, 0.3], ['sine', 900, 1200, 0.12, 0.2]]);
defineSfx('rotor', [['sawtooth', 70, 90, 0.14, 0.25]]);

export function createHaul({ G, scene, cam, physics, net, input, hud, hunt, parts }) {
  const { world, RAPIER } = physics;
  const panel = () => G.house && G.house.panel; // the hideout's loose wall panel (src/house.js)
  const door = () => G.house && G.house.frontDoor; // the front door, shut until the trailer reaches it
  const now = () => performance.now();
  const H = { ph: 'build', tr: { x: HOUSE.pad.x, y: Y.BF, z: HOUSE.pad.z, h: Math.PI / 2, p: 0, v: 0 }, show: null, hitch: [], solar: 0, prompt: null, text: '', pulls: new Map(), liftT: 0, sendT: 0, pullT: 0, rollT: 0, panelT: 0 };
  H.rules = PULL;
  const A = () => hunt.alexId();
  const fwdOf = h => [Math.sin(h), Math.cos(h)], rightOf = h => [Math.cos(h), -Math.sin(h)];
  const start = () => ({ x: HOUSE.pad.x, y: Y.BF, z: HOUSE.pad.z, h: Math.PI / 2, p: 0, v: 0 });
  H.hitched = id => H.hitch.includes(id);
  // where the k-th puller stands in the harness, in front of the trailer (pairs, one row behind another)
  H.slot = (k, tr = H.show || H.tr) => { const [fx, fz] = fwdOf(tr.h), [rx, rz] = rightOf(tr.h), f = PULL.L / 2 + 1.7 + Math.floor(k / 2) * 1.3, r = (k % 2 ? 1 : -1) * 0.8; return [tr.x + fx * f + rx * r, tr.y + Math.tan(tr.p || 0) * f, tr.z + fz * f + rz * r]; }; // up the slope on stairs
  const front = (tr = H.show || H.tr) => { const [fx, fz] = fwdOf(tr.h); return [tr.x + fx * (PULL.L / 2 + 1), tr.y, tr.z + fz * (PULL.L / 2 + 1)]; };

  // ---------- the trailer ----------
  H.build = () => {
    const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...o });
    const deck = mat(0x3d6fd1), dark = mat(0x222428), steel = mat(0xb8c0c8, { metalness: 0.5, roughness: 0.35 }), yellow = mat(0xffc531);
    const g = new THREE.Group(), m = (geo, mt, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, mt); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = true; g.add(o); return o; };
    m(new THREE.BoxGeometry(PULL.W, 0.3, PULL.L), deck, 0, PULL.deck - 0.15, 0);
    for (const s of [-1, 1]) { m(new THREE.BoxGeometry(0.2, 0.5, PULL.L), yellow, s * (PULL.W / 2 - 0.1), PULL.deck + 0.1, 0); for (const z of [-1.9, 1.9]) m(new THREE.CylinderGeometry(0.55, 0.55, 0.4, 14), dark, s * (PULL.W / 2 + 0.1), 0.55, z, 0, 0, Math.PI / 2); }
    m(new THREE.BoxGeometry(0.25, 0.25, 1.8), steel, 0, 0.8, PULL.L / 2 + 0.9); m(new THREE.BoxGeometry(1.8, 0.2, 0.2), steel, 0, 0.8, PULL.L / 2 + 1.75);
    g.traverse(o => { if (o.isMesh) o.castShadow = false; });
    H.g = g; scene.add(g);
    // the harness: a rope from the tow bar to each puller
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(7 * 2 * 3), 3));
    H.ropes = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xe8d9b0 })); H.ropes.frustumCulled = false; scene.add(H.ropes);
    H.bar = hud.bar('solar', { label: 'Solar', color: '#ffd23f', warn: 0 }); H.bar.el.style.display = 'none';
    pose(H.tr);
  };
  function pose(tr) {
    if (!H.g) return;
    H.g.position.set(tr.x, tr.y, tr.z); H.g.rotation.set(0, 0, 0); H.g.rotateY(tr.h); H.g.rotateX(-tr.p);
    if (H.ph !== 'lift') { const c = parts.chopper; c.position.set(tr.x, tr.y + PULL.deck + Math.sin(tr.p) * 0, tr.z); c.rotation.set(0, 0, 0); c.rotateY(tr.h + Math.PI); c.rotateX(tr.p); }
  }

  // ---------- the host's side ----------
  const wire = () => ({ t: 'haul', ph: H.ph, tr: [+H.tr.x.toFixed(2), +H.tr.y.toFixed(2), +H.tr.z.toFixed(2), +H.tr.h.toFixed(3), +H.tr.p.toFixed(3), +H.tr.v.toFixed(2)], hitch: H.hitch, solar: +H.solar.toFixed(3), door: door() && !door().body ? 1 : 0 });
  const push = () => { H.sent = now(); net.broadcast(wire()); };
  const cast = m => net.broadcast({ t: 'hfx', ...m });
  const free = id => net.players.has(id) && id !== A() && hunt.of(id).s === 'free';
  H.onMsg = (from, m) => {
    if (m.t !== 'hitch' && m.t !== 'pull') return;
    if (m.t === 'pull') { if (H.hitched(from)) H.pulls.set(from, { x: clamp(+m.x || 0, -1, 1), z: clamp(+m.z || 0, -1, 1), t: now() }); return; }
    if (H.ph !== 'hitch' && H.ph !== 'haul') return;
    if (!m.on) { if (H.hitched(from)) { H.hitch = H.hitch.filter(id => id !== from); H.pulls.delete(from); cast({ k: 'unhitch', by: from }); push(); } return; }
    const a = hunt.posIn(from, m), f = front(H.tr); if (!a || !free(from) || H.hitched(from) || H.hitch.length >= 7 || parts.carrying(from) >= 0) return;
    if (Math.hypot(a.x - f[0], a.z - f[2]) > PULL.hitchR + 3 || Math.abs(a.y - f[1]) > 5) return;
    H.hitch.push(from); cast({ k: 'hitch', by: from }); push();
  };
  H.onJoin = id => net.sendTo(id, wire());
  function hostTick(dt) {
    if (hunt.over) return;
    if (H.ph === 'build') { if (parts.sent && parts.builtN() === 8) { H.ph = 'hitch'; cast({ k: 'ready' }); push(); } return; }
    // pullers who were caught or left come off the harness
    const keep = H.hitch.filter(free); if (keep.length !== H.hitch.length) { for (const id of H.hitch) if (!keep.includes(id)) H.pulls.delete(id); H.hitch = keep; push(); }
    if (H.ph === 'hitch') {
      const toys = [...net.players.keys()].filter(free);
      if (H.hitch.length && toys.every(id => H.hitched(id))) { H.ph = 'haul'; dropPanel(); cast({ k: 'drop' }); hunt.boom(-43.25, Y.BF + 4, (PANEL.z0 + PANEL.z1) / 2); push(); }
      return;
    }
    if (H.ph === 'haul') {
      roll(dt);
      const fr = front(H.tr), D = door(); // the front door: the trailer bumps it open, and ALEX hears that anywhere too
      if (D && D.body && Math.hypot(fr[0], fr[2] + 49.1) < 5 && Math.abs(fr[1]) < 3) { openDoor(); cast({ k: 'door' }); hunt.boom(0, 2, -49); push(); }
      if (!inside(H.tr.x, H.tr.z)) H.solar = Math.min(1, H.solar + dt / PULL.solar);
      if (H.solar >= 1) { H.ph = 'lift'; H.liftAt = now(); cast({ k: 'lift' }); push(); return; }
      if (now() - (H.sent || 0) > 66) push();
    }
    if (H.ph === 'lift' && now() - H.liftAt > PULL.lift * 1000) hunt.finish('flown');
  }
  // the team pulls: add up where each puller pushes their stick, swing round towards it, roll forward
  function roll(dt) {
    const tr = H.tr, t = now(); let sx = 0, sz = 0;
    for (const id of H.hitch) { const p = H.pulls.get(id); if (p && t - p.t < 4000) { const l = Math.hypot(p.x, p.z); if (l > 1) { sx += p.x / l; sz += p.z / l; } else { sx += p.x; sz += p.z; } } }
    const mag = Math.hypot(sx, sz); let want = 0;
    if (mag > 0.15) { const dh = wrap(Math.atan2(sx, sz) - tr.h); tr.h = wrap(tr.h + clamp(dh, -1, 1) * Math.min(Math.abs(dh), PULL.turn * dt * Math.min(1, mag))); want = Math.min(PULL.max, PULL.per * mag) * Math.max(0, Math.cos(dh)); }
    tr.v += clamp(want - tr.v, -PULL.accel * 2 * dt, PULL.accel * dt);
    if (tr.v < 0.01) { tr.v = 0; return; }
    const d = tr.v * dt, [fx, fz] = fwdOf(tr.h);
    if (!tryMove(fx * d, fz * d)) { H.why = H.block; if (!tryMove(fx * d, 0) && !tryMove(0, fz * d)) tr.v *= 0.5; } else H.why = '';
  }
  const ray = (x, y, z, dx, dy, dz, len) => { const hit = world.castRay(new RAPIER.Ray({ x, y, z }, { x: dx, y: dy, z: dz }), len, true, undefined, SEE, G.me ? G.me.col : undefined); return hit ? hit.timeOfImpact : null; };
  const floorAt = (x, z, y) => { const t = ray(x, y + PULL.climb + 0.4, z, 0, -1, 0, PULL.climb + PULL.drop + 0.4); return t == null ? null : y + PULL.climb + 0.4 - t; };
  // move by (dx, dz) if nothing tall is in the way and the floor ahead is there; follow the floor up stairs
  function tryMove(dx, dz) {
    const tr = H.tr, l = Math.hypot(dx, dz); if (l < 1e-5) return false;
    const ux = dx / l, uz = dz / l, [fx, fz] = fwdOf(tr.h), [rx, rz] = rightOf(tr.h), dir = Math.sign(ux * fx + uz * fz) || 1;
    const nx = tr.x + dx, nz = tr.z + dz;
    const fy = floorAt(nx + fx * PULL.L / 2 * dir, nz + fz * PULL.L / 2 * dir, tr.y); if (fy == null) { H.block = 'no floor ahead'; return false; }
    for (const s of [-1, 0, 1]) { // three rays across the front, from above the next stair
      const ox = tr.x + fx * PULL.L / 2 * dir + rx * s * (PULL.W / 2 - 0.1), oz = tr.z + fz * PULL.L / 2 * dir + rz * s * (PULL.W / 2 - 0.1);
      const hit = ray(ox, Math.max(fy, tr.y) + PULL.climb, oz, ux, 0, uz, l + 0.25); if (hit != null) { if (H.debug) { const h = world.castRay(new RAPIER.Ray({ x: ox, y: Math.max(fy, tr.y) + PULL.climb, z: oz }, { x: ux, y: 0, z: uz }), l + 0.25, true, undefined, SEE, G.me ? G.me.col : undefined); const c = h && h.collider; H.block = c ? JSON.stringify({ at: [ox, oz], toi: h.timeOfImpact, t: c.translation(), shape: c.shapeType(), half: c.halfExtents && c.halfExtents(), g: c.collisionGroups(), body: c.parent() && c.parent().bodyType() }) : 'wall'; } else H.block = 'wall'; return false; }
    }
    const by = floorAt(nx - fx * PULL.L / 2, nz - fz * PULL.L / 2, tr.y), fy2 = floorAt(nx + fx * PULL.L / 2, nz + fz * PULL.L / 2, tr.y);
    if (fy2 == null) { H.block = 'no floor at the front'; return false; }
    const back = by == null ? fy2 : by;
    H.block = '';
    tr.x = nx; tr.z = nz; tr.y = (fy2 + back) / 2; tr.p = Math.atan2(fy2 - back, PULL.L);
    return true;
  }
  function openDoor() { const D = door(); if (D && D.body) { physics.remove(D.body); D.body = null; } if (D && !H.doorT) H.doorT = 0.001; }
  function dropPanel() { const P = panel(); if (P && P.body) { physics.remove(P.body); P.body = null; } }
  H.place = (x, y, z, h) => { if (!net.host) return; Object.assign(H.tr, { x, z, h, y: floorAt(x, z, y) ?? y, p: 0, v: 0 }); H.show = null; push(); }; // for the tests
  H.front = () => front();

  // ---------- everyone's side ----------
  H.onHost = m => {
    if (m.t === 'haul') {
      // (the host keeps its own bar: read back from its own message, rounded to a thousandth fifteen times a second, the 75 seconds became 67 to 100 by the host's frame rate)
      const was = H.ph; H.ph = m.ph; H.hitch = m.hitch || []; if (!net.host) H.solar = m.solar || 0;
      if (!net.host) { const [x, y, z, h, p, v] = m.tr; Object.assign(H.tr, { x, y, z, h, p, v }); }
      if (!H.show || Math.hypot(H.show.x - H.tr.x, H.show.z - H.tr.z) > 12) H.show = { ...H.tr };
      if (was !== 'haul' && H.ph === 'haul') H.panelT = Math.max(H.panelT, 0.001);
      if (H.ph === 'haul' || H.ph === 'lift') dropPanel();
      if (m.door) openDoor();
      return true;
    }
    if (m.t !== 'hfx') return false;
    const toy = G.role === 'toy';
    if (m.k === 'ready') { sfx('fit', 0.6); hunt.say(toy ? 'THE CHOPPER IS READY' : 'THEY BUILT SOMETHING', toy ? 'Everyone free: hitch up at the front of the trailer in the hideout.' : 'Find their hideout. Listen for the crash.', 5, toy ? 'good' : 'bad'); }
    if (m.k === 'hitch') { sfx('hitch', m.by === net.myId ? 0.6 : 0.2); if (toy) hud.feed(`<b>${hunt.name(m.by)}</b> hitched up`); }
    if (m.k === 'unhitch' && toy) hud.feed(`<b>${hunt.name(m.by)}</b> let go of the harness`);
    if (m.k === 'drop') { H.panelT = 0.001; sfx('crash', 1); G.shake = Math.max(G.shake || 0, toy ? 1.2 : 0.8); hunt.say('CRASH!', toy ? 'The wall is down. Pull! Out to the lawn, into the sun.' : 'Something just crashed in the basement.', 4, toy ? 'good' : 'bad'); }
    if (m.k === 'door') { openDoor(); sfx('crash', 0.7); hunt.say('THE FRONT DOOR!', toy ? 'It\'s open. Out onto the lawn!' : 'They knocked the front door open.', 3, toy ? 'good' : 'bad'); }
    if (m.k === 'lift') { H.liftT = 0.001; H.liftFrom = { ...(H.show || H.tr) }; document.body.classList.add('ax-cine'); hunt.say('LIFT-OFF', '', 3, 'good'); }
    return true;
  };

  // ---------- every frame of a round, for my own player ----------
  // a hitched toy's stick steers the team, and its body keeps to its place in the harness: returns the move to make instead
  H.harness = (dt, f, mx, mz) => {
    const k = H.hitch.indexOf(net.myId); if (k < 0 || G.role !== 'toy' || (H.ph !== 'hitch' && H.ph !== 'haul')) return null;
    if ((H.pullT -= dt) <= 0 || Math.abs(mx - (H.lastX || 0)) + Math.abs(mz - (H.lastZ || 0)) > 0.4) { H.pullT = 0.1; H.lastX = mx; H.lastZ = mz; net.send({ t: 'pull', x: +mx.toFixed(2), z: +mz.toFixed(2) }); }
    const s = H.slot(k), dx = s[0] - f.x, dz = s[2] - f.z, d = Math.hypot(dx, dz);
    if (d > 5 || Math.abs(s[1] - f.y) > 4) { G.me.teleport(s[0], s[1] + 0.6, s[2]); if (G.mv.teleported) G.mv.teleported(); return { mx: 0, mz: 0, speed: 0 }; }
    return { mx: d > 0.05 ? dx / d * Math.min(1, d / 0.5) : 0, mz: d > 0.05 ? dz / d * Math.min(1, d / 0.5) : 0, speed: Math.max(4, (H.show ? H.show.v : 0) + d * 6), jump: s[1] > f.y + 0.35 && d > 0.3 }; // hop up the stairs to keep up
  };
  H.update = (dt, f) => {
    if (net.host) hostTick(dt);
    H.prompt = null; H.text = '';
    const toy = G.role === 'toy', ok = toy && hunt.mine().s === 'free' && hunt.mode() === 'play' && !hunt.prompt;
    if (!ok || (H.ph !== 'hitch' && H.ph !== 'haul')) return;
    if (H.hitched(net.myId)) { H.prompt = 'grab'; H.text = 'Let go of the harness'; if (input.pressed('grab')) net.send({ t: 'hitch', on: 0 }); return; }
    const fr = front(); if (Math.hypot(f.x - fr[0], f.z - fr[2]) < PULL.hitchR && Math.abs(f.y - fr[1]) < 3 && parts.carrying(net.myId) < 0) { H.prompt = 'grab'; H.text = 'Hitch up to the trailer'; if (input.pressed('grab')) net.send({ t: 'hitch', on: 1, ...hunt.here() }); }
  };
  H.speedK = () => 1;

  // ---------- every frame, for everything on screen ----------
  const V = new THREE.Vector3();
  H.after = dt => {
    if (!H.g) return;
    const play = G.phase === 'play';
    // the trailer glides to the host's pose
    if (!H.show) H.show = { ...H.tr };
    const k = net.host ? 1 : Math.min(1, dt * 10), S = H.show;
    S.x += (H.tr.x - S.x) * k; S.y += (H.tr.y - S.y) * k; S.z += (H.tr.z - S.z) * k; S.h = wrap(S.h + wrap(H.tr.h - S.h) * k); S.p += (H.tr.p - S.p) * k; S.v = H.tr.v;
    pose(S);
    H.g.visible = play || true;
    // the ropes: tow bar to each puller
    const pos = H.ropes.geometry.attributes.position, [fx, fz] = fwdOf(S.h); let n = 0;
    const bx = S.x + fx * (PULL.L / 2 + 1.75), bz = S.z + fz * (PULL.L / 2 + 1.75), byy = S.y + 0.8;
    for (const id of H.hitch) {
      const b = id === net.myId ? (G.me ? G.me.feet() : null) : (G.players.get(id) || {}).g?.position; if (!b || n >= 7) continue;
      pos.setXYZ(n * 2, bx, byy, bz); pos.setXYZ(n * 2 + 1, b.x, b.y + 0.5, b.z); n++;
    }
    for (let i = n; i < 7; i++) { pos.setXYZ(i * 2, 0, -999, 0); pos.setXYZ(i * 2 + 1, 0, -999, 0); }
    pos.needsUpdate = true;
    // rolling: a creak now and then for anyone near
    if (S.v > 0.3 && (H.rollT -= dt) <= 0) { H.rollT = 0.45; const d = Math.hypot(S.x - cam.position.x, S.z - cam.position.z); if (d < 60) sfx('creak', clamp(1 - d / 60, 0.1, 0.7)); }
    // the panel falls over into the basement
    if (H.panelT > 0 && panel()) { H.panelT = Math.min(1, H.panelT + dt * 1.6); panel().g.rotation.z = -(Math.PI / 2) * H.panelT * H.panelT; if (H.panelT >= 1) H.panelT = -1; }
    if (H.doorT > 0 && door()) { H.doorT = Math.min(1, H.doorT + dt * 2); door().g.rotation.y = 1.6 * (1 - (1 - H.doorT) * (1 - H.doorT)); if (H.doorT >= 1) { H.doorT = -1; if (G.redrawMoon) G.redrawMoon(); } } // swings out onto the porch
    // the solar bar, for everyone once the haul is on
    const showBar = play && (H.ph === 'haul' || H.ph === 'lift'); H.bar.el.style.display = showBar ? '' : 'none'; if (showBar) H.bar.set(H.solar);
    // lift-off: the chopper rises off the trailer, rotor spinning, and every camera watches it go
    if (H.liftT > 0) {
      H.liftT += dt; const t = H.liftT, c = parts.chopper, F = H.liftFrom, rise = Math.max(0, t - 1.2);
      c.position.set(F.x, F.y + PULL.deck + rise * rise * 1.6, F.z); c.rotation.set(Math.sin(t * 3) * 0.04 * Math.min(1, rise), F.h + Math.PI + rise * 0.3, 0);
      const rotor = parts.built[0]; if (rotor) rotor.rotation.y += dt * Math.min(40, 6 + t * 14);
      if ((H.rotorT = (H.rotorT || 0) - dt) <= 0) { H.rotorT = 0.12; sfx('rotor', 0.5); }
      const a = F.h + 2.2 + t * 0.25; cam.position.set(F.x + Math.sin(a) * 18, F.y + 5 + rise * 2, F.z + Math.cos(a) * 18); cam.lookAt(V.set(c.position.x, c.position.y + 2, c.position.z));
      const AP = A() && G.players.get(A()); if (AP && AP.g && t > 1.8 && t < 1.9 && AP.g.position.distanceTo(c.position) < 40) AP.act = { a: 'Punch', t: 1.1 };
    }
  };
  H.reset = () => {
    H.ph = 'build'; H.tr = start(); H.show = null; H.hitch = []; H.solar = 0; H.pulls.clear(); H.liftT = 0; H.panelT = 0;
    document.body.classList.remove('ax-cine');
    const P = panel(); if (P) { P.g.rotation.z = 0; if (!P.body) P.body = physics.staticBox({ size: [1.5, PANEL.h, PANEL.z1 - PANEL.z0], pos: [-43.25, Y.BF + PANEL.h / 2, (PANEL.z0 + PANEL.z1) / 2] }); }
    const D = door(); if (D) { if (D.g.rotation.y && G.redrawMoon) G.redrawMoon(); D.g.rotation.y = 0; H.doorT = 0; if (!D.body) D.body = physics.staticBox({ size: [10, 21, 0.6], pos: [0, 10.5, -49.1] }); }
    const rotor = parts.built[0]; if (rotor) rotor.rotation.y = 0;
    if (H.bar) H.bar.el.style.display = 'none';
    pose(H.tr);
    if (net.host) push();
  };
  H.cine = () => H.liftT > 0;
  return H;
}

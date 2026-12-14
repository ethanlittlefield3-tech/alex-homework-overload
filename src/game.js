// ---------- ALEX: HOMEWORK OVERLOAD ----------
// One friend is ALEX, a giant who wants to eat his toys. Everyone else is a toy. Everyone plays in first person.
// Phase 1: the whole house to explore at both sizes, together online. (Hunting, parts, the build and the escape come next.)
import * as THREE from 'three';
import { CONFIG, TEST, QS } from './kit/config.js';
import { Interp } from './kit/net.js';
import { sfx, libSound } from './kit/audio.js';
import { lib, animator, fitHeight, libSky } from './kit/assets.js';
import { buildHouse, roomAt, ROOMS, SPOTS, Y } from './house.js';
import { createMover } from './move.js';
import { GROUPS } from './furniture.js';

// the two sizes. 1 unit = 10 cm
export const SIZE = {
  toy: { h: 0.9, r: 0.22, eye: 0.74, crouchEye: 0.42, step: 0.32, walk: 4.6, run: 7.6, sneak: 2.4, jump: 9.8, near: 0.03, accel: 18, air: 6 },
  alex: { h: 19, r: 2.4, eye: 17.6, crouchEye: 8.5, step: 2.1, walk: 11, run: 16, sneak: 5, jump: 0, near: 0.3, accel: 10, air: 3 },
};
const TOYS = ['character-robot', 'character-knight', 'character-male-a', 'character-female-a', 'character-alien', 'character-male-c', 'character-female-c'];

export const ACTIONS = {
  jump: { keys: ['Space'], pad: 'A', touch: 'JUMP' },          // toys: jump (hold to keep hopping), and hold next to something climbable to grab it and climb
  sprint: { keys: ['ShiftLeft', 'ShiftRight'], pad: 'LB', touch: 'RUN' },
  crouch: { keys: ['KeyC', 'ControlLeft'], pad: 'B', touch: 'LOW' }, // toys: sneak, or slide down while climbing. ALEX: crouch to look under things
  light: { keys: ['KeyF'], pad: 'Y', touch: 'LIGHT' },          // ALEX: flashlight on or off
  pause: { keys: ['Escape'], pad: 'MENU' },
};

export function createGame({ renderer, physics, net, input, quality, hud, settings }) {
  const G = { scene: new THREE.Scene(), cam: new THREE.PerspectiveCamera(75, 1, 0.03, 900), players: new Map(), t: 0, snapT: 0, sendT: 0, yaw: 0, pitch: 0, running: false, phase: 'pick', roles: { alex: null }, role: 'toy', crouch: false, light: true, bob: 0, climbing: false, };
  const { scene, cam } = G; const { world, RAPIER } = physics;
  scene.background = new THREE.Color(0x0b1020);

  // ----- night light: a dim moon through the windows, a blue fill, and a few warm lamps -----
  const hemi = new THREE.HemisphereLight(0x8a9cd8, 0x2a2018, 0.55); scene.add(hemi);
  const moon = new THREE.DirectionalLight(0xb8c8ff, 0.9); moon.position.set(-120, 160, 140); moon.castShadow = true;
  Object.assign(moon.shadow.camera, { left: -170, right: 170, top: 170, bottom: -170, near: 10, far: 520 }); moon.shadow.bias = -0.0008; moon.shadow.normalBias = 0.4; moon.target.position.set(20, 0, 30); scene.add(moon, moon.target);
  const lamps = [];
  G.onQuality = (level, L, shChanged) => {
    moon.shadow.mapSize.set(L.map * 2, L.map * 2); if (moon.shadow.map) { moon.shadow.map.dispose(); moon.shadow.map = null; }
    lamps.forEach((l, i) => { l.visible = level === 'low' ? i < 4 : true; });
    if (G.torch) { G.torch.castShadow = L.sh; if (G.torch.shadow.map) { G.torch.shadow.map.dispose(); G.torch.shadow.map = null; } }
    if (shChanged) scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
  };

  // ----- the house (built once, the same for everyone) -----
  G.build = () => {
    if (G.house) return;
    G.house = buildHouse({ scene, physics, renderer });
    for (const [x, y, z, c, inten, dist] of G.house.lamps) { const l = new THREE.PointLight(c, inten * 8, dist, 2); l.position.set(x, y, z); scene.add(l); lamps.push(l); }
    G.onQuality(quality.level, quality.L(), true);
    if (!TEST) libSky(renderer, scene, 'moonlit_golf', { background: true, intensity: 0.12 }).then(() => { scene.backgroundIntensity = 0.5; scene.backgroundBlurriness = 0; }).catch(e => console.warn('[game] sky', e));
  };

  // ----- a toy's own faint glow, so the dark corners and tunnels are never pitch black (only on your own screen) -----
  G.glow = new THREE.PointLight(0xffe6c0, 1.2, 7, 2); scene.add(G.glow);

  // ----- ALEX's flashlight: everyone sees its beam -----
  G.torch = new THREE.SpotLight(0xfff1d6, 2600, 220, 0.42, 0.45, 2); G.torch.shadow.mapSize.set(512, 512); G.torch.shadow.camera.near = 1; G.torch.shadow.bias = -0.0006;
  G.torchTarget = new THREE.Object3D(); scene.add(G.torch, G.torchTarget); G.torch.target = G.torchTarget; G.torch.visible = false;

  // ----- players -----
  function tag(name, color, big) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d');
    x.font = '700 36px Oxanium, sans-serif'; x.textAlign = 'center'; x.lineWidth = 6; x.strokeStyle = '#0E1512'; x.strokeText(name, 128, 44); x.fillStyle = '#' + color.toString(16).padStart(6, '0'); x.fillText(name, 128, 44);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true })); s.renderOrder = 5;
    if (big) { s.scale.set(16, 4, 1); s.position.y = SIZE.alex.h + 3; } else { s.scale.set(1.2, 0.3, 1); s.position.y = SIZE.toy.h + 0.35; }
    return s;
  }
  // a player's look: a toy (a Kenney mini character) or ALEX (the Boss). The stand-in capsule shows until the model loads
  function dress(P) {
    const p = net.players.get(P.id) || { name: 'Player', color: 0xffffff }, role = P.role, S = SIZE[role];
    if (P.look) P.g.remove(P.look); P.anim = null;
    const look = new THREE.Group(); P.look = look; P.g.add(look);
    const cap = new THREE.Mesh(new THREE.CapsuleGeometry(S.r, S.h - S.r * 2, 4, 10), new THREE.MeshStandardMaterial({ color: role === 'alex' ? 0x9b3b2b : p.color, roughness: 0.6 })); cap.position.y = S.h / 2; cap.castShadow = true; look.add(cap);
    if (P.id !== net.myId) look.add(tag(p.name, p.color, role === 'alex'));
    if (TEST) return;
    const seat = Math.max(0, [...net.players.keys()].indexOf(P.id)), want = role;
    const load = role === 'alex' ? lib('mixamo/boss.glb') : lib(`kenney-mini-characters/${TOYS[seat % TOYS.length]}.glb`);
    load.then(obj => {
      if (P.role !== want || P.look !== look || !G.players.has(P.id)) return;
      fitHeight(obj, role === 'alex' ? S.h + 0.6 : S.h); if (role === 'toy') obj.rotation.y = Math.PI; // Kenney faces +Z, our forward is -Z
      else obj.rotation.y = Math.PI; // Mixamo faces +Z too
      look.add(obj); cap.visible = false; P.anim = animator(obj); P.anim.play(role === 'alex' ? 'Idle' : 'idle');
      // tint the toy's colormap a touch toward the player's color, so friends tell each other apart
      if (role === 'toy') obj.traverse(m => { if (m.isMesh) { m.material = m.material.clone(); m.material.color.lerp(new THREE.Color(p.color), 0.35); } });
    }, e => console.warn('[game] model', e));
  }
  function addPlayer(p) {
    const g = new THREE.Group(); scene.add(g);
    const P = { id: p.id, g, interp: new Interp(110), role: G.roles.alex === p.id ? 'alex' : 'toy', prev: new THREE.Vector3(), spd: 0, crouch: false, light: true };
    G.players.set(p.id, P); dress(P);
    if (p.id === net.myId) g.visible = false; // first person: you don't see yourself
    return P;
  }
  function dropPlayer(id) { const P = G.players.get(id); if (!P) return; scene.remove(P.g); G.players.delete(id); }
  const syncRoster = () => { for (const p of net.players.values()) if (!G.players.has(p.id)) addPlayer(p); for (const id of [...G.players.keys()]) if (!net.players.has(id)) dropPlayer(id); };

  // ----- my own body: a capsule on Rapier's character controller, sized for my role -----
  function spawn(role) {
    if (G.me) G.me.free();
    const S = SIZE[role]; G.role = role;
    const seat = Math.max(0, [...net.players.keys()].indexOf(net.myId));
    let pos, yaw;
    if (role === 'alex') { pos = [SPOTS.desk.x, Y.UF + 0.2, SPOTS.desk.z + 16]; yaw = 0; }
    else { pos = [SPOTS.chest.x - 4 + (seat % 4) * 2.6, Y.UF + 0.8, SPOTS.chest.z - 1.5 + Math.floor(seat / 4) * 3]; yaw = Math.PI * 0.75; }
    G.me = physics.character({ pos, radius: S.r, height: S.h, step: S.step, slope: role === 'alex' ? 50 : 55, groups: GROUPS[role] });
    G.me.ctl.enableSnapToGround(role === 'alex' ? 2.2 : 0.3);
    G.mv = createMover({ body: G.me, S, gravity: physics.gravity, nets: role === 'toy' ? () => (G.house ? G.house.nets : []) : null });
    const tp = G.me.teleport; G.me.teleport = (x, y, z) => { tp(x, y, z); G.mv.teleported(); };
    G.yaw = yaw; G.pitch = 0; G.climbing = false;
    cam.near = S.near; cam.updateProjectionMatrix();
    const mine = G.players.get(net.myId); if (mine && mine.role !== role) { mine.role = role; dress(mine); }
    G.onHints && G.onHints();
    hud.feed(role === 'alex' ? 'You are <b>ALEX</b>. Find your toys.' : 'You are a <b>toy</b>. Climb out of the chest.');
  }
  // anyone's role changed: redress them, and respawn me if mine did
  function applyRoles(roles) {
    G.roles = roles;
    for (const P of G.players.values()) { const r = roles.alex === P.id ? 'alex' : 'toy'; if (P.role !== r) { P.role = r; dress(P); P.interp = new Interp(110); } }
    const mine = roles.alex === net.myId ? 'alex' : 'toy';
    if (G.phase === 'play' && mine !== G.role) spawn(mine);
    paintPick();
  }

  // ----- the role pick: before the round, everyone sees who is ALEX; the host begins -----
  let pick = null;
  function showPick() {
    if (pick) return; pick = document.createElement('div'); pick.className = 'nk-overlay'; pick.id = 'ax-pick';
    pick.innerHTML = `<div class="nk-panel"><p class="nk-lbl">Who's the giant?</p><h1>ALEX: HOMEWORK OVERLOAD</h1>
      <p class="nk-hint">One friend plays ALEX. Everyone else is one of his toys.</p><ul id="ax-list"></ul>
      <div class="nk-row"><button id="ax-alex">Be ALEX</button><button id="ax-begin" class="nk-main" data-default>Begin</button></div><p class="nk-hint" id="ax-wait"></p>
      <p class="ax-credits">Models by Kenney, Zsky (CC BY 4.0) and Mixamo. Skies and textures by Poly Haven.</p></div>`;
    document.body.appendChild(pick);
    pick.querySelector('#ax-alex').onclick = () => net.send({ t: G.roles.alex === net.myId ? 'unclaim' : 'claim' });
    pick.querySelector('#ax-begin').onclick = () => net.host && G.begin();
    input.menu(pick); paintPick();
  }
  function paintPick() {
    if (!pick) return; const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'), hex = c => '#' + c.toString(16).padStart(6, '0');
    pick.querySelector('#ax-list').innerHTML = [...net.players.values()].map(p => `<li><i style="background:${hex(p.color)}"></i>${esc(p.name)}<b>${G.roles.alex === p.id ? 'ALEX' : 'Toy'}</b></li>`).join('');
    const mine = G.roles.alex === net.myId, taken = G.roles.alex && !mine, b = pick.querySelector('#ax-alex');
    b.textContent = mine ? 'Be a toy instead' : taken ? 'ALEX is taken' : 'Be ALEX'; b.disabled = !!taken;
    pick.querySelector('#ax-begin').classList.toggle('hide', !net.host);
    pick.querySelector('#ax-wait').textContent = net.host ? (G.roles.alex ? '' : 'Nobody is ALEX yet: you can still begin and explore the house.') : 'Waiting for the host to begin.';
  }
  const hidePick = () => { if (!pick) return; pick.remove(); pick = null; input.menu(null); };
  G.claimAlex = () => net.send({ t: 'claim' }); // for the tests
  G.sizes = SIZE; G.rooms = ROOMS; G.roomAt = roomAt; G.groups = GROUPS;
  // one storey seen from straight above, as a PNG data URL (tests/plan.mjs): east is right, north is down
  G.planView = (y0, y1, [x0, x1, z0, z1] = [-72, 124, -52, 52], k = 8) => {
    const c = new THREE.OrthographicCamera(-(x1 - x0) / 2, (x1 - x0) / 2, (z1 - z0) / 2, -(z1 - z0) / 2, 0.05, y1 - y0);
    c.position.set((x0 + x1) / 2, y1, (z0 + z1) / 2); c.up.set(0, 0, -1); c.lookAt((x0 + x1) / 2, y0, (z0 + z1) / 2);
    const amb = new THREE.AmbientLight(0xffffff, 2.2), bg = scene.background, size = renderer.getSize(new THREE.Vector2()), pr = renderer.getPixelRatio(), sh = renderer.shadowMap.enabled;
    scene.add(amb); scene.background = new THREE.Color(0x101014); renderer.shadowMap.enabled = false; renderer.setPixelRatio(1); renderer.setSize((x1 - x0) * k, (z1 - z0) * k, false);
    renderer.render(scene, c); const url = renderer.domElement.toDataURL('image/png');
    scene.remove(amb); scene.background = bg; renderer.shadowMap.enabled = sh; renderer.setPixelRatio(pr); renderer.setSize(size.x, size.y, false); return url;
  }; // for the tests and tests/probe.mjs
  G.begin = () => { if (!net.host) return; G.phase = 'play'; net.broadcast({ t: 'begin', roles: G.roles }); };
  function onBegin(roles) {
    G.roles = roles; hidePick(); if (G.phase === 'play' && G.me) return; G.phase = 'play';
    applyRoles(roles); spawn(roles.alex === net.myId ? 'alex' : 'toy');
    input.wantLock = true; input.showTouch(true); hud.show(true); // the pointer locks on the next click (browsers only allow it on a gesture)
  }

  // ----- network -----
  net.on('msg', (from, m) => {
    if (!G.running) return;
    if (m.t === 'me') { const P = G.players.get(from); if (P && from !== net.myId) { P.interp.push(m); P.last = m; } }
    if (!net.host) return;
    if (m.t === 'claim' && !G.roles.alex) net.broadcast({ t: 'roles', roles: { ...G.roles, alex: from } });
    if (m.t === 'unclaim' && G.roles.alex === from) net.broadcast({ t: 'roles', roles: { ...G.roles, alex: null } });
  });
  net.on('hostmsg', m => {
    if (!G.running) return;
    if (m.t === 'feed') { hud.feed(m.html); return; }
    if (m.t === 'roles') { applyRoles(m.roles); return; }
    if (m.t === 'begin') { onBegin(m.roles); return; }
    if (m.t !== 'snap' || net.host) return;
    const now = performance.now();
    for (const [id, x, y, z, yaw, pitch, c, l] of m.p) { if (id === net.myId) continue; const P = G.players.get(id); if (P) { P.interp.push({ x, y, z, yaw, pitch }, now); P.crouch = !!c; P.light = !!l; } }
  });
  net.on('roster', () => { if (!G.running) return; syncRoster(); paintPick(); });
  net.on('join', id => {
    if (!G.running || !net.host) return;
    if (net.started) net.sendTo(id, { t: 'start', seed: G.seed });
    net.sendTo(id, { t: 'roles', roles: G.roles }); if (G.phase === 'play') net.sendTo(id, { t: 'begin', roles: G.roles });
    net.broadcast({ t: 'feed', html: `<b>${esc(name(id))}</b> joined` });
  });
  net.on('leave', id => {
    if (!G.running || !net.host) return;
    net.broadcast({ t: 'feed', html: `${esc(G.names[id] || 'A player')} left` });
    if (G.roles.alex === id) net.broadcast({ t: 'roles', roles: { ...G.roles, alex: null } });
  });
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  G.names = {}; const name = id => (G.names[id] = (net.players.get(id) || {}).name || G.names[id] || 'Player');

  // ----- start: build the house, then pick roles -----
  G.start = ({ seed }) => {
    G.seed = seed; for (const p of net.players.values()) name(p.id);
    G.build(); syncRoster(); G.running = true; document.body.classList.add('nk-ingame');
    if (!TEST) { libSound('step', 'kenney-impact/footstep_carpet_000.ogg').catch(() => { }); libSound('stomp', 'kenney-impact/impactWood_heavy_000.ogg').catch(() => { }); libSound('creak', 'kenney-rpg/creak1.ogg').catch(() => { }); }
    if (G.phase === 'play') return;
    // a spectator view of the house while everyone picks
    cam.position.set(-40, 60, -120); cam.lookAt(0, 10, 0);
    showPick();
    if (QS.has('autobegin') && net.host) setTimeout(() => G.begin(), 300);
  };

  // ----- helpers -----
  const lerpP = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, yaw: a.yaw + (((b.yaw - a.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * k, pitch: a.pitch + (b.pitch - a.pitch) * k });
  const r3 = v => Math.round(v * 1000) / 1000;
  let roomEl = document.getElementById('ax-room');
  if (!roomEl) { roomEl = document.createElement('div'); roomEl.id = 'ax-room'; document.body.appendChild(roomEl); }
  let lastRoom = '';

  // ----- every frame -----
  G.frame = dt => {
    if (!G.running) return;
    G.t += dt;
    if (G.phase !== 'play' || !G.me) {
      const a = G.t * 0.05; cam.position.set(Math.sin(a) * 190, 90, Math.cos(a) * 190 + 20); cam.lookAt(0, 10, 10);
      drawOthers(dt); renderer.render(scene, cam); G.lastDraws = renderer.info.render.calls; return;
    }
    const S = SIZE[G.role], toy = G.role === 'toy';
    // look
    G.yaw -= input.look.x; G.pitch = Math.max(-1.45, Math.min(1.45, G.pitch - input.look.y));
    G.crouch = input.down('crouch') && !G.climbing;
    if (!toy && input.pressed('light')) { G.light = !G.light; sfx('click', 0.4); }
    // move my own body, at once (src/move.js: easing, hopping, and climbing for toys)
    const fx = -Math.sin(G.yaw), fz = -Math.cos(G.yaw);
    const speed = G.crouch ? S.sneak : input.down('sprint') ? S.run : S.walk;
    if (input.pressed('jump')) G.jumpQ = true;
    const inp = { mx: fx * input.move.y - fz * input.move.x, mz: fz * input.move.y + fx * input.move.x, speed, jump: input.down('jump'), pressed: false, crouch: input.down('crouch') };
    const alpha = physics.step(dt, step => { inp.pressed = !!G.jumpQ; G.jumpQ = false; G.mv.step(step, inp); });
    G.mv.after(); G.climbing = !!G.mv.grab;
    const f = G.mv.at(alpha);
    if (f.y < -60) { spawn(G.role); return; } // fell out of the house
    // landing: ALEX shakes the floor
    if (G.mv.landed < -12 && !toy) { sfx('stomp', 0.7); input.rumble(0.8, 0.5, 200); G.shake = 0.6; }
    G.mv.landed = 0;
    // footsteps
    const sp = Math.hypot(G.mv.vx, G.mv.vz); if (G.me.grounded && sp > 0.5) { G.bob += dt * sp * (toy ? 2.2 : 0.55); if (G.bob > Math.PI * 2) { G.bob -= Math.PI * 2; sfx(toy ? 'step' : 'stomp', toy ? 0.12 : 0.35, toy ? 1.6 : 0.8); if (!toy) { input.rumble(0.3, 0.2, 80); G.shake = Math.max(G.shake || 0, 0.15); } } }
    // camera: my eyes
    const eye = G.crouch ? S.crouchEye : S.eye, bobY = G.me.grounded ? Math.sin(G.bob * 2) * (toy ? 0.02 : 0.25) * Math.min(1, sp / S.walk) : 0;
    cam.position.set(f.x, f.y + eye + bobY, f.z);
    cam.rotation.set(G.pitch, G.yaw, 0, 'YXZ');
    G.glow.visible = toy; if (toy) G.glow.position.set(f.x, f.y + 1.4, f.z);
    if (G.shake > 0 && G.shakeOn) { const k = toy ? 0.04 : 0.4; cam.position.x += (Math.random() - 0.5) * G.shake * k; cam.position.y += (Math.random() - 0.5) * G.shake * k; } G.shake = Math.max(0, (G.shake || 0) - dt * 2);
    // HUD: where am I, and the prompt for what I can do
    const r = roomAt(f.x, f.y + 0.5, f.z), label = r ? `${r[0]} · ${r[1]}` : '';
    if (label !== lastRoom) { lastRoom = label; roomEl.innerHTML = `<b>${G.role === 'alex' ? 'ALEX' : 'TOY'}</b> ${esc(label)}`; }
    hud.prompt(!toy ? null : G.climbing ? 'crouch' : G.mv.onNet ? 'jump' : null, G.climbing ? 'Slide down' : 'Hold to climb');
    const marks = []; if (toy) for (const P of G.players.values()) if (P.id !== net.myId && P.role === 'toy') { const p = net.players.get(P.id); marks.push({ yaw: Math.atan2(-(P.g.position.x - f.x), -(P.g.position.z - f.z)), color: p ? p.color : 0xffffff }); }
    hud.compass(G.yaw, marks);
    const mine = G.players.get(net.myId); if (mine) { mine.g.position.set(f.x, f.y, f.z); mine.g.rotation.y = G.yaw; }
    // tell the host where I am
    const me = { t: 'me', x: r3(f.x), y: r3(f.y), z: r3(f.z), yaw: r3(G.yaw), pitch: r3(G.pitch), c: G.crouch ? 1 : 0, l: G.light ? 1 : 0 };
    if ((G.sendT += dt) > 1 / CONFIG.tickRate) { G.sendT = 0; if (!net.host) net.send(me, true); }
    if (net.host && net.online && (G.snapT += dt) > 1 / CONFIG.tickRate) {
      G.snapT = 0; const p = [[net.myId, me.x, me.y, me.z, me.yaw, me.pitch, me.c, me.l]];
      for (const P of G.players.values()) if (P.last && P.id !== net.myId) p.push([P.id, P.last.x, P.last.y, P.last.z, P.last.yaw, P.last.pitch, P.last.c, P.last.l]);
      net.broadcast({ t: 'snap', p }, { fast: true, self: false });
    }
    if (net.host) for (const P of G.players.values()) if (P.last && P.id !== net.myId) { P.crouch = !!P.last.c; P.light = !!P.last.l; }
    drawOthers(dt);
    // ALEX's flashlight: from his eyes where he looks (mine if I'm ALEX, else from his body)
    const alexP = G.roles.alex && G.players.get(G.roles.alex);
    if (G.role === 'alex') { G.torch.visible = G.light; G.torch.position.copy(cam.position).add(new THREE.Vector3(1.2, -1.5, 0).applyEuler(cam.rotation)); G.torchTarget.position.copy(cam.position).add(new THREE.Vector3(0, 0, -20).applyEuler(cam.rotation)); }
    else if (alexP && alexP.s) { const s = alexP.s, e = new THREE.Euler(s.pitch, s.yaw, 0, 'YXZ'), head = new THREE.Vector3(s.x, s.y + (alexP.crouch ? SIZE.alex.crouchEye : SIZE.alex.eye), s.z); G.torch.visible = alexP.light; G.torch.position.copy(head).add(new THREE.Vector3(1.2, -1.5, -1).applyEuler(e)); G.torchTarget.position.copy(head).add(new THREE.Vector3(0, 0, -20).applyEuler(e)); }
    else G.torch.visible = false;
    renderer.render(scene, cam); G.lastDraws = renderer.info.render.calls;
  };

  // the others, where they were 110 ms ago, with an animation picked from how they move
  function drawOthers(dt) {
    for (const P of G.players.values()) {
      if (P.id === net.myId) continue; const s = P.interp.sample(lerpP); if (!s) continue; P.s = s;
      P.g.position.set(s.x, s.y, s.z); P.g.rotation.y = s.yaw;
      if (!P.anim) continue;
      const v = P.g.position.distanceTo(P.prev) / Math.max(dt, 1e-3), vy = (P.g.position.y - P.prev.y) / Math.max(dt, 1e-3); P.prev.copy(P.g.position);
      P.spd += (v - P.spd) * Math.min(1, dt * 10);
      if (P.role === 'alex') { const moving = P.spd > 1.5; P.anim.play(P.crouch ? (moving ? 'Walk' : 'CrouchIdle') : moving ? 'Walk' : 'Idle'); P.anim.mixer.timeScale = moving ? Math.min(1.5, P.spd / 17) : 1; }
      else { P.anim.play(Math.abs(vy) > 2.5 ? 'jump' : P.spd > 6 ? 'sprint' : P.spd > 0.5 ? 'walk' : 'idle'); P.anim.mixer.timeScale = 1; }
      P.anim.update(dt);
    }
  }

  G.hints = () => G.role === 'alex'
    ? `${input.device === 'touch' ? 'Left thumb moves · right thumb looks' : input.device === 'pad' ? '<kbd class="gp gs">LS</kbd> move · <kbd class="gp gs">RS</kbd> look' : '<kbd>WASD</kbd> move · <kbd>Mouse</kbd> look'} · ${input.glyph('crouch')} crouch · ${input.glyph('light')} flashlight · ${input.glyph('sprint')} run`
    : `${input.device === 'touch' ? 'Left thumb moves · right thumb looks' : input.device === 'pad' ? '<kbd class="gp gs">LS</kbd> move · <kbd class="gp gs">RS</kbd> look' : '<kbd>WASD</kbd> move · <kbd>Mouse</kbd> look'} · ${input.glyph('jump')} jump, hold to climb · ${input.glyph('crouch')} sneak · ${input.glyph('sprint')} run`;
  G.stop = () => { G.running = false; hidePick(); document.body.classList.remove('nk-ingame'); input.wantLock = false; input.showTouch(false); input.unlockPointer(); };
  G.onSettings = S => { G.fov = S.fov; cam.fov = S.fov; cam.updateProjectionMatrix(); G.shakeOn = S.shake; };
  G.resize = (w, h) => { cam.aspect = w / h; cam.updateProjectionMatrix(); };
  return G;
}

// ---------- ALEX: HOMEWORK OVERLOAD ----------
// One friend is ALEX, a giant who wants to eat his toys. Everyone else is a toy. Everyone plays in first person.
// Phase 1: the whole house to explore at both sizes, together online. (Hunting, parts, the build and the escape come next.)
import * as THREE from 'three';
import { CONFIG, TEST, QS } from './kit/config.js';
import { Interp } from './kit/net.js';
import { sfx, libSound } from './kit/audio.js';
import { lib, animator, fitHeight, libSky } from './kit/assets.js';
import { buildHouse, roomAt, ROOMS, SPOTS, Y } from './house.js';
import { slicer } from './kit/quality.js';
import { createMover } from './move.js';
import { GROUPS } from './furniture.js';
import { createHunt } from './hunt.js';
import { createTricks } from './tricks.js';
import { createParts } from './parts.js';
import { createHaul } from './haul.js';

// the two sizes. 1 unit = 10 cm
// ALEX's difficulty, picked by the host on the role screen: how fast he moves (walk, run, sprint) and how far he hears
export const LEVELS = { easy: { name: 'Easy', speed: 0.85, hear: 0.7 }, normal: { name: 'Normal', speed: 1, hear: 1 }, hard: { name: 'Hard', speed: 1.15, hear: 1.4 } };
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
  grab: { keys: ['KeyE'], mouse: 0, pad: 'RT', touch: 'GRAB' },  // ALEX: grab the toy he is looking at, or put it in the jar. Toys: hold to twist the jar's lid
  freeze: { keys: ['KeyQ'], pad: 'X', touch: 'FREEZE' },         // toys: hold to stand stiff like a decoy toy
  stomp: { keys: ['KeyQ'], pad: 'X', touch: 'STOMP' },           // ALEX: knock nearby toys over
  yell: { keys: ['KeyR'], pad: 'RB', touch: 'YELL' },            // ALEX: shake every toy's screen and reveal the ones running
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
  // Nothing in the house moves, so the moon's shadows are drawn once (and again when the quality changes), not every frame.
  moon.shadow.autoUpdate = false; let moonDirty = true; G.redrawMoon = () => { moonDirty = true; }; // the moon's shadows are drawn once; redraw them when something big moves (the front door)
  // The number of lights never changes while playing: a changed count makes the graphics card rebuild every shader, which
  // freezes the game for a moment. So a light that is off stays in the scene at brightness 0, and the house's lamps share
  // four lights that sit at the four lamps nearest the camera, fading as it moves from room to room.
  const lamps = []; for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xffffff, 0, 50, 2); scene.add(l); lamps.push({ l, at: -1, k: 0 }); }
  const near = [];
  function lampTick(dt) {
    const L = G.house ? G.house.lamps : []; if (!L.length) return; near.length = 0;
    for (let i = 0; i < L.length; i++) near.push([(L[i][0] - cam.position.x) ** 2 + ((L[i][1] - cam.position.y) * 3) ** 2 + (L[i][2] - cam.position.z) ** 2, i]);
    near.sort((a, b) => a[0] - b[0]); near.length = Math.min(near.length, lamps.length);
    const wanted = i => near.some(n => n[1] === i);
    for (const s of lamps) s.k = Math.max(0, Math.min(1, s.k + (wanted(s.at) ? dt : -dt) * 2.5));
    for (const [, i] of near) if (!lamps.some(s => s.at === i)) { const s = lamps.find(s => s.k === 0 && !wanted(s.at)); if (s) { s.at = i; s.l.position.set(L[i][0], L[i][1], L[i][2]); s.l.color.set(L[i][3]); s.l.distance = L[i][5]; } }
    const wall = Math.min(0.5, (performance.now() - (G.lampAt || performance.now())) / 1000); G.lampAt = performance.now(); // the fuse runs on the wall clock, so the fade does too
    G.lampK += ((tricks.dark() ? 0 : 1) - G.lampK) * Math.min(1, wall * 4); hemi.intensity = 0.2 + 0.35 * G.lampK; // the fuse box: lamps out, and the rooms a shade darker
    for (const s of lamps) s.l.intensity = s.at < 0 ? 0 : L[s.at][4] * 8 * s.k * G.lampK;
  }
  G.onQuality = (level, L, shChanged) => {
    moon.shadow.mapSize.set(L.map * 2, L.map * 2); if (moon.shadow.map) { moon.shadow.map.dispose(); moon.shadow.map = null; } moonDirty = true;
    if (G.torch) { G.torch.castShadow = L.sh; G.torch.shadow.needsUpdate = true; }
    if (shChanged) scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
  };
  // draw one frame. When the moon's shadows are due, they are drawn first without the players in them
  const hidden = [];
  // floors out of sight: from the basement nothing upstairs can be seen, and from upstairs nothing in the basement, so those
  // floors' merged pieces are not drawn (nor drawn into the flashlight's shadow). The climbing shaft runs through every floor,
  // so near it everything stays. The moon's shadows are drawn with the whole house.
  let cullAs = null;
  function cullFloors(all) {
    const p = cam.position, inShaft = p.x < -58 && p.z > 38;
    const hide = all || inShaft ? '' : p.y < Y.GS[0] ? 'UA' : p.y > Y.UF ? 'B' : '';
    if (hide === cullAs) return; cullAs = hide;
    for (const grp of [G.house && G.house.shell, G.house && G.house.furniture]) if (grp) for (const m of grp.children) { const c = m.userData.cell; if (c) m.visible = !hide.includes(c[0]); }
  }
  G.cullFloors = cullFloors;
  function draw(all) {
    if (moonDirty) { cullFloors(true);
      moonDirty = false; moon.shadow.needsUpdate = true; hidden.length = 0;
      for (const P of G.players.values()) if (P.g.visible) { P.g.visible = false; hidden.push(P.g); }
      renderer.render(scene, cam); for (const g of hidden) g.visible = true;
    }
    cullFloors(!!all); renderer.render(scene, cam); G.lastDraws = renderer.info.render.calls;
  }

  // ----- the hunt: catching, the jar, freezing, noise (src/hunt.js) -----
  const hunt = createHunt({ G, scene, cam, physics, net, input, hud, renderer, SIZE, TOYS, TEST, toPick });
  G.hunt = hunt;
  // ----- distractions and stalls: cups, alarms, the phone, the fuse box, pepper, mousetraps (src/tricks.js) -----
  const tricks = createTricks({ G, scene, cam, physics, net, input, hud, hunt }); G.tricks = tricks; G.lampK = 1;
  // ----- the chopper's parts, the side tasks, the build in the hideout and the round clock (src/parts.js) -----
  const parts = createParts({ G, scene, cam, physics, net, input, hud, hunt }); G.parts = parts; hunt.rowStats = parts.rowStats;
  // ----- the drop and the haul: hitch up, the wall crashes down, pull the trailer out to the lawn, lift-off (src/haul.js) -----
  const haul = createHaul({ G, scene, cam, physics, net, input, hud, hunt, parts }); G.haul = haul;
  hunt.alsoReset = () => { tricks.reset(); parts.reset(); haul.reset(); };

  // ----- the house (built once, the same for everyone) -----
  G.build = () => {
    if (G.house) return;
    const tick = slicer(8), prog = p => { G.progress = Math.max(G.progress, p); paintLoad(); };
    G.loaded = false; G.progress = 0; G.loadLog = []; const log = n => G.loadLog.push([n, Math.round(performance.now())]); log('start');
    G.house = buildHouse({ scene, physics, tick, onProgress: p => prog(p * 0.8) });
    hunt.build(); tricks.build(); parts.build(); haul.build(); G.onQuality(quality.level, quality.L(), true); log('shell');
    if (TEST) { G.loaded = true; G.house.ready = Promise.resolve(); return; }
    // Everything the round will show is fetched, built and handed to the graphics card BEFORE the first frame is drawn:
    // the sky (it lights every surface), the furniture, the textures and both kinds of player. Nothing is left to hitch later.
    G.house.ready = (async () => {
      const sky = libSky(renderer, scene, 'moonlit_golf', { background: true, intensity: 0.12 }).then(() => { scene.backgroundIntensity = 0.5; scene.backgroundBlurriness = 0; }).catch(e => console.warn('[game] sky', e));
      const looks = Promise.all(['mixamo/boss.glb', ...TOYS.map(t => `kenney-mini-characters/${t}.glb`)].map(f => lib(f).catch(() => null)));
      const furn = await G.house.furnished; log('furniture'); await sky; log('sky'); prog(0.84);
      if (furn) { scene.add(furn); cullAs = null; }
      // textures: wait for the pictures, then send them to the card one at a time
      const texs = new Set(); scene.traverse(o => { const m = o.material; if (m && !Array.isArray(m)) for (const k of ['map', 'normalMap', 'roughnessMap']) if (m[k]) texs.add(m[k]); });
      const t0 = performance.now(), got = t => t.image && (t.image.complete !== false) && (t.image.width || t.image.data);
      while ([...texs].some(t => !got(t)) && performance.now() - t0 < 15000) await new Promise(r => setTimeout(r, 50));
      for (const t of texs) { if (got(t)) renderer.initTexture(t); await tick(); }
      log('textures'); prog(0.9);
      G.warm = new THREE.Group(); for (const o of await looks) if (o) G.warm.add(o); // kept (never drawn) so their shaders stay ready
      await renderer.compileAsync(scene, cam); log('shaders'); prog(0.96);
      await renderer.compileAsync(G.warm, cam, scene); log('players');
      // one drawing behind the bar: it sends every shape to the card and draws the moon's shadows, so the first frame the
      // player sees is an ordinary one
      const frame = () => new Promise(r => { const t = setTimeout(r, 100); requestAnimationFrame(() => { clearTimeout(t); r(); }); });
      cam.position.set(26, 105, 150); cam.lookAt(20, 12, 0); cam.updateMatrixWorld(); scene.traverse(o => { if (o.isMesh) o.frustumCulled = false; });
      draw(true); scene.traverse(o => { if (o.isMesh) o.frustumCulled = true; }); log('drawn'); await frame(); G.loaded = true; prog(1);
    })().catch(e => { console.warn('[game] load', e); G.loaded = true; paintLoad(); });
  };
  // the loading bar: shown until the house is ready to draw
  let loadEl = null;
  function paintLoad() {
    if (!loadEl) { loadEl = document.createElement('div'); loadEl.id = 'ax-load'; loadEl.innerHTML = '<p>Building the house</p><div><i></i></div>'; document.body.appendChild(loadEl); }
    loadEl.classList.toggle('hide', !!G.loaded || !G.running); document.body.classList.toggle('ax-loading', !G.loaded && G.running); loadEl.querySelector('i').style.transform = `scaleX(${G.progress})`; paintPick();
  }

  // ----- a toy's own faint glow, so the dark corners and tunnels are never pitch black (only on your own screen) -----
  G.glow = new THREE.PointLight(0xffe6c0, 0, 7, 2); scene.add(G.glow);

  // ----- ALEX's flashlight: everyone sees its beam -----
  G.torch = new THREE.SpotLight(0xfff1d6, 0, 170, 0.42, 0.45, 2); G.torch.shadow.mapSize.set(512, 512); G.torch.shadow.camera.near = 1; G.torch.shadow.bias = -0.0006;
  G.torchTarget = new THREE.Object3D(); scene.add(G.torch, G.torchTarget); G.torch.target = G.torchTarget; G.torchOn = false; G.torchNear = 1; G.torch.shadow.autoUpdate = false; G.torch.shadow.needsUpdate = true;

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
    P.tag = null; if (P.id !== net.myId) look.add(P.tag = tag(p.name, p.color, role === 'alex'));
    if (TEST) return;
    const seat = Math.max(0, [...net.players.keys()].indexOf(P.id)), want = role;
    const load = role === 'alex' ? lib('mixamo/boss.glb') : lib(`kenney-mini-characters/${TOYS[seat % TOYS.length]}.glb`);
    load.then(async obj => {
      const stale = () => P.role !== want || P.look !== look || !G.players.has(P.id); if (stale()) return;
      fitHeight(obj, role === 'alex' ? S.h + 0.6 : S.h); obj.rotation.y = Math.PI; // Kenney and Mixamo face +Z, our forward is -Z
      // tint the toy's colormap a touch toward the player's color, so friends tell each other apart
      if (role === 'toy') obj.traverse(m => { if (m.isMesh) { m.material = m.material.clone(); m.material.color.lerp(new THREE.Color(p.color), 0.35); } });
      await renderer.compileAsync(obj, cam, scene); if (stale()) return; // shaders first, so walking in never hitches anyone's screen
      const body = new THREE.Group(); body.add(obj); look.add(body); P.body = body; // posture (leaning, squash on landing, crouch) goes on this, the model's own pose stays the clip's
      cap.visible = false; P.anim = animator(obj); P.anim.play(role === 'alex' ? 'Idle' : 'idle');
    }).catch(e => console.warn('[game] model', e));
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
    G.yaw = yaw; G.pitch = 0; G.climbing = false; G.eyeH = S.eye; G.footY = pos[1]; G.dip = 0; G.kick = 0;
    cam.near = S.near; cam.updateProjectionMatrix(); G.lowT = 0;
    // each side sees its own buttons and prompts
    document.body.dataset.role = role; ACTIONS.grab.touch = role === 'alex' ? 'GRAB' : 'USE'; const gb = document.querySelector('#nk-touch .tb[data-act="grab"]'); if (gb) gb.textContent = ACTIONS.grab.touch;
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
    hunt.onRoles(); paintPick();
  }

  // ----- the role pick: before the round, everyone sees who is ALEX; the host begins -----
  let pick = null;
  function showPick() {
    if (pick) return; pick = document.createElement('div'); pick.className = 'nk-overlay'; pick.id = 'ax-pick';
    pick.innerHTML = `<div class="nk-panel"><p class="nk-lbl">Who's the giant?</p><h1>ALEX: HOMEWORK OVERLOAD</h1>
      <p class="nk-hint">One friend plays ALEX. Everyone else is one of his toys.</p><ul id="ax-list"></ul>
      <div class="nk-row" id="ax-level"><span class="nk-lbl">ALEX</span>${Object.entries(LEVELS).map(([k, v]) => `<button data-level="${k}">${v.name}</button>`).join('')}</div>
      <div class="nk-row"><button id="ax-alex">Be ALEX</button><button id="ax-begin" class="nk-main" data-default>Begin</button></div><p class="nk-hint" id="ax-wait"></p>
      <p class="ax-credits">Models by Kenney, Zsky (CC BY 4.0) and Mixamo. Skies and textures by Poly Haven.</p></div>`;
    document.body.appendChild(pick);
    pick.querySelector('#ax-alex').onclick = () => net.send({ t: G.roles.alex === net.myId ? 'unclaim' : 'claim' });
    pick.querySelector('#ax-begin').onclick = () => net.host && G.loaded && G.begin();
    pick.querySelectorAll('[data-level]').forEach(b => { b.onclick = () => net.host && G.setLevel(b.dataset.level); });
    input.menu(pick); paintPick();
  }
  function paintPick() {
    if (!pick) return; const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'), hex = c => '#' + c.toString(16).padStart(6, '0');
    pick.querySelector('#ax-list').innerHTML = [...net.players.values()].map(p => `<li><i style="background:${hex(p.color)}"></i>${esc(p.name)}<b>${G.roles.alex === p.id ? 'ALEX' : 'Toy'}</b></li>`).join('');
    const mine = G.roles.alex === net.myId, taken = G.roles.alex && !mine, b = pick.querySelector('#ax-alex');
    b.textContent = mine ? 'Be a toy instead' : taken ? 'ALEX is taken' : 'Be ALEX'; b.disabled = !!taken;
    pick.querySelectorAll('[data-level]').forEach(b => { b.classList.toggle('on', b.dataset.level === G.level); b.disabled = !net.host; b.title = net.host ? 'How fast ALEX moves and how far he hears' : 'The host picks'; });
    const begin = pick.querySelector('#ax-begin'); begin.classList.toggle('hide', !net.host); begin.disabled = !G.loaded;
    pick.querySelector('#ax-wait').textContent = !G.loaded ? 'Building the house…' : net.host ? (G.roles.alex ? '' : 'Nobody is ALEX yet: you can still begin and explore the house.') : 'Waiting for the host to begin.';
  }
  // back to the role pick after a round
  function toPick() {
    G.phase = 'pick'; if (G.me) { G.me.free(); G.me = null; }
    input.wantLock = false; input.unlockPointer(); input.showTouch(false); hud.prompt(null); hud.timer(null); delete document.body.dataset.role; showPick();
  }
  const hidePick = () => { if (!pick) return; pick.remove(); pick = null; input.menu(null); };
  G.claimAlex = () => net.send({ t: 'claim' }); // for the tests
  G.renderer = renderer; G.scene = scene; G.sizes = SIZE; G.rooms = ROOMS; G.roomAt = roomAt; G.groups = GROUPS;
  // one storey seen from straight above, as a PNG data URL (tests/plan.mjs): east is right, north is down
  G.planView = (y0, y1, [x0, x1, z0, z1] = [-72, 124, -52, 52], k = 8) => {
    const c = new THREE.OrthographicCamera(-(x1 - x0) / 2, (x1 - x0) / 2, (z1 - z0) / 2, -(z1 - z0) / 2, 0.05, y1 - y0);
    c.position.set((x0 + x1) / 2, y1, (z0 + z1) / 2); c.up.set(0, 0, -1); c.lookAt((x0 + x1) / 2, y0, (z0 + z1) / 2);
    const amb = new THREE.AmbientLight(0xffffff, 2.2), bg = scene.background, size = renderer.getSize(new THREE.Vector2()), pr = renderer.getPixelRatio(), sh = renderer.shadowMap.enabled;
    scene.add(amb); scene.background = new THREE.Color(0x101014); renderer.shadowMap.enabled = false; renderer.setPixelRatio(1); renderer.setSize((x1 - x0) * k, (z1 - z0) * k, false);
    renderer.render(scene, c); const url = renderer.domElement.toDataURL('image/png');
    scene.remove(amb); scene.background = bg; renderer.shadowMap.enabled = sh; renderer.setPixelRatio(pr); renderer.setSize(size.x, size.y, false); return url;
  }; // for the tests and tests/probe.mjs
  G.level = 'normal'; G.hear = 1;
  const useLevel = v => { if (!LEVELS[v]) return; G.level = v; G.hear = LEVELS[v].hear; paintPick(); };
  G.setLevel = v => { if (net.host && LEVELS[v]) net.broadcast({ t: 'level', v }); };
  G.begin = () => { if (!net.host) return; G.phase = 'play'; net.broadcast({ t: 'begin', roles: G.roles, level: G.level }); };
  function onBegin(roles, level) {
    if (level) useLevel(level); G.roles = roles; hidePick(); if (G.phase === 'play' && G.me) return; G.phase = 'play';
    applyRoles(roles); spawn(roles.alex === net.myId ? 'alex' : 'toy'); hunt.onBegin(); G.rayOk = false;
    input.wantLock = true; input.showTouch(true); hud.show(true); // the pointer locks on the next click (browsers only allow it on a gesture)
  }

  // ----- network -----
  net.on('msg', (from, m) => {
    if (!G.running) return;
    if (m.t === 'me') { const P = G.players.get(from); if (P && from !== net.myId) { P.interp.push(m); P.last = m; } }
    if (!net.host) return;
    if (m.t === 'claim' && !G.roles.alex) net.broadcast({ t: 'roles', roles: { ...G.roles, alex: from } });
    if (m.t === 'unclaim' && G.roles.alex === from) net.broadcast({ t: 'roles', roles: { ...G.roles, alex: null } });
    hunt.onMsg(from, m); tricks.onMsg(from, m); parts.onMsg(from, m); haul.onMsg(from, m);
  });
  net.on('hostmsg', m => {
    if (!G.running) return;
    if (m.t === 'feed') { hud.feed(m.html); return; }
    if (m.t === 'roles') { applyRoles(m.roles); return; }
    if (m.t === 'begin') { onBegin(m.roles, m.level); return; }
    if (m.t === 'level') { useLevel(m.v); return; }
    if (hunt.onHost(m) || tricks.onHost(m) || parts.onHost(m) || haul.onHost(m)) return;
    if (m.t !== 'snap' || net.host) return;
    const now = performance.now();
    for (const [id, x, y, z, yaw, pitch, c, l] of m.p) { if (id === net.myId) continue; const P = G.players.get(id); if (P) { P.interp.push({ x, y, z, yaw, pitch }, now); setFlags(P, c); P.light = !!l; } }
  });
  net.on('roster', () => { if (!G.running) return; syncRoster(); paintPick(); });
  net.on('join', id => {
    if (!G.running || !net.host) return;
    if (net.started) net.sendTo(id, { t: 'start', seed: G.seed });
    net.sendTo(id, { t: 'roles', roles: G.roles }); net.sendTo(id, { t: 'level', v: G.level }); if (G.phase === 'play') net.sendTo(id, { t: 'begin', roles: G.roles, level: G.level });
    hunt.onJoin(id); tricks.onJoin(id); parts.onJoin(id); haul.onJoin(id);
    net.broadcast({ t: 'feed', html: `<b>${esc(name(id))}</b> joined` });
  });
  net.on('leave', id => {
    if (!G.running || !net.host) return;
    net.broadcast({ t: 'feed', html: `${esc(G.names[id] || 'A player')} left` });
    if (G.roles.alex === id) net.broadcast({ t: 'roles', roles: { ...G.roles, alex: null } });
    hunt.onLeave(id);
  });
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const setFlags = (P, c) => { P.crouch = !!(c & 1); P.frozen = !!(c & 2); P.down = !!(c & 4); P.dash = !!(c & 8); }; // what a player's body is doing, in one number
  G.names = {}; const name = id => (G.names[id] = (net.players.get(id) || {}).name || G.names[id] || 'Player');

  // ----- start: build the house, then pick roles -----
  G.start = ({ seed }) => {
    G.seed = seed; for (const p of net.players.values()) name(p.id);
    G.running = true; G.build(); syncRoster(); document.body.classList.add('nk-ingame');
    if (!TEST) { libSound('step', 'kenney-impact/footstep_carpet_000.ogg').catch(() => { }); libSound('stomp', 'kenney-impact/impactWood_heavy_000.ogg').catch(() => { }); libSound('creak', 'kenney-rpg/creak1.ogg').catch(() => { }); }
    if (G.phase === 'play') return;
    // a spectator view of the house while everyone picks
    cam.position.set(-40, 60, -120); cam.lookAt(0, 10, 0);
    showPick();
    if (QS.has('autobegin') && net.host) G.house.ready.then(() => setTimeout(() => G.begin(), 300));
  };

  // ----- helpers -----
  const lerpP = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, yaw: a.yaw + (((b.yaw - a.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * k, pitch: a.pitch + (b.pitch - a.pitch) * k });
  const r3 = v => Math.round(v * 1000) / 1000;
  let roomEl = document.getElementById('ax-room');
  if (!roomEl) { roomEl = document.createElement('div'); roomEl.id = 'ax-room'; document.body.appendChild(roomEl); }
  let lastRoom = '';

  // ----- every frame -----
  // show false: everything but the picture (a slow frame is made up in steps, and a hidden host steps without drawing)
  G.frame = (dt, show = true) => {
    if (!G.running) return;
    if (!G.loaded) return; // the loading bar is up: nothing is drawn or moved until the house is whole
    G.t += dt;
    if (G.phase !== 'play' || !G.me) {
      const a = G.t * 0.05 + 2.4; cam.position.set(26 + Math.sin(a) * 150, 105, Math.cos(a) * 130); cam.lookAt(20, 12, 0); // inside the ring of neighbours' houses
      lampTick(dt); lightsTo(false, false, dt); drawOthers(dt); hunt.after(dt); haul.after(dt); if (show) draw(); return;
    }
    // A ray finds nothing until the physics world has taken a step, and the first frame of a round is often shorter than
    // one (always on a screen faster than 60 Hz). The host places the tricks, the parts and the decoy toys by ray in that
    // very frame: so the world takes one step first. Nothing in it moves by itself.
    if (!G.rayOk) { G.rayOk = true; world.step(); }
    // once a round is under way (the players and the decoy toys are built), everything that may show later gets its shaders
    // and pictures ready now, during ALEX's rant, so nothing stalls the first time it comes into view in a chase
    if (!G.warmDone) { G.warmT = (G.warmT || 0) + dt; if (G.warmT > 1.5 && (hunt.decoyGroup.children.length || G.warmT > 6)) { G.warmDone = true; prewarm(); } }
    const S = SIZE[G.role], toy = G.role === 'toy';
    // what the hunt lets my body do: play, still (frozen or knocked over), held (in ALEX's hand) or gone (eaten: watching)
    const mode = hunt.mode(), mine = mode === 'play' || mode === 'still';
    // look
    if (mode !== 'gone') { G.yaw -= input.look.x; G.pitch = Math.max(-1.45, Math.min(1.45, G.pitch - input.look.y)); }
    G.crouch = input.down('crouch') && !G.climbing && mine;
    if (!toy && input.pressed('light')) { G.light = !G.light; sfx('click', 0.4); }
    // move my own body, at once (src/move.js: easing, hopping, and climbing for toys)
    const fx = -Math.sin(G.yaw), fz = -Math.cos(G.yaw);
    const heavy = toy && parts.heavy(), dash = !toy && hunt.dash(dt, mine && mode !== 'still' && input.down('sprint') && !G.crouch && Math.hypot(input.move.x, input.move.y) > 0.2);
    const speed = (G.crouch ? S.sneak : dash ? SIZE.toy.run * hunt.rules.sprintX : input.down('sprint') && !heavy ? S.run : S.walk) * (toy ? parts.speedK() : LEVELS[G.level].speed); G.speedNow = speed; G.dashing = dash;
    if (input.pressed('jump')) G.jumpQ = true;
    const inp = { mx: fx * input.move.y - fz * input.move.x, mz: fz * input.move.y + fx * input.move.x, speed, jump: input.down('jump'), pressed: false, crouch: input.down('crouch') };
    if (mode === 'still' || haul.cine()) { inp.mx = inp.mz = 0; inp.jump = false; inp.crouch = false; G.jumpQ = false; }
    // hitched to the trailer: my stick pulls the team, and my body keeps to its place in the harness
    const tow = toy && mine && mode === 'play' ? haul.harness(dt, G.me.feet(), inp.mx, inp.mz) : null;
    if (tow) { inp.mx = tow.mx; inp.mz = tow.mz; inp.speed = tow.speed; inp.jump = tow.jump; inp.crouch = false; G.jumpQ = tow.jump; }
    let f;
    if (mine) { const alpha = physics.step(dt, step => { inp.pressed = !!G.jumpQ; G.jumpQ = false; G.mv.step(step, inp); }); G.mv.after(); G.climbing = !!G.mv.grab; f = G.mv.at(alpha); }
    else { f = G.me.feet(); G.climbing = false; G.jumpQ = false; G.mv.vx = G.mv.vz = 0; }
    if (f.y < -60) { spawn(G.role); return; } // fell out of the house
    // landing: ALEX shakes the floor
    if (G.mv.landed < -12 && !toy) { sfx('stomp', 0.7); input.rumble(0.8, 0.5, 200); G.shake = 0.6; }
    if (toy && G.mv.landed < -6) hunt.noise(G.mv.landed < -11 ? 2 : 1, f); // a landing is heard, a long drop from far away
    if (G.mv.landed < -4) G.dip = Math.min(toy ? 0.14 : 1.4, -G.mv.landed * (toy ? 0.011 : 0.05)); // knees give a little
    G.mv.landed = 0;
    // footsteps
    const sp = Math.hypot(G.mv.vx, G.mv.vz); if (G.me.grounded && sp > 0.5) { G.bob += dt * sp * (toy ? 2.2 : 0.55); if (G.bob > Math.PI * 2) { G.bob -= Math.PI * 2; sfx(toy ? 'step' : 'stomp', toy ? 0.12 : 0.35, toy ? 1.6 : 0.8); if (toy && sp > S.walk * 1.15) hunt.noise(1, f); if (!toy) { input.rumble(0.3, 0.2, 80); G.shake = Math.max(G.shake || 0, 0.15); } } }
    // camera: my eyes
    // The eyes glide: crouching eases down, a step or a stair lifts them smoothly instead of with a jolt, a landing dips them,
    // and running opens the view a touch.
    const ease = r => 1 - Math.exp(-dt * r), bobY = G.me.grounded ? Math.sin(G.bob * 2) * (toy ? 0.02 : 0.25) * Math.min(1, sp / S.walk) : 0;
    // ALEX crouching and holding still puts his head right down on the floor, to look under beds and sofas
    G.lowT = !toy && G.crouch && sp < 0.6 ? G.lowT + dt : 0;
    G.eyeH += ((G.crouch ? (G.lowT > 0.45 ? 1.9 : S.crouchEye) : S.eye) - G.eyeH) * ease(G.lowT > 0.45 ? 6 : 12);
    const dy = f.y - G.footY; G.footY = G.me.grounded && !G.climbing && Math.abs(dy) < S.step * 1.6 ? G.footY + dy * ease(toy ? 22 : 14) : f.y;
    G.dip -= G.dip * ease(8);
    cam.position.set(f.x, G.footY + G.eyeH + bobY - G.dip, f.z);
    G.kick += ((input.down('sprint') && !G.crouch && sp > S.walk * 1.1 ? 5 : 0) - G.kick) * ease(6);
    const fov = (G.fov || 75) + G.kick; if (Math.abs(cam.fov - fov) > 0.02) { cam.fov = fov; cam.updateProjectionMatrix(); }
    cam.rotation.set(G.pitch, G.yaw, 0, 'YXZ');
    if (toy) G.glow.position.set(f.x, f.y + 1.4, f.z);
    if (G.shake > 0 && G.shakeOn) { const k = toy ? 0.04 : 0.4; cam.position.x += (Math.random() - 0.5) * G.shake * k; cam.position.y += (Math.random() - 0.5) * G.shake * k; } G.shake = Math.max(0, (G.shake || 0) - dt * 2);
    // HUD: where am I, and the prompt for what I can do
    const r = roomAt(f.x, f.y + 0.5, f.z), label = r ? `${r[0]} · ${r[1]}` : '';
    if (label !== lastRoom) { lastRoom = label; roomEl.innerHTML = `<b>${G.role === 'alex' ? 'ALEX' : 'TOY'}</b> ${esc(label)}`; roomEl.classList.remove('pop'); void roomEl.offsetWidth; roomEl.classList.add('pop'); }
    hunt.update(dt, f, sp); tricks.update(dt, f); parts.update(dt, f); haul.update(dt, f);
    if (mode !== 'gone') { if (hunt.prompt) hud.prompt(hunt.prompt, hunt.text + (hunt.twistBar > 0 ? ` ${Math.round(hunt.twistBar * 100)}%` : '')); else if (haul.prompt) hud.prompt(haul.prompt, haul.text); else if (tricks.prompt) hud.prompt(tricks.prompt, tricks.text); else if (parts.prompt) hud.prompt(parts.prompt, parts.text); else hud.prompt(!toy || !mine || hunt.mine().s === 'jar' ? null : G.climbing ? 'crouch' : G.mv.onNet ? 'jump' : null, G.climbing ? 'Slide down' : 'Hold to climb'); }
    const marks = []; if (toy) for (const P of G.players.values()) if (P.id !== net.myId && P.role === 'toy') { const p = net.players.get(P.id); marks.push({ yaw: Math.atan2(-(P.g.position.x - f.x), -(P.g.position.z - f.z)), color: p ? p.color : 0xffffff }); }
    hud.compass(G.yaw, marks);
    const myP = G.players.get(net.myId); if (myP) { myP.g.position.set(f.x, f.y, f.z); myP.g.rotation.y = G.yaw; }
    // tell the host where I am
    const me = { t: 'me', x: r3(f.x), y: r3(f.y), z: r3(f.z), yaw: r3(G.yaw), pitch: r3(G.pitch), c: (G.crouch ? 1 : 0) | hunt.flags() | (G.dashing ? 8 : 0), l: G.light ? 1 : 0 };
    if ((G.sendT += dt) > 1 / CONFIG.tickRate) { G.sendT = 0; if (!net.host) net.send(me, true); }
    if (net.host && net.online && (G.snapT += dt) > 1 / CONFIG.tickRate) {
      G.snapT = 0; const p = [[net.myId, me.x, me.y, me.z, me.yaw, me.pitch, me.c, me.l]];
      for (const P of G.players.values()) if (P.last && P.id !== net.myId) p.push([P.id, P.last.x, P.last.y, P.last.z, P.last.yaw, P.last.pitch, P.last.c, P.last.l]);
      net.broadcast({ t: 'snap', p }, { fast: true, self: false });
    }
    if (net.host) for (const P of G.players.values()) if (P.last && P.id !== net.myId) { setFlags(P, P.last.c); P.light = !!P.last.l; }
    drawOthers(dt);
    // ALEX's flashlight: from his eyes where he looks (mine if I'm ALEX, else from his body)
    const alexP = G.roles.alex && G.players.get(G.roles.alex);
    let torch = false;
    if (G.role === 'alex') { torch = G.light; G.torch.position.copy(cam.position).add(V1.set(1.2, -1.5, 0).applyEuler(cam.rotation)); G.torchTarget.position.copy(cam.position).add(V1.set(0, 0, -20).applyEuler(cam.rotation)); }
    else if (alexP && alexP.s) { const s = alexP.s; E1.set(s.pitch, s.yaw, 0, 'YXZ'); V2.set(s.x, s.y + (alexP.crouch ? SIZE.alex.crouchEye : SIZE.alex.eye), s.z); torch = alexP.light; G.torch.position.copy(V2).add(V1.set(1.2, -1.5, -1).applyEuler(E1)); G.torchTarget.position.copy(V2).add(V1.set(0, 0, -20).applyEuler(E1)); }
    if (mode === 'gone') hunt.spectate(dt);
    hunt.after(dt); tricks.after(dt); parts.after(dt); haul.after(dt);
    lampTick(dt); lightsTo(torch, toy && mode !== 'gone', dt); if (show) draw();
  };
  async function prewarm() {
    if (TEST) return;
    const shown = [], hasLight = o => { let l = false; o.traverse(c => { if (c.isLight) l = true; }); return l; };
    scene.traverse(o => { if (!o.visible && !hasLight(o)) { shown.push(o); o.visible = true; } });
    let ready; try { ready = renderer.compileAsync(scene, cam); } finally { for (const o of shown) o.visible = false; } // the shaders are chosen at once; only the waiting is spread out
    const texs = new Set(); scene.traverse(o => { if (o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) for (const k of ['map', 'normalMap', 'roughnessMap', 'emissiveMap', 'alphaMap']) if (m[k]) texs.add(m[k]); });
    const tick = slicer(6); for (const t of texs) { if (t.image && !renderer.properties.get(t).__webglTexture) renderer.initTexture(t); await tick(); }
    await ready.catch(() => { });
  }
  // the flashlight and a toy's glow fade on and off (they are never taken out of the scene: see the lamps above)
  const V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), E1 = new THREE.Euler();
  function lightsTo(torch, glow, dt) {
    const k = Math.min(1, dt * 14); G.torchOn = torch;
    // up close the beam would burn a white disc into the wall: it dims as what it hits comes nearer, so the spot looks the same
    if (torch) {
      const T = G.torch.position; V1.copy(G.torchTarget.position).sub(T).normalize();
      const hit = world.castRay(new RAPIER.Ray(T, V1), 26, true, undefined, 0xffff0002, G.me ? G.me.col : undefined);
      const want = hit ? Math.max(0.1, (hit.timeOfImpact / 26) ** 2) : 1; G.torchNear += (want - G.torchNear) * Math.min(1, dt * 8);
    }
    G.torch.intensity += ((torch ? 2600 * G.torchNear : 0) - G.torch.intensity) * k; if (!torch && G.torch.intensity < 1) G.torch.intensity = 0;
    G.torch.shadow.autoUpdate = G.torch.intensity > 0; // no beam, no shadow pass
    G.glow.intensity += ((glow ? 1.2 : 0) - G.glow.intensity) * k;
  }
  // true while a round is being played and drawn: the only time the frame rate says anything about this device
  G.steady = () => !!(G.loaded && G.phase === 'play' && G.me && !document.hidden);

  // the others, where they were 110 ms ago, with an animation picked from how they move
  function drawOthers(dt) {
    for (const P of G.players.values()) {
      if (P.id === net.myId) continue; const s = P.interp.sample(lerpP); if (!s) continue; P.s = s;
      P.g.position.set(s.x, s.y, s.z); P.g.rotation.y = s.yaw;
      if (!P.anim) continue;
      const v = Math.hypot(P.g.position.x - P.prev.x, P.g.position.z - P.prev.z) / Math.max(dt, 1e-3), vy = (P.g.position.y - P.prev.y) / Math.max(dt, 1e-3); P.prev.copy(P.g.position);
      P.spd += (v - P.spd) * Math.min(1, dt * 10); P.vy = (P.vy || 0) + (vy - (P.vy || 0)) * Math.min(1, dt * 12);
      const turn = Math.atan2(Math.sin(s.yaw - (P.lastYaw ?? s.yaw)), Math.cos(s.yaw - (P.lastYaw ?? s.yaw))) / Math.max(dt, 1e-3); P.lastYaw = s.yaw;
      const clampN = (x, a, b) => Math.max(a, Math.min(b, x)), ease = r => Math.min(1, dt * r);
      let lean = 0, roll = 0, low = 1;
      if (P.role === 'alex' && P.act && (P.act.t -= dt) > 0) { P.anim.play(P.act.a, 0.12); P.anim.mixer.timeScale = P.act.s || 1; } // a grab, a stomp, a yell, a bite
      else if (P.role === 'alex') {
        const moving = P.spd > 1.5, dash = P.dash && P.spd > 4;
        P.anim.play(dash ? 'Run' : P.crouch ? (moving ? 'Walk' : 'CrouchIdle') : moving ? 'Walk' : 'Idle', moving || dash ? 0.25 : 0.35);
        P.anim.mixer.timeScale = dash ? clampN(P.spd / 22, 0.7, 1.3) : moving ? clampN(P.spd / 12, 0.6, 1.5) : 1; // feet keep pace with the ground
        lean = dash ? 0.1 : moving ? 0.03 : 0; roll = clampN(-turn * 0.03, -0.06, 0.06) * Math.min(1, P.spd / 8);
      } else {
        const st = hunt.of(P.id).s, air = P.vy > 3.5 || P.vy < -6.5, towed = G.haul && G.haul.hitched(P.id);
        const name = st === 'held' ? 'fall' : P.down ? 'die' : P.frozen ? 'static' : air ? 'jump' : P.spd > 6 ? 'sprint' : P.spd > 0.4 ? 'walk' : 'idle';
        P.anim.play(name, P.frozen ? 0.08 : name === 'jump' ? 0.1 : 0.2, P.down);
        P.anim.mixer.timeScale = name === 'walk' ? clampN(P.spd / 4.2, 0.55, 1.6) : name === 'sprint' ? clampN(P.spd / 7.6, 0.8, 1.4) : 1; // a sneak is a slow walk, not a skate
        if (!P.frozen && !P.down && st === 'free') {
          lean = Math.min(0.22, P.spd * 0.022) + (towed && P.spd > 0.5 ? 0.28 : 0); // lean into a run, and hard into the harness
          roll = clampN(-turn * 0.05, -0.2, 0.2) * Math.min(1, P.spd / 5);           // and into the turns
          if (P.crouch) low = 0.8;
        }
        if (P.wasAir && !air && (P.fallV || 0) < -6) P.squash = Math.min(1, -P.fallV / 14); // a landing squashes the toy for a moment
        P.fallV = air ? Math.min(P.fallV || 0, P.vy) : 0; P.wasAir = air;
      }
      if (P.body) {
        const B = P.body, sq = P.squash || 0; P.squash = Math.max(0, sq - dt * 5);
        B.rotation.x += (-lean - B.rotation.x) * ease(10); B.rotation.z += (roll - B.rotation.z) * ease(8);
        const sy = low * (1 - 0.22 * sq), sxz = 1 + 0.12 * sq; B.scale.y += (sy - B.scale.y) * ease(sq > 0 ? 30 : 12); B.scale.x += (sxz - B.scale.x) * ease(30); B.scale.z = B.scale.x;
      }
      P.anim.update(dt);
    }
  }

  G.hints = () => G.role === 'alex'
    ? `${input.device === 'touch' ? 'Left thumb moves · right thumb looks' : input.device === 'pad' ? '<kbd class="gp gs">LS</kbd> move · <kbd class="gp gs">RS</kbd> look' : '<kbd>WASD</kbd> move · <kbd>Mouse</kbd> look'} · ${input.glyph('grab')} grab · ${input.glyph('stomp')} stomp · ${input.glyph('yell')} yell · ${input.glyph('crouch')} crouch (hold still to look under things) · ${input.glyph('light')} flashlight · ${input.glyph('sprint')} sprint (short bursts)`
    : `${input.device === 'touch' ? 'Left thumb moves · right thumb looks' : input.device === 'pad' ? '<kbd class="gp gs">LS</kbd> move · <kbd class="gp gs">RS</kbd> look' : '<kbd>WASD</kbd> move · <kbd>Mouse</kbd> look'} · ${input.glyph('jump')} jump, hold to climb · ${input.glyph('freeze')} freeze · ${input.glyph('crouch')} sneak · ${input.glyph('sprint')} run (loud)`;
  G.stop = () => { G.running = false; hidePick(); if (loadEl) paintLoad(); document.body.classList.remove('nk-ingame'); input.wantLock = false; input.showTouch(false); input.unlockPointer(); };
  G.onSettings = S => { G.fov = S.fov; cam.fov = S.fov; cam.updateProjectionMatrix(); G.shakeOn = S.shake; };
  G.resize = (w, h) => { cam.aspect = w / h; cam.updateProjectionMatrix(); };
  return G;
}

// ---------- movement checks on one screen: a toy under, over and up things, ALEX into every room. node tests/move.mjs (after npm run build) ----------
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { serve } from '../tools/serve.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
mkdirSync('tests/out', { recursive: true });
const PORT = 8095, SLOW = +(process.env.TEST_SLOW || 1);
const http = serve('dist', PORT);
await new Promise(r => setTimeout(r, 800));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let pass = 0, fail = 0; const ok = (name, cond, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  (' + extra + ')' : ''}`); };
const errors = [];
async function open(role, code) {
  const page = await (await browser.newContext({ viewport: { width: 320, height: 200 } })).newPage(); page.setDefaultTimeout(30000 * Math.max(1, SLOW)); // a small picture: software drawing on a CI machine is the slow part
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem('nk-quality', 'low'));
  await page.goto(`http://127.0.0.1:${PORT}/?nosplash=1&head=0&nofs=1&net=local&turn=off&autohost=1&name=${role}&code=${code}`);
  await page.waitForFunction(() => window.KIT && KIT.net.code, null, { timeout: 60000 * SLOW });
  await page.click('#nk-start', { force: true });
  await page.waitForFunction(() => KIT.game.running, null, { timeout: 60000 * SLOW });
  if (role === 'alex') { await page.evaluate(() => KIT.game.claimAlex()); await page.waitForTimeout(300); }
  await page.evaluate(() => KIT.game.begin());
  await page.waitForFunction(() => KIT.game.me, null, { timeout: 30000 * SLOW });
  await page.evaluate(() => KIT.game.house.ready); await page.waitForTimeout(800);
  return page;
}
const toy = await open('toy', 'MOVET');
const ev = (fn, arg) => toy.evaluate(fn, arg);
const prop = (name, x = 0, y = 0, z = 0) => ev(([name, x, y, z]) => { const p = KIT.game.house.props.filter(p => p.name === name && !p.onTop).sort((a, b) => a.box.distanceToPoint({ x, y, z }) - b.box.distanceToPoint({ x, y, z }))[0], b = p.box; return { floor: p.floor, x0: b.min.x, x1: b.max.x, y0: b.min.y, y1: b.max.y, z0: b.min.z, z1: b.max.z, cx: (b.min.x + b.max.x) / 2, cz: (b.min.z + b.max.z) / 2 }; }, [name, x, y, z]);
const put = async (x, y, z, yaw) => { await ev(([x, y, z, yaw]) => { KIT.game.me.teleport(x, y, z); KIT.game.yaw = yaw; KIT.game.pitch = 0; KIT.game._t0 = KIT.game.t; KIT.game._maxY = -1e9; }, [x, y, z, yaw]); await toy.waitForTimeout(250); };
const feet = () => ev(() => { const f = KIT.game.me.feet(); return { x: f.x, y: f.y, z: f.z, g: KIT.game.me.grounded, c: KIT.game.climbing, room: (KIT.game.roomAt(f.x, f.y + 0.5, f.z) || [''])[0] }; });
// hold keys until the page says so, or `secs` of game time have passed
const hold = async (keys, until, arg, secs = 12) => {
  await ev(() => { KIT.game._t0 = KIT.game.t; }); for (const k of keys) await toy.keyboard.down(k);
  const done = await toy.waitForFunction(([src, arg, secs]) => { const f = KIT.game.me.feet(); KIT.game._maxY = Math.max(KIT.game._maxY, f.y); if (KIT.game.t - KIT.game._t0 > secs) return 'time'; return (0, eval)('(' + src + ')')(f, arg, KIT.game) ? 'yes' : false; }, [until.toString(), arg, secs], { timeout: 120000 * SLOW, polling: 50 }).then(h => h.jsonValue()).catch(() => 'timeout');
  for (const k of keys) await toy.keyboard.up(k);
  await toy.waitForTimeout(150); return done === 'yes';
};
const FWD = { px: -Math.PI / 2, nx: Math.PI / 2, pz: Math.PI, nz: 0 }; // yaw that faces +x, -x, +z, -z
const U = 28.6, B = -26;
try {
  await toy.bringToFront();
  // ---- under things ----
  // [prop, where it is, label, the way to run ('x' or 'z'), how far off its middle]
  for (const [name, at, label, axis, off] of [['bedSingle', [-62, U, -20], "ALEX's bed", 'z', 2], ['bedDouble', [57, U, -20], "the parents' bed", 'z', 0], ['loungeSofa', [-43, 0, -19], 'the sofa', 'x', 0], ['table', [50, B, -14], 'a table', 'x', -3], ['bathtub', [-62, U, 22], 'the bathtub', 'z', 0], ['z:wide-dresser', [40, U, -45], 'the dresser', 'x', 0], ['washer', [47, 0, -7], 'the washing machine', 'z', 0]]) {
    const b = await prop(name, ...at), alongZ = axis === 'z';
    if (alongZ) await put(b.cx + off, b.floor + 0.05, b.z0 - 1, FWD.pz); else await put(b.x0 - 1, b.floor + 0.05, b.cz + off, FWD.px);
    const floor = b.floor;
    const through = await hold(['KeyW'], alongZ ? (f, b) => f.z > b.z1 + 0.6 : (f, b) => f.x > b.x1 + 0.6, b, 8);
    const f = await feet(), maxY = await ev(() => KIT.game._maxY);
    ok(`A toy runs under ${label} and out the other side`, through && maxY < floor + 0.5 && !f.c, `${alongZ ? 'z' : 'x'} ${(alongZ ? f.z : f.x).toFixed(1)}, highest ${(maxY - floor).toFixed(2)} off the floor`);
  }
  // ---- jumping under a table never grabs it ----
  { const b = await prop('table', 50, B, -14); await put(b.cx, B + 0.05, b.cz, FWD.px);
    await hold(['Space'], () => false, null, 1.5); const f = await feet(), maxY = await ev(() => KIT.game._maxY);
    ok('Jumping about under a table does not grab it', !f.c && maxY < b.y1 - 1, `highest ${(maxY - B).toFixed(2)} off the floor`); }
  // ---- walking into furniture does not start a climb ----
  { const b = await prop('bookcaseClosedDoors', -24, 0, 45); await put(b.cx, 0.05, b.z0 - 2, FWD.pz);
    await hold(['KeyW'], () => false, null, 1.5); const f = await feet();
    ok('Walking into a bookcase does not start a climb', !f.c && f.y < 0.4, `y ${f.y.toFixed(2)}`); }
  // ---- hold jump next to the table: up and over onto the top ----
  { const b = await prop('table', 50, B, -14); b.cz -= 3; await put(b.x0 - 0.5, B + 0.05, b.cz, FWD.px);
    const up = await hold(['Space'], (f, b, G) => G.me.grounded && f.y > b.y1 - 0.3, b, 8); const f = await feet();
    ok('Holding jump beside the table climbs it and ends standing on top', up && f.g && Math.abs(f.y - b.y1) < 0.4 && f.x > b.x0, `y ${f.y.toFixed(2)} of ${b.y1.toFixed(2)}`);
    // sneak off the edge: catch the side and slide down it
    await put(b.x0 + 0.5, b.y1 + 0.05, b.cz, FWD.nx);
    const caught = await hold(['KeyW', 'KeyC'], (f, b, G) => G.climbing, b, 3); const g = await feet();
    ok('Sneaking off the edge of the table catches its side', caught && g.y > b.y1 - 2, `y ${g.y.toFixed(2)}`);
    const down = await hold(['KeyC'], (f, b, G) => G.me.grounded && !G.climbing && f.y < b.floor + 0.3, b, 6);
    ok('Crouch slides down to the floor', down);
    // grab the side, let go of everything: hang on
    await put(b.x0 - 0.5, B + 0.05, b.cz, FWD.px);
    await hold(['Space'], (f, b, G) => G.climbing && f.y > b.floor + 3, b, 5); const h0 = await feet();
    await toy.waitForTimeout(500 * SLOW); const h = await feet();
    ok('Letting go of everything hangs on', h.c && Math.abs(h.y - h0.y) < 0.5, `moved ${(h.y - h0.y).toFixed(2)}`); }
  // ---- pull away to let go ----
  { const b = await prop('bookcaseClosedDoors', -24, 0, 45); await put(b.cx, 0.05, b.z0 - 0.4, FWD.pz);
    await hold(['Space'], (f, b, G) => G.climbing && f.y > 3, b, 5); const up = await feet();
    const off = await hold(['KeyS'], (f, b, G) => !G.climbing && G.me.grounded, b, 4);
    ok('Pulling away from a climb lets go', up.c && off, `was at y ${up.y.toFixed(1)}`);
    await put(b.cx, 0.05, b.z0 - 0.4, FWD.pz);
    const top = await hold(['Space', 'KeyW'], (f, b, G) => G.me.grounded && f.y > b.y1 - 0.3, b, 10); const f = await feet();
    ok('A toy climbs a tall bookcase to the top', top, `y ${f.y.toFixed(1)} of ${b.y1.toFixed(1)}`); }
  // ---- out of the toy chest, and out of an open box ----
  { await put(-55, U + 0.7, -41, FWD.pz);
    const out = await hold(['KeyW', 'Space'], f => f.z > -36.5 && f.y < 28.9, null, 10); const f = await feet();
    ok('A toy climbs out of the toy chest', out, `z ${f.z.toFixed(1)} y ${f.y.toFixed(1)}`); }
  { const b = await prop('cardboardBoxOpen', -24, U, -45); await put(b.cx, U + 0.4, b.cz, FWD.px);
    const out = await hold(['KeyW', 'Space'], (f, b, G) => f.x > b.x1 + 0.3 && G.me.grounded, b, 12); const f = await feet();
    ok('A toy climbs out of an open cardboard box', out, `x ${f.x.toFixed(1)} of ${b.x1.toFixed(1)}, y ${f.y.toFixed(1)}`); }
  // ---- the stairs: hold jump and forward to hop all the way up ----
  { await put(8.5, 0.05, -16, FWD.pz);
    const up = await hold(['KeyW', 'Space'], f => f.y > 28.5 && f.z > 28.3, null, 30); const f = await feet(), t = await ev(() => KIT.game.t - KIT.game._t0);
    ok('A toy hops up the whole staircase with jump and forward held', up, `y ${f.y.toFixed(1)} in ${t.toFixed(1)} s`); }
  // ---- the shaft, a door on the way, and the attic ladder ----
  { await put(-66, -25.8, 46, FWD.px);
    const up = await hold(['Space'], f => f.y > 0.15, null, 12); await toy.waitForTimeout(400 * SLOW); const h = await feet();
    const out = await hold(['KeyW'], (f, a, G) => f.x > -62.5 && G.me.grounded, null, 5); const f = await feet();
    ok('A toy climbs the shaft, hangs at the ground floor and steps out through its little door', up && h.c && out && /Dining/.test(f.room), `${f.room} y ${f.y.toFixed(1)}`); }
  { await put(-11.6, U + 0.05, 17, FWD.nx);
    const up = await hold(['Space'], f => f.y > 55.3, null, 12);
    const on = await hold(['KeyD'], (f, a, G) => G.me.grounded && f.y > 54.9 && !G.climbing, null, 5); const f = await feet();
    ok('A toy climbs the ladder into the attic', up && on && /Attic/.test(f.room), `${f.room} y ${f.y.toFixed(1)}`); }
  // ---- secrets: the cubby under the stairs, and a secret vent up out of the tunnels ----
  { await put(2.4, 0.05, 3.1, FWD.px);
    const inn = await hold(['KeyW'], (f, a, G) => (G.roomAt(f.x, f.y + 0.5, f.z) || [''])[0] === 'Under the stairs' && f.x > 6.5, null, 8); const f = await feet();
    ok('A toy walks through the hole low in the banister into the secret cubby under the stairs', inn, `${f.room} x ${f.x.toFixed(1)}`); }
  { await put(21, -1.95, 19, FWD.pz);
    const out = await hold(['Space', 'KeyW'], (f, a, G) => G.me.grounded && f.y > -0.2 && !G.climbing, null, 8); const f = await feet();
    ok('A toy hops up out of the secret vent by the kitchen island', out && /Kitchen/.test(f.room), `${f.room} y ${f.y.toFixed(1)}`); }
  await toy.screenshot({ path: 'tests/out/move-toy.png' });
  await toy.context().close();

  // ---- ALEX: walk the real body into every room, at his size and a bit fatter (so nothing is a squeeze) ----
  const alex = await open('alex', 'MOVEA');
  await alex.evaluate(() => { KIT.game.running = false; });
  for (const [label, extra] of [['ALEX can walk into every room', 0], ['ALEX has elbow room in every doorway and hall (a body 12 cm wider still gets everywhere)', 0.6]]) {
    const res = await alex.evaluate(async extra => {
      const P = KIT.physics, W = P.world, S = KIT.game.sizes.alex, R = S.r + extra;
      const C = P.character({ pos: [0, 100, 0], radius: R, height: S.h, step: S.step, slope: 50, groups: KIT.game.groups.alex }); C.ctl.enableSnapToGround(2.2);
      KIT.game.me.body.setTranslation({ x: 0, y: -500, z: 0 }, true); W.step(); // the walls and furniture count for the probe only once the world has taken a step
      const put = (x, y, z) => { C.body.setTranslation({ x, y: y + S.h / 2, z }, true); W.propagateModifiedBodyPositionsToColliders(); };
      const stepMove = (vx, vz, dt) => { if (C.grounded) C.vy = -1; else C.vy += P.gravity * dt; C.ctl.computeColliderMovement(C.col, { x: vx * dt, y: C.vy * dt, z: vz * dt }); const m = C.ctl.computedMovement(), t = C.body.translation(); C.grounded = C.ctl.computedGrounded(); if (C.grounded) C.vy = 0; C.body.setTranslation({ x: t.x + m.x, y: t.y + m.y, z: t.z + m.z }, true); W.propagateModifiedBodyPositionsToColliders(); };
      const settle = () => { for (let i = 0; i < 12; i++) stepMove(0, 0, 1 / 30); return C.grounded; };
      const G = 2, dt = 1 / 30, key = (x, y, z) => `${Math.round(x / G)},${Math.round(y / 2)},${Math.round(z / G)}`, seen = new Map(), q = [];
      put(-40, 28.8, -26); C.vy = 0; C.grounded = false; settle(); { const f = C.feet(); seen.set(key(f.x, f.y, f.z), [f.x, f.y, f.z]); q.push(key(f.x, f.y, f.z)); } // from where ALEX starts, nowhere else
      while (q.length) { const [x, y, z] = seen.get(q.shift());
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const tx = Math.round(x / G) * G + dx * G, tz = Math.round(z / G) * G + dz * G; if (tx < -72 || tx > 124 || tz < -52 || tz > 52) continue;
          put(x, y + 0.05, z); C.vy = 0; C.grounded = true;
          for (let i = 0; i < 40; i++) { const f = C.feet(), ex = tx - f.x, ez = tz - f.z, d = Math.hypot(ex, ez); if (d < 0.15) break; const v = Math.min(S.walk, d / dt); stepMove(ex / d * v, ez / d * v, dt); }
          const f = C.feet(); if (Math.hypot(tx - f.x, tz - f.z) > 0.4 || !settle()) continue; const g = C.feet(); if (g.y < -40) continue;
          const k = key(g.x, g.y, g.z); if (!seen.has(k)) { seen.set(k, [g.x, g.y, g.z]); q.push(k); } } }
      C.free(); const by = {};
      for (const r of KIT.game.rooms) if (!/Tunnels|Outside|Attic|Secret/.test(r[1]) && r[0] !== 'The hideout') by[r[0]] = 0;
      for (const [x, y, z] of seen.values()) { const r = KIT.game.roomAt(x, y + 0.5, z); if (r && by[r[0]] != null) by[r[0]]++; }
      return by;
    }, extra);
    const missing = Object.entries(res).filter(([, n]) => n < (extra ? 20 : 40)).map(([r]) => r); // spots a body's middle can stand on, 20 cm apart
    ok(label, missing.length === 0, missing.length ? 'not: ' + missing.join(', ') : Object.keys(res).length + ' rooms');
  }
  ok('No page threw an error', errors.length === 0, errors.join(' | '));
} catch (e) { console.error(e); fail++; }
console.log(`\n${pass} of ${pass + fail} passed`);
await browser.close(); http.close();
process.exit(fail ? 1 : 0);

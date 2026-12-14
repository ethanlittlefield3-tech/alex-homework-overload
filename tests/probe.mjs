// ---------- where can a body walk? Floods the house with the real character controller and draws a map per floor ----------
// Usage: npm run build && node tests/probe.mjs [alex|toy]   (writes tests/out/probe-<role>.png and prints the rooms it can't reach)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { serve } from '../tools/serve.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
mkdirSync('tests/out', { recursive: true });
const PORT = 8097, role = process.argv[2] || 'alex';
const peer = spawn(process.execPath, ['tools/peerserver.cjs'], { stdio: 'ignore' }); const http = serve('dist', PORT);
await new Promise(r => setTimeout(r, 800));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 640, height: 400 } })).newPage();
page.on('pageerror', e => console.log('[pageerror]', e.message));
await page.goto(`http://127.0.0.1:${PORT}/?nosplash=1&head=0&nofs=1&peerhost=127.0.0.1&peerport=9000&turn=off&autohost=1&name=Probe&code=PROBE`);
await page.waitForFunction(() => window.KIT && KIT.net.code, null, { timeout: 60000 });
await page.click('#nk-start', { force: true });
await page.waitForFunction(() => KIT.game.running, null, { timeout: 60000 });
if (role === 'alex') await page.evaluate(() => KIT.game.claimAlex());
await page.waitForTimeout(300); await page.evaluate(() => KIT.game.begin());
await page.waitForFunction(() => KIT.game.me, null, { timeout: 30000 });
await page.evaluate(() => KIT.game.house.ready); await page.waitForTimeout(1500);
await page.evaluate(() => { KIT.game.running = false; }); // stop the game moving my body while the probe uses the world

const res = await page.evaluate(async role => {
  const P = KIT.physics, W = P.world, S = KIT.game.sizes[role], rooms = KIT.game.rooms;
  const C = P.character({ pos: [0, 100, 0], radius: S.r, height: S.h, step: S.step, slope: role === 'alex' ? 50 : 55, groups: KIT.game.groups[role] });
  C.ctl.enableSnapToGround(role === 'alex' ? 2.2 : 0.3);
  KIT.game.me.body.setTranslation({ x: 0, y: -500, z: 0 }, true); W.step(); // the walls and furniture count for the probe only once the world has taken a step // park my real body out of the way
  W.propagateModifiedBodyPositionsToColliders && W.propagateModifiedBodyPositionsToColliders();
  const put = (x, y, z) => { C.body.setTranslation({ x, y: y + S.h / 2, z }, true); W.propagateModifiedBodyPositionsToColliders(); };
  const stepMove = (vx, vz, dt) => {
    if (C.grounded) C.vy = -1; else C.vy += P.gravity * dt;
    C.ctl.computeColliderMovement(C.col, { x: vx * dt, y: C.vy * dt, z: vz * dt });
    const m = C.ctl.computedMovement(), t = C.body.translation(); C.grounded = C.ctl.computedGrounded(); if (C.grounded) C.vy = 0;
    C.body.setTranslation({ x: t.x + m.x, y: t.y + m.y, z: t.z + m.z }, true); W.propagateModifiedBodyPositionsToColliders();
  };
  const settle = () => { for (let i = 0; i < 12; i++) stepMove(0, 0, 1 / 30); return C.grounded; };
  const G = role === 'alex' ? 2 : 0.5, sp = S.walk, dt = 1 / 30;
  const key = (x, y, z) => `${Math.round(x / G)},${Math.round(y / 2)},${Math.round(z / G)}`;
  const seen = new Map(), q = [];
  const starts = role === 'alex' ? [[-40, 28.8, -26], [0, 0.2, -30], [30, 0.2, 20], [0, -25.8, -20]] : [[-50, 28.8, -30]];
  for (const [x, y, z] of starts) { put(x, y, z); C.vy = 0; C.grounded = false; if (settle()) { const f = C.feet(); const k = key(f.x, f.y, f.z); if (!seen.has(k)) { seen.set(k, [f.x, f.y, f.z, 0]); q.push(k); } } }
  const B = role === 'alex' ? [-72, 124, -52, 52] : [-72, 72, -52, 52];
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  let n = 0, t0 = performance.now();
  while (q.length && n < 200000) {
    const k = q.shift(), [x, y, z, src] = seen.get(k); n++;
    for (const [dx, dz] of dirs) {
      const tx = Math.round(x / G) * G + dx * G, tz = Math.round(z / G) * G + dz * G;
      if (tx < B[0] || tx > B[1] || tz < B[2] || tz > B[3]) continue;
      put(x, y + 0.05, z); C.vy = 0; C.grounded = true;
      for (let i = 0; i < 40; i++) { const f = C.feet(), ex = tx - f.x, ez = tz - f.z, d = Math.hypot(ex, ez); if (d < 0.15) break; const v = Math.min(sp, d / dt); stepMove(ex / d * v, ez / d * v, dt); }
      const f = C.feet(); if (Math.hypot(tx - f.x, tz - f.z) > 0.4) continue;
      if (!settle()) continue; const g = C.feet(); if (g.y < -40) continue;
      const k2 = key(g.x, g.y, g.z); if (!seen.has(k2)) { seen.set(k2, [g.x, g.y, g.z, 0]); q.push(k2); }
    }
  }
  C.free();
  // rooms reached
  const pts = [...seen.values()];
  const byRoom = {};
  for (const r of rooms) { if (r[1] === 'Tunnels' || r[1] === 'Outside') continue; byRoom[r[0] + ' (' + r[1] + ')'] = 0; }
  for (const [x, y, z] of pts) { const r = KIT.game.roomAt(x, y + 0.5, z); if (r && byRoom[r[0] + ' (' + r[1] + ')'] != null) byRoom[r[0] + ' (' + r[1] + ')']++; }
  // maps: one panel per storey
  const floors = [['Basement', -30, -5], ['Tunnels low', -5, -0.5], ['Ground', -0.5, 24], ['Tunnels up', 24, 28.4], ['Upstairs', 28.4, 53], ['Attic', 53, 70]];
  const sc = role === 'alex' ? 3 : 4, Wd = (B[1] - B[0]) * sc, Hd = (B[3] - B[2]) * sc;
  const cv = document.createElement('canvas'); cv.width = Wd; cv.height = Hd * floors.length; const c = cv.getContext('2d');
  c.fillStyle = '#111'; c.fillRect(0, 0, cv.width, cv.height);
  floors.forEach(([name, y0, y1], i) => {
    const oy = i * Hd;
    c.strokeStyle = '#555'; c.strokeRect(0.5, oy + 0.5, Wd - 1, Hd - 1);
    for (const r of rooms) if (r[6] < y1 && r[7] > y0 && r[1] !== 'Outside' && r[1] !== 'Tunnels') { c.strokeStyle = '#888'; c.strokeRect((r[2] - B[0]) * sc, oy + (r[4] - B[2]) * sc, (r[3] - r[2]) * sc, (r[5] - r[4]) * sc); c.fillStyle = '#aaa'; c.font = '11px sans-serif'; c.fillText(r[0], (r[2] - B[0]) * sc + 3, oy + (r[4] - B[2]) * sc + 12); }
    for (const [x, y, z] of pts) if (y >= y0 && y < y1) { c.fillStyle = `hsl(${120 - Math.max(0, Math.min(1, (y - y0) / (y1 - y0))) * 100},70%,45%)`; c.fillRect((x - B[0]) * sc - G * sc / 2, oy + (z - B[2]) * sc - G * sc / 2, G * sc - 1, G * sc - 1); }
    c.fillStyle = '#fff'; c.font = 'bold 14px sans-serif'; c.fillText(name, 6, oy + Hd - 8);
  });
  const odd = pts.filter(([x, y, z]) => y > 23.5 && y < 28.3).slice(0, 12).map(a => a.slice(0, 3).map(v => +v.toFixed(1)));
  return { odd, n, cells: pts.length, ms: Math.round(performance.now() - t0), byRoom, png: cv.toDataURL('image/png') };
}, role);
writeFileSync(`tests/out/probe-${role}.png`, Buffer.from(res.png.split(',')[1], 'base64'));
console.log('between floors:', JSON.stringify(res.odd)); console.log(`${role}: ${res.cells} spots reached in ${res.ms} ms`);
for (const [r, c] of Object.entries(res.byRoom)) console.log(`${c ? '  ' : 'NO'} ${r}: ${c}`);
await browser.close(); http.close(); peer.kill();

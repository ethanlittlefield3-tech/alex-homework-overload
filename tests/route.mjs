// ---------- can the chopper get out? Drives the trailer with an autopilot from the hideout, up the basement stairs and out the front door ----------
// node tests/route.mjs (after npm run build). WP='[[x,z],...]' to try another route, PER= pull speed (default 5), MAXS= time limit. Prints STUCK with what blocks it.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { serve } from '../tools/serve.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
mkdirSync('tests/out', { recursive: true });
const PORT = 8087, role = "toy";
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
const WP = JSON.parse(process.env.WP || '[[-36,29.6],[-28,29.6],[-24,20],[-18,8],[-17,-12],[-17,-27],[-8.3,-28],[-8.3,-18],[-8.3,26],[-8,36],[0,38],[2,28],[0,-40],[0,-52],[0,-64]]');
await page.evaluate(({ per }) => { const H = KIT.game.haul, id = KIT.net.myId; H.rules.per = per; H.onHost({ t: 'haul', ph: 'haul', tr: [-56, -26, 29.6, Math.PI / 2, 0, 0], hitch: [id], solar: 0 }); H.debug = true; }, { per: +(process.env.PER || 5) });
await page.keyboard.down('KeyW');
let k = 0, best = 1e9, stuckT = 0; const t0 = Date.now();
while (k < WP.length && Date.now() - t0 < (+process.env.MAXS || 900) * 1000) {
  const s = await page.evaluate(([x, z]) => { const H = KIT.game.haul, t = H.tr, dx = x - t.x, dz = z - t.z, d = Math.hypot(dx, dz); const id = KIT.net.myId; H.pulls.set(id, { x: dx / d, z: dz / d, t: performance.now() }); KIT.game.yaw = Math.atan2(-dx, -dz); return { x: +t.x.toFixed(1), y: +t.y.toFixed(1), z: +t.z.toFixed(1), h: +t.h.toFixed(2), v: +t.v.toFixed(2), d, block: H.block, why: H.why, ph: H.ph, n: H.hitch.length }; }, WP[k]);
  if (s.d < 2.5) { console.log('reached', k, WP[k].join(','), 'at', s.x, s.y, s.z); k++; best = 1e9; stuckT = 0; continue; }
  if (s.d < best - 0.3) { best = s.d; stuckT = Date.now(); }
  if (Date.now() - stuckT > 25000) { console.log('STUCK going to', k, WP[k].join(','), JSON.stringify(s)); break; }
  if ((Date.now() - t0) % 5000 < 400) console.log('  ', JSON.stringify(s));
  await page.waitForTimeout(250);
}
console.log(k >= WP.length ? 'ROUTE DONE' : 'route ended at waypoint ' + k);
await browser.close(); http.close(); peer.kill();

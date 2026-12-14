// ---------- screenshots around the house, for checking the look. Usage: node tests/shots.mjs [role] (after npm run build) ----------
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { serve } from '../tools/serve.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const OUT = process.env.OUT || 'tests/out/shots'; mkdirSync(OUT, { recursive: true });
const PORT = 8098, role = process.argv[2] || 'toy';
const peer = spawn(process.execPath, ['tools/peerserver.cjs'], { stdio: 'ignore' }); const http = serve('dist', PORT);
await new Promise(r => setTimeout(r, 800));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') console.log('[page]', m.text()); });
await page.addInitScript(() => localStorage.setItem('nk-quality', 'high'));
await page.goto(`http://127.0.0.1:${PORT}/?nosplash=1&head=0&nofs=1&peerhost=127.0.0.1&peerport=9000&turn=off&autohost=1&name=Tester&code=SHOTS`);
await page.waitForFunction(() => window.KIT && KIT.net.code, null, { timeout: 60000 });
await page.click('#nk-start', { force: true });
await page.waitForFunction(() => KIT.game.running, null, { timeout: 60000 });
await page.waitForTimeout(700); await page.screenshot({ path: `${OUT}/0-loading.png` });
await page.evaluate(() => KIT.game.house.ready); await page.waitForTimeout(2500); await page.screenshot({ path: `${OUT}/0-pick.png` });
if (role === 'alex') { await page.evaluate(() => KIT.game.claimAlex()); await page.waitForTimeout(500); }
await page.evaluate(() => KIT.game.begin());
await page.waitForFunction(() => KIT.game.me, null, { timeout: 30000 });
await page.evaluate(() => KIT.game.house.ready); await page.waitForTimeout(4000);
const spots = JSON.parse(process.env.SPOTS || 'null') || (role === 'alex'
  ? [['1-start', null], ['2-hall', [0, 0, -40, 0, 0]], ['3-living', [-20, 0, -40, 1.0, -0.1]], ['4-kitchen', [20, 0, 10, -2.2, -0.1]], ['5-basement', [30, -26, 0, 1.6, 0]], ['6-up-hall', [0, 28.6, 30, 0, 0]]]
  : [['1-chest', null], ['2-out-chest', [-45, 28.6, -30, 0.8, 0.2]], ['3-hub', [-50, -26, 40, 1.9, 0.15]], ['4-tunnel', [-50, -2.9, 45, -1.57, 0]], ['5-kitchen', [30, 0, 30, -0.5, 0.35]], ['6-under-sofa', [-40, 0, -4, 3.14, 0.05]], ['7-living', [-30, 0, -45, 0, 0.3]], ['8-yard', [40, 0, 90, 3.14, 0.25]], ['9-basement', [0, -26, -20, 3.4, 0.3]]]);
for (const [name, at] of spots) {
  if (at) await page.evaluate(a => { KIT.game.me.teleport(a[0], a[1] + 0.3, a[2]); KIT.game.yaw = a[3]; KIT.game.pitch = a[4]; }, at);
  await page.waitForTimeout(1500); await page.screenshot({ path: `${OUT}/${role}-${name}.png` });
  console.log(name, await page.evaluate(() => [document.getElementById('ax-room').textContent, KIT.game.lastDraws, KIT.game.me.grounded].join(' | ')));
}
console.log('errors:', errors.length ? errors.join(' | ') : 'none');
await browser.close(); http.close(); peer.kill();

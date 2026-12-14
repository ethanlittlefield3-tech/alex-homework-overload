// ---------- floor plans: each storey from straight above, to check a layout. node tests/plan.mjs (after npm run build) ----------
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { serve } from '../tools/serve.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const OUT = process.env.OUT || 'tests/out/plan'; mkdirSync(OUT, { recursive: true });
const http = serve('dist', 8094);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 640, height: 400 } })).newPage();
page.on('pageerror', e => console.log('[pageerror]', e.message)); page.on('console', m => { if (m.type() === 'warning' && /house|game/.test(m.text())) console.log('[page]', m.text()); });
await page.addInitScript(() => localStorage.setItem('nk-quality', 'low'));
await page.goto('http://127.0.0.1:8094/?nosplash=1&head=0&nofs=1&net=local&turn=off&autohost=1&name=Plan&code=PLANS');
await page.waitForFunction(() => window.KIT && KIT.net.code, null, { timeout: 60000 });
await page.click('#nk-start', { force: true }); await page.waitForFunction(() => KIT.game.running, null, { timeout: 60000 });
await page.evaluate(() => KIT.game.begin()); await page.waitForFunction(() => KIT.game.me, null, { timeout: 30000 });
await page.evaluate(() => KIT.game.house.ready); await page.waitForTimeout(3000);
await page.evaluate(() => { KIT.game.running = false; });
const k = +(process.env.K || 8);
for (const [name, y0, y1, b] of [['basement', -26.5, -4, [-70, 70, -50, 50]], ['ground', -0.5, 24.5, [-70, 124, -52, 52]], ['upstairs', 28.3, 53, [-70, 70, -50, 50]], ['attic', 54.8, 65.5, [-22, 22, -8, 34]]]) {
  if (process.argv[2] && process.argv[2] !== name) continue;
  // the picture from above, then the walls (anything solid at head height for both sizes) drawn over it in black
  const url = await page.evaluate(async ([y0, y1, b, k]) => { const img = new Image(); img.src = KIT.game.planView(y0, y1, b, k); await img.decode();
    const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const c = cv.getContext('2d'); c.drawImage(img, 0, 0);
    const mid = y0 + 12; KIT.physics.world.forEachCollider(col => { if (col.shape.type !== 1 || col.collisionGroups() !== 0xffffffff) return; const h = col.shape.halfExtents, t = col.translation(); if (t.y - h.y > mid - 6 || t.y + h.y < mid + 6 || Math.min(h.x, h.z) > 1.6) return;
      c.fillStyle = 'rgba(0,0,0,0.85)'; c.fillRect((t.x - h.x - b[0]) * k, (t.z - h.z - b[2]) * k, h.x * 2 * k, h.z * 2 * k); });
    c.strokeStyle = 'rgba(255,255,255,0.25)'; c.fillStyle = '#fff'; c.font = '11px sans-serif'; for (let x = Math.ceil(b[0] / 10) * 10; x < b[1]; x += 10) { c.strokeRect((x - b[0]) * k, 0, 0.5, 6); c.fillText(x, (x - b[0]) * k + 2, 10); } for (let z = Math.ceil(b[2] / 10) * 10; z < b[3]; z += 10) { c.strokeRect(0, (z - b[2]) * k, 6, 0.5); c.fillText(z, 8, (z - b[2]) * k + 4); }
    return cv.toDataURL('image/png'); }, [y0, y1, b, k]);
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(url.split(',')[1], 'base64')); console.log(name);
}
// things standing in each other: pairs of floor-standing props whose boxes overlap by more than a sliver
console.log(await page.evaluate(() => { const P = KIT.game.house.props.filter(p => !p.onTop && p.kind !== 'none'), out = [];
  for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { const a = P[i].box, b = P[j].box; const ox = Math.min(a.max.x, b.max.x) - Math.max(a.min.x, b.min.x), oy = Math.min(a.max.y, b.max.y) - Math.max(a.min.y, b.min.y), oz = Math.min(a.max.z, b.max.z) - Math.max(a.min.z, b.min.z);
    if (ox > 0.3 && oy > 0.3 && oz > 0.3) out.push(`${P[i].name} x ${P[j].name} at ${((a.min.x + a.max.x) / 2).toFixed(0)},${((a.min.z + a.max.z) / 2).toFixed(0)} (${ox.toFixed(1)} x ${oz.toFixed(1)})`); }
  return out.length ? 'OVERLAPS:\n' + out.join('\n') : 'no overlaps'; }));
console.log('props:', await page.evaluate(() => KIT.game.house.props.length), 'draws:', await page.evaluate(() => KIT.game.lastDraws));
await browser.close(); http.close();

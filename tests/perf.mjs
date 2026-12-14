// ---------- where the time goes: loading and playing, measured on one page. node tests/perf.mjs [toy|alex] (after npm run build) ----------
// Prints every stall of the page's main thread over 50 ms (with when it happened), shader programs built, requests made,
// and what one frame draws. Headless Chromium draws in software, so judge by stalls, programs, draw calls and triangles, not fps.
import { createRequire } from 'node:module';
import { serve } from '../tools/serve.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const PORT = 8091, role = process.argv[2] || 'toy';
const http = serve('dist', PORT); await new Promise(r => setTimeout(r, 500));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 640, height: 400 } })).newPage();
page.on('pageerror', e => console.log('[pageerror]', e.message));
let reqs = 0, bytes = 0; page.on('response', async r => { reqs++; try { bytes += +(r.headers()['content-length'] || 0); } catch { } });
await page.addInitScript(quality => {
  window.__perf = { stalls: [], links: [], marks: [] };
  new PerformanceObserver(l => { for (const e of l.getEntries()) __perf.stalls.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ entryTypes: ['longtask'] });
  const L = WebGL2RenderingContext.prototype.linkProgram; WebGL2RenderingContext.prototype.linkProgram = function (p) { __perf.links.push(Math.round(performance.now())); return L.call(this, p); };
  window.__mark = n => __perf.marks.push([n, Math.round(performance.now())]);
  localStorage.setItem('nk-quality', quality);
}, process.env.Q || 'med'); // Q=low|med|high
await page.goto(`http://127.0.0.1:${PORT}/?nosplash=1&head=0&nofs=1&net=local&turn=off&autohost=1&name=Perf&code=PERFS`);
await page.waitForFunction(() => window.KIT && KIT.net.code, null, { timeout: 60000 });
await page.evaluate(() => __mark('lobby')); await page.click('#nk-start', { force: true });
await page.waitForFunction(() => KIT.game.running, null, { timeout: 120000 });
await page.evaluate(async () => { await KIT.game.house.ready; __mark('loaded'); }); await page.waitForTimeout(3000);
if (role === 'alex') { await page.evaluate(() => KIT.game.claimAlex()); await page.waitForTimeout(300); }
await page.evaluate(() => { __mark('begin'); KIT.game.begin(); });
await page.waitForFunction(() => KIT.game.me, null, { timeout: 60000 });
await page.evaluate(async () => { __mark('in house'); await KIT.game.house.ready; __mark('furniture ready'); });
await page.waitForTimeout(5000); await page.evaluate(() => __mark('settled'));
// play: walk about, look around, and (ALEX) switch the flashlight
await page.keyboard.down('KeyW'); for (let i = 0; i < 6; i++) { await page.evaluate(i => { KIT.game.yaw += 1.1; }, i); await page.waitForTimeout(1500); if (role === 'alex') await page.keyboard.press('KeyF'); }
await page.keyboard.up('KeyW'); await page.evaluate(() => __mark('played'));
const out = await page.evaluate(() => { const r = KIT.renderer || null; const G = KIT.game; let meshes = 0, tris = 0, mats = new Set(), lights = 0;
  G.scene.traverse(o => { if (o.isMesh && o.visible) { meshes++; tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => mats.add(m)); } if (o.isLight && o.visible) lights++; });
  return { log: G.loadLog, perf: __perf, meshes, tris: Math.round(tris), mats: mats.size, lights, draws: G.lastDraws, info: G.info || null }; });
const { perf } = out; const at = n => (perf.marks.find(m => m[0] === n) || [0, 0])[1];
console.log('marks (ms):', perf.marks.map(m => m.join(' ')).join(' | '));
const span = (a, b) => { const s = perf.stalls.filter(([t]) => t >= at(a) && t < at(b)); return `${s.length} stalls, ${s.reduce((x, [, d]) => x + d, 0)} ms in all, longest ${Math.max(0, ...s.map(([, d]) => d))} ms; ${perf.links.filter(t => t >= at(a) && t < at(b)).length} shader programs built`; };
console.log('load steps (ms):', (out.log || []).map(m => m.join(' ')).join(' | '));
console.log('stalls before play:', perf.stalls.filter(([t]) => t >= at('lobby') && t < at('settled')).map(([t, d]) => `${d} at ${t}`).join(', '));
console.log('loading  (start pressed -> house ready):', span('lobby', 'loaded'));
console.log('pick screen and Begin:               ', span('loaded', 'furniture ready'));
console.log('settling (5 s after):               ', span('furniture ready', 'settled'));
console.log('playing  (9 s of walking and turning):', span('settled', 'played'));
{ const s = perf.stalls.filter(([t]) => t >= at('settled')).map(x => x[1]).sort((a, b) => a - b); console.log(`frames while playing: ${s.length} over 50 ms, median ${s[s.length >> 1] || 0} ms, longest ${s[s.length - 1] || 0} ms (software drawing: compare runs, not machines)`); }
console.log(`scene: ${out.meshes} meshes, ${out.tris} triangles, ${out.mats} materials, ${out.lights} lights, ${out.draws} draw calls a frame; ${reqs} requests, ${(bytes / 1e6).toFixed(1)} MB`);
await browser.close(); http.close();

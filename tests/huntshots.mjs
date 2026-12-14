// ---------- pictures of the hunt, for checking the look: node tests/huntshots.mjs (after npm run build). Writes tests/out/hs-*.png ----------
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { serve } from '../tools/serve.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const PORT = 8092, CODE = 'SHOTQ', Q = process.env.Q || 'med';
const BASE = `http://127.0.0.1:${PORT}/?nosplash=1&head=0&nofs=1&peerhost=127.0.0.1&peerport=9000&turn=off`;
mkdirSync('tests/out', { recursive: true });
const peer = spawn(process.execPath, ['tools/peerserver.cjs'], { stdio: 'ignore' }); const http = serve('dist', PORT);
await new Promise(r => setTimeout(r, 800));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
async function open(url) {
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
  await ctx.addInitScript(q => localStorage.setItem('nk-quality', q), Q);
  const page = await ctx.newPage(); page.on('pageerror', e => console.log('page error:', e.message)); page.setDefaultTimeout(90000);
  await page.goto(url, { timeout: 120000 }); await page.waitForFunction(() => window.KIT && KIT.net, null, { timeout: 120000 }); return page;
}
const waitFor = async (page, fn, arg, ms = 60000) => { try { await page.waitForFunction(fn, arg, { timeout: ms, polling: 100 }); return true; } catch { return false; } };
const kit = (page, fn, arg) => page.evaluate(fn, arg);
const tap = async (page, key, ms = 500) => { await page.keyboard.down(key); await page.waitForTimeout(ms); await page.keyboard.up(key); };
const put = (page, at, look) => kit(page, ([at, look]) => { const G = KIT.game; G.me.teleport(at[0], at[1], at[2]); if (look) { const eye = G.sizes[G.role].eye, dx = look[0] - at[0], dy = look[1] - (at[1] + eye), dz = look[2] - at[2]; G.yaw = Math.atan2(-dx, -dz); G.pitch = Math.atan2(dy, Math.hypot(dx, dz)); } }, [at, look]);
const shot = async (page, name, wait = 2500) => { await page.bringToFront(); await page.waitForTimeout(wait); await page.screenshot({ path: `tests/out/hs-${name}.png` }); console.log('shot', name); };
try {
  const alex = await open(`${BASE}&autohost=1&name=Alex&code=${CODE}`); await waitFor(alex, c => KIT.net.code === c, CODE);
  const a = await open(`${BASE}&room=${CODE}&autojoin=1&name=Ann`), b = await open(`${BASE}&room=${CODE}&autojoin=1&name=Bo`), all = [alex, a, b];
  await Promise.all(all.map(p => waitFor(p, () => KIT.net.players.size === 3)));
  await alex.click('#nk-start', { force: true });
  await Promise.all(all.map(p => waitFor(p, () => KIT.game.running && KIT.game.loaded, null, 240000)));
  await kit(alex, () => KIT.game.claimAlex()); await Promise.all(all.map(p => waitFor(p, () => !!KIT.game.roles.alex)));
  await kit(alex, () => KIT.game.begin()); await Promise.all(all.map(p => waitFor(p, () => KIT.game.phase === 'play' && !!KIT.game.me)));
  const idA = await kit(a, () => KIT.net.myId);
  for (const p of all) await kit(p, () => { KIT.game.hunt.rules.hold = 900; }); // pictures take a while: nobody wriggles free meanwhile
  await waitFor(alex, () => KIT.game.hunt.decoys.length > 10);
  // a decoy, from a toy's eye and from ALEX's
  const d = await kit(alex, () => { const D = KIT.game.hunt.decoys.filter(d => Math.abs(d.raw[1]) < 1); const x = D[0] || KIT.game.hunt.decoys[0]; return x.raw.slice(0, 3); });
  await put(b, [d[0] + 2.2, d[1] + 0.1, d[2] + 1.2], [d[0], d[1] + 0.5, d[2]]); await shot(b, '1-decoy-toy-view');
  await put(alex, [d[0] + 7, d[1] + 0.2, d[2] + 5], [d[0], d[1] + 0.5, d[2]]); await shot(alex, '2-decoy-alex-view');
  // a toy in reach, the grab, the toy in hand
  await put(a, [0, 0.1, -30], [0, 9, -36]); await put(b, [6, 0.1, -24], [0, 12, -36]); await put(alex, [0, 0.2, -36], [0, 0.5, -30]); await shot(alex, '3-alex-aims');
  await shot(a, '4-toy-sees-alex', 800);
  await alex.bringToFront(); await tap(alex, 'KeyE'); await waitFor(a, () => KIT.game.hunt.mine().s === 'held'); await shot(a, '5-toy-held', 1500); await shot(b, '6-friend-sees-catch', 800); await shot(alex, '7-alex-holding', 800);
  // the jar
  await put(alex, [36, 0.2, 15], [36, 9, 24]); await shot(alex, '8-alex-at-jar');
  await tap(alex, 'KeyE'); await waitFor(a, () => KIT.game.hunt.mine().s === 'jar'); await shot(a, '9-in-the-jar', 2000);
  await put(b, [39.3, 8.4, 24], [36, 9, 24]); await shot(b, '10-friend-at-lid');
  await put(alex, [36, 0.2, 12], [36, 9, 24]); await shot(alex, '11-alex-sees-jar');
  // freeze
  await b.bringToFront(); await b.keyboard.down('KeyQ'); await shot(b, '12-frozen', 1500); await b.keyboard.up('KeyQ');
  // ALEX looks under a bed
  await put(alex, [-40, 28.8, -6], [-40, 29, -30]); await kit(alex, () => { KIT.game.pitch = 0; }); await alex.bringToFront(); await alex.keyboard.down('KeyC'); await shot(alex, '13-alex-looks-under', 6000); console.log('eye height', await kit(alex, () => KIT.game.eyeH)); await alex.keyboard.up('KeyC');
  // rescue, then eaten
  await b.bringToFront(); await b.keyboard.down('KeyE'); await waitFor(a, () => KIT.game.hunt.mine().s === 'free', null, 240000); await b.keyboard.up('KeyE');
  await put(b, [40, 28.8, 30]); await put(a, [0, 0.1, -30]); await put(alex, [0, 0.2, -36], [0, 0.5, -30]); await alex.bringToFront(); await alex.waitForTimeout(2500);
  await tap(alex, 'KeyE'); await waitFor(a, () => KIT.game.hunt.mine().s === 'eaten'); await shot(a, '14-eaten', 600); await shot(b, '15-friend-told', 300); await waitFor(a, () => !!KIT.game.hunt.watchId, null, 120000); await shot(a, '16-watching', 3000);
  await put(b, [0, 0.1, -30]); await put(alex, [0, 0.2, -36], [0, 0.5, -30]); await alex.bringToFront(); await alex.waitForTimeout(2500); await tap(alex, 'KeyE');
  await put(alex, [36, 0.2, 15], [36, 9, 24]); await alex.waitForTimeout(2500); await tap(alex, 'KeyE');
  await waitFor(alex, () => !!document.getElementById('nk-results'), null, 30000); await shot(alex, '17-results', 1500); await shot(b, '18-results-toy', 500);
} catch (e) { console.log('stopped:', e.message.split('\n')[0]); }
await browser.close(); http.close(); peer.kill(); process.exit(0);

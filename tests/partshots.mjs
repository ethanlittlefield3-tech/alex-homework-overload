// ---------- pictures of the parts and the build: node tests/partshots.mjs (after npm run build). Writes tests/out/ps-*.png ----------
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { serve } from '../tools/serve.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const PORT = 8097, CODE = "PSHOT", Q = process.env.Q || 'med';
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
const shot = async (page, name, wait = 2500) => { await page.bringToFront(); await page.waitForTimeout(wait); await page.screenshot({ path: `tests/out/ps-${name}.png` }); console.log('shot', name); };
try {
  const alex = await open(`${BASE}&autohost=1&name=Alex&code=${CODE}`); await waitFor(alex, c => KIT.net.code === c, CODE);
  const a = await open(`${BASE}&room=${CODE}&autojoin=1&name=Ann`), b = await open(`${BASE}&room=${CODE}&autojoin=1&name=Bo`), all = [alex, a, b];
  await Promise.all(all.map(p => waitFor(p, () => KIT.net.players.size === 3)));
  await alex.click('#nk-start', { force: true });
  await Promise.all(all.map(p => waitFor(p, () => KIT.game.running && KIT.game.loaded, null, 240000)));
  await kit(alex, () => KIT.game.claimAlex()); await Promise.all(all.map(p => waitFor(p, () => !!KIT.game.roles.alex)));
  await kit(alex, () => KIT.game.begin()); await Promise.all(all.map(p => waitFor(p, () => KIT.game.phase === 'play' && !!KIT.game.me && KIT.game.parts.sent)));
  for (const p of all) await kit(p, () => { KIT.game.hunt.rules.hold = 900; });
  await kit(alex, () => KIT.game.parts.force([0, 1, 1, 0, 0, 1, 0, 0, 0])); await Promise.all(all.map(p => waitFor(p, () => KIT.game.parts.pick.join('') === '011001000')));
  const pos = i => kit(alex, i => KIT.game.parts.pos[i], i), reach = i => kit(alex, i => KIT.game.parts.reachAt(i), i);
  await put(alex, [40, 28.8, 30]);
  // the fan with the motor in it, and its power strip
  let q = await pos(2); await put(b, [q[0] + 7, q[1] + 0.1, q[2] + 8], [q[0] + 1, q[1] + 2.2, q[2]]); await shot(b, '1-fan');
  // the locked drawer
  q = await pos(3); await put(b, [q[0] - 4, q[1] + 0.1, q[2] + 3], [q[0] + 0.7, q[1] + 3, q[2]]); await shot(b, '2-drawer');
  // the robot in the attic
  q = await pos(4); await put(b, [q[0] + 3, q[1] + 0.1, q[2] + 8], [q[0], q[1] + 2.5, q[2]]); await shot(b, '3-robot');
  // the rotor blades on the floor
  q = await reach(0); await put(b, [q[0] + 3, q[1] + 0.1, q[2] + 2], [q[0], q[1] + 0.5, q[2]]); await shot(b, '4-rotor');
  // two toys carrying the body shell, seen by ALEX
  q = await reach(5); await put(a, [q[0] + 1.5, q[1] + 0.1, q[2]]); await waitFor(a, () => /Lift/.test(KIT.game.parts.text)); await tap(a, 'KeyE');
  await put(b, [q[0] - 1.5, q[1] + 0.1, q[2]]); await waitFor(b, () => /Help/.test(KIT.game.parts.text)); await tap(b, 'KeyE');
  await waitFor(alex, () => KIT.game.parts.st.it[5].by.length === 2);
  await put(a, [q[0] - 4, q[1] + 0.1, q[2] + 1]); await put(b, [q[0] - 4, q[1] + 0.1, q[2] - 1.5]);
  await put(alex, [q[0] + 14, q[1] + 0.2, q[2] + 6], [q[0] - 4, q[1] + 1, q[2]]); await shot(alex, '5-carry-alex-view', 3500);
  // the hideout: the chopper half built, from a toy's eye
  await kit(alex, () => { const P = KIT.game.parts; P.st.it.forEach((x, i) => { if (i === 5 || i === 6 || i === 1) { x.s = 'built'; x.by = []; } else if (i === 0 || i === 2) { x.s = 'hub'; x.by = []; x.b = i === 0 ? 0.6 : 0; } }); P.push(); });
  await put(a, [-49, -25.9, 40], [-56, -24.3, 29.6]); await shot(a, '6-hideout-build', 3500);
  // the chopper whole: both toys hitch up, the wall panel crashes down
  await kit(alex, () => { const P = KIT.game.parts; P.st.it.forEach((x, i) => { if (i < 8) { x.s = 'built'; x.by = []; } }); P.push(); });
  await waitFor(a, () => KIT.game.haul.ph === 'hitch');
  const fr = await kit(alex, () => KIT.game.haul.front());
  for (const [p, dz] of [[a, 0.5], [b, -0.5]]) { await put(p, [fr[0] + 0.6, fr[1] + 0.2, fr[2] + dz]); await waitFor(p, () => /Hitch up/.test(KIT.game.haul.text)); await tap(p, 'KeyE'); await waitFor(p, () => KIT.game.haul.hitch.includes(KIT.net.myId)); }
  await waitFor(a, () => KIT.game.haul.ph === 'haul' && Math.abs(KIT.game.house.panel.g.rotation.z) > 1.5);
  await put(alex, [-26, -25.8, 30], [-44, -21, 29.6]); await shot(alex, '7-crash-alex-view', 3500);
  // in harness, looking back at the trailer
  await kit(a, () => { KIT.game.yaw = Math.PI / 2; KIT.game.pitch = -0.05; }); await shot(a, '8-harness', 3000);
  // out on the lawn, the solar bar filling
  await kit(alex, () => { KIT.game.haul.place(45, 0, 64, 0); }); await waitFor(a, () => KIT.game.haul.solar > 0.02, null, 90000);
  await kit(b, () => { KIT.game.yaw = 0; KIT.game.pitch = 0.05; }); await shot(b, '9-lawn', 3000);
  // lift-off
  await kit(alex, () => { KIT.game.haul.solar = 0.999; }); await waitFor(b, () => KIT.game.haul.liftT > 3.2, null, 90000); await shot(b, '10-liftoff', 200);
} catch (e) { console.log('error', e.message); }
await browser.close(); http.close(); peer.kill(); process.exit(0);

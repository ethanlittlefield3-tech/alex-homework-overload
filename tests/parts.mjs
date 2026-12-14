// ---------- parts and build, played by three headless players: ALEX (the host) and two toys. node tests/parts.mjs (after npm run build) ----------
// Checks the chopper's parts: shuffled spots the same everywhere, carrying alone and together, the laundry chute, the side tasks
// (the fan's plug, the drawer key, prying the robot), building at the pad, the chopper ready to haul, and sunrise.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { serve } from '../tools/serve.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const PORT = 8096, CODE = 'PARTQ', SLOW = Math.max(1, +process.env.TEST_SLOW || 1);
const BASE = `http://127.0.0.1:${PORT}/?nosplash=1&head=0&nofs=1&peerhost=127.0.0.1&peerport=9000&turn=off`;
const VIEW = (process.env.TEST_VIEW || '').split('x').map(Number);
mkdirSync('tests/out', { recursive: true });
const peer = spawn(process.execPath, ['tools/peerserver.cjs'], { stdio: 'ignore' }); const http = serve('dist', PORT);
await new Promise(r => setTimeout(r, 800));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const results = [], errors = []; const ok = (name, pass, info = '') => { results.push({ name, pass }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${info !== '' ? '  (' + info + ')' : ''}`); };
async function open(name, url) {
  const ctx = await browser.newContext({ viewport: { width: VIEW[0] || 320, height: VIEW[1] || 200 } });
  await ctx.addInitScript(() => { localStorage.setItem('nk-quality', 'low'); window.__links = 0; const L = WebGL2RenderingContext.prototype.linkProgram; WebGL2RenderingContext.prototype.linkProgram = function (p) { window.__links++; return L.call(this, p); }; });
  const page = await ctx.newPage(); page.on('pageerror', e => errors.push(`${name}: ${e.message}`)); page.setDefaultTimeout(30000 * SLOW);
  await page.goto(url, { timeout: 60000 * SLOW }); await page.waitForFunction(() => window.KIT && KIT.net, null, { timeout: 60000 * SLOW }); return page;
}
const waitFor = async (page, fn, arg, ms = 30000) => { try { await page.waitForFunction(fn, arg, { timeout: ms * SLOW, polling: 100 }); return true; } catch { return false; } };
const kit = (page, fn, arg) => page.evaluate(fn, arg);
const frames = (page, n = 2) => page.evaluate(n => new Promise(r => { const f = () => (--n <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
const tap = async (page, key, ms = 350) => { await page.keyboard.down(key); await Promise.all([page.waitForTimeout(ms * SLOW), frames(page)]); await page.keyboard.up(key); };
const put = (page, at) => kit(page, at => { KIT.game.me.teleport(at[0], at[1], at[2]); KIT.game.mv.teleported && KIT.game.mv.teleported(); }, at);
const st = (page, i) => kit(page, i => { const x = KIT.game.parts.st.it[i]; return { s: x.s, by: x.by || [], b: x.b || 0, x: x.x, y: x.y, z: x.z }; }, i);
const prompt = (page, re) => waitFor(page, re => new RegExp(re).test(KIT.game.parts.text), re, 20000);
const I = { rotor: 0, tail: 1, motor: 2, battery: 3, board: 4, shell: 5, skids: 6, remote: 7, key: 8 };

try {
  const alex = await open('alex', `${BASE}&autohost=1&name=Alex&code=${CODE}`);
  await waitFor(alex, c => KIT.net.code === c, CODE);
  const a = await open('toyA', `${BASE}&room=${CODE}&autojoin=1&name=Ann`), b = await open('toyB', `${BASE}&room=${CODE}&autojoin=1&name=Bo`);
  const all = [alex, a, b], toys = [a, b];
  await Promise.all(all.map(p => waitFor(p, () => KIT.net.players.size === 3)));
  await alex.click('#nk-start', { force: true });
  await Promise.all(all.map(p => waitFor(p, () => KIT.game.running && KIT.game.loaded, null, 120000)));
  await kit(alex, () => KIT.game.claimAlex()); await Promise.all(all.map(p => waitFor(p, () => !!KIT.game.roles.alex)));
  await kit(alex, () => KIT.game.begin());
  await Promise.all(all.map(p => waitFor(p, () => KIT.game.phase === 'play' && !!KIT.game.me && KIT.game.parts.sent)));
  console.log('  frames a second:', (await Promise.all(all.map(p => p.evaluate(() => new Promise(r => { let n = 0; const t0 = performance.now(), f = () => { n++; performance.now() - t0 < 3000 ? requestAnimationFrame(f) : r((n / 3).toFixed(1)); }; requestAnimationFrame(f); }))))).join(', '));
  const [idA, idB] = await Promise.all([a, b].map(p => kit(p, () => KIT.net.myId)));
  await kit(alex, () => { KIT.game.hunt.rules.hold = 300; });

  // ---- where the parts are ----
  const picks = await Promise.all(all.map(p => kit(p, () => JSON.stringify([KIT.game.parts.pick, KIT.game.parts.pos]))));
  const pk = JSON.parse(picks[0])[0], valid = pk.every((k, i) => k >= 0 && k < 3);
  ok('Every part and the drawer key lie at one of their spots, the same spot on every screen', valid && picks[0] === picks[1] && picks[1] === picks[2] && (await kit(a, () => KIT.game.parts.st.it.every(x => x.s === 'spot'))), pk.join(''));
  const offs = await kit(alex, () => KIT.game.parts.check()), bad = offs.flatMap((r, i) => r.map((d, j) => [i, j, d])).filter(([, , d]) => Math.abs(d) > 1.2);
  ok('Every spot is on a floor a toy can stand on, not on top of furniture', bad.length === 0, bad.map(([i, j, d]) => `${i}.${j}:${d}`).join(' ') || 'all within 1.2');
  const links0 = await Promise.all(all.map(p => kit(p, () => window.__links)));
  // the same layout every run from here on: the shell in the basement near the hideout, the fan in the study, the robot under the hatch
  await kit(alex, () => KIT.game.parts.force([0, 1, 1, 0, 0, 1, 0, 0, 0]));
  await Promise.all(all.map(p => waitFor(p, () => KIT.game.parts.pick.join('') === '011001000')));
  await kit(alex, () => Object.assign(KIT.game.parts.rules, { build: 2.5, pry: 2 }));
  const reach = i => kit(alex, i => KIT.game.parts.reachAt(i), i);

  // ---- a light part: take it, carry it home ----
  await put(alex, [40, 28.8, 30]);
  let q = await reach(I.rotor); await put(a, [q[0] + 1.2, q[1] + 0.1, q[2]]);
  const takeSays = await prompt(a, 'Take the rotor'); await tap(a, 'KeyE');
  const held = await Promise.all(all.map(p => waitFor(p, ([i, id]) => { const x = KIT.game.parts.st.it[i]; return x.s === 'held' && x.by[0] === id; }, [I.rotor, idA], 15000)));
  const rides = await waitFor(b, ([i, id]) => { const g = KIT.game.parts.items[i].g, P = KIT.game.players.get(id); return g.visible && P && g.position.distanceTo(P.g.position) < 1.5; }, [I.rotor, idA], 15000);
  ok('A toy takes a light part and everyone sees it riding on that toy\'s back', takeSays && held.every(Boolean) && rides, `says ${takeSays}, ${held.map(Number).join('')}, rides ${rides}`);
  await put(a, [-56, -25.9, 40]);
  const home1 = await Promise.all(all.map(p => waitFor(p, i => KIT.game.parts.st.it[i].s === 'hub', I.rotor, 15000)));
  ok('Carried into the hideout, the part lands by the build pad on every screen', home1.every(Boolean), home1.map(Number).join(''));

  // ---- the laundry chute: drop a part in upstairs, it lands in the basement and ALEX hears it ----
  q = await reach(I.tail); await put(b, [q[0] + 1.2, q[1] + 0.1, q[2]]); await prompt(b, 'Take the tail'); await tap(b, 'KeyE');
  await waitFor(b, ([i, id]) => KIT.game.parts.st.it[i].by[0] === id, [I.tail, idB], 15000);
  const seen0 = await kit(alex, () => KIT.game.hunt.seen);
  await kit(b, () => { KIT.game.me.teleport(10, 28.8, -46); }); await kit(b, () => KIT.net.send({ t: 'pdrop', p: [10, 30, -46] }));
  const chute = await Promise.all(all.map(p => waitFor(p, i => { const x = KIT.game.parts.st.it[i]; return x.s === 'down' && x.y < -20; }, I.tail, 15000)));
  const heardChute = await waitFor(alex, n => KIT.game.hunt.seen > n, seen0, 15000);
  ok('A part dropped down the laundry chute lands in the basement, and ALEX hears it from upstairs', chute.every(Boolean) && heardChute, `${chute.map(Number).join('')} heard ${heardChute} y ${(await st(alex, I.tail)).y}`);

  // ---- a heavy part: one toy can't move it, two can ----
  q = await reach(I.shell); await put(a, [q[0] + 1.5, q[1] + 0.1, q[2]]);
  const liftSays = await prompt(a, 'Lift the body shell'); await tap(a, 'KeyE');
  await waitFor(alex, ([i, id]) => KIT.game.parts.st.it[i].by.includes(id), [I.shell, idA], 15000);
  const s0 = await st(alex, I.shell); await put(a, [q[0] + 3.5, q[1] + 0.1, q[2] + 1]); await alex.waitForTimeout(1500 * SLOW); await frames(alex, 4);
  const s1 = await st(alex, I.shell), stays = Math.hypot(s1.x - s0.x, s1.z - s0.z) < 0.3 && s1.s === 'held';
  const tooHeavy = await waitFor(a, () => /too heavy/.test(document.getElementById('ax-pnote').textContent), null, 10000);
  await put(b, [q[0] + 2.5, q[1] + 0.1, q[2] - 1]); const helpSays = await prompt(b, 'Help carry'); await tap(b, 'KeyE');
  const two = await waitFor(alex, i => KIT.game.parts.st.it[i].by.length === 2, I.shell, 15000);
  // walk them both, a few steps at a time, into the hideout through its door from the basement
  let cx = q[0] + 3, cz = q[2]; const tx = -52, tz = 35.2;
  for (let k = 1; k <= 20 && two; k++) {
    const nx = cx + (tx - cx) * Math.min(1, 3 / Math.hypot(tx - cx, tz - cz)), nz = cz + (tz - cz) * Math.min(1, 3 / Math.hypot(tx - cx, tz - cz)); cx = nx; cz = nz;
    await Promise.all([put(a, [cx, -25.9, cz + 0.8]), put(b, [cx, -25.9, cz - 0.8])]);
    await waitFor(alex, ([i, x, z]) => { const s = KIT.game.parts.st.it[i]; return s.s === 'hub' || Math.hypot(s.x - x, s.z - z) < 1; }, [I.shell, cx, cz], 10000);
    if ((await st(alex, I.shell)).s === 'hub' || Math.hypot(cx - tx, cz - tz) < 0.5) break;
  }
  const home2 = await Promise.all(all.map(p => waitFor(p, i => KIT.game.parts.st.it[i].s === 'hub', I.shell, 15000)));
  ok('A heavy part stays put with one toy holding it, and moves when a second toy helps carry it home', liftSays && stays && tooHeavy && helpSays && two && home2.every(Boolean), `lift ${liftSays}, stays ${stays}, told ${tooHeavy}, help ${helpSays}, two ${two}, home ${home2.map(Number).join('')}`);

  // ---- the fan: the motor can't be taken while it runs; pull the plug, then it can ----
  q = await reach(I.motor); await put(a, [q[0] + 1.2, q[1] + 0.1, q[2] + 1.2]); await frames(a, 3);
  const noTake = !(await kit(a, () => /Take|Lift/.test(KIT.game.parts.text))) && await waitFor(a, () => /plug/.test(document.getElementById('ax-pnote').textContent + KIT.game.parts.text), null, 10000);
  await put(a, [q[0] + 5.5, q[1] + 0.1, q[2] + 3]); const plugSays = await prompt(a, 'plug'); await tap(a, 'KeyE');
  const off = await Promise.all(all.map(p => waitFor(p, () => KIT.game.parts.st.fan === 0, null, 15000)));
  await put(a, [q[0] + 1.2, q[1] + 0.1, q[2] + 1.2]); const motorSays = await prompt(a, 'Lift the motor');
  ok('The motor sits in a running fan until a toy pulls its plug at the power strip; then it can be lifted', noTake && plugSays && off.every(Boolean) && motorSays, `blocked ${noTake}, plug ${plugSays}, off ${off.map(Number).join('')}, lift ${motorSays}`);

  // ---- the drawer: locked until the key from the bathroom opens it ----
  q = await reach(I.battery); await put(b, [q[0] - 0.6, q[1] + 0.1, q[2]]); await frames(b, 3);
  const locked = await waitFor(b, () => /locked/.test(document.getElementById('ax-pnote').textContent), null, 10000) && !(await kit(b, () => /battery/.test(KIT.game.parts.text)));
  const kq = await reach(I.key); await put(b, [kq[0] + 1.2, kq[1] + 0.1, kq[2]]); const keySays = await prompt(b, 'Take the drawer key'); await tap(b, 'KeyE');
  await waitFor(alex, ([i, id]) => KIT.game.parts.st.it[i].by[0] === id, [I.key, idB], 15000);
  const dp = await kit(alex, i => KIT.game.parts.pos[i], I.battery); await put(b, [dp[0], dp[1] + 0.1, dp[2]]); const unlockSays = await prompt(b, 'Unlock'); await tap(b, 'KeyE');
  const open1 = await Promise.all(all.map(p => waitFor(p, () => KIT.game.parts.st.drawer === 1, null, 15000)));
  q = await reach(I.battery); await put(b, [q[0] + 0.8, q[1] + 0.1, q[2]]); const batSays = await prompt(b, 'Take the battery');
  ok('The battery is locked in a drawer; the key from the bathroom opens it on every screen', locked && keySays && unlockSays && open1.every(Boolean) && batSays, `locked ${locked}, key ${keySays}, unlock ${unlockSays}, open ${open1.map(Number).join('')}, take ${batSays}`);

  // ---- the robot in the attic: hold to pry it open ----
  const rp = await kit(alex, i => KIT.game.parts.pos[i], I.board); await put(b, [rp[0], rp[1] + 0.1, rp[2] + 2.4]);
  const prySays = await prompt(b, 'pry'); await b.keyboard.down('KeyE');
  const pried = await Promise.all(all.map(p => waitFor(p, () => KIT.game.parts.st.robot >= 1, null, 40000))); await b.keyboard.up('KeyE');
  q = await reach(I.board); await put(b, [q[0] + 0.8, q[1] + 0.1, q[2]]); const boardSays = await prompt(b, 'Take the circuit board');
  ok('Holding the button at the broken robot in the attic pries it open, and the circuit board falls out', prySays && pried.every(Boolean) && boardSays, `pry ${prySays}, open ${pried.map(Number).join('')}, take ${boardSays}`);

  // ---- building at the pad: the chopper grows on every screen, and ALEX hears it ----
  await put(alex, [-20, -25.8, 20]); await alex.waitForTimeout(800 * SLOW); // ALEX in the basement, a wall away from the hideout
  const seen1 = await kit(alex, () => KIT.game.hunt.seen);
  await put(a, [-52, -25.9, 36]); const buildSays = await prompt(a, 'Hold to build'); await a.keyboard.down('KeyE');
  const built = await Promise.all(all.map(p => waitFor(p, () => KIT.game.parts.builtN() >= 2 && KIT.game.parts.built.filter(Boolean).filter(m => m.visible).length >= 2, null, 60000)));
  await a.keyboard.up('KeyE');
  const heardBuild = await waitFor(alex, n => KIT.game.hunt.seen > n, seen1, 15000);
  const clockOk = await waitFor(a, () => /2\/8/.test(document.getElementById('ax-round').textContent), null, 15000), clock = await kit(a, () => document.getElementById('ax-round').textContent); // the clock line redraws once a second
  ok('Toys hold the build button at the pad: each part goes onto the chopper on every screen, and ALEX hears the building', buildSays && built.every(Boolean) && heardBuild && clockOk, `says ${buildSays}, built ${built.map(Number).join('')}, heard ${heardBuild}, "${clock}"`);

  // ---- the chopper whole: the toys are told to hitch up (the haul itself is tests/haul.mjs) ----
  await kit(alex, () => { KIT.game.parts.st.it.forEach((x, i) => { if (i < 8) { x.s = 'built'; x.by = []; } }); KIT.game.parts.push(); });
  const ready = await Promise.all(all.map(p => waitFor(p, () => KIT.game.haul.ph === 'hitch' && KIT.game.parts.built.filter(Boolean).every(m => m.visible), null, 20000)));
  const told = await waitFor(a, () => /hitch up/i.test(document.body.textContent), null, 10000);
  ok('With all eight parts on, the chopper is whole on every screen and the toys are told to hitch up to the trailer', ready.every(Boolean) && told, `${ready.map(Number).join('')} told ${told}`);

  // ---- the sun comes up before they get it out: the toys lose; play again puts everything back ----
  await kit(alex, () => { KIT.game.parts.endAt = performance.now() + 1500; });
  const sun = await Promise.all(all.map(p => waitFor(p, () => !!document.getElementById('nk-results') && /sun came up/i.test(document.getElementById('nk-results').textContent), null, 40000)));
  const credit = await kit(alex, () => (document.getElementById('nk-results').textContent.match(/Parts/g) || []).length > 0);
  ok('When the clock reaches sunrise the toys lose on every screen, with their parts counted', sun.every(Boolean) && credit, sun.map(Number).join(''));
  await alex.waitForTimeout(1200 * SLOW); await alex.click('#nk-results [data-v="again"]', { force: true });
  await Promise.all(all.map(p => waitFor(p, () => KIT.game.phase === 'pick', null, 15000)));
  await alex.click('#ax-begin', { force: true });
  const fresh = await Promise.all(all.map(p => waitFor(p, () => KIT.game.phase === 'play' && KIT.game.parts.sent && KIT.game.parts.st.it.every(x => x.s === 'spot') && KIT.game.parts.st.fan === 1 && KIT.game.haul.ph === 'build' && KIT.game.parts.builtN() === 0, null, 20000)));
  ok('A new round puts every part back and the chopper back to a bare frame on every screen', fresh.every(Boolean), fresh.map(Number).join(''));
  const links1 = await Promise.all(all.map(p => kit(p, () => window.__links)));
  ok('None of it rebuilt a shader on anyone\'s screen', links1.every((n, i) => n === links0[i]), links1.map((n, i) => n - links0[i]).join(','));
} catch (e) { ok('The test ran to the end', false, e.message.split('\n')[0]); }
ok('No page threw an error', errors.length === 0, errors.join(' | '));
const pass = results.filter(r => r.pass).length; console.log(`\n${pass} of ${results.length} passed`);
await browser.close(); http.close(); peer.kill(); process.exit(pass === results.length ? 0 : 1);

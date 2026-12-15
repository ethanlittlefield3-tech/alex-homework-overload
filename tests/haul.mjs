// ---------- the drop and the haul, played by three headless players: ALEX (the host) and two toys. node tests/haul.mjs (after npm run build) ----------
// Checks hitching up, the wall panel crashing down once every free toy is on the harness, the team pulling the trailer (on the flat
// and up the basement stairs), a caught puller coming off the harness, the solar bar under the sky, and the lift-off win.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { serve } from '../tools/serve.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const PORT = 8090, CODE = 'HAULQ', SLOW = Math.max(1, +process.env.TEST_SLOW || 1);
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
  const [idA, idB] = await Promise.all([a, b].map(p => kit(p, () => KIT.net.myId)));
  const links0 = await Promise.all(all.map(p => kit(p, () => window.__links)));
  const H = (page, fn, arg) => kit(page, fn, arg);
  const tr = page => H(page, () => { const t = KIT.game.haul.show || KIT.game.haul.tr; return { x: t.x, y: t.y, z: t.z, h: t.h, ph: KIT.game.haul.ph, n: KIT.game.haul.hitch.length }; });
  const pull = async (yaw, until, arg = null, ms = 90000) => { // both toys face one way and hold forward until the host's trailer meets the condition
    await Promise.all(toys.map(p => H(p, y => { KIT.game.yaw = y; }, yaw)));
    await Promise.all(toys.map(p => p.keyboard.down('KeyW')));
    const timer = setInterval(async () => { try { console.log('   host:', await H(alex, () => { const h = KIT.game.haul, t = performance.now(); return JSON.stringify({ x: +h.tr.x.toFixed(2), y: +h.tr.y.toFixed(2), z: +h.tr.z.toFixed(2), v: +h.tr.v.toFixed(2), block: h.block, ph: h.ph, n: h.hitch.length, pulls: [...h.pulls.values()].map(p => [p.x, p.z, Math.round(t - p.t)]) }); }), ' toy:', await H(a, () => JSON.stringify({ mode: KIT.game.hunt.mode(), mv: [+KIT.game.mv.vx.toFixed(2), +KIT.game.mv.vz.toFixed(2)], yaw: +KIT.game.yaw.toFixed(2) }))); } catch {} }, 10000);
    const done = await waitFor(alex, until, arg, ms); clearInterval(timer);
    await Promise.all(toys.map(p => p.keyboard.up('KeyW'))); return done;
  };

  // ---- the chopper is finished: hitch up ----
  await put(alex, [40, 28.8, 30]); // ALEX upstairs, far from the hideout
  await kit(alex, () => { KIT.game.parts.st.it.forEach((x, i) => { if (i < 8) { x.s = 'built'; x.by = []; } }); KIT.game.parts.push(); });
  await Promise.all(all.map(p => waitFor(p, () => KIT.game.haul.ph === 'hitch')));
  const fr = await H(alex, () => KIT.game.haul.front());
  await put(a, [fr[0] + 0.6, fr[1] + 0.2, fr[2] + 0.5]);
  const hitchSays = await waitFor(a, () => /Hitch up/.test(KIT.game.haul.text), null, 20000); await tap(a, 'KeyE');
  const oneOn = await Promise.all(all.map(p => waitFor(p, id => KIT.game.haul.hitch.includes(id), idA, 15000)));
  await alex.waitForTimeout(800 * SLOW); await frames(alex, 3);
  const stillUp = await H(alex, () => KIT.game.haul.ph === 'hitch' && !!KIT.game.house.panel.body);
  const inSlot = await waitFor(a, () => { const s = KIT.game.haul.slot(0), f = KIT.game.me.feet(); return Math.hypot(s[0] - f.x, s[2] - f.z) < 1.2; }, null, 15000);
  ok('A toy at the front of the finished trailer hitches up and takes its place in the harness; the wall stays up while a free toy is not hitched', hitchSays && oneOn.every(Boolean) && stillUp && inSlot, `says ${hitchSays}, on ${oneOn.map(Number).join('')}, wall up ${stillUp}, in place ${inSlot}`);

  // ---- the last free toy hitches: the panel crashes down and ALEX hears it upstairs ----
  const seen0 = await H(alex, () => KIT.game.hunt.seen);
  await put(b, [fr[0] + 0.6, fr[1] + 0.2, fr[2] - 0.5]); await waitFor(b, () => /Hitch up/.test(KIT.game.haul.text), null, 20000); await tap(b, 'KeyE');
  const drop = await Promise.all(all.map(p => waitFor(p, () => KIT.game.haul.ph === 'haul' && !KIT.game.house.panel.body, null, 20000)));
  const fell = await Promise.all(toys.map(p => waitFor(p, () => Math.abs(KIT.game.house.panel.g.rotation.z) > 1.4, null, 20000)));
  const heard = await waitFor(alex, n => KIT.game.hunt.seen > n, seen0, 15000);
  const solarShown = await waitFor(a, () => [...document.querySelectorAll('.nk-bar')].some(b => /Solar/.test(b.textContent) && b.style.display !== 'none'), null, 10000);
  ok('When every free toy is hitched the wall panel crashes over on every screen, ALEX hears it from upstairs, and the solar bar shows', drop.every(Boolean) && fell.every(Boolean) && heard && solarShown, `${drop.map(Number).join('')} fell ${fell.map(Number).join('')} heard ${heard} bar ${solarShown}`);

  // ---- pulling together: out through the hole in the wall ----
  await H(alex, () => { KIT.game.haul.debug = true; }); const t0 = await tr(alex);
  const moved = await pull(-Math.PI / 2, x => KIT.game.haul.tr.x > x + 26, t0.x, 180000); // past where the basement's boxes stand
  await alex.waitForTimeout(600 * SLOW); await frames(a, 4);
  const t1 = await tr(alex), ta = await tr(a), tb = await tr(b);
  const same = [ta, tb].every(t => Math.hypot(t.x - t1.x, t.z - t1.z) < 1 && Math.abs(t.y - t1.y) < 0.5);
  const kept = await Promise.all(toys.map((p, k) => H(p, k => { const s = KIT.game.haul.slot(KIT.game.haul.hitch.indexOf(KIT.net.myId)), f = KIT.game.me.feet(); return Math.hypot(s[0] - f.x, s[2] - f.z); }, k)));
  ok('Both toys pulling the same way roll the trailer out through the hole and on across the basement; every screen shows it in the same place, the pullers still in harness', moved && same && kept.every(d => d < 2.5), `x ${t0.x.toFixed(1)} to ${t1.x.toFixed(1)}, screens ${ta.x.toFixed(1)} ${tb.x.toFixed(1)}, harness ${kept.map(d => d.toFixed(1)).join(' ')}`);

  // ---- up the basement stairs ----
  await H(alex, () => KIT.game.haul.place(-8.3, -26, -24, 0));
  await Promise.all(all.map(p => waitFor(p, () => Math.abs(KIT.game.haul.tr.z + 24) < 1 || Math.abs((KIT.game.haul.show || KIT.game.haul.tr).z + 24) < 1, null, 15000)));
  const climbed = await pull(Math.PI, () => KIT.game.haul.tr.y > -6, null, 150000);
  const up = await tr(alex); await frames(a, 4);
  const onStairs = await Promise.all(toys.map(p => H(p, () => { const s = KIT.game.haul.slot(KIT.game.haul.hitch.indexOf(KIT.net.myId)), f = KIT.game.me.feet(); return [Math.hypot(s[0] - f.x, s[2] - f.z), Math.abs(s[1] - f.y)]; })));
  ok('The team pulls the trailer up the basement stairs, and the pullers climb with it in their places', climbed && onStairs.every(([d, dy]) => d < 2.5 && dy < 2), `at ${up.x.toFixed(1)}, ${up.y.toFixed(1)}, ${up.z.toFixed(1)}; pullers ${onStairs.map(([d, dy]) => d.toFixed(1) + '/' + dy.toFixed(1)).join(' ')}`);

  // ---- the front door: shut until the trailer gets there, then it swings open on every screen and ALEX hears it ----
  const doorShut = (await Promise.all(all.map(p => H(p, () => !!KIT.game.house.frontDoor.body)))).every(Boolean);
  await H(alex, () => KIT.game.haul.place(0, 0, -38, Math.PI));
  await Promise.all(all.map(p => waitFor(p, () => Math.abs((KIT.game.haul.show || KIT.game.haul.tr).z + 38) < 1, null, 15000)));
  const seenD = await H(alex, () => KIT.game.hunt.seen);
  const outDoor = await pull(0, () => KIT.game.haul.tr.z < -54, null, 150000);
  const opened = await Promise.all(all.map(p => waitFor(p, () => !KIT.game.house.frontDoor.body && KIT.game.house.frontDoor.g.rotation.y > 1.4, null, 20000)));
  const heardD = await waitFor(alex, n => KIT.game.hunt.seen > n, seenD, 15000);
  ok('The front door stays shut until the trailer reaches it, then swings open on every screen, ALEX hears it, and the trailer rolls out', doorShut && outDoor && opened.every(Boolean) && heardD, `shut ${doorShut}, out ${outDoor}, open ${opened.map(Number).join('')}, heard ${heardD}`);

  // ---- a puller who gets caught comes off the harness ----
  await H(alex, id => { KIT.game.hunt.st[id] = { ...KIT.game.hunt.of(id), s: 'jar' }; }, idB);
  const off = await Promise.all(all.map(p => waitFor(p, id => !KIT.game.haul.hitch.includes(id) && KIT.game.haul.hitch.length === 1, idB, 15000)));
  await H(alex, id => { KIT.game.hunt.st[id] = { ...KIT.game.hunt.of(id), s: 'free' }; }, idB);
  ok('A puller ALEX catches comes off the harness on every screen; the rest keep pulling', off.every(Boolean), off.map(Number).join(''));

  // ---- out on the lawn: the sun fills the solar bar, the chopper lifts off, the toys win ----
  await H(alex, () => { KIT.game.haul.rules.solar = 4; KIT.game.haul.place(45, 0, 62, 0); });
  const sunny = await waitFor(alex, () => KIT.game.haul.solar > 0.05, null, 30000);
  const lift = await Promise.all(all.map(p => waitFor(p, () => KIT.game.haul.ph === 'lift', null, 60000)));
  const cine = await Promise.all(toys.map(p => waitFor(p, () => document.body.classList.contains('ax-cine') && KIT.game.parts.chopper.position.y > KIT.game.haul.tr.y + 3, null, 40000)));
  const won = await Promise.all(all.map(p => waitFor(p, () => !!document.getElementById('nk-results') && /toys escaped/i.test(document.getElementById('nk-results').textContent), null, 60000)));
  const flew = await H(alex, () => /flew off/.test(document.getElementById('nk-results').textContent));
  ok('Under the open sky the solar bar fills, the chopper lifts off the trailer on every screen, and the results show the toys escaped', sunny && lift.every(Boolean) && cine.every(Boolean) && won.every(Boolean) && flew, `sun ${sunny}, lift ${lift.map(Number).join('')}, rises ${cine.map(Number).join('')}, won ${won.map(Number).join('')}, flew ${flew}`);

  // ---- play again: the wall is back up, the trailer back on the pad ----
  await alex.waitForTimeout(1200 * SLOW); await alex.click('#nk-results [data-v="again"]', { force: true });
  await Promise.all(all.map(p => waitFor(p, () => KIT.game.phase === 'pick', null, 15000)));
  const back = await Promise.all(all.map(p => waitFor(p, () => KIT.game.haul.ph === 'build' && !!KIT.game.house.panel.body && !!KIT.game.house.frontDoor.body && Math.abs(KIT.game.house.frontDoor.g.rotation.y) < 0.01 && Math.abs(KIT.game.house.panel.g.rotation.z) < 0.01 && !document.body.classList.contains('ax-cine') && Math.abs(KIT.game.haul.tr.x + 56) < 0.5, null, 15000)));
  ok('Playing again puts the wall back up, shuts the front door and puts the trailer back on its pad on every screen', back.every(Boolean), back.map(Number).join(''));
  const links1 = await Promise.all(all.map(p => kit(p, () => window.__links)));
  ok('None of it rebuilt a shader on anyone\'s screen', links1.every((n, i) => n === links0[i]), links1.map((n, i) => n - links0[i]).join(','));
} catch (e) { ok('The test ran to the end', false, e.message.split('\n')[0]); }
ok('No page threw an error', errors.length === 0, errors.join(' | '));
const pass = results.filter(r => r.pass).length; console.log(`\n${pass} of ${results.length} passed`);
await browser.close(); http.close(); peer.kill(); process.exit(pass === results.length ? 0 : 1);

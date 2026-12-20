// ---------- headless multi-client test for ALEX: a full room of 7 on one machine ----------
// Starts a local PeerJS broker and a static server, opens a host and 6 friends in headless Chromium
// (4 on mouse and keyboard, 1 phone with touch, 1 with a fake Xbox controller), checks a full room turns
// an 8th away, picks ALEX, begins, and checks moving at both sizes, climbing, the tunnels, the hideout and leaving.
// Usage: npm test  (or: node tests/multiclient.mjs after npm run build). Screenshots land in tests/out/.
// Headless Chromium draws with SwiftShader (software), so expect ~10 fps: judge speed by draw calls, not fps.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { serve } from '../tools/serve.mjs';
const require = createRequire(import.meta.url);
let playwright; try { playwright = require('playwright'); } catch { playwright = await import('playwright'); }
const { chromium, devices } = playwright;

const PORT = 8099, BASE = `http://127.0.0.1:${PORT}/?nosplash=1&head=0&nofs=1&peerhost=127.0.0.1&peerport=9000&turn=off&test=1`, CODE = 'TESTQ';
mkdirSync('tests/out', { recursive: true });
const peer = spawn(process.execPath, ['tools/peerserver.cjs'], { stdio: 'ignore' });
const http = serve('dist', PORT);
await new Promise(r => setTimeout(r, 800));

const results = []; const ok = (name, pass, info = '') => { results.push({ name, pass }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${info ? '  (' + info + ')' : ''}`); };
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
// CI runners draw slower than a desktop: TEST_SLOW=3 gives every wait three times as long
const SLOW = Math.max(1, +process.env.TEST_SLOW || 1);
const errors = [];
async function open(name, url, ctxOpts = {}, init) {
  // a small window each: seven software-drawn pages share one machine, and a CI runner has been seen to draw them at a frame every 4 s at 960 x 540
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 }, ...ctxOpts });
  // Low quality on every test page: seven software-rendered pages on one machine is a lot
  await ctx.addInitScript(() => { if (!localStorage.getItem('nk-quality')) localStorage.setItem('nk-quality', 'low'); });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage(); page.on('pageerror', e => errors.push(`${name}: ${e.message}`));
  page.setDefaultTimeout(30000 * SLOW); // screenshots too: one waits for the page's next drawn frame, and a slow runner can take a while to draw it
  await page.goto(url, { timeout: 60000 * SLOW });
  try { await page.waitForFunction(() => window.KIT && KIT.net, null, { timeout: 30000 * SLOW }); } catch { } // let each page finish loading before the next opens
  return page;
}
// at a few frames a second, waiting for a button to sit still can take longer than the click is worth
const CLICK = { force: true, timeout: 30000 * SLOW };
const kit = (page, fn, arg) => page.evaluate(fn, arg);
const waitFor = async (page, fn, arg, ms = 90000) => { try { await page.waitForFunction(fn, arg, { timeout: ms * SLOW, polling: 200 }); return true; } catch { return false; } };

// ----- zoom on a phone (see src/kit/nozoom.js) -----
const zoomOf = p => p.evaluate(() => Math.round(document.documentElement.clientWidth / visualViewport.width * 100) / 100);
// what fingers did reaches the page's own numbers with its next frame: wait for two of them, however slowly the machine draws
const drawn = async p => { await p.waitForTimeout(350); await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60))))); };
// a browser that ignores what the page asks for, as Safari does on an iPhone: no scale limits, no touch-action. Answers with the way back to the page's own settings
const likeSafari = async p => {
  await p.evaluate(() => { const m = document.querySelector('meta[name=viewport]'); window.__vp = m.content; m.content = 'width=device-width,initial-scale=1'; const s = document.createElement('style'); s.id = 'like-safari'; s.textContent = '*{touch-action:auto!important}'; document.head.appendChild(s); });
  await drawn(p);
  return async () => { await p.evaluate(() => { document.querySelector('meta[name=viewport]').content = window.__vp; document.getElementById('like-safari').remove(); }); await drawn(p); };
};
const touch = (cdp, type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
// two real fingers on a line through x, y, from d0 to d1 px from the middle (apart, or together)
const pinch = async (p, cdp, x, y, d0, d1) => {
  const pts = d => [{ x: x - d, y, id: 1 }, { x: x + d, y, id: 2 }];
  await touch(cdp, 'touchStart', pts(d0)); for (let i = 1; i <= 12; i++) { await touch(cdp, 'touchMove', pts(d0 + (d1 - d0) * i / 12)); await p.waitForTimeout(16); }
  await touch(cdp, 'touchEnd', []); await drawn(p);
};

try {
  // ---- host and 6 friends ----
  const host = await open('host', `${BASE}&autohost=1&name=Host&code=${CODE}`);
  ok('Host opens a room with a code', await waitFor(host, c => window.KIT && KIT.net.code === c, CODE), CODE);
  const join = `${BASE}&room=${CODE}&autojoin=1`;
  // a fake Xbox controller: the test pushes its left stick through window.__pad
  const padInit = () => { window.__pad = { axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; navigator.getGamepads = () => [{ id: 'Xbox Wireless Controller (STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard', axes: window.__pad.axes, buttons: window.__pad.buttons, timestamp: performance.now() }]; };
  const friends = [];
  for (let i = 1; i <= 4; i++) friends.push(await open('kbm' + i, `${join}&name=Friend${i}`));
  const pad = await open('pad', `${join}&name=PadPal`, {}, padInit); friends.push(pad);
  const phone = await open('phone', `${join}&name=Phone`, { ...devices['Pixel 7 landscape'] }); friends.push(phone);
  const all = [host, ...friends];
  const roomFull = await Promise.all(all.map(p => waitFor(p, () => window.KIT && KIT.net.players.size === 7)));
  ok('All 7 players see a full room of 7 in the lobby', roomFull.every(Boolean), roomFull.map(Number).join(''));
  await host.screenshot({ path: 'tests/out/lobby-host.png' });

  // ---- an 8th is turned away ----
  const eighth = await open('eighth', `${join}&name=TooMany`);
  ok('An 8th player is told the room is full', await waitFor(eighth, () => /full/i.test(document.getElementById('nk-err').textContent)));
  await eighth.context().close();

  // ---- start: everyone sees the role pick ----
  await host.click('#nk-start', CLICK);
  const picking = await Promise.all(all.map(p => waitFor(p, () => KIT.game.running && !!document.getElementById('ax-pick') && KIT.game.players.size === 7)));
  ok('Start shows every player the role pick with all 7 listed', picking.every(Boolean), picking.map(Number).join(''));
  const f1 = friends[0], f1id = await kit(f1, () => KIT.net.myId);
  await f1.click('#ax-alex', CLICK);
  const sawAlex = await Promise.all(all.map(p => waitFor(p, id => KIT.game.roles.alex === id, f1id, 15000)));
  ok('A friend presses Be ALEX and everyone sees who ALEX is', sawAlex.every(Boolean), sawAlex.map(Number).join(''));
  const f2 = friends[1]; await f2.click('#ax-alex', CLICK); await f2.waitForTimeout(800 * SLOW);
  ok('Only one player can be ALEX', await kit(host, id => KIT.game.roles.alex === id, f1id));
  await host.click('#ax-begin', CLICK);
  const playing = await Promise.all(all.map(p => waitFor(p, () => KIT.game.phase === 'play' && !!KIT.game.me && !document.getElementById('ax-pick'))));
  ok('Begin puts every player in the house', playing.every(Boolean), playing.map(Number).join(''));
  const roles = await Promise.all(all.map(p => kit(p, () => KIT.game.role)));
  ok('ALEX plays as ALEX and the other 6 as toys', roles.filter(r => r === 'alex').length === 1 && roles[1] === 'alex', roles.join(','));
  const alexH = await kit(f1, () => KIT.game.me.height), toyH = await kit(host, () => KIT.game.me.height);
  ok('ALEX is a giant: about 20 times a toy\'s height', alexH / toyH > 15, `${alexH} vs ${toyH}`);

  // ---- keyboard: a toy holds W ----
  const toy = friends[1], toyId = await kit(toy, () => KIT.net.myId);
  const seen = id => kit(host, id => { const P = KIT.game.players.get(id); return P && P.last ? [P.last.x, P.last.z] : null; }, id);
  const own = p => kit(p, () => { const f = KIT.game.me.feet(); return [f.x, f.z]; });
  // walk out of the toy chest first: put the toy on the bedroom floor
  await kit(toy, () => { KIT.game.me.teleport(-40, 28.9, -30); KIT.game.yaw = 0; });
  await toy.waitForTimeout(800 * SLOW);
  const before = await seen(toyId), own0 = await own(toy); await toy.bringToFront(); await toy.keyboard.down('KeyW');
  const walked = await waitFor(toy, o => { const f = KIT.game.me.feet(); return Math.hypot(f.x - o[0], f.z - o[1]) > 1.5; }, own0, 20000);
  const why = walked ? '' : await kit(toy, () => { const f = KIT.game.me.feet(), a = document.activeElement; return JSON.stringify({ keys: [...KIT.input._keys], dev: KIT.input.device, focus: document.hasFocus(), hidden: document.hidden, active: a && (a.id || a.tagName), feet: [f.x, f.y, f.z].map(v => +v.toFixed(2)), grounded: KIT.game.me.grounded }); });
  await toy.keyboard.up('KeyW');
  const base = before || own0; await waitFor(host, ([id, b]) => { const P = KIT.game.players.get(id); return P && P.last && Math.hypot(P.last.x - b[0], P.last.z - b[1]) > 1; }, [toyId, base]); await toy.waitForTimeout(600 * SLOW);
  const after = await seen(toyId); const moved = after ? Math.hypot(after[0] - base[0], after[1] - base[1]) : 0;
  ok('A toy on keyboard walks and the host sees them move', moved > 1, `${moved.toFixed(2)} units ${why}`);
  const f3view = await kit(friends[2], id => { const P = KIT.game.players.get(id); return P ? [P.g.position.x, P.g.position.z] : null; }, toyId);
  ok('Other players see that move through the host', f3view && Math.hypot(f3view[0] - after[0], f3view[1] - after[1]) < 0.6);

  // ---- ALEX walks: much faster than a toy ----
  // what a page is doing, for when a check fails on a slow CI machine: frames drawn in 4 s, where it is, what it hears from the keys
  const diag = async p => { try { return await p.evaluate(async () => { const G = KIT.game, I = KIT.input, t0 = G.t; let n = 0, on = true; const f = () => { n++; if (on) requestAnimationFrame(f); }; requestAnimationFrame(f); await new Promise(r => setTimeout(r, 4000)); on = false;
    const ft = G.me ? G.me.feet() : { x: 0, y: 0, z: 0 }; return `frames ${n} in 4 s, game time +${(G.t - t0).toFixed(2)}, ${G.role} ${G.phase} run ${G.running} at ${ft.x.toFixed(1)},${ft.y.toFixed(1)},${ft.z.toFixed(1)} ground ${G.me && G.me.grounded}, keys [${[...I._keys].join(' ')}] move ${I.move.x.toFixed(1)},${I.move.y.toFixed(1)} input ${I.enabled} ${I.device}, pause ${!document.getElementById('nk-pause').classList.contains('hide')}, focus ${document.hasFocus()} ${document.visibilityState}, quality ${KIT.quality.level}, draws ${G.lastDraws}, online ${KIT.net.online}`; }); } catch (e) { return 'no answer: ' + e.message.slice(0, 80); } };
  await kit(f1, () => { KIT.game.me.teleport(0, 0.2, -20); KIT.game.yaw = 0; }); await f1.waitForTimeout(600 * SLOW);
  const a0 = await own(f1), ta = Date.now(); await f1.bringToFront(); await f1.keyboard.down('KeyW');
  await waitFor(f1, o => { const f = KIT.game.me.feet(); return Math.hypot(f.x - o[0], f.z - o[1]) > 15; }, a0); await f1.keyboard.up('KeyW');
  const a1 = await own(f1);
  const alexWalked = Math.hypot(a1[0] - a0[0], a1[1] - a0[1]);
  if (alexWalked <= 15) { await f1.keyboard.down('KeyW'); console.log('  ALEX:', await diag(f1)); await f1.keyboard.up('KeyW'); console.log('  host:', await diag(host)); }
  ok('ALEX walks the house at his size', alexWalked > 15, `${alexWalked.toFixed(1)} units`);
  const alexSeen = await waitFor(host, ([id, a]) => { const P = KIT.game.players.get(id); return P && P.last && Math.hypot(P.last.x - a[0], P.last.z - a[1]) < 3; }, [f1id, a1]);
  ok('The host sees ALEX where he is', alexSeen);

  // ---- controller: push the left stick forward ----
  await kit(pad, () => { KIT.game.me.teleport(-40, 28.9, -25); KIT.game.yaw = 0; }); await pad.waitForTimeout(600 * SLOW);
  const p0 = await own(pad);
  await pad.bringToFront(); await kit(pad, () => { window.__pad.axes[1] = -1; }); await waitFor(pad, o => { const f = KIT.game.me.feet(); return Math.hypot(f.x - o[0], f.z - o[1]) > 1.2; }, p0); await kit(pad, () => { window.__pad.axes[1] = 0; });
  const p1 = await own(pad);
  ok('An Xbox controller stick walks the toy', Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) > 1, `${Math.hypot(p1[0] - p0[0], p1[1] - p0[1]).toFixed(2)} units, device ${await kit(pad, () => KIT.input.device)}`);
  await pad.waitForTimeout(500 * SLOW); await kit(pad, () => { window.__pad.buttons[0].pressed = true; });
  const padJump = await waitFor(pad, () => KIT.game.me.vy > 0 || !KIT.game.me.grounded, null, 20000) ? 1 : 0; await kit(pad, () => { window.__pad.buttons[0].pressed = false; });
  ok('The A button jumps', padJump > 0 || !(await kit(pad, () => KIT.game.me.grounded)));

  // ---- phone: touch stick ----
  ok('A phone shows the touch controls', await kit(phone, () => document.getElementById('nk-touch').classList.contains('on') && document.body.dataset.device === 'touch'));
  await kit(phone, () => { KIT.game.me.teleport(-30, 28.9, -25); KIT.game.yaw = 0; }); await phone.waitForTimeout(600 * SLOW);
  const cdp = await phone.context().newCDPSession(phone);
  const t0 = await own(phone);
  const tp = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  await tp('touchStart', 150, 300); for (let i = 1; i <= 6; i++) { await tp('touchMove', 150, 300 - i * 10); await phone.waitForTimeout(30 * SLOW); }
  await phone.waitForTimeout(1500 * SLOW); await tp('touchEnd');
  const t1 = await own(phone);
  ok('The touch stick walks the toy', Math.hypot(t1[0] - t0[0], t1[1] - t0[1]) > 1, Math.hypot(t1[0] - t0[0], t1[1] - t0[1]).toFixed(2) + ' units');
  await phone.screenshot({ path: 'tests/out/phone.png' });

  // ---- phone: no zoom by accident (src/kit/nozoom.js) ----
  // Two thumbs are a pinch to a phone's browser, and an iPhone ignores what the page says about zooming. The test
  // browser obeys the page, so the page's own settings are taken away for these checks and put back after them.
  {
    const own0 = await likeSafari(phone), yaw0 = await kit(phone, () => KIT.game.yaw), cv0 = await kit(phone, () => document.getElementById('cv').height);
    await touch(cdp, 'touchStart', [{ x: 150, y: 300, id: 1 }]); await touch(cdp, 'touchStart', [{ x: 150, y: 300, id: 1 }, { x: 500, y: 150, id: 2 }]);
    for (let i = 1; i <= 10; i++) { await touch(cdp, 'touchMove', [{ x: 150 - i * 6, y: 300, id: 1 }, { x: 500 + i * 10, y: 150, id: 2 }]); await phone.waitForTimeout(30); }
    const both = await waitFor(phone, y => KIT.input._tmove.x < -0.5 && Math.abs(KIT.game.yaw - y) > 0.05, yaw0, 5000), was = await kit(phone, () => `stick ${KIT.input._tmove.x.toFixed(2)}, view ${KIT.game.yaw.toFixed(2)}`);
    await touch(cdp, 'touchEnd', []); await drawn(phone);
    ok('On a phone, the stick thumb and the look thumb moving apart do not zoom the game, and both keep working', both && (await zoomOf(phone)) === 1, `zoom ${await zoomOf(phone)}, ${was} (the view was ${yaw0.toFixed(2)})`);
    for (let i = 0; i < 3 && (await zoomOf(phone)) > 1; i++) await pinch(phone, cdp, 430, 180, 150, 20); // (a page the check above found zoomed: back out first, so the next check stands by itself)
    // zoomed anyway: a pinch the page never sees as touches
    await kit(phone, () => { window.__fits = 0; addEventListener('resize', () => window.__fits++); });
    await cdp.send('Input.synthesizePinchGesture', { x: 430, y: 180, scaleFactor: 2, relativeSpeed: 800 });
    const bar = await waitFor(phone, () => { const b = document.getElementById('nk-unzoom'); return !!b && /Pinch two fingers together/.test(b.textContent); }, null, 5000), z1 = await zoomOf(phone);
    for (let i = 0; i < 3 && (await zoomOf(phone)) > 1; i++) await pinch(phone, cdp, 430, 180, 150, 20);
    ok('A game page that is zoomed anyway says how to get back, and steps aside so a pinch zooms it back out', bar && z1 > 1.5 && (await zoomOf(phone)) === 1 && await waitFor(phone, () => !document.getElementById('nk-unzoom'), null, 5000), `zoomed to ${z1}, then ${await zoomOf(phone)}`);
    ok('...and then the picture is fitted to the window again', await waitFor(phone, () => window.__fits > 0, null, 5000) && (await kit(phone, () => document.getElementById('cv').height)) === cv0, `told to fit ${await kit(phone, () => window.__fits)} times, the canvas is ${await kit(phone, () => document.getElementById('cv').height)} px tall (it was ${cv0})`);
    // two quick taps in one place are a double tap to the browser, and must still be two taps to the game, each counted once: a switch in Settings goes over and back
    const sw0 = await kit(phone, async () => {
      KIT.settings.open(); const t = document.querySelector('#nk-settings .nk-tog'); t.scrollIntoView({ block: 'center' }); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); // (on a phone held sideways the panel scrolls: bring the switch into view)
      window.__taps = []; window.__tapped = e => window.__taps.push((e.target.className || e.target.tagName) + (e.isTrusted ? '' : ' (passed on by hand)')); document.addEventListener('click', window.__tapped, true);
      const r = t.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2), on: t.classList.contains('on') };
    });
    for (let i = 0; i < 2; i++) { await touch(cdp, 'touchStart', [{ x: sw0.x, y: sw0.y, id: 1 }]); await phone.waitForTimeout(40); await touch(cdp, 'touchEnd', []); await phone.waitForTimeout(70); }
    const two = await waitFor(phone, () => window.__taps.length >= 2, null, 5000); await drawn(phone);
    const taps = await kit(phone, () => { document.removeEventListener('click', window.__tapped, true); const on = document.querySelector('#nk-settings .nk-tog').classList.contains('on'); document.querySelector('#nk-settings [data-close]').click(); return { reached: window.__taps, on }; });
    ok('Two quick taps in one place are two taps to the game: none is lost to a double tap, none counts twice, and nothing zooms', two && taps.reached.length === 2 && taps.reached.every(t => /nk-tog/.test(t)) && taps.on === sw0.on && (await zoomOf(phone)) === 1, `${JSON.stringify(taps.reached)}, the switch was ${sw0.on ? 'on' : 'off'}, went over and is ${taps.on ? 'on' : 'off'} again, zoom ${await zoomOf(phone)}`);
    await own0();
  }

  // ---- climbing: a toy holds jump inside the old dumbwaiter shaft and climbs ----
  await host.bringToFront();
  await kit(host, () => { KIT.game.me.teleport(-66, -25.8, 46); KIT.game.yaw = 0; }); await host.waitForTimeout(800 * SLOW);
  const c0 = await kit(host, () => KIT.game.me.feet().y); await host.keyboard.down('Space');
  await waitFor(host, y => KIT.game.me.feet().y > y + 6, c0); await host.keyboard.up('Space');
  const c1 = await kit(host, () => KIT.game.me.feet().y);
  ok('A toy climbs the shaft by holding jump', c1 - c0 > 6, `${(c1 - c0).toFixed(1)} units up`);
  await host.waitForTimeout(800 * SLOW);
  ok('Letting go of jump while climbing hangs on', Math.abs((await kit(host, () => KIT.game.me.feet().y)) - c1) < 1.5);

  // ---- the tunnels inside the floors: a toy walks along one, ALEX can't fit ----
  await kit(host, () => { KIT.game.me.teleport(-50, -3.0, 45); KIT.game.yaw = -Math.PI / 2; KIT.game.climbing = false; }); await host.waitForTimeout(800 * SLOW);
  const tn0 = await kit(host, () => KIT.game.me.feet()); await host.keyboard.down('KeyW');
  await waitFor(host, x => KIT.game.me.feet().x > x + 4, tn0.x); await host.keyboard.up('KeyW');
  const tn1 = await kit(host, () => [KIT.game.me.feet().x, KIT.game.me.feet().y, document.getElementById('ax-room').textContent]);
  ok('A toy walks along a tunnel inside the floor', tn1[0] - tn0.x > 4 && /walls/i.test(tn1[2]), `${(tn1[0] - tn0.x).toFixed(1)} units, ${tn1[2]}`);

  // ---- the hideout: a toy gets in through a hole, ALEX can't ----
  // hold W until the player has walked far enough to be inside, or has walked 12 units' worth of time without getting there
  const tryHub = async (p, x) => {
    await kit(p, x => { KIT.game.me.teleport(x, -25.8, 35.2); KIT.game.yaw = Math.PI / 2; }, x); await p.waitForTimeout(800 * SLOW); await p.bringToFront();
    await kit(p, () => { KIT.game._t0 = KIT.game.t; }); await p.keyboard.down('KeyW');
    await waitFor(p, () => KIT.game.me.feet().x < -46 || KIT.game.t - KIT.game._t0 > 12 / (KIT.game.role === 'alex' ? 11 : 4.6) + 0.5, null, 120000); // the game's clock decides, however slowly the machine draws
    await p.keyboard.up('KeyW'); return kit(p, () => KIT.game.me.feet().x);
  };
  const toyX = await tryHub(toy, -39);
  ok('A toy gets into the hideout through a hole', toyX < -44.5, `x ${toyX.toFixed(1)}`);
  const alexX = await tryHub(f1, -36);
  ok('ALEX does not fit into the hideout', alexX > -43, `x ${alexX.toFixed(1)}`);

  // ---- quality and draw calls ----
  await kit(host, () => KIT.quality.set('high')); await host.waitForTimeout(500 * SLOW);
  await kit(host, () => { KIT.game.me.teleport(0, 0.2, -40); KIT.game.yaw = 0; KIT.game.pitch = 0; }); await host.waitForTimeout(800 * SLOW);
  const draws = await kit(host, () => new Promise(res => requestAnimationFrame(() => res(KIT.game.lastDraws ?? null))));
  ok('Quality switches to High on request, and the house stays under 300 draw calls', (await kit(host, () => KIT.quality.level)) === 'high' && draws < 300, draws != null ? draws + ' draw calls' : '');
  await host.screenshot({ path: 'tests/out/match-host.png' }); await f1.screenshot({ path: 'tests/out/match-alex.png' });

  // ---- HUD, settings, pause ----
  const hudOk = await Promise.all(all.map(p => kit(p, () => !document.getElementById('nk-hudkit').classList.contains('hide') && /·/.test(document.getElementById('ax-room').textContent))));
  ok('Every player sees the HUD and which room they are in', hudOk.every(Boolean), hudOk.map(Number).join(''));
  const hintOf = p => kit(p, () => document.getElementById('nk-hud').textContent), hA = await hintOf(f1), hT = await hintOf(host);
  ok('The line of controls is ALEX\'s for ALEX (grab, stomp, yell) and a toy\'s for a toy (freeze, sneak)', /grab/.test(hA) && /stomp/.test(hA) && /yell/.test(hA) && !/freeze/.test(hA) && /freeze/.test(hT) && /sneak/.test(hT) && !/stomp/.test(hT));
  const f4 = friends[3]; await f4.bringToFront(); await f4.keyboard.press('Escape');
  ok('Esc opens the pause menu', await waitFor(f4, () => !document.getElementById('nk-pause').classList.contains('hide'), null, 10000));
  await f4.click('#nk-psettings', CLICK);
  await f4.$eval('#nk-settings input[data-k="fov"]', e => { e.value = 90; e.dispatchEvent(new Event('input', { bubbles: true })); });
  ok('Changing field of view in Settings changes the camera', await kit(f4, () => KIT.game.cam.fov === 90 && JSON.parse(localStorage.getItem('nk-settings')).fov === 90));
  await f4.click('#nk-settings [data-close]', CLICK); await f4.click('#nk-resume', CLICK);
  ok('Done and Resume go back to the house', await kit(f4, () => !document.getElementById('nk-settings') && document.getElementById('nk-pause').classList.contains('hide')));
  const frames = (p, n) => kit(p, n => new Promise(r => { const f = () => --n <= 0 ? r() : requestAnimationFrame(f); requestAnimationFrame(f); }), n);
  const press = async (i) => { await kit(pad, i => { window.__pad.buttons[i].pressed = true; }, i); await frames(pad, 3); await kit(pad, i => { window.__pad.buttons[i].pressed = false; }, i); await frames(pad, 3); };
  await pad.bringToFront(); await press(9);
  const padPause = await kit(pad, () => !document.getElementById('nk-pause').classList.contains('hide') && !!document.querySelector('.nk-foc'));
  await press(1);
  ok('On a controller, Menu opens pause with a focus ring and B closes it', padPause && await kit(pad, () => document.getElementById('nk-pause').classList.contains('hide')));

  // ---- leaving ----
  await friends[3].context().close();
  ok('When a player closes the tab the host and others drop them', await waitFor(host, () => KIT.net.players.size === 6 && KIT.game.players.size === 6) && await waitFor(friends[2], () => KIT.game.players.size === 6));
  await f1.context().close();
  ok('When ALEX leaves, nobody is ALEX any more', await waitFor(friends[2], () => KIT.game.roles.alex === null && KIT.game.players.size === 5));
} catch (e) { ok('Test run finished without crashing', false, e.message); }

ok('No page threw an error', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close(); http.close(); peer.kill();
const failed = results.filter(r => !r.pass).length;
console.log(`\n${results.length - failed} of ${results.length} passed`);
process.exit(failed ? 1 : 0);

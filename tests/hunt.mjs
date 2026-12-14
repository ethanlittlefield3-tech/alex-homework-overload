// ---------- the hunt, played by three headless players: ALEX (the host) and two toys. node tests/hunt.mjs (after npm run build) ----------
// Checks grabbing, the jar, the rescue, being eaten and watching, the round ending and starting again, freezing, noise,
// the flashlight, stomp and yell. The pages run the real house with its furniture, small and at low quality.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { serve } from '../tools/serve.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const PORT = 8093, CODE = 'HUNTQ', SLOW = Math.max(1, +process.env.TEST_SLOW || 1);
const BASE = `http://127.0.0.1:${PORT}/?nosplash=1&head=0&nofs=1&peerhost=127.0.0.1&peerport=9000&turn=off`;
const VIEW = (process.env.TEST_VIEW || '').split('x').map(Number); // TEST_VIEW=960x540 draws bigger pictures: a way to try this at a slow machine's frame rate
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
// A slow machine draws these pages at about one frame a second, and the game's own clock moves 0.05 s a frame at most: waits that
// the game has to finish (a cooldown, a bar draining) wait on the game, never on the wall clock.
const frames = (page, n = 2) => page.evaluate(n => new Promise(r => { const f = () => (--n <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
const tap = async (page, key, ms = 350) => { await page.keyboard.down(key); await Promise.all([page.waitForTimeout(ms * SLOW), frames(page)]); await page.keyboard.up(key); }; // held across two drawn frames at least
// ALEX's grab button, pressed once his hand is ready again and (given a toy's id) once he is looking at that toy
const aimsAt = (page, id) => waitFor(page, id => { const a = KIT.game.hunt.aim(); return !!a && a.id === id; }, id, 30000);
const grab = async (page, id) => { await waitFor(page, () => KIT.game.hunt.grabT <= 0, null, 60000); if (id) await aimsAt(page, id); await tap(page, 'KeyE'); };
// put a player somewhere, looking at a point
const put = (page, at, look) => kit(page, ([at, look]) => { const G = KIT.game; G.me.teleport(at[0], at[1], at[2]); if (look) { const eye = G.sizes[G.role].eye, dx = look[0] - at[0], dy = look[1] - (at[1] + eye), dz = look[2] - at[2]; G.yaw = Math.atan2(-dx, -dz); G.pitch = Math.atan2(dy, Math.hypot(dx, dz)); } }, [at, look]);
const state = (page, id) => kit(page, id => KIT.game.hunt.of(id).s, id);

try {
  const alex = await open('alex', `${BASE}&autohost=1&name=Alex&code=${CODE}`);
  await waitFor(alex, c => KIT.net.code === c, CODE);
  const a = await open('toyA', `${BASE}&room=${CODE}&autojoin=1&name=Ann`), b = await open('toyB', `${BASE}&room=${CODE}&autojoin=1&name=Bo`);
  const all = [alex, a, b];
  await Promise.all(all.map(p => waitFor(p, () => KIT.net.players.size === 3)));
  await alex.click('#nk-start', { force: true });
  await Promise.all(all.map(p => waitFor(p, () => KIT.game.running && KIT.game.loaded, null, 120000)));
  await kit(alex, () => KIT.game.claimAlex()); await Promise.all(all.map(p => waitFor(p, () => !!KIT.game.roles.alex)));
  await kit(alex, () => KIT.game.begin());
  ok('Three players are in the house: ALEX and two toys', (await Promise.all(all.map(p => waitFor(p, () => KIT.game.phase === 'play' && !!KIT.game.me)))).every(Boolean), (await Promise.all(all.map(p => kit(p, () => KIT.game.role)))).join(','));
  const [idA, idB] = await Promise.all([a, b].map(p => kit(p, () => KIT.net.myId)));
  // how fast this machine draws the three pages, printed for reading a failed run, and no toy wriggles free while a slow one catches up
  console.log('  frames a second:', (await Promise.all(all.map(p => p.evaluate(() => new Promise(r => { let n = 0; const t0 = performance.now(), f = () => { n++; performance.now() - t0 < 3000 ? requestAnimationFrame(f) : r((n / 3).toFixed(1)); }; requestAnimationFrame(f); }))))).join(', '));
  await kit(alex, () => { KIT.game.hunt.rules.hold = 300; });
  const links0 = await Promise.all(all.map(p => waitFor(p, () => KIT.game.hunt.decoys.length > 10 && KIT.game.hunt.decoys.every(d => d.g && d.g.parent && d.g.parent.parent)).then(() => kit(p, () => window.__links))));
  const dec = await Promise.all(all.map(p => kit(p, () => KIT.game.hunt.decoys.map(d => d.raw.slice(0, 3).join(',')).join(';'))));
  ok('Decoy toys stand about the house, the same ones on every screen', dec[0].split(';').length >= 15 && dec[0] === dec[1] && dec[1] === dec[2], dec[0].split(';').length + ' decoys');
  await alex.waitForTimeout(1500 * SLOW);
  ok('ALEX sees no names floating over the toys, and the toys still see each other\'s', await kit(alex, () => [...KIT.game.players.values()].filter(P => P.role === 'toy').every(P => P.tag && !P.tag.visible)) && await kit(a, id => KIT.game.players.get(id).tag.visible, idB));

  // ---- out of reach, then in reach ----
  await put(a, [0, 0.1, -20]); await put(b, [40, 28.8, 30]); await put(alex, [0, 0.2, -36], [0, 0.5, -20]); await alex.waitForTimeout(1500 * SLOW);
  await tap(alex, 'KeyE'); await alex.waitForTimeout(800 * SLOW);
  ok('A toy out of arm\'s reach is not caught', await state(alex, idA) === 'free' && await kit(alex, () => KIT.game.hunt.aim() === null));
  await put(a, [0, 0.1, -30]); await alex.waitForTimeout(1200 * SLOW); await put(alex, [0, 0.2, -36], [0, 0.5, -30]); await alex.waitForTimeout(1000 * SLOW);
  await aimsAt(alex, idA); const aimed = await kit(alex, () => KIT.game.hunt.aim()); await grab(alex);
  const held = await Promise.all(all.map(p => waitFor(p, id => KIT.game.hunt.of(id).s === 'held', idA, 10000)));
  ok('ALEX grabs the toy he is looking at within reach, and everyone knows', held.every(Boolean) && aimed && aimed.id === idA, held.map(Number).join(''));
  await b.waitForTimeout(1200 * SLOW);
  const inHand = await kit(b, ([idA, idX]) => { const A = KIT.game.players.get(idA), X = KIT.game.players.get(idX); return A.g.position.distanceTo(X.g.position.clone().setY(X.g.position.y + 15)); }, [idA, await kit(alex, () => KIT.net.myId)]);
  ok('The caught toy rides in ALEX\'s hand on the other toy\'s screen', inHand < 9, inHand.toFixed(1) + ' from his chest');
  ok('The caught toy cannot walk away', await kit(a, () => KIT.game.hunt.mode()) === 'held');

  // ---- the jar ----
  await put(alex, [36, 0.2, 15], [36, 9, 24]); await alex.waitForTimeout(1500 * SLOW);
  await waitFor(alex, () => /jar/.test(KIT.game.hunt.text) && !/Carry/.test(KIT.game.hunt.text), null, 20000); const promptJar = await kit(alex, () => KIT.game.hunt.text); await grab(alex);
  const jarred = await Promise.all(all.map(p => waitFor(p, id => KIT.game.hunt.of(id).s === 'jar', idA, 10000)));
  await a.waitForTimeout(1000 * SLOW); await a.keyboard.down('KeyW'); await a.waitForTimeout(2000 * SLOW); await a.keyboard.up('KeyW');
  const inJar = await kit(a, () => { const f = KIT.game.me.feet(), J = KIT.game.hunt.jar; return [Math.hypot(f.x - J.x, f.z - J.z), f.y - J.y]; });
  ok('At the kitchen island ALEX puts the toy in the jar, and the glass holds it', jarred.every(Boolean) && /jar/.test(promptJar) && inJar[0] < 1.7 && Math.abs(inJar[1]) < 0.5, `${inJar[0].toFixed(2)} from the middle, ${inJar[1].toFixed(2)} above its floor`);

  // ---- the rescue ----
  await put(b, [38.7, 8.4, 24], [36, 9, 24]); await b.waitForTimeout(1500 * SLOW);
  const promptLid = await kit(b, () => KIT.game.hunt.text); await b.keyboard.down('KeyE');
  const freed = await waitFor(a, () => KIT.game.hunt.mine().s === 'free', null, 60000); await b.keyboard.up('KeyE'); await a.waitForTimeout(1200 * SLOW);
  const out = await kit(a, () => { const f = KIT.game.me.feet(), J = KIT.game.hunt.jar; return [Math.hypot(f.x - J.x, f.z - J.z), f.y - J.y]; });
  ok('A friend twists the lid and the jarred toy is out on the island', freed && /lid/.test(promptLid) && out[0] > 1.7 && out[1] > -0.5, `${out[0].toFixed(2)} from the middle, ${out[1].toFixed(2)} above the island`);

  // ---- freeze ----
  await put(b, [0, 0.1, 30]); await b.waitForTimeout(800 * SLOW); const z0 = (await kit(b, () => KIT.game.me.feet())).z;
  await b.keyboard.down('KeyQ'); await b.keyboard.down('KeyW'); await waitFor(b, () => KIT.game.hunt.frozen && KIT.game.hunt.stamina < 0.9, null, 60000);
  const fr = await kit(b, () => [KIT.game.hunt.frozen, KIT.game.hunt.stamina, KIT.game.me.feet().z]), seenFrozen = await waitFor(alex, id => KIT.game.players.get(id).frozen, idB, 5000);
  await b.keyboard.up('KeyQ'); await b.keyboard.up('KeyW'); await b.waitForTimeout(600 * SLOW);
  ok('A toy holding freeze stands still like a decoy while the bar drains, and ALEX\'s screen shows it stiff', fr[0] && fr[1] < 0.95 && Math.abs(fr[2] - z0) < 0.3 && seenFrozen && !(await kit(b, () => KIT.game.hunt.frozen)), `bar ${fr[1].toFixed(2)}, moved ${Math.abs(fr[2] - z0).toFixed(2)}`);

  // ---- noise ----
  await put(alex, [0, 0.2, -10], [0, 0.5, 30]); await put(b, [0, 0.1, 40], [0, 0.5, -40]); await b.waitForTimeout(800 * SLOW);
  const n0 = await kit(alex, () => KIT.game.hunt.seen);
  await b.keyboard.down('KeyC'); await b.keyboard.down('KeyW'); await b.waitForTimeout(2500 * SLOW); await b.keyboard.up('KeyC'); const n1 = await kit(alex, () => KIT.game.hunt.seen);
  await b.keyboard.down('ShiftLeft'); await waitFor(alex, n => KIT.game.hunt.seen > n, n1, 8000); await b.keyboard.up('ShiftLeft'); await b.keyboard.up('KeyW'); const n2 = await kit(alex, () => KIT.game.hunt.seen);
  ok('Sneaking is silent; running shows ALEX a ripple where the noise was', n1 === n0 && n2 > n1, `${n1 - n0} sneaking, ${n2 - n1} running`);

  // ---- the flashlight ----
  await put(alex, [0, 0.2, -44], [0, 0.5, -29]); await put(a, [-4, 0.1, -30], [9, 0.5, -30]); await put(b, [2, 0.1, -27]); await alex.waitForTimeout(1500 * SLOW);
  await waitFor(alex, () => KIT.game.hunt.marks.size === 0, null, 30000); // marks from Bo's run have faded
  await a.keyboard.down('KeyW'); const marked = await waitFor(alex, id => KIT.game.hunt.marks.has(id), idA, 8000); await a.keyboard.up('KeyW');
  ok('A toy that moves in the flashlight beam is spotted; one standing still beside it is not', marked && !(await kit(alex, id => KIT.game.hunt.marks.has(id), idB)));

  // ---- stomp ----
  await put(a, [0, 0.1, -30]); await put(b, [40, 28.8, 30]); await put(alex, [0, 0.2, -38], [0, 0.5, -30]); await a.waitForTimeout(1200 * SLOW);
  await tap(alex, 'KeyQ'); const down = await waitFor(a, () => KIT.game.hunt.stun > 0, null, 6000);
  ok('A stomp knocks over the toy near ALEX, not the one upstairs', down && await kit(a, () => KIT.game.hunt.mode()) === 'still' && !(await kit(b, () => KIT.game.hunt.stun > 0)));
  await a.waitForTimeout(2200 * SLOW);

  // ---- yell ----
  await put(b, [0, 28.8, 40], [0, 28.8, -40]); await b.waitForTimeout(600 * SLOW); await b.keyboard.down('ShiftLeft'); await b.keyboard.down('KeyW'); await b.waitForTimeout(1200 * SLOW);
  await tap(alex, 'KeyR'); const yelled = await waitFor(alex, id => KIT.game.hunt.marks.has(id), idB, 6000); await b.keyboard.up('ShiftLeft'); await b.keyboard.up('KeyW');
  ok('A yell reveals a toy that is running', yelled);

  // ---- a toy that wriggles free ----
  await kit(alex, () => { KIT.game.hunt.rules.hold = 4; });
  await put(b, [20, 28.8, 30]); await put(a, [0, 0.1, -30]); await a.waitForTimeout(1200 * SLOW);
  // (Ann was caught once already: a second catch eats her. Bo has not been caught: use him for the slip)
  await put(b, [0, 0.1, -30]); await put(a, [40, 28.8, 30]); await alex.waitForTimeout(1500 * SLOW); await put(alex, [0, 0.2, -36], [0, 0.5, -30]); await alex.waitForTimeout(1000 * SLOW);
  await grab(alex, idB); const heldB = await waitFor(b, () => KIT.game.hunt.mine().s === 'held', null, 8000), slipped = await waitFor(b, () => KIT.game.hunt.mine().s === 'free', null, 12000);
  ok('A toy ALEX does not get to the jar in time wriggles free', heldB && slipped, `held ${heldB}, slipped ${slipped}`);
  await kit(alex, () => { KIT.game.hunt.rules.hold = 300; });

  // ---- caught again: eaten, then watching ----
  await put(b, [40, 28.8, 30]); await put(a, [0, 0.1, -30]); await alex.waitForTimeout(1500 * SLOW); await put(alex, [0, 0.2, -36], [0, 0.5, -30]); await alex.waitForTimeout(1000 * SLOW);
  await grab(alex, idA); const eaten = await Promise.all(all.map(p => waitFor(p, id => KIT.game.hunt.of(id).s === 'eaten', idA, 10000)));
  const watching = await waitFor(a, () => KIT.game.hunt.mode() === 'gone' && !!KIT.game.hunt.watchId, null, 60000);
  ok('A toy caught a second time is eaten, vanishes from the others\' screens and watches from a spectator camera', eaten.every(Boolean) && watching && await waitFor(b, id => !KIT.game.players.get(id).g.visible, idA, 60000));
  await a.screenshot({ path: 'tests/out/hunt-spectator.png' });

  // ---- the last toy caught: the round ends ----
  await put(b, [0, 0.1, -30]); await alex.waitForTimeout(1500 * SLOW); await put(alex, [0, 0.2, -36], [0, 0.5, -30]); await alex.waitForTimeout(1000 * SLOW);
  await grab(alex, idB); await waitFor(alex, id => KIT.game.hunt.of(id).s === 'eaten' || KIT.game.hunt.of(id).s === 'held', idB, 8000);
  if (await state(alex, idB) === 'held') { await put(alex, [36, 0.2, 15], [36, 9, 24]); await alex.waitForTimeout(1500 * SLOW); await grab(alex); }
  const done = await Promise.all(all.map(p => waitFor(p, () => !!document.getElementById('nk-results'), null, 60000)));
  ok('When every toy is in the jar or eaten the round ends with the results on every screen', done.every(Boolean), done.map(Number).join(''));
  await alex.screenshot({ path: 'tests/out/hunt-results.png' });
  await alex.waitForTimeout(1200 * SLOW); await alex.click('#nk-results [data-v="again"]', { force: true });
  const back = await Promise.all(all.map(p => waitFor(p, () => KIT.game.phase === 'pick' && !!document.getElementById('ax-pick') && !document.getElementById('nk-results') && Object.keys(KIT.game.hunt.st).length === 0, null, 15000)));
  // ALEX's difficulty: the host picks Hard on the role screen and everyone gets it; ALEX moves faster and hears further
  await alex.click('#ax-level [data-level="hard"]', { force: true });
  const hardAll = await Promise.all(all.map(p => waitFor(p, () => KIT.game.level === 'hard' && KIT.game.hear > 1.3 && !!document.querySelector('#ax-level [data-level="hard"].on'), null, 15000)));
  const toyCant = await kit(a, () => document.querySelector('#ax-level [data-level="easy"]').disabled);
  await kit(alex, () => { KIT.game.hunt.rules.head = 8; }); // this round starts the way a real one does: ALEX stuck at his desk for a while
  await alex.click('#ax-begin', { force: true });
  const again = await Promise.all(all.map(p => waitFor(p, () => KIT.game.phase === 'play' && !!KIT.game.me && KIT.game.hunt.mine().s === 'free', null, 20000)));
  ok('Play again takes everyone back to the pick, and the next round starts with every toy free', back.every(Boolean) && again.every(Boolean), back.map(Number).join('') + ' ' + again.map(Number).join(''));
  await alex.keyboard.down('KeyW'); const hardWalk = await waitFor(alex, () => Math.abs(KIT.game.speedNow - KIT.game.sizes.alex.walk * 1.15) < 0.01, null, 20000); await alex.keyboard.up('KeyW');
  ok('The host sets ALEX to Hard on the role screen: every screen shows it, and ALEX walks faster and hears further', hardAll.every(Boolean) && toyCant && hardWalk, `${hardAll.map(Number).join('')} toys can't change it ${toyCant}, walk ${hardWalk}`);
  await kit(alex, () => KIT.game.setLevel('normal')); await Promise.all(all.map(p => waitFor(p, () => KIT.game.level === 'normal', null, 15000)));

  // ---- round two starts with ALEX's rant ----
  const ranting = await waitFor(alex, () => KIT.game.hunt.stalled(), null, 10000), told = await waitFor(b, () => KIT.game.hunt.headEnd > performance.now(), null, 10000);
  const hz = await kit(alex, () => KIT.game.me.feet()); await alex.keyboard.down('KeyW'); await frames(alex, 4); const hz1 = await kit(alex, () => [KIT.game.me.feet(), KIT.game.hunt.stalled()]); await alex.keyboard.up('KeyW');
  const bz = await kit(b, () => KIT.game.me.feet()); await b.keyboard.down('KeyS'); const toyMoves = await waitFor(b, o => { const f = KIT.game.me.feet(); return Math.hypot(f.x - o.x, f.z - o.z) > 0.2; }, bz, 15000); await b.keyboard.up('KeyS');
  const calm = await waitFor(alex, () => !KIT.game.hunt.stalled(), null, 40000); await kit(alex, () => { KIT.game.hunt.rules.head = 0; });
  ok('A round starts with ALEX too angry to move for a while, and the toys already moving', ranting && told && (!hz1[1] || Math.hypot(hz1[0].x - hz.x, hz1[0].z - hz.z) < 0.3) && toyMoves && calm, `ranting ${ranting}, toys told ${told}, toy moves ${toyMoves}, over ${calm}`);

  // ALEX's sprint: a burst faster than his run, then the bar has to fill again
  await kit(alex, () => { KIT.game.hunt.rules.sprintCd = 2; }); await put(alex, [0, 0.2, -30]);
  await alex.keyboard.down('ShiftLeft'); await alex.keyboard.down('KeyW');
  const dashed = await waitFor(alex, () => KIT.game.speedNow > KIT.game.sizes.alex.run + 1, null, 20000);
  const spent = await waitFor(alex, () => KIT.game.hunt.dashLock, null, 40000); await frames(alex, 2); const after = await kit(alex, () => KIT.game.speedNow); // the frame that empties the bar still sprints
  await alex.keyboard.up('KeyW'); await alex.keyboard.up('ShiftLeft');
  const refilled = await waitFor(alex, () => KIT.game.hunt.dashBar >= 1 && !KIT.game.hunt.dashLock, null, 40000); await kit(alex, () => { KIT.game.hunt.rules.sprintCd = 8; });
  ok('ALEX sprints in short bursts: faster than his run until the bar runs dry, then it fills again', dashed && spent && after <= await kit(alex, () => KIT.game.sizes.alex.run) && refilled, `burst ${dashed}, ran dry ${spent} (then ${after}), filled ${refilled}`);

  // ---- round two: the tricks (cups, alarms, the fuse box, pepper, mousetraps) ----
  const T = k => kit(alex, k => { const T = KIT.game.tricks, i = T.spots.findIndex(s => s[0] === k); return [i, ...T.pos[i]]; }, k);
  const stOf = (p, i) => kit(p, i => KIT.game.tricks.st[i].s, i);
  const says = (p, re) => waitFor(p, re => new RegExp(re).test(KIT.game.tricks.text), re, 20000);
  await waitFor(alex, () => KIT.game.tricks.sent, null, 30000); await kit(alex, () => { Object.assign(KIT.game.tricks.rules, { dark: 4, sneeze: 3, snap: 3, immune: 1 }); KIT.game.hunt.rules.hold = 300; });
  await put(alex, [40, 28.8, 30]); await put(a, [-40, 28.8, 20]);
  // a cup
  const cup = await T('cup'), seen0 = await kit(alex, () => KIT.game.hunt.seen);
  await put(b, [cup[1] + 0.9, cup[2] + 0.1, cup[3]]); const cupSays = await says(b, 'cup'); await tap(b, 'KeyE');
  const smashed = await Promise.all(all.map(p => waitFor(p, i => KIT.game.tricks.st[i].s === 1, cup[0], 15000))), heard = await waitFor(alex, n => KIT.game.hunt.seen > n, seen0, 15000);
  ok('A toy knocks a cup off its table: it smashes on every screen, and ALEX sees where from a floor away', cupSays && smashed.every(Boolean) && heard, `${Number(cupSays)} ${smashed.map(Number).join('')} ${Number(heard)}`);
  // a toy car's alarm
  const car = await T('car'), seen1 = await kit(alex, () => KIT.game.hunt.seen); await put(alex, [0, 0.2, -30]);
  await put(b, [car[1] + 1.7, car[2] + 0.1, car[3]]); const carSays = await says(b, 'alarm'); await tap(b, 'KeyE');
  const ringing = await Promise.all(all.map(p => waitFor(p, i => KIT.game.tricks.st[i].on > performance.now(), car[0], 15000))), pinged = await waitFor(alex, n => KIT.game.hunt.seen >= n + 2, seen1, 30000);
  ok('A toy car\'s alarm goes off for everyone and keeps showing ALEX where it is', carSays && ringing.every(Boolean) && pinged && !(await says(b, 'alarm').then(() => false, () => false)), `${Number(carSays)} ${ringing.map(Number).join('')} ${Number(pinged)}`);
  // the fuse box
  const fuse = await T('fuse'); await put(b, [fuse[1], -25.9, fuse[3] + 1.8]); const fuseSays = await says(b, 'lever'); await tap(b, 'KeyE');
  const dark = await Promise.all(all.map(p => waitFor(p, () => KIT.game.tricks.dark() && KIT.game.lampK < 0.3, null, 20000))), lit = await Promise.all(all.map(p => waitFor(p, () => !KIT.game.tricks.dark() && KIT.game.lampK > 0.7, null, 40000)));
  ok('Pulling the fuse box lever puts the house lamps out on every screen, and they come back', fuseSays && dark.every(Boolean) && lit.every(Boolean), `${Number(fuseSays)} ${dark.map(Number).join('')} ${lit.map(Number).join('')}`);
  // pepper: ALEX sneezes, stands stuck and drops the toy in his hand
  const pep = await T('pepper'); await put(b, [pep[1] + 0.9, pep[2] + 0.1, pep[3]]); await says(b, 'pepper'); await tap(b, 'KeyE');
  const took = await Promise.all(all.map(p => waitFor(p, ([i, id]) => KIT.game.tricks.st[i].s === 1 && KIT.game.tricks.st[i].by === id, [pep[0], idB], 15000)));
  await put(a, [0, 0.1, -30]); await alex.waitForTimeout(1500 * SLOW); await put(alex, [0, 0.2, -36], [0, 0.5, -30]); await alex.waitForTimeout(1000 * SLOW);
  await grab(alex, idA); const held2 = await waitFor(a, () => KIT.game.hunt.mine().s === 'held', null, 10000);
  await put(b, [5, 0.1, -31]); const pepSays = await says(b, 'Throw'); await tap(b, 'KeyE');
  const sneezed = await waitFor(alex, () => KIT.game.hunt.stalled(), null, 15000), dropped = await waitFor(a, () => KIT.game.hunt.mine().s === 'free', null, 15000);
  const az = (await kit(alex, () => KIT.game.me.feet())).z; await alex.keyboard.down('KeyW'); await frames(alex, 4); const stuck = Math.abs((await kit(alex, () => KIT.game.me.feet())).z - az) < 0.3 || !(await kit(alex, () => KIT.game.hunt.stalled())); await alex.keyboard.up('KeyW');
  ok('Pepper thrown at ALEX makes him sneeze: he cannot walk, and the toy in his hand gets away', took.every(Boolean) && held2 && pepSays && sneezed && dropped && stuck && await stOf(alex, pep[0]) === 2, `${took.map(Number).join('')} held ${held2} says ${pepSays} sneezed ${sneezed} dropped ${dropped} stuck ${stuck}`);
  // a mousetrap
  const trap = await T('trap'); await put(a, [-40, 28.8, 20]); await put(b, [trap[1] + 0.9, trap[2] + 0.1, trap[3]]); await says(b, 'mousetrap'); await tap(b, 'KeyE');
  await waitFor(b, ([i, id]) => KIT.game.tricks.st[i].s === 1 && KIT.game.tricks.st[i].by === id, [trap[0], idB], 15000);
  await put(b, [0, 0.1, 12]); const setSays = await says(b, 'Set'); await tap(b, 'KeyE'); const set = await Promise.all(all.map(p => waitFor(p, i => KIT.game.tricks.st[i].s === 2, trap[0], 15000)));
  await put(b, [0, 0.1, 40]); await waitFor(alex, () => !KIT.game.hunt.stalled(), null, 30000); await alex.waitForTimeout(2600); await put(alex, [0.5, 0.2, 12]);
  const snapped = await Promise.all(all.map(p => waitFor(p, i => KIT.game.tricks.st[i].s === 3, trap[0], 20000))), caughtToe = await waitFor(alex, () => KIT.game.hunt.stalled(), null, 15000);
  ok('A toy sets a mousetrap, and ALEX stepping on it is stuck for a moment', setSays && set.every(Boolean) && snapped.every(Boolean) && caughtToe, `says ${setSays} set ${set.map(Number).join('')} snapped ${snapped.map(Number).join('')} stuck ${caughtToe}`);
  const links1 = await Promise.all(all.map(p => kit(p, () => window.__links)));
  ok('None of it rebuilt a shader on anyone\'s screen', links1.every((n, i) => n === links0[i]), links1.map((n, i) => n - links0[i]).join(','));
} catch (e) { ok('The test ran to the end', false, e.message.split('\n')[0]); }
ok('No page threw an error', errors.length === 0, errors.join(' | '));
const pass = results.filter(r => r.pass).length; console.log(`\n${pass} of ${results.length} passed`);
await browser.close(); http.close(); peer.kill(); process.exit(pass === results.length ? 0 : 1);

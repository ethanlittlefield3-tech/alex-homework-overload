// ---------- boot: splash, then the lobby, then the game ----------
import { CONFIG, TEST } from './kit/config.js';
import { Net } from './kit/net.js';
import { createInput } from './kit/input.js';
import { createRenderer, createQuality, statsMeter } from './kit/quality.js';
import { createPhysics } from './kit/physics.js';
import { createLobby } from './kit/lobby.js';
import { splash } from './kit/splash.js';
import { createSettings, createHud } from './kit/ui.js';
import { setVolume, sfx, libSound } from './kit/audio.js';
import { noZoom } from './kit/nozoom.js';
import { createGame, ACTIONS } from './game.js';

const canvas = document.getElementById('cv');
const renderer = createRenderer(canvas);
let game = null;
const quality = createQuality(renderer, { onChange: (...a) => game && game.onQuality(...a) });
const input = createInput(canvas, { actions: ACTIONS });
const net = new Net();
const stats = statsMeter(renderer, quality);
const settings = createSettings({ quality, input, onChange: S => { setVolume(S.volume); game && game.onSettings(S); } });
const hud = createHud(input);
// Kenney interface sounds replace the synthesized ones once they load (the synth plays until then, or if the browser can't play OGG)
if (!TEST) for (const [n, f] of [['click', 'click_002'], ['back', 'back_001'], ['ding', 'confirmation_002'], ['buzz', 'error_004']]) libSound(n, `kenney-interface/${f}.ogg`).catch(() => { });
// a soft click on every button, for mouse, touch and controller alike
addEventListener('click', e => { if (e.target.closest('button')) sfx('click', 0.5); }, true);

// No zoom by accident on a phone or tablet: a button tapped twice is a double tap to the browser and two thumbs moving
// apart are a pinch, and an iPhone ignores what the page says about either (see kit/nozoom.js). The sticks and the
// touch buttons are refused outright; every other tap still counts once. A page that is zoomed anyway says how to get back.
noZoom({ surface: '#nk-touch .zone, #nk-touch .tb' });

const fit = () => { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); game && game.resize(w, h); };
addEventListener('resize', fit);

// pause: Esc or the Menu button. The match keeps running for everyone else.
const pause = document.getElementById('nk-pause');
const setPause = on => { pause.classList.toggle('hide', !on); input.menu(on ? pause : null); input.enabled = !on; input.showTouch(!on); if (on) input.unlockPointer(); else input.hush(); };
document.getElementById('nk-resume').onclick = () => { setPause(false); input.lockPointer(); };
document.getElementById('nk-psettings').onclick = () => settings.open(pause);
document.getElementById('nk-quit').onclick = () => { net.leave(); location.href = location.pathname; };
pause.addEventListener('nk-back', () => setPause(false));
addEventListener('keydown', e => { if (e.code === 'Escape' && !pause.classList.contains('hide') && !document.getElementById('nk-settings')) setPause(false); }); pause.addEventListener('nk-menu', () => setPause(false));
// leaving pointer lock with Esc pauses too (browsers swallow that Esc keypress)
// (only while the game still wants the pointer: at the end of a round the game lets it go itself, and the pause menu opened under the results and stayed)
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && game && game.running && input.device === 'kbm' && input.wantLock) setPause(true); });

(async () => {
  const [physics] = await Promise.all([createPhysics(), splash()]);
  game = createGame({ renderer, physics, net, input, quality, hud, settings });
  game.onQuality(quality.level, quality.L(), true); game.onSettings(settings.get()); fit();
  const hint = document.getElementById('nk-hud');
  const lobby = createLobby({ net, input, settings, onStart: opts => { game.start(opts); fit(); hint.classList.remove('hide'); hud.show(true); }, onLeave: why => { if (!game.running) return; if (!why) { location.href = location.pathname; return; } lostScreen(why); } });
  // the host left or the link dropped mid-match: say so, and go back to the menu only when the player presses the button
  function lostScreen(why) {
    game.stop(); hud.show(false); hint.classList.add('hide'); lobby.hide();
    const d = document.createElement('div'); d.className = 'nk-overlay'; d.id = 'nk-lost';
    d.innerHTML = `<div class="nk-panel"><h2>Connection lost</h2><p class="nk-hint"></p><div class="nk-row"><button class="nk-main" data-default>Back to menu</button></div></div>`;
    d.querySelector('p').textContent = why; d.querySelector('button').onclick = () => { location.href = location.pathname; };
    d.addEventListener('nk-back', () => d.querySelector('button').click()); document.body.appendChild(d); input.menu(d);
  }
  window.KIT = { net, game, input, quality, physics, lobby, settings, hud, CONFIG }; // for the console and the headless tests
  // the prompts change with the device in use: keys, controller buttons or touch labels
  const hints = () => { hint.innerHTML = game.hints ? game.hints() : ''; hint.classList.remove('ax-dim'); void hint.offsetWidth; hint.classList.add('ax-dim'); }; game.onHints = hints; // shown bright, then they step back
  input.onDevice(hints); hints();
  let last = performance.now();
  const frame = now => {
    requestAnimationFrame(frame);
    // A slow frame is made up in steps of 50 ms at most and only the last is drawn. Counted as one step of 50 ms, a device
    // under 20 pictures a second ran its own player, and on the host everything shared, in slow motion.
    const el = Math.min(0.4, Math.max(0, (now - last) / 1000)); last = now;
    const steps = Math.max(1, Math.ceil(el / 0.05)), dt = el / steps;
    for (let k = 0; k < steps; k++) {
      input.update(dt);
      if (game.running) { if (input.pressed('pause')) setPause(pause.classList.contains('hide')); game.frame(dt, k === steps - 1); }
      else if (k === steps - 1) renderer.clear();
    }
    if (game.running) quality.tick(Math.min(0.05, el), game.steady());
    stats(el);
  };
  requestAnimationFrame(frame);
  // Keep the host's world running while its tab is hidden. Browsers pause animation frames there and slow this clock
  // down to one tick a second, so the steps are made up from the time that really passed (the world ran at a tenth of
  // its speed for everyone while the host looked at another tab). Nothing is drawn: nobody is looking.
  let hid = performance.now();
  setInterval(() => {
    const now = performance.now(), gap = Math.min(1.5, (now - hid) / 1000); hid = now;
    if (!(document.hidden && game.running && net.host)) return;
    for (let n = Math.max(1, Math.round(gap / 0.05)); n-- > 0;) { input.update(0.05); game.frame(0.05, false); }
  }, 100);
})();

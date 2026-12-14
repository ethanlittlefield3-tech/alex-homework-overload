// ---------- the Nunchuck Studios splash: brand Option 12 "Volt in ember" ----------
// Dark green #0E1512, ember #FF6A2B, Oxanium. Click, tap, any key or any controller button skips it. ?nosplash=1 skips it for tests.
import { QS, CONFIG } from './config.js';

export const LOGO_SVG = `<svg viewBox="0 0 100 100" class="nsi" role="img" aria-label="Nunchuck Studios"><g fill="none" stroke="#EDF3EA" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" class="nsc"><path d="M8 30V18Q8 8 18 8H30"/><path d="M70 8H82Q92 8 92 18V30"/><path d="M92 70V82Q92 92 82 92H70"/><path d="M30 92H18Q8 92 8 82V70"/></g><g stroke="#EDF3EA" stroke-width="8" stroke-linecap="round" class="nsr"><line x1="38" y1="46" x2="38" y2="70"/><line x1="62" y1="46" x2="62" y2="70"/></g><path class="nsa" d="M38 46A12 12 0 0 1 62 46" stroke="#FF6A2B" stroke-width="4" stroke-dasharray="2 4" stroke-linecap="round" fill="none"/></svg>`;

export function splash() {
  return new Promise(done => {
    if (QS.get('nosplash')) return done();
    const sp = document.createElement('div'); sp.id = 'nk-splash'; sp.setAttribute('aria-label', 'Nunchuck Studios presents');
    sp.innerHTML = `${LOGO_SVG}<div class="nsn">NUNCHUCK</div><div class="nss"><i></i><span>STUDIOS</span><i></i></div><div class="nsp">presents</div><div class="nsg">${CONFIG.title}</div>`;
    document.body.appendChild(sp);
    let out = false, raf = 0;
    const go = () => { if (out) return; out = true; cancelAnimationFrame(raf); sp.classList.add('out'); removeEventListener('keydown', go); setTimeout(() => { sp.remove(); }, 700); done(); };
    sp.addEventListener('pointerdown', go); addEventListener('keydown', go);
    const poll = () => { try { for (const g of navigator.getGamepads ? navigator.getGamepads() : []) if (g && g.buttons.some(b => b.pressed)) return go(); } catch (e) { } raf = requestAnimationFrame(poll); }; poll();
    setTimeout(go, 3400);
  });
}

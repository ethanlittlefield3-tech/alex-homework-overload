# Nunchuck Kit

Starter template for Nunchuck Studios browser games (up to 7 friends, PC + Xbox controller + phone). Read README.md first, then docs/DECISIONS.md before changing a library.

- `src/kit/` is the shared kit; `src/game.js` is the game. Games made from the template change `src/kit/config.js` and replace `src/game.js`; fixes to the kit go back to this repo.
- Use `three/addons/...` imports (three r187 is ES modules only). Build with `npm run build`; never commit `dist/`.
- Every gameplay path must work with keyboard+mouse, a standard gamepad and touch. Add each new action to the game's ACTIONS with `keys`, `pad` and `touch`.
- Host-authoritative: only the host simulates shared things; players move their own character locally.
- A phone must never zoom its page by accident, and an iPhone ignores what a page says about it (`user-scalable=no` always; `touch-action` inside anything that scrolls; `pan-y` lets a double tap zoom; once a page is zoomed, double taps zoom everywhere and `touch-action: none` blocks the way back). `src/kit/nozoom.js` (the kit's) refuses the gestures by the touch events themselves and passes the tap on, so nothing is lost: a new stick or touch button must match the `surface` selector handed to `noZoom` in `src/main.js` (`#nk-touch .zone, #nk-touch .tb`), and anything else that is tapped must work by `click` or pointer events (not `mousedown` or `dblclick`). `tests/multiclient.mjs` plays a browser that ignores the page's settings.
- Lines here are dense, so a `//` typed into the middle of one turns every statement after it into words, and nothing complains (the kitchen island lost its milk jar and tea cup that way). Never put code after a remark on the same line. `tools/remarks.mjs` looks for it (a remark that follows code and ends in `;`), and the build stops when it finds one.
- Run `npm test` (headless room of 7) before pushing changes to `src/kit/`. Headless Chromium uses SwiftShader, so judge speed by draw calls, not fps.
- Assets: CC0 or listed in assets/LICENSES.md, in the same commit.
- No personal information in files or commits.

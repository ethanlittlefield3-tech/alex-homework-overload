# Nunchuck Kit

Starter template for Nunchuck Studios browser games (up to 7 friends, PC + Xbox controller + phone). Read README.md first, then docs/DECISIONS.md before changing a library.

- `src/kit/` is the shared kit; `src/game.js` is the game. Games made from the template change `src/kit/config.js` and replace `src/game.js`; fixes to the kit go back to this repo.
- Use `three/addons/...` imports (three r187 is ES modules only). Build with `npm run build`; never commit `dist/`.
- Every gameplay path must work with keyboard+mouse, a standard gamepad and touch. Add each new action to the game's ACTIONS with `keys`, `pad` and `touch`.
- Host-authoritative: only the host simulates shared things; players move their own character locally.
- Run `npm test` (headless room of 7) before pushing changes to `src/kit/`. Headless Chromium uses SwiftShader, so judge speed by draw calls, not fps.
- Assets: CC0 or listed in assets/LICENSES.md, in the same commit.
- No personal information in files or commits.

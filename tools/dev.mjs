// Dev server: rebuilds on every save and serves dist/ at http://localhost:8080 (add ?net=local to test rooms in several tabs)
import { watch } from 'node:fs';
import { build } from './build.mjs';
import { serve } from './serve.mjs';
let t = 0; const again = () => { clearTimeout(t); t = setTimeout(() => build().then(n => console.log('rebuilt', (n / 1e6).toFixed(2), 'MB'), e => console.error(e.message)), 80); };
await build(); watch('src', { recursive: true }, again); watch('assets', { recursive: true }, again);
serve('dist', +(process.env.PORT || 8080));

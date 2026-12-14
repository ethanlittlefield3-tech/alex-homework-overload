# Why the kit is built this way

Checked against each library's current docs and npm on 2026-12-14.

## Physics: Rapier (`@dimforge/rapier3d-compat` 0.21)

| | Rapier | cannon-es |
| --- | --- | --- |
| Speed | WebAssembly, several times faster with many bodies | Plain JavaScript |
| Walking characters | Built-in character controller: stairs, slopes, snapping to the ground, sliding along walls, pushing crates | Write it yourself |
| Stacks, joints, ropes | Stable | Jittery past a few stacked boxes |
| Still updated | Yes, regular releases | Last release 0.20.0, little activity |
| One-file build | Yes: the `-compat` build carries its WASM inside the JavaScript | Yes |
| Cost | Adds ~3 MB to the page (~1.2 MB once GitHub gzips it) | ~150 KB |

Rapier wins for climbing, carrying, vacuuming and pushing things around. The one cost is page size, which loads once and is then cached.

## Multiplayer: PeerJS with free TURN, host-authoritative

| | PeerJS (kept) | PlayroomKit | Colyseus |
| --- | --- | --- | --- |
| Cost | Free (public broker for the handshake only) | Freemium; free limits not published | Free software, but needs a server running all the time |
| Server we run | None | None (their cloud) | Yes, a Node server somewhere (paid host, or a free one that sleeps) |
| Room codes, phones joining | Built in the kit | Built in (their own lobby screen) | Build it |
| Works across homes and on mobile data | Yes once TURN is set up (see below). Without TURN some pairs can't connect | Yes, relays through their servers | Yes |
| Lock-in | None; open source | Closed service; the API and price can change | None |
| Fits our games | Host's browser runs the world, exactly like SCRAPWAR | Shared-state model, React peer dependency | Server runs the world |

**Picked: PeerJS**, kept and hardened: two channels per player (ordered events, unordered snapshots with stale ones dropped), a heartbeat that drops closed tabs within 6 seconds, room-full and match-started refusals, unique colors, invite links, and a `local` transport for testing many tabs with no internet.

**The gap it had:** with STUN only, two players behind strict home routers or on phone data (carrier NAT) sometimes can't connect at all. A TURN relay fixes that. The kit is ready for **Metered Open Relay** (free 20 GB a month; the sample's snapshots are about 25 KB a second, so a player who needs the relay uses roughly 90 MB an hour; most players connect directly and use none. That is a couple of hundred relayed player-hours a month, more if a game sends only what moved). Paste its credentials URL into `CONFIG.turn.meteredUrl`. Cloudflare's TURN (1 TB free) is the upgrade if we outgrow it, but it needs a small Cloudflare Worker to hand out logins.

**When to switch:** if we ever want a match to survive the host leaving, or more than ~10 players, move to Colyseus on a paid host. The game code talks to `Net` only, so only `src/kit/net.js` would change.

## Rendering: three.js r187, WebGL

WebGL 2 runs on every target (Chrome and Edge on PC, Edge on Xbox, Safari on iPhone, Chrome on Android). three's WebGPU renderer is skipped for now: not every phone has it.

## One file

The build inlines everything into `dist/index.html`, so a game is one link, works from GitHub Pages, and nothing loads from other websites at play time (only `assets/` beside it, and the PeerJS broker and TURN when online).

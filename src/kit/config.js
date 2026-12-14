// ---------- one place for each game's settings: change these first when you start a new game ----------
export const QS = new URLSearchParams(location.search);

export const CONFIG = {
  title: 'ALEX: HOMEWORK OVERLOAD',       // shown under the studio splash and on the lobby
  gameId: 'nk-alex-homework-overload',       // unique per game: room ids are "<gameId>-<code>" on the PeerJS broker
  maxPlayers: 7,                 // the studio's target: up to 7 friends, the host included
  joinMidGame: true,             // false: the room locks when the host presses Start
  tickRate: 20,                  // host snapshots a second (20 is plenty with interpolation)
  // the studio's model library (assets/library, browse it at viewer.html). A game can delete its own copy and load
  // the kit's instead: 'https://ethanlittlefield3-tech.github.io/nunchuck-kit/assets/library/'
  library: 'assets/library/',
  colors: [0xff6a2b, 0x3fd0ff, 0x9dff5a, 0xffd23f, 0xd96bff, 0xff4f7b, 0xf2f2f2], // one per seat, readable on dark; the host hands out a free one if two pick the same
  turn: {
    // Free TURN so players in different homes, and phones on mobile data, always connect.
    // Metered Open Relay (20 GB a month free): make a free account at metered.ca, create a TURN app,
    // and paste its credentials URL here, e.g. 'https://YOURAPP.metered.live/api/v1/turn/credentials?apiKey=KEY'.
    // The key only hands out TURN logins, so it is fine in a public page; lock it to your Pages domain in Metered if offered.
    meteredUrl: QS.get('turn') || 'https://nunchuckstudios.metered.live/api/v1/turn/credentials?apiKey=a07372d3966915301c94911c72e29431247a', // the studio's Metered app; games may share it
    servers: null,                // or a fixed list: [{ urls: 'turn:host:3478', username, credential }]
  },
};

// ?test=1: the headless tests' light mode. Skips the sky, textures, character models and sound files so 7 software-rendered pages keep up
export const TEST = QS.has('test');

export const IS_TOUCH = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
export const IS_MOBILE = IS_TOUCH && Math.min(screen.width, screen.height) < 820;

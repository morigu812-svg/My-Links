# LINK BASE GAMES native implementation

The eleven mini-games use LINK BASE GAMES game modules mounted directly into the page. There are no game iframes, embedded HTML documents, document loaders, srcdoc or game postMessage bridges. Tile mechanics, block placement, falling pieces, fruit collision/merging, maze/ghost movement and flight mechanics are implemented in `engines/` with a shared native UI and lifecycle.

The Shogi/Othello pure rules and twenty-level CPU worker remain from the site's own prior implementation. Chess uses the bundled chess.js 0.10.3 rules library and retains its copyright/license header. It is a rules library, not a game page. Artwork is retained from Hibiki2026/Mini-games.

Rankings keep the existing game IDs and mode IDs. New completed games report through the direct controller. Undo and imported/resumed state disqualify that run. A finish is sent only once and retries remain idempotent. Existing public nickname/score privacy boundaries are unchanged.

Legacy best-score keys are preserved. 2048 reads its former saved board. Suika SUIKA5/6 and Pacman v3/v4 codes can be consumed from the batch-import queue or the native game's code input. New Suika/Pacman progress uses versioned native snapshots; old game pages do not need to run. Different physics can settle the imported fruit arrangement after resuming. Original source-site migration opens https://mini-games-jhpr.onrender.com/ .

Fullscreen uses the browser API when available, with a viewport-sized in-page fallback on missing or rejected APIs. The fallback has an explicit restore button and Escape support. Mobile visual viewport and safe-area changes update the available height.

Run `node --test virtual/arcade/integration.test.mjs virtual/arcade/games/board-games/cpu.test.cjs admin-bgm.test.cjs` from the repository root.

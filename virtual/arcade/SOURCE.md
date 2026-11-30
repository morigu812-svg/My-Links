# LINK BASE GAMES: original implementation restoration

Source collection: https://github.com/Hibiki2026/Mini-games at 23a54f0f1ac355616a82e59f62fbecb17211c333. Source-site link: https://mini-games-jhpr.onrender.com/. The hosted site could not be fetched in this environment; the source repository referenced by the preceding implementation is the verified basis.

## Restored games
All eleven entries now route directly to nine locally hosted game documents: Shogi, Othello, Chess (shared board-games page), Suika, Garden Gnome, Pacman, Floppy 2048, Floppy Bird, Tetris (including sand), Block Blast (including gems), and 2048. The original documents, styles, algorithms, drawing, controls and game-specific features are retained. The board CPU worker, chess.js, 3D board styles and result effects are restored from the same source. Suika uses the original Matter.js 0.19.0, vendored with its MIT license from liabru/matter-js tag 0.19.0; no CDN runtime is required.

## Integration boundaries
No iframe, embedded document, or game postMessage bridge is used. The old ?game= and hash links redirect to the same-origin top-level game page. All game pages keep the existing entry guard and downtime check. A movable, shadow-DOM LB menu provides game list, fullscreen, reload, data transfer, rankings, nickname and retry controls without restyling the original game. The original games own their mode and start/restart controls. The LB menu inherits the saved presentation preference. Opening it does not guarantee gameplay will pause.

Ranking IDs, mode IDs, API endpoints, identity storage and backend remain unchanged. Hooks report actual starts and finishes once, and disqualify imported/resumed play and board undo. Old scores remain, but scores earned with different mechanics may not be directly comparable. Suika keeps the existing combined normal ranking ID. No new server/database service is used. The original game can run even if leaderboard requests fail.

Original 2048 storage, best-score and history keys and transfer code formats are retained. Original-format Suika/Pacman progress is stored separately; SUIKA5/6 and Pacman v3/v4 imports are accepted via the original validators. Previous independent-engine SUIKA7/Pacman v5/native snapshot data is NOT silently converted or deleted because the game physics/actors/fruit types differ; it can be exported in the existing batch migration interface. New original-format resume data remains unranked.

The prior engines/ and inactive player fixture are retained for regression comparison only; production routing no longer uses those implementations. Only original game documents and minimal integration hooks are used for the eleven restored entries.

## Verification
Source-level script compilation, guard and score hooks for all nine documents, original Pacman maze reachability and save/restore, route coverage, score de-duplication and migration preservation checks. Run node --test virtual/arcade/integration.test.mjs virtual/arcade/games/board-games/cpu.test.cjs. Actual deployed play, mobile rendering and live leaderboard communication require a browser test; this environment cannot fetch a full checkout over the network.

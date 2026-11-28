# Imported Mini-games

Source: https://github.com/Hibiki2026/Mini-games at fbb106deba5bf5a2005739d193e6c0f610ebc307 (2026-11-28).

All 11 listed games are copied locally: Shogi, Othello, Chess, Suika, Garden Gnome, Pacman, Floppy 2048, Floppy Bird, Tetris and Block Blast and 2048. The three board games share one rules/UI implementation.

The game rules, controls, browser saves, transfer-code screens, 3D board effects and result animations are retained. The integration adds start/completion hooks and same-origin game-host messages; gameplay does not depend on the leaderboard service. Existing Mini-games browser saves remain on their original origin and are not automatically transferred. Existing per-game transfer features remain available.

Ranking identities use IndexedDB with a random ID and secret. Only the chosen nickname, score and record date are returned by the public leaderboard; school names, LINK BASE browser IDs and login tokens are not sent. Modes/difficulties have separate rankings. Board-game records count wins at the selected CPU level; Garden Gnome records distance; other games record their best completed score. A run can only be completed once; retries do not count a second win. Restores and board undo disqualify that run. Rankings have input limits and rate limiting, but browser-reported scores are not an authoritative anti-cheat system.

CPU search uses a worker, iterative deepening, alpha-beta pruning, move ordering and increasing thinking budgets across the original 20 levels. Chess uses negamax and tactical continuation search with a consistent color perspective. Othello evaluates both players' position, mobility, frontier and corners, then searches endgames. Shogi evaluates board and hand material, advancement and king shelter. These are independent game difficulty levels, not certified Elo/dan ratings.

The bundled chess.js 0.10.3 retains its original copyright/license header. Original: https://github.com/jhlywa/chess.js/tree/v0.10.3 . Suika retains its existing HTTPS Matter.js dependency.

Checks: `node --test virtual/arcade/integration.test.mjs virtual/arcade/games/board-games/cpu.test.cjs` and `node virtual/arcade/games/board-games/regression.cjs`.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "solver.js"), "utf8");
const solver = vm.runInNewContext(source + "\nBlockBlastSolver");
const single = {shape:[[0,0]]};
const vertical = {shape:[[0,0],[1,0],[2,0],[3,0]]};
const empty = () => Array.from({length:8}, () => Array(8).fill(0));
const checker = () => empty().map((row, r) => row.map((_, c) => (r + c) % 2));
const choose = (board, hand, holds = [null], gems = null) =>
 solver.choose({board, hand, holds, gems}, 24).moves[0];

test("one cell clears a crossing row and column together", () => {
 const board = empty();
 for (let i = 0; i < 8; i++) board[2][i] = board[i][3] = 1;
 board[2][3] = 0;
 const move = choose(board, [single]);
 assert.deepEqual([move.r, move.c], [2,3]);
});

test("a gem breaks a tie between two line clears", () => {
 const board = empty();
 for (const r of [0,7]) board[r].fill(1, 1);
 for (const r of [0,7]) {
  const gems = empty();
  gems[r][5] = true;
  const move = choose(board, [single], [null], gems);
  assert.deepEqual([move.r, move.c], [r,0]);
 }
});

test("clear a row first to open space for an otherwise blocked piece", () => {
 const board = checker();
 board[1].fill(1);
 board[1][7] = 0;
 for (const r of [0,2,3]) board[r][0] = 0;
 const move = choose(board, [vertical, single]);
 assert.deepEqual([move.type, move.index, move.r, move.c], ["hand",1,1,7]);
});

test("a blocked hand can use an occupied hold and an empty hold draws a replacement", () => {
 const board = checker();
 const fromHold = choose(board, [vertical], [single]);
 assert.equal(fromHold.type, "hold");
 assert.equal(board[fromHold.r][fromHold.c], 0);
 const store = choose(board, [vertical, single]);
 assert.deepEqual([store.type, store.index, store.slot], ["store",0,0]);
 assert.equal(choose(board, [vertical], [null]), undefined);
});

test("a reserve single stays available for a future one-cell gap", () => {
 const board = empty();
 const move = choose(board, [single, vertical]);
 assert.deepEqual([move.type, move.index, move.slot], ["store",0,0]);
 assert.notEqual(choose(board, [single, vertical], [single, null]).type, "store");
 board[3].fill(1, 1);
 const clear = choose(board, [single]);
 assert.deepEqual([clear.type, clear.r, clear.c], ["hand",3,0]);
});

test("among single-line clears, prefer the one that leaves space for the future L piece", () => {
 const board = ["10011010","11100101","11011111","11101011",
  "00111011","11110110","11100110","10001010"].map(row => [...row].map(Number));
 const lShape = [[0,0],[1,0],[2,0],[2,1],[2,2]];
 const position = {board, hand:[single], holds:[], shapes:[lShape]};
 const before = JSON.stringify(position);
 const result = solver.choose(position, 64);
 const move = result.moves[0];
 assert.deepEqual([move.r, move.c], [4,0]);
 assert.equal(result.depth, 2);
 assert.equal(JSON.stringify(position), before);
});

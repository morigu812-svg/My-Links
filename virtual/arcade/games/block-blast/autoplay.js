"use strict";

const blastAuto = (() => {
 const storageKey = "blockBlastAutoRun.v1";
 const speeds = {
  turbo:{width:24, delay:5, travel:190}, strong:{width:48, delay:220, travel:650},
  normal:{width:20, delay:80, travel:420}, fast:{width:10, delay:20, travel:240}
 };
 const history = [];
 let running = false, worker = null, timer = null, watchdog = null;
 let turns = 0, rewinds = 0;
 let localSearch = false, cancelPickup = null;

 const status = text => $("autoStatus").textContent = text;
 const speed = () => speeds[$("autoSpeed").value] || speeds.strong;

 function snapshot() {
  return {
   board:state.board.map(row => row.slice()), gems:state.gems.map(row => row.slice()),
   hand:state.hand.slice(), holds:state.holds.slice(), score:state.score,
   mode:currentMode, stage, collectedGems, gemGoal
  };
 }

 function restore(saved) {
  currentMode = saved.mode;
  stage = saved.stage;
  collectedGems = saved.collectedGems;
  gemGoal = saved.gemGoal;
  state = {board:saved.board, gems:saved.gems, hand:saved.hand, holds:saved.holds,
   score:saved.score, busy:false, over:false};
  selected = null;
  render();
 }

 function saveTab() {
  if (!running || state.busy || state.over) return;
  try {
   sessionStorage.setItem(storageKey, JSON.stringify({position:snapshot(), speed:$("autoSpeed").value, turns, rewinds}));
  } catch {}
 }

 function controls() {
  $("gameArea").classList.toggle("auto-running", running);
  $("autoStart").disabled = running;
  $("autoStop").disabled = !running;
  $("restartButton").disabled = running;
  $("menuButton").disabled = running;
  render();
 }

 function schedule() {
  if (!running || state.busy || timer !== null) return;
  timer = setTimeout(() => {
   timer = null;
   think();
  }, speed().delay);
 }

 function afterTurn() {
  if (!running) return;
  saveTab();
  schedule();
 }

 function carry(piece, origin, target, move, drop) {
  const toHold = move.type === "store";
  const sourceShape = origin.querySelector(".shape");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const travel = reduced ? 0 : speed().travel;
  const start = performance.now();
  const width = 1 + Math.max(...piece.shape.map(([, x]) => x));
  const height = 1 + Math.max(...piece.shape.map(([y]) => y));
  let frame, release, cellSize, gap, preview = false;

  function draw(now) {
   const first = cells[0].getBoundingClientRect();
   const spacing = cells[1].getBoundingClientRect().left - first.right;
   if (first.width !== cellSize || spacing !== gap) {
    cellSize = first.width;
    gap = spacing;
    ghost.replaceChildren(makeShape(piece, cellSize, gap));
   }
   if (!cellSize) return;
   const from = sourceShape.getBoundingClientRect(), to = target.getBoundingClientRect();
   const w = width * cellSize + (width - 1) * gap;
   const h = height * cellSize + (height - 1) * gap;
   const endScale = toHold ? Math.min(1, 13 / cellSize) : 1;
   const endX = toHold ? to.left + (to.width - w * endScale) / 2 : to.left;
   const endY = toHold ? to.top + (to.height - h * endScale) / 2 : to.top;
   const t = travel ? Math.min(1, Math.max(0, (now - start) / travel)) : 1;
   const ease = t * t * (3 - 2 * t);
   const scale = (1 - ease) * from.width / w + ease * endScale;
   const lift = Math.sin(Math.PI * ease) * Math.min(24, Math.hypot(endX - from.left, endY - from.top) * 0.12);
   const x = from.left + (endX - from.left) * ease;
   const y = from.top + (endY - from.top) * ease - lift;
   ghost.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) scale(' + scale + ')';
   if (t >= 0.84 && !preview) {
    preview = true;
    if (toHold) target.classList.add("drop-target");
    else showPreview(move.r, move.c, piece);
   }
   frame = requestAnimationFrame(draw);
  }

  function clean() {
   cancelAnimationFrame(frame);
   clearTimeout(release);
   origin.classList.remove("lifting");
   target.classList.remove("drop-target");
   ghost.hidden = true;
   ghost.classList.remove("auto-drag");
   ghost.style.transform = "";
   if (preview && !toHold) clearPreview();
  }

  origin.classList.add("lifting");
  ghost.style.left = ghost.style.top = "";
  ghost.classList.add("auto-drag");
  ghost.hidden = false;
  draw(start);
  // A pending drop can also settle while background tabs suspend animation frames.
  release = setTimeout(() => { clean(); drop(); }, travel + Math.max(65, travel * 0.2));
  return clean;
 }

 function play(move, retry = false) {
  const toHold = move.type === "store";
  const source = toHold ? {type:"hand", index:move.index} : move;
  const piece = getPiece(source);
  if (!piece || state.busy || state.over) return false;
  if (toHold ? (move.slot >= maxSlots() || state.holds[move.slot]) : !canPlace(state.board, piece, move.r, move.c)) return false;
  const origin = (source.type === "hand" ? piecesEl : slotsEl).children[source.index];
  const target = toHold ? slotsEl.children[move.slot] : cells[move.r * 8 + move.c];
  cancelPickup = carry(piece, origin, target, move, () => {
   cancelPickup = null;
   if (!running) return;
   if (globalThis.ArcadeInput?.menuOpen) { globalThis.ArcadeInput.whenMenuClosed().then(schedule); return; }
   if (toHold) putInHold(piece, move.slot, source);
   else if (!place(move.r, move.c, source)) { recover(); return; }
   turns++;
   if (retry) rewinds++;
   status("自動プレイ中（" + turns.toLocaleString() + " 手）");
   if (toHold) finishTurn();
  });
  return true;
 }

 function recover() {
  while (history.length) {
   const frame = history.pop();
   const alternative = frame.remaining.shift();
   // Restore a fresh copy so trying one alternative cannot modify the next.
   restore(JSON.parse(frame.position));
   if (frame.remaining.length) history.push(frame);
   if (play(alternative, true)) {
    status("別の置き方で再挑戦中");
    return;
   }
  }
  startMode(currentMode);
  status("新しい盤面で自動プレイを継続中");
  afterTurn();
 }

 function apply(result) {
  if (!running) return;
  if (globalThis.ArcadeInput?.menuOpen) { globalThis.ArcadeInput.whenMenuClosed().then(schedule); return; }
  const [move, ...remaining] = result.moves;
  if (!move) { recover(); return; }
  if (remaining.length) {
   history.push({position:JSON.stringify(snapshot()), remaining});
   if (history.length > 40) history.shift();
  }
  $("autoThinking").textContent = result.depth + "手先まで比較 ／ " + result.nodes.toLocaleString() + " 通りの配置を探索";
  if (!play(move)) recover();
 }

 function stopWorker() {
  if (worker) worker.terminate();
  worker = null;
  clearTimeout(watchdog);
  watchdog = null;
 }

 function think() {
  if (!running || state.busy) return;
  if (globalThis.ArcadeInput?.menuOpen) { globalThis.ArcadeInput.whenMenuClosed().then(schedule); return; }
  if (state.over) { recover(); return; }
  const position = {board:state.board, gems:currentMode === "gems" ? state.gems : null,
   hand:state.hand, holds:state.holds.slice(0, maxSlots()), shapes:SHAPES};
  function fallback() {
   stopWorker();
   localSearch = true;
   if (running) apply(BlockBlastSolver.choose(position, 2));
  }
  if (localSearch) { fallback(); return; }
  try {
   if (!worker) worker = new Worker("solver.js");
   const active = worker;
   active.onmessage = ({data}) => {
    if (worker !== active) return;
    clearTimeout(watchdog);
    watchdog = null;
    apply(data);
   };
   active.onerror = () => { if (worker === active) fallback(); };
   let width = speed().width;
   if ($("autoSpeed").value === "turbo") {
    const filled = state.board.reduce((total, row) => total + row.filter(Boolean).length, 0);
    width = filled >= 32 ? 64 : filled >= 18 ? 32 : 16;
   }
   active.postMessage({position, width});
   watchdog = setTimeout(fallback, 5000);
  } catch { fallback(); }
 }

 function begin() {
  globalThis.ArcadeScore?.invalidate();
  running = true;
  history.length = 0;
  localSearch = false;
  selected = drag = null;
  ghost.hidden = true;
  controls();
  status("自動プレイ中");
  if (boardEl.getBoundingClientRect().top < 0) boardEl.scrollIntoView({block:"start"});
  if (state.over) recover();
  else afterTurn();
 }

 function stop() {
  running = false;
  if (cancelPickup) cancelPickup();
  cancelPickup = null;
  clearTimeout(timer);
  timer = null;
  stopWorker();
  history.length = 0;
  try { sessionStorage.removeItem(storageKey); } catch {}
  controls();
  $("autoThinking").textContent = "";
  status("停止中（" + turns.toLocaleString() + " 手）");
 }

 $("autoStart").addEventListener("click", () => {
  if (running || !state) return;
  turns = rewinds = 0;
  begin();
 });
 $("autoStop").addEventListener("click", stop);
 $("autoSpeed").addEventListener("change", () => { if (running) saveTab(); });

 function resume() {
  try {
   const saved = JSON.parse(sessionStorage.getItem(storageKey));
   if (!saved || !["classic", "gems"].includes(saved.position?.mode)) return;
   startMode(saved.position.mode);
   restore(saved.position);
   if (Object.hasOwn(speeds, saved.speed)) $("autoSpeed").value = saved.speed;
   turns = saved.turns;
   rewinds = saved.rewinds;
   begin();
  } catch {
   try { sessionStorage.removeItem(storageKey); } catch {}
   if (state) showModeMenu();
  }
 }

 return {afterTurn, resume, get running() { return running; },
  get fast() { return running && ["fast", "turbo"].includes($("autoSpeed").value); }};
})();
blastAuto.resume();

"use strict";

const SuikaAutoplay = (() => {
  const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
  const range = (level, bounds) => {
    const margin = bounds.radii[level] + bounds.wall / 2;
    return [bounds.left + margin, bounds.right - margin];
  };

  function landing(x, level, fruits, bounds) {
    const radius = bounds.radii[level];
    let y = bounds.floor - bounds.wall / 2 - radius;
    let hit = -1;

    for (let i = 0; i < fruits.length; i++) {
      const fruit = fruits[i];
      const span = radius + bounds.radii[fruit.level];
      const dx = x - fruit.x;
      if (Math.abs(dx) >= span) continue;

      const contact = fruit.y - Math.sqrt(span * span - dx * dx);
      if (contact < y) {
        hit = i;
        y = contact;
      }
    }

    return { y, hit };
  }

  function forecast(x, level, fruits, bounds) {
    const radius = bounds.radii[level];
    let { y, hit } = landing(x, level, fruits, bounds);
    let finalX = x;

    // Drops beside the sloped wall tend to slide toward the deep part.
    // Only project that slide if the first landing has no fruit contact.
    if (hit === -1) {
      const inner = bounds.floorInset + bounds.wall / 2 + radius + 2;
      finalX = clamp(x, bounds.left + inner, bounds.right - inner);
      if (finalX !== x) ({ y, hit } = landing(finalX, level, fruits, bounds));
    }

    let placed = { x: finalX, y, level };
    let reward = 0;
    let board = fruits.slice();
    const top = y - radius;
    if (hit !== -1 && board[hit].level === level && level < bounds.radii.length - 1) {
      const other = board[hit];
      board.splice(hit, 1);
      placed = {
        x: (placed.x + other.x) / 2,
        y: (placed.y + other.y) / 2,
        level: level + 1
      };
      reward += 54 + level * 13;
    }

    board.push(placed);
    // Deep landings make space; exposed same-size neighbours favour follow-up
    // merges. A high stack at the opening is much worse than a missed merge.
    let neighbour = 0;
    if (!reward && level < bounds.radii.length - 1) {
      for (const other of fruits) {
        if (other.level !== level) continue;
        const gap = Math.hypot(placed.x - other.x, placed.y - other.y) - radius * 2;
        if (gap >= 0) neighbour = Math.max(neighbour, 12 * (1 - Math.min(gap / 58, 1)));
      }
    }
    const stackHeight = bounds.floor - top;
    const openingRisk = Math.max(0, bounds.rim + 104 - top);
    const slide = Math.abs(x - finalX);
    const value = reward + neighbour - stackHeight * 0.22 -
      openingRisk * (0.8 + openingRisk / 68) - slide * 0.22;
    return { x, value, board };
  }

  function choose(fruits, current, next, bounds) {
    const [left, right] = range(current, bounds);
    const center = (bounds.left + bounds.right) / 2;
    if (!fruits.length) return clamp(center - 52, left, right);

    function samples(level, from, to, step, board) {
      const xs = new Set([from, to, center].map(x => clamp(x, from, to)));
      for (let x = from; x < to; x += step) xs.add(x);
      for (const item of board) {
        if (item.level === level) xs.add(clamp(item.x, from, to));
      }
      return [...xs];
    }

    const first = samples(current, left, right, 9, fruits)
      .map(x => forecast(x, current, fruits, bounds))
      .sort((a, b) => b.value - a.value);
    const [nextLeft, nextRight] = range(next, bounds);
    let best = first[0].x;
    let bestValue = -Infinity;
    for (const candidate of first.slice(0, 8)) {
      let second = -Infinity;
      for (const x of samples(next, nextLeft, nextRight, 17, candidate.board)) {
        second = Math.max(second, forecast(x, next, candidate.board, bounds).value);
      }
      const value = candidate.value + 0.48 * second - Math.abs(candidate.x - center) * 0.017;
      if (value > bestValue) {
        best = candidate.x;
        bestValue = value;
      }
    }
    return best;
  }

  function create({ startButton, stopButton, status, onStart, getState, aim, drop, bounds }) {
    let active = false;
    let planned = false;
    let at = 0;

    function setStatus(text) {
      status.textContent = text;
    }

    function stop(reason = "停止中") {
      active = false;
      planned = false;
      startButton.disabled = false;
      stopButton.disabled = true;
      setStatus(reason);
    }

    startButton.addEventListener("click", () => {
      if (active || getState().over) return;
      onStart();
      active = true;
      planned = false;
      at = performance.now();
      startButton.disabled = true;
      stopButton.disabled = false;
      setStatus("自動プレイ中");
    });
    stopButton.addEventListener("click", () => stop());

    function tick(now) {
      if (!active) return;
      const state = getState();
      if (state.over) {
        stop("ゲームオーバーで停止しました");
        return;
      }
      if (state.cooldown > 0 || now < at) return;
      if (planned) {
        // Use the exact same drop as manual play; physics, score and saves
        // all remain owned by the game.
        drop();
        planned = false;
        at = now + 870;
        return;
      }
      const moving = state.fruits.some(f => f.speed > 1.15 && f.y < bounds.floor);
      if (moving && now < at + 760) return;
      aim(choose(state.fruits, state.current, state.next, bounds));
      planned = true;
      at = now + 140;
    }

    return { tick, stop, get active() { return active; } };
  }

  return { choose, create };
})();

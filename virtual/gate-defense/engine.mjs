export const LANES = [-0.57, 0.57];
export const WAVE_COUNT = 3;
export const SHOT_INTERVAL = 0.5;
const MAX_TEAM = 99;
const EDGE = 0.85;
export const APPROACH = 0.855;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function newRun() {
  return {
    x: 0, team: 1, hp: 100, weapon: 1, combo: 0, kills: 0, damage: 0, feedback: [], score: 0, wave: 1, time: 0, distance: 0,
    nextGate: 1, nextEnemy: 3.35, gatesMade: 0, enemiesMade: 0,
    shotClock: 0, shots: 0, shotTimes: [], volleys: [], flash: 0, cue: null, gates: [], enemies: [],
    bossSpawned: false, intermission: 0, result: null
  };
}

function addGate(run) {
  const index = run.gatesMade++;
  const positive = (index + run.wave - 1) % 2;
  const bonus = index > 1 && index % 3 === 2 ? { multiply: 2 } : { add: 4 + run.wave + index };
  const penalty = index === 0 && run.wave === 1 ? { add: 2 } : { add: -(2 + run.wave + index) };
  run.gates.push({ weapon: index === 2 || index === 4, z: 0, options: positive ? [penalty, bonus] : [bonus, penalty] });
}

function addEnemy(run) {
  const index = run.enemiesMade++;
  const lane = (index + Math.floor(index / 3) + run.wave) % 2;
  const hp = [24, 125, 230][run.wave - 1] + Math.floor(index / 2) * [4, 10, 18][run.wave - 1];
  for (let member = 0; member < 7; member++) {
    const offset = (member % 3 - 1) * 0.13;
    const individualHp = Math.max(4, Math.ceil(hp / 7));
    run.enemies.push({
      x: clamp(LANES[lane] + offset, -EDGE, EDGE),
      z: -Math.floor(member / 3) * 0.018,
      offset, hp: individualHp, maxHp: individualHp, boss: false, hit: 0
    });
  }
}

function addBoss(run) {
  const hp = [420, 1500, 2600][run.wave - 1];
  run.enemies.push({ x: 0, z: 0, hp, maxHp: hp, boss: true, hit: 0 });
  run.bossSpawned = true;
  run.cue = { text: 'ボス接近', life: 1.6, danger: true };
}

function feedback(run, text, x, z, kind) {
  run.feedback.push({text, x, z, kind, time:run.distance});
  if (run.feedback.length > 24) run.feedback.shift();
}

function takeGate(run, gate) {
  if (Math.abs(run.x) < 0.16) return;
  const option = gate.options[Number(run.x >= 0)];
  if (gate.weapon) {
    run.weapon = Math.min(6, run.weapon + 1);
    run.hp = Math.min(100, run.hp + 20);
    feedback(run, 'Lv.' + run.weapon + ' ↑', run.x, APPROACH, 'upgrade');
    run.cue = { text: '武器レベル ' + run.weapon, life: 1.2, danger: false };
    return;
  }
  const before = run.team;
  run.team = clamp(option.multiply ? before * option.multiply : before + option.add, 1, MAX_TEAM);
  const difference = run.team - before;
  if (difference > 0) {
    run.score += difference * 10;
    feedback(run, '＋' + difference + '人', run.x, APPROACH, 'upgrade');
  }
  run.cue = { text: `${difference >= 0 ? '+' : '−'}${Math.abs(difference)} 人`, life: 0.9, danger: difference < 0 };
}

function fire(run) {
  run.flash = 0.09;
  run.shots += 1;
  run.volleys.push({time:run.distance,x:run.x,team:run.team});
  run.volleys=run.volleys.filter(shot=>run.distance-shot.time<2.4);
  run.shotTimes.push(run.distance);
  run.shotTimes = run.shotTimes.filter(time => run.distance - time < 2.4);
  let target;
  for (const enemy of run.enemies) {
    const aligned = Math.abs(enemy.x - run.x) < (enemy.boss ? 0.52 : 0.40);
    if (aligned && enemy.z > 0.09 && (!target || enemy.z > target.z)) target = enemy;
  }
  const gate = run.gates.filter(g => g.z > 0.09 && (!target || g.z > target.z)).sort((a,b) => b.z-a.z)[0];
  if (gate && Math.abs(run.x) > 0.16) {
    if (!gate.weapon) {
      const option = gate.options[Number(run.x >= 0)];
      if (!option.multiply) option.add += 1 + Math.floor(run.weapon / 2);
    }
    return;
  }
  if (!target) return;
  target.hit = 0.11;
  const damage = Math.min(target.hp, (1 + Math.floor(run.team * 0.18)) * (1 + (run.weapon - 1) * 0.65));
  target.hp -= damage;
  run.damage += damage;
  feedback(run, '−' + Math.ceil(damage), target.x, target.z, 'damage');
  if (target.hp > 0) return;
  run.enemies.splice(run.enemies.indexOf(target), 1);
  run.kills += 1;
  run.combo += 1;
  const points = target.boss ? run.wave * 600 : Math.ceil((50 + 15 * run.wave) / 7);
  run.score += points;
  feedback(run, '+' + points, target.x, target.z, 'score');
  if (target.boss) {
    run.cue = { text: 'ボス撃破！', life: 1.5, danger: false };
  }
}

export function step(run, dt, steer, target) {
  if (run.result) return;
  const shift = target === null ? steer * dt * 2.6 : clamp((target - run.x) * 15 * dt, -0.18, 0.18);
  run.x = clamp(run.x + shift, -EDGE, EDGE);
  run.distance += dt;
  run.feedback = run.feedback.filter(event => run.distance - event.time < 1.1);
  run.flash = Math.max(0, run.flash - dt);
  if (run.cue) {
    run.cue.life -= dt;
    if (run.cue.life <= 0) run.cue = null;
  }
  if (run.intermission > 0) {
    run.intermission -= dt;
    if (run.intermission > 0) return;
    if (run.wave === WAVE_COUNT) {
      run.result = 'win';
      return;
    }
    Object.assign(run, { wave: run.wave + 1, time: 0, nextGate: 0.8, nextEnemy: 2, gatesMade: 0, enemiesMade: 0, bossSpawned: false });
  }
  run.time += dt;
  if (run.time >= run.nextGate && run.gatesMade < 5) {
    addGate(run);
    run.nextGate += 2.65;
  }
  if (run.time >= run.nextEnemy && run.time < 14.8) {
    addEnemy(run);
    run.nextEnemy += 3.4 - run.wave * 0.25;
  }
  if (run.time >= 15.4 && !run.bossSpawned) addBoss(run);

  for (const gate of run.gates) {
    gate.z += dt * 0.10;
    if (gate.z >= APPROACH) takeGate(run, gate);
  }
  run.gates = run.gates.filter(gate => gate.z < APPROACH);

  run.shotClock -= dt;
  if (run.shotClock <= 0) {
    run.shotClock += SHOT_INTERVAL / (1 + (run.weapon - 1) * 0.18);
    fire(run);
  }

  for (const enemy of run.enemies) {
    enemy.hit = Math.max(0, enemy.hit - dt);
    const gap = clamp(run.x + (enemy.offset || 0), -EDGE, EDGE) - enemy.x;
    enemy.x += clamp(gap, -dt * 0.22, dt * 0.22);
    enemy.z = Math.min(APPROACH, enemy.z + dt * (enemy.boss ? 0.032 : 0.04 + run.wave * 0.003));
    const inReach = enemy.z >= APPROACH - 0.025 && Math.abs(gap) < 0.28;
    if (!inReach) {
      enemy.attack = 0;
      continue;
    }
    const before = enemy.attack || 0;
    enemy.attack = before + dt;
    // The damage lands once when the wind-up reaches the forward swing.
    if (before < 0.65 && enemy.attack >= 0.65) {
      run.combo = 0;
      run.hp = Math.max(0, run.hp - (enemy.boss ? 24 : Math.ceil((8 + run.wave * 2) / 7)));
      run.cue = { text: '殴られた！ HP ' + run.hp, life: 0.8, danger: true };
      if (run.hp === 0) {
        run.team = 0;
        run.result = 'loss';
        return;
      }
    }
    if (enemy.attack >= 1.5) enemy.attack -= 1.5;
  }
  if (run.bossSpawned && run.enemies.length === 0) {
    run.intermission = 1.5;
    run.gates.length = 0;
  }
}

export const LANES = [-0.57, 0.57];
export const WAVE_COUNT = 3;
export const SHOT_INTERVAL = 0.22;
const MAX_TEAM = 99;
const EDGE = 0.85;
export const APPROACH = 0.855;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function newRun() {
  return {
    x: 0, team: 1, hp: 100, weapon: 1, score: 0, wave: 1, time: 0, distance: 0,
    nextGate: 1, nextEnemy: 3.35, gatesMade: 0, enemiesMade: 0,
    shotClock: 0, flash: 0, cue: null, gates: [], enemies: [],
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
  run.enemies.push({ x: LANES[lane], z: 0, hp, maxHp: hp, boss: false, hit: 0 });
}

function addBoss(run) {
  const hp = [420, 1500, 2600][run.wave - 1];
  run.enemies.push({ x: 0, z: 0, hp, maxHp: hp, boss: true, hit: 0 });
  run.bossSpawned = true;
  run.cue = { text: 'ボス接近', life: 1.6, danger: true };
}

function takeGate(run, gate) {
  if (Math.abs(run.x) < 0.16) return;
  const option = gate.options[Number(run.x >= 0)];
  if (gate.weapon) {
    run.weapon = Math.min(6, run.weapon + 1);
    run.hp = Math.min(100, run.hp + 20);
    run.cue = { text: '武器レベル ' + run.weapon, life: 1.2, danger: false };
    return;
  }
  const before = run.team;
  run.team = clamp(option.multiply ? before * option.multiply : before + option.add, 1, MAX_TEAM);
  const difference = run.team - before;
  if (difference > 0) run.score += difference * 10;
  run.cue = { text: `${difference >= 0 ? '+' : '−'}${Math.abs(difference)} 人`, life: 0.9, danger: difference < 0 };
}

function fire(run) {
  run.flash = 0.09;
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
  target.hp -= (1 + Math.floor(run.team * 0.18)) * (1 + (run.weapon - 1) * 0.65);
  if (target.hp > 0) return;
  run.enemies.splice(run.enemies.indexOf(target), 1);
  run.score += target.boss ? run.wave * 600 : 50 + 15 * run.wave;
  if (target.boss) {
    run.intermission = 1.5;
    run.enemies.length = 0;
    run.gates.length = 0;
    run.cue = { text: 'ボス撃破！', life: 1.5, danger: false };
  }
}

export function step(run, dt, steer, target) {
  if (run.result) return;
  const shift = target === null ? steer * dt * 2.6 : clamp((target - run.x) * 15 * dt, -0.18, 0.18);
  run.x = clamp(run.x + shift, -EDGE, EDGE);
  run.distance += dt;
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
    run.nextEnemy += 1.25 - run.wave * 0.13;
  }
  if (run.time >= 15.4 && !run.bossSpawned) addBoss(run);

  for (const gate of run.gates) {
    gate.z += dt * 0.37;
    if (gate.z >= APPROACH) takeGate(run, gate);
  }
  run.gates = run.gates.filter(gate => gate.z < APPROACH);

  run.shotClock -= dt;
  if (run.shotClock <= 0) {
    run.shotClock += SHOT_INTERVAL / (1 + (run.weapon - 1) * 0.18);
    fire(run);
  }

  for (const enemy of run.enemies) {
    enemy.z += dt * (enemy.boss ? 0.145 : 0.27 + run.wave * 0.02);
    enemy.hit -= dt;
    if (enemy.z < APPROACH) continue;
    const directHit = Math.abs(enemy.x - run.x) < 0.39;
    const breachDamage = directHit ? 22 : 9;
    run.hp = Math.max(0, run.hp - (enemy.boss ? 100 : breachDamage));
    run.team = Math.max(1, run.team - Math.ceil(run.team * (directHit ? 0.12 : 0.05)));
    if (run.hp === 0) run.team = 0;
    if (!run.team) {
      run.result = 'loss';
      return;
    }
    run.cue = { text: '被弾！ HP ' + run.hp, life: 0.85, danger: true };
  }
  run.enemies = run.enemies.filter(enemy => enemy.z < APPROACH);
}

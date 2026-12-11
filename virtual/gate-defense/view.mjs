import { APPROACH, LANES } from './engine.mjs?v=2';

export const WIDTH = 400;
export const HEIGHT = 560;
const HORIZON = 95;
const CENTER = WIDTH / 2;

export function steeringAt(fraction) {
  return (WIDTH * fraction - CENTER) / (31 + APPROACH * 149);
}

function point(x, z) {
  return [CENTER + x * (31 + z * 149), HORIZON + z * z * 505];
}

function polygon(ctx, points, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.closePath();
  ctx.fill();
}

function road(ctx, run) {
  ctx.fillStyle = '#334b39';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  polygon(ctx, [[0, 111], [27, 75], [92, 58], [124, 84], [160, 89], [191, 67], [224, 83], [261, 64], [330, 76], [400, 61], [400, 0], [0, 0]], '#425d46');
  polygon(ctx, [[0, 124], [0, 109], [105, 90], [143, 100], [220, 94], [309, 89], [400, 110], [400, 129]], '#273f32');
  polygon(ctx, [point(-1.14, 0), point(1.14, 0), point(1.14, 1), point(-1.14, 1)], '#729177');
  polygon(ctx, [point(-1.03, 0), point(1.03, 0), point(1.03, 1), point(-1.03, 1)], '#384c46');
  polygon(ctx, [point(-0.96, 0), point(0.96, 0), point(0.96, 1), point(-0.96, 1)], '#455e54');
  const offset = (run.distance * 0.43) % 0.17;
  for (let z = offset; z < 1; z += 0.17) {
    const end = z + 0.058;
    polygon(ctx, [point(-0.017, z), point(0.017, z), point(0.017, end), point(-0.017, end)], '#99ae96');
    for (const side of [-1, 1]) {
      polygon(ctx, [point(side * 1.02, z), point(side * 1.15, z), point(side * 1.15, end), point(side * 1.02, end)], '#c1d297');
      const [x, y] = point(side * 1.36, z);
      const size = 5 + z * 15;
      polygon(ctx, [[x - size, y], [x, y - size * 0.55], [x + size, y], [x, y + size * 0.55]], '#293e33');
      polygon(ctx, [[x - size * 0.6, y - 3], [x, y - size - 3], [x + size * 0.6, y - 3], [x, y + size * 0.25]], '#5d7a50');
    }
  }
}

function drawGate(ctx, gate) {
  const scale = 0.27 + gate.z * 0.8;
  for (const [index, option] of gate.options.entries()) {
    const [x, y] = point(LANES[index] * 0.89, gate.z);
    const w = (31 + gate.z * 149) * 0.94;
    const h = 57 * scale;
    const good = option.multiply || option.add > 0;
    ctx.fillStyle = good ? '#276979dd' : '#78413cdd';
    ctx.fillRect(x - w / 2, y - h, w, h);
    ctx.lineWidth = Math.max(1, 2 * scale);
    ctx.strokeStyle = good ? '#9deeff' : '#ff9a86';
    ctx.strokeRect(x - w / 2, y - h, w, h);
    ctx.fillStyle = good ? '#b8f4ff' : '#ffe0d8';
    ctx.font = `800 ${33 * scale}px system-ui`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(gate.weapon ? '武器 ↑' : option.multiply ? '×' + option.multiply : (option.add > 0 ? '+' : '−') + Math.abs(option.add), x, y - h * 0.51);
  }
}

function character(ctx, x, y, size, colors, flash = false) {
  const [light, face, dark] = colors;
  ctx.fillStyle = '#101a17aa';
  ctx.beginPath();
  ctx.ellipse(x, y + size * 0.08, size * 0.69, size * 0.24, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = dark;
  ctx.fillRect(x - size * 0.37, y - size * 0.58, size * 0.25, size * 0.66);
  ctx.fillRect(x + size * 0.12, y - size * 0.58, size * 0.25, size * 0.66);
  polygon(ctx, [[x - size * 0.54, y - size * 0.96], [x - size * 0.35, y - size * 1.1], [x + size * 0.35, y - size * 1.1], [x + size * 0.54, y - size * 0.96], [x + size * 0.39, y - size * 0.37], [x - size * 0.39, y - size * 0.37]], flash ? '#fff5db' : light);
  ctx.fillStyle = dark;
  ctx.fillRect(x - size * 0.28, y - size * 0.91, size * 0.56, size * 0.16);
  ctx.fillStyle = face;
  ctx.fillRect(x - size * 0.34, y - size * 1.56, size * 0.68, size * 0.53);
  ctx.fillStyle = dark;
  ctx.fillRect(x - size * 0.28, y - size * 1.40, size * 0.56, size * 0.14);
}

const blue = ['#71ddf6', '#b3f0ff', '#245777'];
const red = ['#758653', '#b1b882', '#3e4936'];
const bossRed = ['#d64540', '#ffd08c', '#4c242b'];

function drawEnemy(ctx, enemy) {
  const [x, y] = point(enemy.x, enemy.z);
  const size = (enemy.boss ? 25 : 11) * (0.34 + enemy.z);
  if (enemy.boss) {
    character(ctx, x, y, size, bossRed, enemy.hit > 0);
  } else {
    for (const offset of [-0.86, 0.86, 0]) {
      character(ctx, x + offset * size, y + (offset === 0 ? size * 0.23 : 0), size, red, enemy.hit > 0);
    }
  }
  const width = size * (enemy.boss ? 2.9 : 2.45);
  const top = y - size * 1.9;
  ctx.fillStyle = '#30272b';
  ctx.fillRect(x - width / 2, top, width, 4);
  ctx.fillStyle = enemy.boss ? '#ffc385' : '#ff9a86';
  ctx.fillRect(x - width / 2, top, width * enemy.hp / enemy.maxHp, 4);
}

function drawTeam(ctx, run) {
  const [x, y] = point(run.x, APPROACH);
  const count = Math.min(run.team, 18);
  const columns = Math.min(5, Math.ceil(Math.sqrt(count)));
  for (let index = count - 1; index >= 0; index--) {
    const row = Math.floor(index / columns);
    const rowSize = Math.min(columns, count - row * columns);
    const column = index % columns - (rowSize - 1) / 2;
    character(ctx, x + column * 10, y - row * 10 + Math.abs(column) * 3, 10, blue);
  }
}

export function render(ctx, run) {
  road(ctx, run);
  const objects = [...run.gates, ...run.enemies].sort((a, b) => a.z - b.z);
  for (const object of objects) {
    if (object.options) drawGate(ctx, object);
    else drawEnemy(ctx, object);
  }
  const [healthX, healthY] = point(run.x, APPROACH);
  ctx.fillStyle = '#172b22';
  ctx.fillRect(healthX - 37, healthY - 67, 74, 8);
  ctx.fillStyle = run.hp > 30 ? '#b8ef68' : '#ff806b';
  ctx.fillRect(healthX - 36, healthY - 66, 72 * run.hp / 100, 6);
  ctx.font = '700 12px system-ui';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#effbd8';
  ctx.fillText('武器 Lv.' + run.weapon, healthX, healthY + 28);
  if (run.flash > 0) {
    const progress = 1 - run.flash / 0.09;
    const leading = 0.70 - progress * 0.5;
    const [x, y] = point(run.x, leading);
    const [tailX, tailY] = point(run.x, leading + 0.13);
    ctx.strokeStyle = '#e8fb91';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(tailX, tailY);
    ctx.stroke();
  }
  drawTeam(ctx, run);
  if (run.cue) {
    ctx.font = '800 27px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#16271f';
    ctx.fillStyle = run.cue.danger ? '#ffc39e' : '#e0ffab';
    ctx.strokeText(run.cue.text, CENTER, 155);
    ctx.fillText(run.cue.text, CENTER, 155);
  }
}

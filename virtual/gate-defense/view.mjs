import { APPROACH, LANES } from './engine.mjs?v=4';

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
  ctx.fillStyle = '#527c91';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  for (let row = 0; row < 35; row++) {
    const y = (row * 19 + run.distance * 14) % HEIGHT;
    ctx.fillStyle = row % 2 ? '#6491a3' : '#436f88';
    ctx.fillRect(0, y, WIDTH, 2);
  }
  polygon(ctx, [point(-1.18, 0), point(1.18, 0), point(1.18, 1.1), point(-1.18, 1.1)], '#b7b9b0');
  polygon(ctx, [point(-1.03, 0), point(1.03, 0), point(1.03, 1.1), point(-1.03, 1.1)], '#929a96');
  const offset = (run.distance * 0.25) % 0.16;
  for (let z = offset; z < 1.1; z += 0.16) {
    polygon(ctx, [point(-0.015,z),point(0.015,z),point(0.015,z+0.075),point(-0.015,z+0.075)], '#e0e2d6');
    for (const side of [-1,1]) {
      const [x,y] = point(side*1.13,z);
      const h = 7+z*22;
      ctx.fillStyle = '#6b3d37';
      ctx.fillRect(x-1,y-h,3,h);
    }
  }
  for (const side of [-1,1]) {
    ctx.strokeStyle = '#e16e4a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    const start = point(side*1.13,0);
    ctx.moveTo(start[0],start[1]-8);
    const end = point(side*1.13,1.12);
    ctx.lineTo(end[0],end[1]-30);
    ctx.stroke();
    const z = (run.distance*0.09)%1.25;
    const [x,y] = point(side*1.23,z);
    const w = 8+z*15;
    polygon(ctx, [[x-w,y],[x-w,y-130],[x+w,y-130],[x+w,y]], '#ad4d37');
    polygon(ctx, [[x+w,y],[x+w+6,y-7],[x+w+6,y-136],[x+w,y-130]], '#71392e');
    ctx.fillStyle='#e18158';
    ctx.fillRect(x-w+3,y-125,w*.45,110);
  }
}

function drawGate(ctx, gate) {
  const scale = 0.27 + gate.z * 0.8;
  for (const [index, option] of gate.options.entries()) {
    const [x, y] = point(LANES[index] * 0.89, gate.z);
    const w = (31 + gate.z * 149) * 0.94;
    const h = 57 * scale;
    const good = option.multiply || option.add > 0;
    const gradient = ctx.createLinearGradient(x-w/2,0,x+w/2,0);
    gradient.addColorStop(0,good?'#925b29':'#ab4340');
    gradient.addColorStop(.3,good?'#e3af59':'#f18b71');
    gradient.addColorStop(.6,good?'#c38c40':'#d75950');
    gradient.addColorStop(1,good?'#764821':'#943b3b');
    ctx.fillStyle = '#25332c44';
    ctx.beginPath();
    ctx.ellipse(x+8,y+5,w*.56,7*scale,0,0,Math.PI*2);
    ctx.fill();
    ctx.fillStyle=gradient;
    ctx.beginPath();
    ctx.roundRect(x-w*.38,y-h,w*.76,h,8*scale);
    ctx.fill();
    ctx.fillStyle='#52666c';
    for(const stripe of [.15,.8])ctx.fillRect(x-w*.38,y-h+h*stripe,w*.76,4*scale);
    ctx.lineWidth = Math.max(1, 2 * scale);
    ctx.strokeStyle = good ? '#9deeff' : '#ff9a86';
    
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${33 * scale}px system-ui`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (gate.weapon) {
      ctx.save();
      ctx.translate(x, y-h-13*scale);
      ctx.rotate(-.18);
      ctx.fillStyle='#395c4c';
      ctx.fillRect(-27*scale,-5*scale,48*scale,8*scale);
      ctx.fillStyle='#252f32';
      ctx.fillRect(17*scale,-3*scale,20*scale,3*scale);
      ctx.fillRect(-4*scale,2*scale,6*scale,13*scale);
      ctx.fillStyle='#719ead';
      polygon(ctx,[[-27*scale,-4*scale],[-38*scale,-9*scale],[-38*scale,10*scale],[-27*scale,3*scale]],'#719ead');
      ctx.restore();
    } else if (good) {
      character(ctx,x,y-h-3*scale,15*scale,blue);
    }
    ctx.lineWidth=4*scale;
    ctx.strokeStyle='#3d322c';
    const label=gate.weapon?'武器 ↑':option.multiply?'×'+option.multiply:(option.add>0?'+':'−')+Math.abs(option.add);
    ctx.strokeText(label,x,y-h*.51);
    ctx.fillText(gate.weapon ? '武器 ↑' : option.multiply ? '×' + option.multiply : (option.add > 0 ? '+' : '−') + Math.abs(option.add), x, y - h * 0.51);
  }
}

function character(ctx, x, y, size, colors, flash = false) {
  const soldier = colors === blue;
  const s = size;
  ctx.save();
  ctx.translate(x,y);
  ctx.fillStyle='#27322d55';
  ctx.beginPath();
  ctx.ellipse(s*.45,s*.2,s*.85,s*.36,-.4,0,Math.PI*2);
  ctx.fill();
  ctx.lineCap='round';
  ctx.lineWidth=s*.35;
  ctx.strokeStyle=soldier?'#574b3c':'#52513f';
  for(const side of [-1,1]){
    ctx.beginPath();ctx.moveTo(side*s*.25,-s*.4);ctx.lineTo(side*s*.35,s*.1);ctx.stroke();
  }
  const body=ctx.createLinearGradient(-s*.5,0,s*.5,0);
  body.addColorStop(0,soldier?'#9d8952':'#656a4c');
  body.addColorStop(.45,flash?'#fffbe7':soldier?'#e4ce84':'#a8ac7f');
  body.addColorStop(1,soldier?'#a2955d':'#656c54');
  ctx.fillStyle=body;
  ctx.beginPath();ctx.ellipse(0,-s*.7,s*.54,s*.7,0,0,Math.PI*2);ctx.fill();
  ctx.strokeStyle=soldier?'#d9c796':'#a9ac81';
  ctx.lineWidth=s*.28;
  ctx.beginPath();ctx.moveTo(-s*.4,-s*.9);ctx.lineTo(-s*.6,-s*1.25);ctx.moveTo(s*.4,-s*.9);ctx.lineTo(s*.6,-s*1.2);ctx.stroke();
  ctx.fillStyle=soldier?'#e1cba0':'#b3b98e';
  ctx.beginPath();ctx.ellipse(0,-s*1.4,s*.38,s*.4,0,0,Math.PI*2);ctx.fill();
  if(soldier){
    const helmet=ctx.createRadialGradient(-s*.13,-s*1.7,0,0,-s*1.55,s*.55);
    helmet.addColorStop(0,'#99e2ff');helmet.addColorStop(.5,'#389acb');helmet.addColorStop(1,'#236391');
    ctx.fillStyle=helmet;
    ctx.beginPath();ctx.ellipse(0,-s*1.68,s*.48,s*.33,0,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#b6def0';ctx.lineWidth=1;ctx.stroke();
    ctx.fillStyle='#3d5551';
    ctx.fillRect(s*.3,-s*1.9,s*.18,s*.9);
  }else{
    ctx.fillStyle='#343d2f';
    ctx.fillRect(-s*.23,-s*1.5,s*.13,s*.1);
    ctx.fillRect(s*.12,-s*1.5,s*.13,s*.1);
  }
  ctx.restore();
}

const blue = ['#71ddf6', '#b3f0ff', '#245777'];
const red = ['#758653', '#b1b882', '#3e4936'];
const bossRed = ['#d64540', '#ffd08c', '#4c242b'];

function drawEnemy(ctx, enemy, time) {
  const [x, y] = point(enemy.x, enemy.z);
  const size = (enemy.boss ? 25 : 11) * (0.34 + enemy.z);
  if (enemy.boss) {
    character(ctx, x, y, size, bossRed, enemy.hit > 0);
  } else {
    for (const offset of [-1.3, -0.65, 0, 0.65, 1.3]) {
      character(ctx, x + offset * size, y + Math.sin(time*8+offset*3)*size*.13 + Math.abs(offset)*size*.3, size, red, enemy.hit > 0);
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
    const soldierX=x+column*15;
    const soldierY=y-row*15+Math.abs(column)*3;
    character(ctx,soldierX,soldierY,13,blue);
    ctx.fillStyle='#36533b';
    ctx.fillRect(soldierX-10,soldierY-29,20,4);
    ctx.fillStyle=run.hp>30?'#a5e85b':'#f27c58';
    ctx.fillRect(soldierX-9,soldierY-28,18*run.hp/100,2);
  }
}

export function render(ctx, run) {
  road(ctx, run);
  const objects = [...run.gates, ...run.enemies].sort((a, b) => a.z - b.z);
  for (const object of objects) {
    if (object.options) drawGate(ctx, object);
    else drawEnemy(ctx, object, run.distance);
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
  // Each visible soldier contributes a stream, with continuous forward travel.
  const streams=Math.min(run.team,18);
  const columns=Math.min(5,Math.ceil(Math.sqrt(streams)));
  ctx.lineCap='round';
  for(let stream=0;stream<streams;stream++){
    const column=stream%columns-(Math.min(columns,streams-Math.floor(stream/columns)*columns)-1)/2;
    const bulletX=run.x+column*.075;
    const rounds=3+Math.min(2,run.weapon);
    for(let round=0;round<rounds;round++){
      const progress=(run.distance*(1.8+run.weapon*.12)+round/rounds+Math.floor(stream/columns)*.09)%1;
      const z=.80-progress*.71;
      const [x,y]=point(bulletX,z);
      const [,tail]=point(bulletX,z+.025);
      ctx.strokeStyle='#60cfff88';
      ctx.lineWidth=5;
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x,tail);ctx.stroke();
      ctx.strokeStyle='#d5faff';
      ctx.lineWidth=1.6;
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x,tail);ctx.stroke();
    }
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

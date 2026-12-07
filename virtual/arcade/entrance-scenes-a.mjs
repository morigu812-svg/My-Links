// Board-game and physics-game entrances. All positions use the same scalable stage,
// while each design paints its own full-viewport color and fades into the live game.
const PI = Math.PI, TAU = 2 * PI;
const cap = x => Math.min(1, Math.max(0, x));
const phase = (t, a, b) => cap((t - a) / (b - a));
const ease = x => 1 - (1 - x) ** 3;
const smooth = x => x * x * (3 - 2 * x);
const lerp = (a, b, x) => a + (b - a) * x;
const configs = {
  shogi: ['#432618', '#151617', shogi],
  othello: ['#155641', '#102522', othello],
  chess: ['#31454c', '#141822', chess],
  suika: ['#3b2a42', '#19242a', suika],
  'sway-fruit': ['#25527a', '#10243b', sway],
  'garden-gnome': ['#3f603f', '#141f20', garden]
};

export function drawA(id, g, t, w, h) {
  const config = configs[id];
  if (!config || t <= 0 || t >= 1) return;
  const [light, dark, draw] = config;
  const a = smooth(phase(t, 0, .17)) * (1 - smooth(phase(t, .70, 1)));
  const zoom = Math.min(w / 520, h / 405, 1.65);
  if (zoom <= 0) return;
  g.save();
  g.globalAlpha *= a;
  const bg = g.createRadialGradient(w * .48, h * .43, 0, w * .48, h * .43, Math.hypot(w, h) * .56);
  bg.addColorStop(0, light); bg.addColorStop(1, dark);
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.translate(w / 2, h / 2);
  g.scale(zoom, zoom);
  g.translate(-260, -200);
  draw(g, t);
  g.restore();
}
function ellipse(g, x, y, rx, ry, color) {
  if (rx <= 0 || ry <= 0) return;
  g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU);
  g.fillStyle = color; g.fill();
}
function poly(g, p, color, stroke, width = 1) {
  g.beginPath(); g.moveTo(...p[0]);
  for (let i = 1; i < p.length; i++) g.lineTo(...p[i]);
  g.closePath(); g.fillStyle = color; g.fill();
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = width; g.stroke(); }
}
function segment(g, x1, y1, x2, y2, color, width = 1) {
  g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2);
  g.strokeStyle = color; g.lineWidth = width; g.stroke();
}
function ring(g, x, y, radius, color, width = 2) {
  g.beginPath(); g.arc(x, y, radius, 0, TAU);
  g.strokeStyle = color; g.lineWidth = width; g.stroke();
}
function echo(g, x, y, t, color, radius = 120) {
  if (t <= 0 || t >= 1) return;
  g.save(); g.globalAlpha *= (1 - t) * .8;
  ring(g, x, y, 18 + ease(t) * radius, color, 3 - t * 2);
  g.restore();
}

function board(g, x, y, d, n, colors, lineColor, t) {
  g.fillStyle = '#090e159d'; g.fillRect(x - 8, y - 3, d + 16, d + 20);
  g.fillStyle = colors[2]; g.fillRect(x - 8, y - 8, d + 16, d + 16);
  const z = d / n;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      g.fillStyle = colors[(i + j) % 2];
      g.fillRect(x + i * z, y + j * z, z + .4, z + .4);
    }
  }
  if (lineColor) {
    g.save(); g.globalAlpha *= ease(phase(t, .06, .35));
    for (let i = 0; i <= n; i++) {
      segment(g, x, y + i * z, x + d, y + i * z, lineColor);
      segment(g, x + i * z, y, x + i * z, y + d, lineColor);
    }
    g.restore();
  }
  return (a, b) => [x + (a + .5) * z, y + (b + .5) * z];
}
const crest = {
  king: [[-6,-3,6,-3],[0,-10,0,6],[-7,6,7,6],[-3,-7,3,-7]],
  lance: [[-5,-6,5,-6],[0,-9,0,6],[-5,1,5,1],[-5,6,5,6]],
  pawn: [[-5,-6,5,-6],[0,-6,0,5],[-6,5,6,5],[-4,8,4,8]],
  rook: [[-7,-6,7,-6],[-5,-6,-5,7],[5,-6,5,7],[-6,1,6,1],[-7,7,7,7]]
};
function woodenPiece(g, x, y, angle, scale, glyph, ink = '#45291d') {
  g.save(); g.translate(x, y); g.rotate(angle); g.scale(scale, scale);
  poly(g, [[-12,15],[12,15],[10,-7],[0,-14],[-10,-7]], '#2d19167c');
  poly(g, [[-12,12],[12,12],[10,-10],[0,-16],[-10,-10]], '#e3ab60', '#694226', 1);
  segment(g, -8, 9, 8, 9, '#f1c681');
  for (const [a,b,c,d] of crest[glyph]) segment(g,a,b,c,d,ink,1.45);
  g.restore();
}
function shogi(g, t) {
  const shift = 24 * (1 - ease(phase(t, .00, .28)));
  g.save(); g.translate(0, shift);
  const at = board(g, 120, 56, 280, 9, ['#ce9455','#d29a5b','#8a512f'], '#684029', t);
  for (const i of [2,6]) for (const j of [2,6]) ellipse(g, 120+(i+1)*280/9, 56+(j+1)*280/9, 2, 2, '#633c29');
  for (const [col,row,kind] of [[1,8,'lance'],[4,8,'king'],[7,8,'lance'],[2,6,'pawn'],[6,6,'pawn'],[2,2,'pawn'],[6,2,'pawn'],[4,0,'king']]) {
    woodenPiece(g, ...at(col,row), row < 4 ? PI : 0, .78, kind);
  }
  const [x0,y0]=at(4,7), [x1,y1]=at(4,3);
  const m=ease(phase(t,.25,.57));
  if (m < .96) woodenPiece(g, x1,y1, PI, .8, 'pawn');
  else {
    const k=ease(phase(t,.57,.78));
    woodenPiece(g, x1 + 122*k, y1 - 12*k, PI*(1+k), .8-.39*k, 'pawn');
  }
  if (m > 0 && m < .98) segment(g, x0, y0, x0, lerp(y0,y1,m), '#ffce885e', 4);
  woodenPiece(g, x0, lerp(y0,y1,m), 0, .91, 'rook', '#682b24');
  echo(g, x1, y1, phase(t,.54,.84), '#fff0a0', 64);
  g.restore();
}
function disc(g,x,y,r,face,flip=1){
  ellipse(g,x,y+4,r,Math.max(2,r*flip), '#111c1c99');
  const c = face === 1 ? '#e6ead7' : '#182623';
  ellipse(g,x,y,r,Math.max(1,r*flip),c);
  ellipse(g,x-r*.17,y-r*.28*flip,r*.65,Math.max(1,r*.48*flip),face===1?'#f8f6e6':'#36423c');
}
function othello(g,t){
  const at=board(g,116,56,288,8,['#30986c','#2b8d64','#1a543d'],'#164b35',t);
  for(const [a,b,c] of [[3,3,0],[4,3,1],[2,5,0],[4,5,1],[3,2,0],[5,2,1],[5,5,0],[2,4,0]]) disc(g,...at(a,b),14,c);
  for(let i=0;i<3;i++){
    const v=phase(t,.31+i*.095,.43+i*.095), k=Math.cos(v*PI);
    disc(g,...at(3+i,4),14,k>=0?1:0,Math.abs(k));
  }
  const [x,y]=at(6,4), drop=ease(phase(t,.13,.32));
  g.save();g.globalAlpha*=phase(t,.08,.23);
  disc(g,x+(1-drop)*9,y-(1-drop)*100,15+(1-drop)*6,0);
  g.restore();
  echo(g,x,y,phase(t,.31,.70),'#a8e8ad',60);
}
function pawn(g,x,y,c,s){
  ellipse(g,x,y+12,s*11,3,'#101a1b60');
  poly(g,[[x-s*10,y+10],[x+s*10,y+10],[x+s*6,y+5],[x+s*3,y-3],[x-s*3,y-3],[x-s*6,y+5]],c);
  ellipse(g,x,y-s*6,s*5,s*5,c);
}
function knight(g,x,y,s,c){
  g.save();g.translate(x,y);g.scale(s,s);
  poly(g,[[-15,16],[15,16],[14,11],[-13,11]],'#9f9273');
  poly(g,[[-11,11],[13,11],[10,1],[7,-10],[3,-16],[0,-11],[-6,-9],[-15,0],[-12,7],[-5,3],[-1,1],[-4,7]],c,'#473d36',1);
  ellipse(g,-5,-4,1.3,1.3,'#4a3a29');
  segment(g,-10,12,9,12,'#fff2ca',2);
  g.restore();
}
function chess(g,t){
  const at=board(g,116,56,288,8,['#dfd8b6','#778a87','#414f50'],null,t);
  for(const [a,b] of [[2,6],[3,6],[4,6],[6,6],[1,7]]) pawn(g,...at(a,b),'#f5e6b9',1.1);
  for(const [a,b] of [[2,1],[3,1],[4,1],[5,1],[4,4]]) pawn(g,...at(a,b),'#293435',1.1);
  const [x0,y0]=at(6,7), [xj,yj]=at(6,5), [x1,y1]=at(5,5);
  const jump=phase(t,.23,.67), b=smooth(jump);
  g.save();g.globalAlpha*= .25+.5*(1-jump);
  segment(g,x0,y0,xj,yj,'#fbce75',2);segment(g,xj,yj,x1,y1,'#fbce75',2);
  g.fillStyle='#f7cf5f52';g.fillRect(x1-18,y1-18,36,36);
  g.restore();
  ellipse(g,lerp(x0,x1,b),lerp(y0,y1,b)+10,15-6*Math.sin(jump*PI),4,'#1f25208c');
  knight(g,lerp(x0,x1,b),lerp(y0,y1,b)-55*Math.sin(jump*PI),1.11+.26*Math.sin(jump*PI),'#f3e6ba');
  echo(g,x1,y1,phase(t,.63,.92),'#f7d385',46);
}

function fruit(g,x,y,r,type){
  if(r<.8) return;
  const palettes={peach:['#ffd598','#ee7763','#a54253'],orange:['#ffe787','#ffa84a','#c26232'],pink:['#fed0e1','#ec7a9a','#a63f70'],green:['#c6e384','#73ae5f','#317460'],melon:['#eeedb4','#c9c982','#858d54']};
  const [a,b,c]=palettes[type];
  const paint=g.createRadialGradient(x-r*.32,y-r*.34,1,x,y,r);
  paint.addColorStop(0,a);paint.addColorStop(.60,b);paint.addColorStop(1,c);
  ellipse(g,x,y,r,r,paint);
  ellipse(g,x-r*.32,y-r*.40,r*.18,r*.082,'#fff5e577');
  if(type==='green') {
    g.save();g.beginPath();g.arc(x,y,r,0,TAU);g.clip();
    for(const k of [-.55,-.15,.24,.63]) {
      g.beginPath();g.moveTo(x+k*r-r*.24,y-r);
      g.bezierCurveTo(x+k*r+r*.59,y-r*.28,x+k*r-r*.56,y+r*.56,x+k*r+r*.2,y+r);
      g.lineWidth=r*.105;g.strokeStyle='#245744b5';g.stroke();
    }
    g.restore();
  } else if(type==='melon') {
    g.save();g.beginPath();g.arc(x,y,r,0,TAU);g.clip();
    for(let k=-r*2;k<r*2;k+=r*.27){
      segment(g,x+k,y-r,x+k+r,y+r,'#f1e6af9c',1);
      segment(g,x+k+r,y-r,x+k,y+r,'#f1e6af9c',1);
    }
    g.restore();
    segment(g,x,y-r+1,x+r*.12,y-r*1.12,'#789258',2);
  } else {
    segment(g,x,y-r+1,x+r*.12,y-r*1.12,'#754225',2);
    g.save();g.translate(x+r*.16,y-r*.96);g.rotate(-.33);ellipse(g,0,0,r*.24,r*.105,'#80a257');g.restore();
  }
}
function sparks(g,x,y,p,color,n=11){
  if(p<=0||p>=1)return;
  g.save();g.globalAlpha*=1-p;
  for(let i=0;i<n;i++){
    const angle=i*TAU/n, r=(38+(i*37)%63)*ease(p);
    ellipse(g,x+Math.cos(angle)*r,y+Math.sin(angle)*r,3,3,color);
  }
  g.restore();
}
function suika(g,t){
  const [x,y]=[260,243];
  g.beginPath();g.moveTo(113,114);g.lineTo(133,307);g.quadraticCurveTo(136,328,158,328);
  g.lineTo(362,328);g.quadraticCurveTo(384,328,387,307);g.lineTo(407,114);
  g.fillStyle='#e4a05939';g.fill();g.lineWidth=6;g.strokeStyle='#d9b183';g.stroke();
  segment(g,119,144,400,144,'#f7cb8d63',2);
  fruit(g,172,299,23,'pink');fruit(g,181,255,18,'orange');fruit(g,351,292,30,'peach');
  const p=phase(t,.04,.48), merge=phase(t,.44,.66);
  if(merge<.54){
    const aa=1-smooth(phase(merge,.12,.54)), slide=ease(phase(t,.29,.48));
    g.save();g.globalAlpha*=aa;
    fruit(g,x-lerp(38,28,slide),lerp(25,249,p*p),31,'melon');
    fruit(g,x+lerp(37,28,slide),260,31,'melon');
    g.restore();
  }
  if(merge>0){
    const zz=phase(merge,.02,.88), s=ease(zz)+Math.sin(zz*PI)*.23;
    fruit(g,x,y-9*Math.sin(zz*PI),58*s,'green');
    echo(g,x,y,phase(t,.46,.83),'#ffdda0',88);
    sparks(g,x,y,phase(t,.45,.89),'#fbe3a4');
  }
}
function wave(g,t,base,amp,color,speed){
  g.beginPath();g.moveTo(-1100,510);g.lineTo(-1100,base);
  for(let x=-1100;x<=1620;x+=22)g.lineTo(x,base+Math.sin(x/86+t*speed)*amp);
  g.lineTo(1620,510);g.closePath();g.fillStyle=color;g.fill();
}
function sway(g,t){
  wave(g,t,258,16,'#316f91',7);
  const tilt= Math.sin(t*TAU*1.36-.48)*.21*smooth(phase(t,.02,.26));
  g.save();g.translate(266,245);g.rotate(tilt);
  poly(g,[[-144,-8],[155,-8],[131,42],[94,54],[-111,54],[-139,34]],'#31606d','#163f53',2);
  poly(g,[[-139,14],[143,14],[126,34],[-132,34]],'#b76354');
  poly(g,[[-135,-16],[148,-16],[153,-7],[-142,-7]],'#ddb786');
  for(let i=-128;i<146;i+=20) segment(g,i,-15,i+7,-8,'#ac875f');
  const k=smooth(phase(t,.22,.59));
  fruit(g,lerp(-105,36,k),-37,24,'orange');
  if(t<.55)fruit(g,lerp(-35,78,k),-35,20,'pink');
  else fruit(g,78,-41, 17+11*ease(phase(t,.55,.75)), 'peach');
  const q=ease(phase(t,.16,.66));
  fruit(g,lerp(75,107,q),lerp(-197,-36,q*q),22,'peach');
  g.restore();
  wave(g,t,301,14,'#4b9ab4bf',-8);
  wave(g,t,326,13,'#2b7293',6);
  for(const x of [122,312,415]) {
    const p=phase(t,.33+(x%47)/300,.74);
    if(p>0&&p<1){
      g.save();g.globalAlpha*=1-p;
      for (let i=0;i<4;i++) ellipse(g,x+i*8-14,297-Math.sin(p*PI)*(11+i*4),2.1,3.6,'#cbe9e7');
      g.restore();
    }
  }
}

function gnome(g,x,y,rot,scale){
  g.save();g.translate(x,y);g.rotate(rot);g.scale(scale,scale);
  poly(g,[[-16,17],[-10,-1],[9,-5],[15,8],[17,21],[-10,23]],'#4c8191','#253943',1);
  ellipse(g,-9,22,9,5,'#302c27');ellipse(g,16,20,8,5,'#302c27');
  ellipse(g,1,-10,12,11,'#ecc495');
  poly(g,[[-11,-7],[0,-5],[12,-7],[14,1],[8,8],[2,12],[-8,7]],'#f3e5c4');
  poly(g,[[-17,-15],[16,-16],[8,-25],[4,-44],[-10,-31]],'#cb6051','#6b3c3b',1);
  segment(g,-12,-18,11,-19,'#f48a63',3);
  ellipse(g,7,-9,5.2,3.8,'#e3a277');
  ellipse(g,6,-13,1.2,1.4,'#392c28');
  g.restore();
}
function garden(g,t){
  for(let i=0;i<3;i++){
    const base=278+i*25;
    g.beginPath();g.moveTo(-500,420);g.lineTo(-500,base);
    g.quadraticCurveTo(110,base-85+i*12,285,base+12);
    g.quadraticCurveTo(406,base+34,1000,base-24);
    g.lineTo(1000,420);g.fillStyle=['#60794b','#415f43','#304c3c'][i];g.fill();
  }
  const toss=phase(t,.27,.84);
  const pitch=-.28+.58*smooth(phase(t,.04,.22))-.84*ease(phase(t,.24,.35))+.24*ease(phase(t,.4,.56));
  g.save();g.translate(111,282);g.rotate(pitch);
  poly(g,[[-64,-2],[79,-8],[81,4],[-63,9]],'#d99c52','#69482c',2);
  segment(g,-59,0,75,-4,'#f3c583',2);
  g.restore();
  poly(g,[[81,319],[107,270],[143,319]],'#986342','#402d23',2);
  const x=lerp(169,483,toss), y=lerp(248,191,toss)-155*Math.sin(toss*PI*.83);
  if(toss>0){
    g.save();g.strokeStyle='#dbedb9a1';g.lineWidth=2.1;g.setLineDash([4,7]);g.beginPath();g.moveTo(169,248);
    for(let n=0;n<=toss;n+=.04)g.lineTo(lerp(169,483,n),lerp(248,191,n)-155*Math.sin(n*PI*.83));
    g.stroke();g.restore();
  }
  gnome(g,x,y,toss*5.85-.28,1.22+.28*Math.sin(toss*PI));
  echo(g,169,248,phase(t,.24,.52),'#fad578',43);
  sparks(g,169,248,phase(t,.28,.66),'#f9d69b',7);
}

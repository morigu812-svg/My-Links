// Six short, self-contained opening scenes. The lobby owns timing and accessibility.
const TAU = Math.PI * 2;
const clamp = t => Math.max(0, Math.min(1,t));
const prog = (t,a,b) => clamp((t-a)/(b-a));
const smooth = t => t*t*(3-2*t);
const out = t => 1-(1-t)**3;
const mix = (a,b,x) => a+(b-a)*x;

function rect(g,x,y,w,h,r=0) {
  g.beginPath();
  if (r) { r=Math.min(r,w/2,h/2);g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath(); }
  else g.rect(x,y,w,h);
}
function box(g,x,y,w,h,r,c) { rect(g,x,y,w,h,r);g.fillStyle=c;g.fill(); }
function dot(g,x,y,r,c) { if(r<=0)return;g.beginPath();g.arc(x,y,r,0,TAU);g.fillStyle=c;g.fill(); }
function path(g,pts,c,width,cap='round') {
  g.beginPath();g.moveTo(...pts[0]);for(const pt of pts.slice(1))g.lineTo(...pt);
  g.strokeStyle=c;g.lineWidth=width;g.lineCap=cap;g.lineJoin='round';g.stroke();
}
function polygon(g,pts,c) {
  g.beginPath();g.moveTo(...pts[0]);for(const pt of pts.slice(1))g.lineTo(...pt);
  g.closePath();g.fillStyle=c;g.fill();
}
function label(g,v,x,y,size,color) {
  g.textAlign='center';g.textBaseline='middle';g.font='800 '+size+'px system-ui,sans-serif';g.fillStyle=color;g.fillText(v,x,y);
}
function glitter(g,x,y,t,col,count=14) {
  if(t<=0 || t>=1)return;
  g.save();g.globalAlpha*=(1-t)**2;
  for(let i=0;i<count;i++) {
    const a=i*TAU/count, d=(35+(i*17)%54)*out(t);
    const px=x+Math.cos(a)*d,py=y+Math.sin(a)*d*.68;
    g.save();g.translate(px,py);g.rotate(a+t*2.3);box(g,-2,-3,4,6,1,col);g.restore();
  }
  g.restore();
}
function tile(g,x,y,s,v,face,ink,rotation=0) {
  const r=Math.min(10,s*.15);
  g.save();g.translate(x,y);g.rotate(rotation);
  box(g,-s/2,-s/2+5,s,s,r,'#110d1b55');
  const a=g.createLinearGradient(0,-s/2,0,s/2);a.addColorStop(0,'#ffffff54');a.addColorStop(1,'#180c1629');
  box(g,-s/2,-s/2,s,s,r,face);box(g,-s/2,-s/2,s,s,r,a);
  path(g,[[-s*.32,-s*.36],[s*.32,-s*.36]],'#ffffff40',1.4);
  label(g,v,0,1,s*(String(v).length>3?.31:.42),ink);
  g.restore();
}
function gem(g,x,y,s,col) {
  box(g,x+1,y+3,s-2,s-1,4,'#00050d8c');
  box(g,x+1,y+1,s-2,s-2,4,col);
  polygon(g,[[x+4,y+4],[x+s-4,y+4],[x+s-9,y+9],[x+8,y+9],[x+8,y+s-7],[x+4,y+s-4]],'#ffffff54');
  polygon(g,[[x+s-5,y+5],[x+s-5,y+s-5],[x+5,y+s-5],[x+9,y+s-9],[x+s-9,y+s-9]],'#200a394d');
}
function scene2048(g,t) {
  const ox=-130,oy=-113, s=58, gap=5;
  box(g,ox-6,oy-6,4*(s+gap)+7,4*(s+gap)+7,15,'#584047a6');
  for(let y=0;y<4;y++)for(let x=0;x<4;x++)box(g,ox+x*(s+gap),oy+y*(s+gap),s,s,9,'#f8d8ba25');
  for(const [c,r,v,k] of [[0,0,2,'#fff1d5'],[2,0,16,'#eeac75'],[3,0,32,'#e67e64'],[3,1,8,'#f8cca1'],[0,2,8,'#f8cca1'],[1,2,256,'#c87a54'],[3,3,4,'#f7dfb4']])
    tile(g,ox+s/2+c*(s+gap),oy+s/2+r*(s+gap),s*.87,v,k,'#573c46');
  const slide=smooth(prog(t,.04,.40)), swap=prog(t,.40,.58);
  if (t<.4) for(const dir of [-1,1])tile(g,-11+dir*mix(132,21,slide),-13,mix(65,61,slide),1024,'#ffd378','#503441',dir*.13*(1-slide));
  else {
    const pop=Math.sin(swap*Math.PI)*(1-swap);
    tile(g,-11,-13,86+pop*43,2048,'#ffc653','#4d3042');
    glitter(g,-11,-13,prog(t,.4,.91),'#ffe0a1',20);
  }
}
function sceneBlast(g,t) {
  const cell=30,n=8, ox=-120,oy=-117;
  box(g,ox-8,oy-8,256,256,16,'#121936');
  for(let r=0;r<n;r++) for(let c=0;c<n;c++) box(g,ox+c*cell+2,oy+r*cell+2,26,26,4,'#7983bb2b');
  const fixed=[[0,4,0],[1,4,0],[0,5,0],[2,5,1],[3,5,1],[2,6,1],[4,6,2],[5,7,2],[6,7,3],[7,7,3],[0,7,0],[1,7,0],[6,6,3],[7,6,3]];
  const colors=['#f28f57','#b283eb','#32d0b0','#55aaf0'];
  const clear=prog(t,.53,.75);
  for(const [c,r,k] of fixed){
    g.save();if(r===7){g.globalAlpha*=1-clear;g.translate((c-3.5)*clear*24,clear*15);}
    gem(g,ox+c*cell,oy+r*cell,cell,colors[k]);g.restore();
  }
  const q=out(prog(t,.08,.51));
  g.save();g.translate(mix(56,0,q),mix(-170,0,q));g.globalAlpha*=1-clear;
  for(const [c,r] of [[2,7],[3,7],[4,7],[3,6]])gem(g,ox+c*cell,oy+r*cell,cell,'#f4d064');
  g.restore();
  if(clear>0 && clear<1){
    g.save();g.globalAlpha*=Math.sin(clear*Math.PI);box(g,-125,103,250,16,8,'#d5ffff');g.restore();
    for(let i=0;i<3;i++)glitter(g,-64+i*65,109,clear,'#80f1ff',9);
  }
}
function sceneTetris(g,t) {
  const s=24, xx=-120, yy=-139;
  box(g,xx-9,yy-9,258,294,13,'#100c28');
  for(let r=0;r<12;r++)for(let c=0;c<10;c++)box(g,xx+c*s+1,yy+r*s+1,s-2,s-2,2,'#c8aeff14');
  const c=['#736cec','#dc67a2','#e9bc56','#4fb8da','#f78562'];
  const matrix=[[0,0,1,1,-1,-1,2,2,3,3],[0,0,4,-1,-1,-1,2,1,3,3],[4,4,4,4,-1,2,2,1,1,1]];
  const flash=prog(t,.61,.84),easeDrop=x=>out(prog(x,.40,1));
  for(let row=0;row<3;row++)for(let col=0;col<10;col++) {
    const k=matrix[row][col];if(k<0)continue;
    g.save();if(row===2){g.globalAlpha*=1-flash;g.translate(0,flash*13);}else{g.translate(0,s*easeDrop(flash));}
    gem(g,xx+col*s,yy+(9+row)*s,s,c[k]);g.restore();
  }
  const a=smooth(prog(t,0,.59));
  const cx=xx+4.5*s+mix(2*s,0,a),cy=yy+10.5*s+mix(-280,0,a);
  g.save();g.translate(cx,cy);g.rotate((1-smooth(prog(t,.13,.43)))*Math.PI/2);
  for(const [x,y] of [[-1,0],[0,0],[1,0],[0,1]]) {
    g.save();
    if(y===1){g.globalAlpha*=1-flash;g.translate(0,flash*13);}
    else g.translate(0,s*easeDrop(flash));
    gem(g,x*s-s/2,y*s-s/2,s,'#c47cff');g.restore();
  }
  g.restore();
  if(flash>0&&flash<1){
    g.save();g.globalAlpha*=Math.sin(flash*Math.PI);box(g,xx-5,yy+11*s+9,250,6,3,'#fff6ed');g.restore();
    glitter(g,-42,yy+11*s,flash,'#ffafdd',12);
  }
}
function scenePacman(g,t) {
  const p=smooth(prog(t,.01,.86)), x=mix(-209,207,p), y=9;
  const walls=[
    [[-225,-25],[-226,-104],[-167,-104],[-167,-124],[-101,-124],[-101,-88],[-41,-88],[-41,-113],[41,-113],[41,-88],[101,-88],[101,-124],[167,-124],[167,-104],[226,-104],[226,-25]],
    [[-225,42],[-225,114],[-137,114],[-137,82],[-72,82],[-72,115],[72,115],[72,82],[137,82],[137,114],[225,114],[225,42]],
    [[-195,-52],[-195,-82],[-134,-82],[-134,-51],[-85,-51]],
    [[195,-52],[195,-82],[134,-82],[134,-51],[85,-51]],
    [[-192,55],[-160,55],[-160,73],[-113,73],[-113,50],[113,50],[113,73],[160,73],[160,55],[192,55]],
    [[-51,-50],[51,-50]]
  ];
  for(const points of walls){path(g,points,'#182b807b',10);path(g,points,'#638dfc9a',3);}
  for(let q=-202;q<221;q+=26) if(q>x+6)dot(g,q,y,q>162?6:3.1,'#fff0a7');
  dot(g,x-9,y,25,'#ffe56d27');
  const mouth=.30+.34*Math.abs(Math.sin(t*29));
  g.beginPath();g.moveTo(x,y);g.arc(x,y,21,mouth,TAU-mouth);g.closePath();
  g.fillStyle='#ffd254';g.fill();dot(g,x+1,y-11,2.35,'#55311f');
  if(t>.41) {
    const u=prog(t,.41,.83),gx=mix(-234,68,u),gy=y+Math.sin(t*24)*2;
    g.save();g.translate(gx,gy);g.globalAlpha*=out(u);
    g.beginPath();g.moveTo(-17,15);g.lineTo(-17,0);g.arc(0,0,17,Math.PI,TAU);
    g.lineTo(17,15);g.lineTo(10,9);g.lineTo(4,15);g.lineTo(-3,9);g.lineTo(-10,15);g.lineTo(-14,9);g.closePath();g.fillStyle='#f47eaa';g.fill();
    dot(g,-6,-1,4.2,'#fff2ee');dot(g,6,-1,4.2,'#fff2ee');dot(g,-4,-1,2,'#262347');dot(g,8,-1,2,'#262347');g.restore();
  }
}
function clouds(g,t) {
  for(const [cx,y,s] of [[-178,-108,1],[14,-94,.7],[167,-51,1.2],[-121,42,.85],[252,64,.95]]) {
    g.save();g.translate(cx-29*t,y);g.scale(s,s);
    for(const [x,k,r] of [[-30,8,17],[-12,-2,22],[9,1,21],[27,8,15]])dot(g,x,k,r,'#edffffb5');
    box(g,-45,7,86,17,8,'#edffffb5');g.restore();
  }
}
function gates(g,t,colors) {
  const d=mix(302,-306,smooth(prog(t,.04,.88)));
  for(const [i,x,y] of [[0,d,-18],[1,d+307,9]]) {
    const w=58, top=y-56, bot=y+56;
    for(const [y1,y2] of [[-370,top],[bot,376]]) {
      const gr=g.createLinearGradient(x,0,x+w,0);
      gr.addColorStop(0,colors[i%colors.length]);gr.addColorStop(.27,'#efffd87a');gr.addColorStop(1,colors[i%colors.length]);
      box(g,x,y1,w,y2-y1,4,colors[i%colors.length]);box(g,x,y1,w,y2-y1,4,gr);
      const e=y2===top?top-16:bot;
      box(g,x-6,e,w+12,16,4,colors[i%colors.length]);
      path(g,[[x-1,e+3],[x+w+1,e+3]],'#fcffe692',2);
    }
  }
}
function sceneBird(g,t) {
  clouds(g,t);
  g.save();g.globalAlpha*=.52;
  polygon(g,[[-360,194],[-360,156],[-319,122],[-270,150],[-224,113],[-148,148],[-58,121],[27,167],[96,119],[156,150],[240,127],[350,178],[350,194]],'#2fbaa6');g.restore();
  gates(g,t,['#459e57','#318e51']);
  const x=mix(-155,126,smooth(prog(t,.02,.86))), y=7+16*Math.sin(t*13);
  g.save();g.translate(x,y);g.rotate(.12*Math.sin(t*13));
  box(g,-33,-17,52,33,12,'#b9603a');box(g,-32,-19,50,29,12,'#ffd76f');
  box(g,-34,-2,24,14,6,'#ffba57');
  box(g,0,-15,16,17,6,'#fff6e3');box(g,9,-12,4,8,2,'#332942');
  polygon(g,[[14,-4],[34,1],[15,10]],'#f36d4d');
  box(g,-25,-1,18,12,5,'#fff397');
  g.restore();
  for(let i=0;i<9;i++){
    const px=x-43-i*10,py=y+((i*7)%19)-9;
    path(g,[[px-6,py],[px+5,py]],'#f1ffef8a',1.5);
  }
}
function sceneFloppy2048(g,t) {
  for(let i=0;i<36;i++){
    const x=((i*91+123)%670)-335-20*t,y=((i*37+23)%406)-203;
    const a=.30+.25*Math.sin(i+t*8);
    dot(g,x,y,1+(i%3)*.32,'rgba(219,209,255,'+a+')');
  }
  const d=mix(190,-322,smooth(prog(t,.03,.86)));
  for(const k of [0,1]) {
    const x=d+k*246;
    for(const [y,v] of [[-104,32],[97,64]]) {
      tile(g,x,y,81,v,k?'#5764a5':'#7561ab','#e4dafe',0);
      path(g,[[x-32,y<0?-59:54],[x+32,y<0?-59:54]],'#c198ff93',2);
    }
  }
  const x=mix(-109,120,smooth(prog(t,0,.88))), y=14+14*Math.sin(t*13.2);
  const bump=Math.sin(prog(t,.48,.70)*Math.PI);
  for(let i=5;i>0;i--){
    g.save();g.globalAlpha*=.12*(6-i)/5;dot(g,x-i*18,y-Math.sin(t*10-i*.35)*10,12-i,'#df8dff');g.restore();
  }
  tile(g,x,y,62+bump*11,t<.54?64:128,'#daa6ff','#382456',Math.sin(t*13.2)*.12);
  glitter(g,x,y,prog(t,.48,.87),'#f0b7ff',12);
}

const scenes={
  '2048':[scene2048,'#211725','#8e565b'],
  'block-blast':[sceneBlast,'#090c26','#263560'],
  tetris:[sceneTetris,'#150a25','#4e245f'],
  pacman:[scenePacman,'#060a1a','#14234b'],
  'floppy-bird':[sceneBird,'#5dbee8','#b5e8dd'],
  floppy2048:[sceneFloppy2048,'#130d2a','#514074']
};

export function drawB(id,g,t,w,h) {
  const scene=scenes[id];
  if(!scene || w<=0 || h<=0 || t>=1)return;
  g.save();
  try {
    const [draw,from,to]=scene;
    g.globalAlpha *= out(prog(t,0,.12))*(1-smooth(prog(t,.66,1)));
    const gradient=g.createRadialGradient(w*.5,h*.53,0,w*.5,h*.53,Math.hypot(w,h)*.64);
    gradient.addColorStop(0,to);gradient.addColorStop(1,from);
    g.fillStyle=gradient;g.fillRect(0,0,w,h);
    const s=Math.min(w/510,h/384,2.25);
    g.translate(w*.5,h*.51);g.scale(s,s);
    draw(g,clamp(t));
  } finally { g.restore(); }
}

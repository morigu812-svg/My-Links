'use strict';

// A receding-horizon flight planner. It can only ask the game to flap; all
// scoring, gravity, wrapping, merges and game-over remain in the real game.
const floppyFlightAI=(()=>{
 const STEP=3, MAX_STEPS=32, BEAM=94;
 function targetY(p,blocks,h,allowSmall){
  if(!blocks.length)return h*.48;
  const x=blocks[0].x, column=blocks.filter(b=>Math.abs(b.x-x)<1);
  const allowed=b=>b.value===p.value||(allowSmall&&b.value<p.value);
  let target=h*.48, best=-Infinity;
  const end=h-1, extra=column.flatMap(b=>[b.y+b.h/2,b.y-p.r-4,b.y+b.h+p.r+4]);
  for(const y of [10,end-10,...extra,...Array.from({length:Math.ceil(h/12)},(_,i)=>i*12)]){
   if(y<0||y>end)continue;
   let distance=100, match=false;
   for(const b of column){
    if(allowed(b)){
     if(b.value===p.value&&y>b.y+3&&y<b.y+b.h-3)match=true;
     continue;
    }
    distance=Math.min(distance,Math.max(b.y-y,y-b.y-b.h)-p.r);
   }
   const score=3*Math.min(distance,16)+(match?62:0)-Math.abs(y-p.y)*.10
    -Math.max(0,24-y,24-h+y)*.7-Math.abs(y-h*.5)*.012;
   if(score>best){best=score;target=y;}
  }
  return target;
 }
 function choose(p,board,speed,h,allowSmall,dt=1){
  const left=p.x-35,right=p.x+35;
  const obstacles=board.filter(b=>!b.done&&b.x+b.w>left&&b.x-speed*MAX_STEPS*STEP<right)
   .slice(0,24);
  if(!obstacles.length){
   const center=h*.48;
   return p.vy>=0&&(p.y+p.vy*8>center+17||p.y>h-28);
  }
  const first=obstacles[0], horizon=Math.min(MAX_STEPS,Math.max(11,
   Math.ceil(((first.x+first.w-left)/speed+20)/STEP)));
  const aim=targetY(p,obstacles,h,allowSmall);
  let states=[{y:p.y,v:p.vy,value:p.value,r:p.r,mask:0,earned:0,cost:0,first:false,rank:0}];
  // Horizontal overlap is the same for every flight at this time, apart from radius.
  const active=[];
  for(let t=0;t<horizon*STEP;t++){
   const dx=speed*(dt+t), group=[];
   for(let i=0;i<obstacles.length;i++){
    const b=obstacles[i];
    if(b.x-dx<right&&b.x-dx+b.w>left)group.push(i);
   }
   active.push(group);
  }
  for(let n=0;n<horizon;n++){
   const next=new Map();
   const focus=n*STEP*speed>first.x+first.w-left?h*.48:aim;
   for(const s of states)for(const flap of [false,true]){
    let y=s.y,v=flap?-6.3:s.v,mask=s.mask,value=s.value,r=s.r,earned=s.earned;
    let cost=s.cost+(flap?.10:0), dead=false;
    for(let j=0;j<STEP&&!dead;j++){
     const t=n*STEP+j, delta=t===0?dt:1;
     v+=.27*delta;
     y+=v*delta;
     if(y+r<0)y=h+r;
     else if(y-r>h)y=-r;
     const dx=speed*(dt+t);
     for(const i of active[t]){
      const b=obstacles[i], x=b.x-dx, bit=1<<i;
      if(mask&bit||p.x+r<=x||p.x-r>=x+b.w)continue;
      const clearance=Math.max(b.y-y,y-b.y-b.h)-r;
      if(clearance>=0){
       if(clearance<7&&b.value!==value&&!(allowSmall&&b.value<value))cost+=(7-clearance)*.21;
       continue;
      }
      if(b.value===value){
       mask|=bit; value*=2; r=Math.min(30,22+Math.log2(value/2)*.8); earned++;
      }else if(allowSmall&&b.value<value)mask|=bit;
      else{dead=true;break;}
     }
     if(y<8||y>h-8)cost+=.18;
    }
    if(dead)continue;
    const key=Math.round(y/7)+'/'+Math.round(v/.86)+'/'+mask;
    const rank=earned*210-cost-Math.abs(y-focus)*.069-Math.abs(v)*.37;
    const prior=next.get(key);
    if(!prior||rank>prior.rank)next.set(key,{y,v,value,r,mask,earned,cost,rank,first:n?s.first:flap});
   }
   if(!next.size)break;
   const ordered=[...next.values()].sort((a,b)=>b.rank-a.rank);
   // Preserve distinct flight heights so approaching a full column cannot
   // prune every escape that initially heads away from the preferred target.
   const sectors=new Map();states=[];
   for(const s of ordered){
    const sector=Math.floor(s.y/22), count=sectors.get(sector)||0;
    if(count>=10)continue;
    states.push(s);sectors.set(sector,count+1);
    if(states.length===BEAM)break;
   }
  }
  return states[0].first;
 }
 return {choose};
})();

if(typeof module==='object'&&module.exports)module.exports=floppyFlightAI;

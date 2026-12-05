// Compare the landing positions reachable by rotating and sliding this piece.
function chooseNormalPlacement(){
 let shape=piece.shape, best=null;
 for(let turns=0;turns<4;turns++){
  const candidate={...piece,shape};
  if(normalCollides(candidate,0,0))break;
  let left=piece.x;
  while(!normalCollides(candidate,left-1-piece.x,0))left--;
  for(let x=left;!normalCollides(candidate,x-piece.x,0);x++){
   let y=piece.y;
   while(!normalCollides(candidate,x-piece.x,y+1-piece.y))y++;
   const after=board.map(row=>row.slice());
   shape.forEach((row,dy)=>row.forEach((v,dx)=>{if(v)after[y+dy][x+dx]=1;}));
   const remaining=after.filter(row=>row.some(cell=>!cell));
   const cleared=H-remaining.length;
   const heights=Array(W).fill(0);
   let holes=0;
   for(let col=0;col<W;col++){
    for(let row=0;row<remaining.length;row++){
     if(remaining[row][col]&&!heights[col])heights[col]=remaining.length-row;
     if(!remaining[row][col]&&heights[col])holes++;
    }
   }
   const bumps=heights.slice(1).reduce((sum,h,i)=>sum+Math.abs(h-heights[i]),0);
   const value=8*cleared-7*holes-1.4*Math.max(...heights)-bumps-heights.reduce((a,b)=>a+b,0)*0.35;
   if(!best||value>best.value)best={turns,x,value};
  }
  shape=shape[0].map((_,i)=>shape.map(row=>row[i]).reverse());
 }
 return best;
}

function placeSand(){
 const group=particles.filter(p=>p.controlled);
 if(!group.length)return;
 const left=Math.floor(Math.min(...group.map(p=>p.x)));
 const right=Math.floor(Math.max(...group.map(p=>p.x)));
 const surface=Array(SW).fill(SH);
 const colors=Array(SW).fill(0);
 for(const p of particles){
  const x=Math.floor(p.x);
  if(!p.controlled&&p.y<surface[x]){surface[x]=p.y;colors[x]=p.color;}
 }
 let best=-Infinity, bestOffset=0;
 // Prefer low terrain and adjacent grains of the same colour.
 for(let offset=-Math.floor(left/10);right+offset*10<SW;offset++){
  let depth=SH, matches=0;
  for(let x=left+10*offset;x<=right+10*offset;x++){
   depth=Math.min(depth,surface[x]);
   if(colors[x]===group[0].color)matches++;
  }
  const value=depth+matches*0.15-Math.abs(offset)*0.04;
  if(value>best){best=value;bestOffset=offset;}
 }
 for(let n=0;n<Math.abs(bestOffset);n++)sandMove(Math.sign(bestOffset));
 sandHardDrop();
}

function autoPlacePiece(){
 if(mode==='sand'){placeSand();return;}
 if(!piece)return;
 const choice=chooseNormalPlacement();
 if(choice){
  for(let i=0;i<choice.turns;i++)normalRotate();
  const distance=choice.x-piece.x;
  for(let i=0;i<Math.abs(distance);i++)normalMove(Math.sign(distance));
 }
 hardDrop();
}

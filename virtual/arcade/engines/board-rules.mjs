'use strict';
function clone(x){return JSON.parse(JSON.stringify(x));}
const S_PIECES=['王','飛','角','金','銀','桂','香','歩'];
function initialShogi(){let b=Array.from({length:9},()=>Array(9).fill(null));let back=['香','桂','銀','金','王','金','銀','桂','香'];for(let x=0;x<9;x++){b[0][x]={p:back[x],s:'w'};b[2][x]={p:'歩',s:'w'};b[6][x]={p:'歩',s:'b'};b[8][x]={p:back[x]==='王'?'王':back[x],s:'b'}}b[1][1]={p:'飛',s:'w'};b[1][7]={p:'角',s:'w'};b[7][7]={p:'飛',s:'b'};b[7][1]={p:'角',s:'b'};return {board:b,turn:'b',hands:{b:{},w:{}},over:''}}
function sInside(x,y){return x>=0&&x<9&&y>=0&&y<9}
function sMoves(g,x,y){let q=g.board[y][x];if(!q||q.s!==g.turn)return[];let f=q.s==='b'?-1:1,dirs=[];let promoted=['と','成銀','成桂','成香','龍','馬'];let p=q.p,pro=promoted.includes(p);if(p==='王')dirs=[[-1,-1],[0,-1],[1,-1],[-1,0],[1,0],[-1,1],[0,1],[1,1]];else if(p==='金'||['と','成銀','成桂','成香'].includes(p))dirs=[[-1,f],[0,f],[1,f],[-1,0],[1,0],[0,-f]];else if(p==='銀')dirs=[[-1,f],[0,f],[1,f],[-1,-f],[1,-f]];else if(p==='桂')dirs=[[-1,2*f],[1,2*f]];else if(p==='歩')dirs=[[0,f]];else if(p==='飛'||p==='龍')dirs=[[-1,0],[1,0],[0,-1],[0,1],...(p==='龍'?[[-1,-1],[1,-1],[-1,1],[1,1]]:[])];else if(p==='角'||p==='馬')dirs=[[-1,-1],[1,-1],[-1,1],[1,1],...(p==='馬'?[[0,-1],[0,1],[-1,0],[1,0]]:[])];else if(p==='香')dirs=[[0,f]];
 let out=[];for(let [dx,dy] of dirs){let sliding=p==='飛'||p==='角'||p==='香'||(p==='龍'&&(dx===0||dy===0))||(p==='馬'&&dx!==0&&dy!==0);let nx=x+dx,ny=y+dy;while(sInside(nx,ny)){let t=g.board[ny][nx];if(!t||t.s!==q.s)out.push([nx,ny]);if(t||!sliding)break;nx+=dx;ny+=dy}}return out}
function sAllMoves(g,side){let out=[];for(let y=0;y<9;y++)for(let x=0;x<9;x++)if(g.board[y][x]?.s===side)for(let [nx,ny] of sMoves({...g,turn:side},x,y))out.push({from:[x,y],to:[nx,ny]});let h=g.hands[side];for(let p of Object.keys(h))if(h[p]>0)for(let y=0;y<9;y++)for(let x=0;x<9;x++)if(!g.board[y][x]){let remaining=side==='b'?y:8-y;if((['歩','香'].includes(p)&&remaining===0)||(p==='桂'&&remaining<=1))continue;if(p==='歩'&&g.board.some(row=>row[x]?.s===side&&row[x]?.p==='歩'))continue;out.push({drop:p,to:[x,y]});}return out}
function sPromote(p){return ({歩:'と',香:'成香',桂:'成桂',銀:'成銀',飛:'龍',角:'馬'})[p]||p}
function sApply(g,m){let n=clone(g),side=n.turn;if(m.drop){n.hands[side][m.drop]--;n.board[m.to[1]][m.to[0]]={p:m.drop,s:side};}else{let [x,y]=m.from,[a,b]=m.to,pc=n.board[y][x],cap=n.board[b][a];if(cap){let cp=cap.p;let un={'と':'歩','成香':'香','成桂':'桂','成銀':'銀','龍':'飛','馬':'角'}[cp]||cp;n.hands[side][un]=(n.hands[side][un]||0)+1}n.board[y][x]=null;if(sCanPromote(pc,y,b)&&(sMustPromote(pc,b)||m.promote!==false))pc.p=sPromote(pc.p);n.board[b][a]=pc;}n.turn=side==='b'?'w':'b';return n}
function sCanPromote(pc,fromY,toY){return ['歩','香','桂','銀','飛','角'].includes(pc.p)&&(pc.s==='b'?fromY<=2||toY<=2:fromY>=6||toY>=6)}
function sMustPromote(pc,y){const remaining=pc.s==='b'?y:8-y;return (['歩','香'].includes(pc.p)&&remaining===0)||(pc.p==='桂'&&remaining<=1)}
function sLegal(g,m){if(g.board[m.to[1]][m.to[0]]?.p==='王')return false;let n=sApply(g,m);let king;for(let y=0;y<9;y++)for(let x=0;x<9;x++)if(n.board[y][x]?.p==='王'&&n.board[y][x].s===g.turn)king=[x,y];if(!king)return true;let opp=n.turn;for(let y=0;y<9;y++)for(let x=0;x<9;x++)if(n.board[y][x]?.s===opp&&sMoves({...n,turn:opp},x,y).some(([a,b])=>a===king[0]&&b===king[1]))return false;return true}
function sLegalMoves(g,side=g.turn){return sAllMoves(g,side).filter(m=>sLegal({...g,turn:side},m))}
function initialOthello(){let b=Array.from({length:8},()=>Array(8).fill('.'));b[3][3]='W';b[4][4]='W';b[3][4]='B';b[4][3]='B';return {board:b,turn:'B',over:false,passed:false}}
const odirs=[[-1,-1],[0,-1],[1,-1],[-1,0],[1,0],[-1,1],[0,1],[1,1]];
function oFlips(g,x,y,side){if(g.board[y][x]!=='.')return[];let out=[];for(let [dx,dy] of odirs){let line=[],a=x+dx,b=y+dy;while(a>=0&&a<8&&b>=0&&b<8&&g.board[b][a]!=='.'&&g.board[b][a]!==side){line.push([a,b]);a+=dx;b+=dy}if(line.length&&a>=0&&a<8&&b>=0&&b<8&&g.board[b][a]===side)out.push(...line)}return out}
function oMoves(g,side=g.turn){let out=[];for(let y=0;y<8;y++)for(let x=0;x<8;x++){let f=oFlips(g,x,y,side);if(f.length)out.push({x,y,flips:f})}return out}
function oPlay(g,m){let n=clone(g);n.board[m.y][m.x]=g.turn;for(let [x,y] of m.flips)n.board[y][x]=g.turn;n.turn=g.turn==='B'?'W':'B';if(!oMoves(n,n.turn).length){if(!oMoves(n,n.turn==='B'?'W':'B').length)n.over=true;else n.turn=n.turn==='B'?'W':'B'}return n}

/* Iterative deepening with a fixed-side evaluation; no color/sign inversion. */

export {initialShogi,sLegalMoves,sApply,sCanPromote,sMustPromote,initialOthello,oMoves,oPlay};

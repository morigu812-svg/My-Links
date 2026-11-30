
import {games} from './catalog.mjs';
const TIME_BASE=1000000000;
const extra=[
 {id:'neon-race',name:'ネオン・レース',metric:'1周の最速タイム（短い順）',unit:'',modes:[{id:'normal',name:'1周スプリント'}],defaultMode:'normal'},
 {id:'quarry',name:'作業ゲー',metric:'累計出荷数（多い順）',unit:'個',modes:[{id:'normal',name:'累計出荷数'}],defaultMode:'normal',continuous:true},
 {id:'flow-foundry',name:'FLOW FOUNDRY',metric:'到達街区・都市レベル（高い順）',unit:'',modes:[{id:'normal',name:'都市の成長'}],defaultMode:'normal',continuous:true}
];
export const rankingGames=[...games,...extra];
export function racePoints(seconds){
 const ms=Math.floor(seconds*1000);
 return Number.isSafeInteger(ms)&&ms>=1000&&ms<TIME_BASE?TIME_BASE-ms:null;
}
export function cityPoints(districts,level){
 if(!Number.isSafeInteger(districts)||districts<0||!Number.isSafeInteger(level)||level<0||level>50)return 0;
 const n=districts*100+level+1;
 return Number.isSafeInteger(n)&&n<=1000000000?n:0;
}
export function formatRankingScore(game,value){
 const n=Number(value);
 if(!Number.isSafeInteger(n)||n<0)return '—';
 if(game.id==='neon-race'){
  const ms=TIME_BASE-n;
  if(ms<1000||ms>=TIME_BASE)return '—';
  return String(Math.floor(ms/60000)).padStart(2,'0')+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0');
 }
 if(game.id==='flow-foundry'){
  const l=n%100;if(l<1||l>51)return '—';
  return '街区'+(Math.floor(n/100)+1)+' / CITY '+String(l).padStart(2,'0');
 }
 return n.toLocaleString('ja-JP')+game.unit;
}
// Continuous worlds never need a game-over. Send only new positive progress,
// at most once every 30s during play, or after a pause (3s minimum interval).
export function createProgressRanking(read,api=()=>globalThis.ArcadeScore,now=()=>Date.now()){
 let active=false,last=0,lastAt=-Infinity;
 function tick(force=false){
  if(!active)return false;
  const points=read(),at=now();
  if(!Number.isSafeInteger(points)||points<=last||points>1000000000||at-lastAt<(force?3000:30000))return false;
  const score=api();if(typeof score?.checkpoint!=='function')return false;
  if(!score.checkpoint(points))return false;
  last=points;lastAt=at;return true;
 }
 return {start(){active=true;tick(true);},tick,stop(){tick(true);active=false;}};
}

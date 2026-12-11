import {games} from './catalog.mjs';
import {originalGameURL} from './original-routes.mjs?v=1';
import {partnerGames,partnerGameURL} from './partner-catalog.mjs?v=1';
const lobbyGameURL=(id,admin,base)=>originalGameURL(id,admin,base)||partnerGameURL(id);
const $=id=>document.getElementById(id),params=new URLSearchParams(location.search),admin=params.get('back')==='admin';
$('hubBack').href=admin?'../index.html':'../visitor.html';
const rankingLink=$('commonRanks');
if(admin&&rankingLink)rankingLink.href='common-ranking.html?back=admin';

const motion=matchMedia('(prefers-reduced-motion: reduce)');
const boardAndFruit=new Set(['shogi','othello','chess','suika','garden-gnome']);
let painters=null, pending=null;
function loadPainters(){
 return Promise.all([import('./entrance-scenes-a.mjs?v=1'),import('./entrance-scenes-b.mjs?v=1')])
  .then(([a,b])=>({a:a.drawA,b:b.drawB})).catch(()=>null);
}
function clearEntrance(state=pending){
 if(!state||pending!==state)return;
 pending=null;
 clearTimeout(state.deadline);
 cancelAnimationFrame(state.frame);
 state.canvas?.remove();
}
function finishEntrance(state){
 if(pending!==state||state.navigating)return;
 state.navigating=true;
 // Keep the last frame over the lobby until the top-level navigation commits.
 clearTimeout(state.deadline);
 cancelAnimationFrame(state.frame);
 location.assign(state.href);
}
function playEntrance(event,id,link){
 if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||
    motion.matches||document.hidden||!painters)return;
 event.preventDefault();
 if(pending)return;
 const state={href:link.href,frame:0,deadline:0,canvas:null};
 pending=state;
 state.deadline=setTimeout(()=>finishEntrance(state),180);
 painters.then(scene=>{
  if(pending!==state||state.canvas||state.navigating)return;
  if(!scene||motion.matches||document.hidden){finishEntrance(state);return;}
  const canvas=document.createElement('canvas');
  const ctx=canvas.getContext('2d');
  if(!ctx){finishEntrance(state);return;}
  canvas.className='lb-game-entrance';
  canvas.dataset.gameId=id;
  canvas.setAttribute('aria-hidden','true');
  canvas.style.cssText='position:fixed;inset:0;z-index:2147483000;width:100%;height:100%;display:block;pointer-events:none;background:#0a1420';
  document.body.append(canvas);
  state.canvas=canvas;
  clearTimeout(state.deadline);
  state.deadline=setTimeout(()=>finishEntrance(state),1200);
  const paint=boardAndFruit.has(id)?scene.a:scene.b;
  let start=null;
  function render(now){
   if(pending!==state)return;
   if(motion.matches||document.hidden){finishEntrance(state);return;}
   start??=now;
   const t=Math.min(1,(now-start)/880),w=canvas.clientWidth,h=canvas.clientHeight;
   if(w<1||h<1){finishEntrance(state);return;}
   try{
    const dpr=Math.min(window.devicePixelRatio||1,1.6);
    const pw=Math.max(1,Math.round(w*dpr)),ph=Math.max(1,Math.round(h*dpr));
    if(canvas.width!==pw||canvas.height!==ph){canvas.width=pw;canvas.height=ph;}
    ctx.setTransform(pw/w,0,0,ph/h,0,0);
    ctx.clearRect(0,0,w,h);
    ctx.save();
    try{paint(id,ctx,t,w,h);}finally{ctx.restore();}
   }catch{finishEntrance(state);return;}
   if(t>=1)finishEntrance(state);
   else state.frame=requestAnimationFrame(render);
  }
  state.frame=requestAnimationFrame(render);
 }).catch(()=>finishEntrance(state));
}
addEventListener('pagehide',()=>clearEntrance());
addEventListener('pageshow',()=>clearEntrance());
addEventListener('keydown',event=>{if(event.key==='Escape'&&pending)clearEntrance();});
motion.addEventListener?.('change',()=>{if(motion.matches&&pending)finishEntrance(pending);});

const target=lobbyGameURL(params.get('game')||location.hash.slice(1),admin,import.meta.url);
if(target){
 // Preserve bookmarked ?game=.../#game routes, while running the actual
 // game in a top-level document. No embedded document or frame.
 location.replace(target.href);
}else{
 if(!motion.matches)painters=loadPainters();
 for(const game of [...games,...partnerGames]){
  const a=document.createElement('a');a.className='card';a.href=lobbyGameURL(game.id,admin,import.meta.url).href;
  if(game.partner){a.rel='noreferrer';a.dataset.source='hibiki2026';}
  else a.addEventListener('click',event=>playEntrance(event,game.id,a));
  const img=document.createElement('img');img.alt='';img.width=640;img.height=360;img.loading='lazy';img.decoding='async';
  if(game.partner){
   img.referrerPolicy='no-referrer';
   img.addEventListener('error',()=>{img.src='assets/partner-game.svg';},{once:true});
  }
  img.src=game.thumbnail;
  const info=document.createElement('div'),title=document.createElement('h2'),desc=document.createElement('p'),play=document.createElement('span');
  title.textContent=game.name;desc.textContent=game.description;play.textContent=game.partner?'プレイ（Hibiki2026） ↗':'プレイ・ランキング';info.append(title,desc,play);a.append(img,info);$('games').append(a);
 }
}
addEventListener('hashchange',()=>{const target=lobbyGameURL(location.hash.slice(1),admin,import.meta.url);if(target)location.replace(target.href);});

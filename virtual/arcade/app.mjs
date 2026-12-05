import {games} from './catalog.mjs';
import {originalGameURL} from './original-routes.mjs?v=1';
const $=id=>document.getElementById(id),params=new URLSearchParams(location.search),admin=params.get('back')==='admin';
$('hubBack').href=admin?'../index.html':'../visitor.html';
const rankingLink=$('commonRanks');
if(admin&&rankingLink)rankingLink.href='common-ranking.html?back=admin';
const target=originalGameURL(params.get('game')||location.hash.slice(1),admin,import.meta.url);
if(target){
 // Preserve bookmarked ?game=.../#game routes, while running the actual
 // game in a top-level document. No embedded document or frame.
 location.replace(target.href);
}else{
 for(const game of games){
  const a=document.createElement('a');a.className='card';a.href=originalGameURL(game.id,admin,import.meta.url).href;
  const img=document.createElement('img');img.src=game.thumbnail;img.alt='';img.width=640;img.height=360;img.loading='lazy';
  const info=document.createElement('div'),title=document.createElement('h2'),desc=document.createElement('p'),play=document.createElement('span');
  title.textContent=game.name;desc.textContent=game.description;play.textContent='プレイ・ランキング';info.append(title,desc,play);a.append(img,info);$('games').append(a);
 }
}
addEventListener('hashchange',()=>{const target=originalGameURL(location.hash.slice(1),admin,import.meta.url);if(target)location.replace(target.href);});

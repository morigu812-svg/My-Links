import {games} from './catalog.mjs';
const board=new Set(['shogi','othello','chess']);
export function originalGameURL(id,admin=false,base=import.meta.url){
 if(!games.some(g=>g.id===id))return null;
 const url=new URL('games/'+(board.has(id)?'board-games':id)+'/index.html',base);
 if(board.has(id))url.searchParams.set('game',id);
 if(admin)url.searchParams.set('back','admin');
 url.searchParams.set('lbv','original1');
 return url;
}

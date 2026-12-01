/* Same-document ranking hooks: never block the game's own logic. */
(()=>{
 'use strict';
 const ids=new Set(['shogi','othello','chess','suika','garden-gnome','pacman','floppy2048','floppy-bird','tetris','block-blast','2048','neon-race','quarry','flow-foundry']),board=new Set(['shogi','othello','chess']);
 const folder=/\/games\/([^/]+)(?:\/(?:index\.html)?)?$/.exec(location.pathname)?.[1];
 const requestedBoard=new URLSearchParams(location.search).get('game');
 let selected=folder==='board-games'?(board.has(requestedBoard)?requestedBoard:'shogi'):folder;
 const world=typeof document!=='undefined'?document.currentScript?.dataset.game:null;
 if(['neon-race','quarry','flow-foundry'].includes(world))selected=world;
 function rememberGame(id){
  try{localStorage.setItem('linkBaseLastPlayedGameV1',id);}catch(_){}
 }
 if(ids.has(selected)&&(folder!=='board-games'||board.has(requestedBoard)))rememberGame(selected);
 if(!ids.has(selected))selected='shogi';
 let active=null,receiver=null,serial=0,queue=[];
 function token(){try{return crypto.randomUUID();}catch(_){return 'local-'+Date.now()+'-'+(++serial);}}
 function send(e){try{if(receiver)receiver(Object.freeze(e));else queue.push(Object.freeze(e));}catch(_){}}
 function invalidate(){if(!active||active.ended||active.invalid)return;active.invalid=true;send({type:'invalid',token:active.token,game:active.game});}
 function selectGame(id){
  if(!board.has(selected)||!board.has(id))return;
  rememberGame(id);
  if(id!==selected){invalidate();selected=id;send({type:'select',game:id});}
 }
 globalThis.ArcadeScore={
  get game(){return selected;},selectGame,
  start(mode='normal',game=selected){
   if(board.has(selected)&&board.has(game))selectGame(game);
   if(game!==selected||!ids.has(game))return;
   invalidate();const id=token();
   active={token:id,game,ended:false,invalid:false};send({type:'start',token:id,game,mode:String(mode)});
  },
  finish(score){if(!active||active.ended||active.invalid)return;const points=Math.floor(Number(score));if(!Number.isSafeInteger(points)||points<0)return;active.ended=true;send({type:'finish',token:active.token,game:active.game,points});},
  checkpoint(points){
   if(!['quarry','flow-foundry'].includes(selected)||!Number.isSafeInteger(points)||points<=0||points>1000000000)return false;
   send({type:'checkpoint',token:token(),game:selected,mode:'normal',points});return true;
  },
  invalidate,
  connect(fn){if(receiver||typeof fn!=='function')return;receiver=fn;const pending=queue;queue=[];for(const e of pending)try{receiver(e);}catch(_){}}
 };
})();

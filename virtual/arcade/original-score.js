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
 // Shared input isolation and lifecycle. Ranking dialogs must never consume a
 // game turn, start a second run or keep real-time simulation running.
 let menuOpen=false;const waiters=new Set();
 if(typeof document!=='undefined'&&typeof document.addEventListener==='function'){
  document.addEventListener('lb-ranking-open',()=>{menuOpen=true;});
  document.addEventListener('lb-ranking-close',()=>{menuOpen=false;for(const resolve of waiters)resolve();waiters.clear();});
 }
 globalThis.ArcadeInput={
  get menuOpen(){return menuOpen;},
  get paused(){return menuOpen||(typeof document!=='undefined'&&document.hidden===true);},
  ignoreKey(e){
   if(menuOpen||e.isComposing||e.ctrlKey||e.metaKey||e.altKey)return true;
   const target=e.target,closest=selector=>target?.closest?.(selector);
   if(closest('input,textarea,select,[contenteditable]:not([contenteditable="false"]),#lb-original-host'))return true;
   return !!(closest('button,a[href],summary,[role="button"]')&&['Enter',' ','Spacebar'].includes(e.key));
  },
  whenMenuClosed(){return menuOpen?new Promise(resolve=>waiters.add(resolve)):Promise.resolve();}
 };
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
   active={token:id,game,mode:String(mode),ended:false,invalid:false};send({type:'start',token:id,game,mode:String(mode)});
  },
  finish(score){if(!active||active.ended||active.invalid)return;const points=Math.floor(Number(score));if(!Number.isSafeInteger(points)||points<0)return;active.ended=true;send({type:'finish',token:active.token,game:active.game,points});},
  checkpoint(points){
   if(!['quarry','flow-foundry'].includes(selected)||!Number.isSafeInteger(points)||points<=0||points>1000000000)return false;
   send({type:'checkpoint',token:token(),game:selected,mode:'normal',points});return true;
  },
  update(points){
   if(selected!=='2048'||!active||active.ended||active.invalid)return false;
   const value=Math.floor(Number(points));
   if(!Number.isSafeInteger(value)||value<0)return false;
   send({type:'progress',token:token(),game:active.game,mode:active.mode,points:value});
   return true;
  },
  invalidate,
  connect(fn){if(receiver||typeof fn!=='function')return;receiver=fn;const pending=queue;queue=[];for(const e of pending)try{receiver(e);}catch(_){}}
 };
})();

import {readSave} from '../save.js';
import {games} from './catalog.mjs';
import {originalGameURL} from './original-routes.mjs?v=1';

const worldGames = {
 'gate-defense': {name:'ゲート防衛隊', path:'../gate-defense/', thumbnail:'../gate-defense/preview.webp'},
 quarry: {name:'作業ゲー', path:'../factory/', thumbnail:'../quarry-preview.jpg?v=1'},
 'neon-race': {name:'ネオン・レース', path:'../race/', thumbnail:'../race-preview.jpg?v=1'},
 'flow-foundry': {name:'FLOW FOUNDRY', path:'../factory/flow-foundry.html', thumbnail:'../quarry-preview.jpg?v=1'}
};

function savedProgress(id){
 try{
  switch(id){
   case 'quarry': return readSave('quarry')?.schema===2;
   case 'flow-foundry': return readSave('factory')?.schema===1;
   case 'neon-race': {
    const race=readSave('race');
    return race?.trackVersion===2&&race.tutorialVersion===1&&!!race.run;
   }
   case '2048': {
    const saved=JSON.parse(localStorage.getItem('2048_game_save_v3'));
    return Array.isArray(saved?.grid)&&!saved.over;
   }
   case 'suika': return !!localStorage.getItem('lb-original-progress:suika');
   case 'pacman': {
    const saved=localStorage.getItem('lb-original-progress:pacman');
    return !!saved&&JSON.parse(atob(saved)).life>0;
   }
   default: return false;
  }
 }catch{return false;}
}

export function renderLastGame(section,admin){
 let id;
 try{id=localStorage.getItem('linkBaseLastPlayedGameV1');}catch{}
 const world=Object.hasOwn(worldGames,id)?worldGames[id]:null;
 const game=world||games.find(item=>item.id===id);
 section.querySelector('a')?.remove();
 section.hidden=!game;
 if(!game)return;

 const resume=savedProgress(id);
 const url=world?new URL(world.path,import.meta.url):originalGameURL(id,admin,import.meta.url);
 if(world&&admin)url.searchParams.set('back','admin');
 if(resume&&(id==='pacman'||id==='neon-race'))url.searchParams.set('resume','1');

 const link=document.createElement('a');
 link.className='last-game-link';
 link.href=url.href;
 const image=document.createElement('img');
 image.src=new URL(game.thumbnail,import.meta.url).href;
 image.alt='';
 image.width=144;
 image.height=81;
 const name=document.createElement('strong');
 name.textContent=game.name;
 const action=document.createElement('span');
 action.className='play';
 action.textContent=resume?'続きから':'ゲームを開く';
 link.append(image,name,action);
 section.append(link);
}

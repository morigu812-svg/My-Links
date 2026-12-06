import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {games} from '../virtual/arcade/catalog.mjs';
import {divisionFor,captureAutomaticScore,pendingRecords} from '../virtual/arcade/gas-ranking.mjs';

const source=fs.readFileSync('virtual/arcade/mini-game-ranking.mjs','utf8')
 .replace(/^import .*;\n/gm,'').replace('export function','function');
const bridge=fs.readFileSync('virtual/arcade/original-score.js','utf8');
const flush=async()=>{for(let i=0;i<12;i++)await new Promise(resolve=>setImmediate(resolve));};
class Element{
 constructor(tag){this.tag=tag;this.children=[];this.hidden=false;this.value='';this.textContent='';}
 append(...children){this.children.push(...children);}
 replaceChildren(...children){this.children=children;}
 addEventListener(){}
 attachShadow(){
  const elements=new Map();
  const root={addEventListener(){},getElementById:id=>elements.get(id)};
  Object.defineProperty(root,'innerHTML',{set(html){
   for(const match of html.matchAll(/id="([^"]+)"/g))elements.set(match[1],new Element('div'));
  }});
  this.shadow=root;
  return root;
 }
}
function harness(gameId,{deferFirst=false,failSubmissions=0,ownRank=75}={}){
 const storage=new Map(),sent=[],refreshes=[],host=new Element('body');
 const localStorage={get length(){return storage.size;},key:i=>[...storage.keys()][i],getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
 globalThis.localStorage=localStorage;
 let release;
 const timers=new Map();let timerId=0;
 const first=new Promise(resolve=>release=resolve);
 const identity={id:'abcabcab-cdef-4567-abcd-abcdefabcdef',nickname:'自分'};
 const context=vm.createContext({
  setTimeout:(fn,delay)=>{timers.set(++timerId,{fn,delay});return timerId;},clearTimeout:id=>timers.delete(id),
  URL,URLSearchParams,Promise,Map,Set,Date,Math,Number,String,console,localStorage,games,divisionFor,captureAutomaticScore,pendingRecords,
  crypto:globalThis.crypto,
  location:{pathname:'/virtual/arcade/games/'+gameId+'/index.html',search:'?back=admin'},
  document:{body:host,head:new Element('head'),currentScript:null,addEventListener(){},createElement:tag=>new Element(tag)},
  window:{addEventListener(){}},enterGameFullscreen:async()=>{},leaveGameFullscreen:async()=>{},identityStore:async()=>identity,saveIdentity:async()=>{},
  listStandings:async(board,id)=>{refreshes.push({board,id});return {entries:[{rank:1,name:'一位',score:999}],self:sent.length?{rank:ownRank,name:'自分',score:sent.at(-1).score}:null,personalRanking:true};},
  submitScore:async(record)=>{if(failSubmissions-->0)throw Error('通信失敗');if(deferFirst&&sent.length===0)await first;sent.push(record);localStorage.removeItem('lb-gas-ranking-record.v1:'+record.id);}
 });
 vm.runInContext(bridge,context);
 const executable=source.replaceAll('import.meta.url',JSON.stringify('https://example.com/virtual/arcade/mini-game-ranking.mjs'));
 vm.runInContext(executable+'\nsetupMiniGameRanking(ArcadeScore,games.find(g=>g.id===ArcadeScore.game));',context);
 return {api:context.ArcadeScore,sent,refreshes,host,release,timers};
}
test('all 11 mini-games automatically submit each completed run, preserve modes, and render own rank beyond top 50',async()=>{
 for(const game of games){
  const h=harness(game.id);
  h.api.start(game.defaultMode);
  h.api.finish(['shogi','chess','othello'].includes(game.id)?1:123);
  h.api.finish(500);
  await flush();
  assert.equal(h.sent.length,1,game.id);
  assert.equal(h.sent[0].board,divisionFor(game.id,game.defaultMode).key);
  assert.equal(h.sent[0].score,['shogi','chess','othello'].includes(game.id)?5:123);
  const root=h.host.children[0].shadow;
  assert.match(root.getElementById('back').href,/arcade\/index.html\?back=admin$/);
  assert.equal(root.getElementById('rows').children.at(-1).children[0].textContent,'75');
  h.api.start(game.defaultMode);h.api.finish(0);await flush();
  assert.equal(h.sent.length,2,'even a lower score or loss is sent');
 }
 delete globalThis.localStorage;
});
test('2048 progress remains eligible for later checkpoints and final score; invalidated play is excluded',async()=>{
 const h=harness('2048');
 h.api.start();
 h.api.update(1000);h.api.update(1500);h.api.finish(2000);await flush();
 assert.deepEqual(h.sent.map(record=>record.score),[1000,1500,2000]);
 assert.equal(new Set(h.sent.map(record=>record.id)).size,3);
 h.api.start();h.api.invalidate();h.api.update(3000);h.api.finish(4000);await flush();
 assert.equal(h.sent.length,3);
 delete globalThis.localStorage;
});
test('scores arriving during an in-flight submission are also sent automatically',async()=>{
 const h=harness('2048',{deferFirst:true});
 h.api.start();h.api.update(1000);await flush();
 h.api.update(1500);h.api.finish(2000);await flush();
 h.release();await flush();
 assert.deepEqual(h.sent.map(record=>record.score),[1000,1500,2000]);
 delete globalThis.localStorage;
});
test('2048 sends a checkpoint for actual merges producing at least 128, not ordinary moves',()=>{
 const html=fs.readFileSync('virtual/arcade/games/2048/index.html','utf8');
 const start=html.indexOf('function move(direction)');
 const end=html.indexOf('\nfunction canMove',start);
 const moveSource=html.slice(start,end);
 let scores=[],score=0,over=false;
 const grid=[[64,64,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0]];
 const ctx=vm.createContext({
  grid,score,over,previousGrid:[],mergedPositions:[],won:false,hasShownWin:false,
  emptyGrid:()=>Array.from({length:4},()=>[0,0,0,0]),
  el:()=>({classList:{contains:()=>false},textContent:''}),
  ArcadeInput:{paused:false},ArcadeScore:{update:points=>scores.push(points),finish(){}},
  addRandom(){},celebrate(){},canMove:()=>true,render(){},save(){},showDialog(){}
 });
 vm.runInContext(moveSource,ctx);
 ctx.move('left');assert.deepEqual(scores,[128]);
 ctx.move('right');assert.deepEqual(scores,[128]);
});

test('failed submissions retry automatically without dropping their record',async()=>{
 const h=harness('2048',{failSubmissions:1});
 h.api.start();h.api.finish(1024);await flush();
 assert.equal(h.sent.length,0);
 const timer=[...h.timers.values()][0];
 assert.equal(timer.delay,5000);
 timer.fn();await flush();
 assert.equal(h.sent.length,1);
 delete globalThis.localStorage;
});
test('a player in the top three appears once in the compact table',async()=>{
 const h=harness('2048',{ownRank:1});
 h.api.start();h.api.finish(1024);await flush();
 const rows=h.host.children[0].shadow.getElementById('rows').children;
 assert.equal(rows.length,1);
 assert.equal(rows[0].className,'own');
 delete globalThis.localStorage;
});

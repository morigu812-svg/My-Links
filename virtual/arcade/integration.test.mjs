import test from 'node:test';import assert from 'node:assert/strict';import {readFile}from'node:fs/promises';
import {move2048,fits,clearLines} from './engines/tiles.mjs';import {rotate,valid} from './engines/tetris.mjs';import {maze,distances}from'./engines/pacman.mjs';import {mergePairs,radii}from'./engines/suika.mjs';import {games}from'./catalog.mjs';import {enterGameFullscreen,leaveGameFullscreen}from'./fullscreen.mjs';
test('2048 merges each pair once and preserves total mass',()=>{const grid=[[2,2,2,2],[4,4,8,0],[0,0,0,0],[0,0,0,0]],r=move2048(grid,'left');assert.deepEqual(r.grid[0],[4,4,0,0]);assert.deepEqual(r.grid[1],[8,8,0,0]);assert.equal(r.gained,16);assert.equal(r.grid.flat().reduce((a,b)=>a+b,0),grid.flat().reduce((a,b)=>a+b,0));assert.deepEqual(grid[0],[2,2,2,2]);});
test('block placements stay in bounds and crossing clears count cells once',()=>{const board=Array.from({length:8},()=>Array(8).fill(0));assert.equal(fits(board,[[0,0],[1,0]],7,0),false);for(let i=0;i<8;i++){board[0][i]=1;board[i][0]=1;}assert.deepEqual(clearLines(board),{lines:2,cleared:15});});
test('tetris rotation is reversible and collisions respect board boundaries',()=>{const shape=[[1,0,0],[1,1,1]];let r=shape;for(let i=0;i<4;i++)r=rotate(r);assert.deepEqual(r,shape);const board=Array.from({length:20},()=>Array(10).fill(0));assert.equal(valid(board,shape,9,0),false);assert.equal(valid(board,shape,0,18),true);assert.equal(valid(board,shape,0,19),false);});
test('native maze has reachable pellets and paired tunnel entrances',()=>{const map=maze(()=>.375),field=distances(map,1,1);for(let y=0;y<25;y++)for(let x=0;x<25;x++)if(!map[y][x])assert.ok(field[y*25+x]>=0);assert.equal(map[12][0],0);assert.equal(map[12][24],0);});
test('fruit merging stops at watermelon and cannot grow beyond fixed radii',()=>{assert.deepEqual(mergePairs([{x:0,y:0,level:1},{x:20,y:0,level:1}]),[0,1]);assert.equal(mergePairs([{x:0,y:0,level:10},{x:0,y:0,level:10}]),null);assert.ok(radii.at(-1)*2<396);});
test('unsupported and rejected fullscreen APIs expand in-page and can exit',async()=>{const classes=new Set(),doc={body:{classList:{add:c=>classes.add(c),remove:c=>classes.delete(c)}}};assert.equal(await enterGameFullscreen({},doc),'expanded');assert.equal(classes.has('game-expanded'),true);await leaveGameFullscreen(doc);assert.equal(classes.size,0);assert.equal(await enterGameFullscreen({requestFullscreen:async()=>{throw Error('denied');}},doc),'expanded');let called=false;assert.equal(await enterGameFullscreen({requestFullscreen:async()=>{called=true;}},doc),'native');assert.equal(called,true);});
test('all eleven games route to nine original top-level documents without embedding',async()=>{
 const {originalGameURL}=await import('./original-routes.mjs');
 const base=new URL('./app.mjs',import.meta.url),files=new Set();
 assert.equal(games.length,11);
 for(const game of games){
  const url=originalGameURL(game.id,true,base);assert.equal(url.searchParams.get('back'),'admin');assert.equal(url.searchParams.get('lbv'),'original1');
  if(['shogi','othello','chess'].includes(game.id))assert.equal(url.searchParams.get('game'),game.id);
  url.search='';files.add(url.href);
  const html=await readFile(url,'utf8');
  assert.match(html,/original-score\.js\?v=4/);assert.match(html,/original-host\.mjs\?v=4/);assert.match(html,/entry-guard\.js\?v=combined-v89/);
  assert.match(html,/ArcadeScore\?\.start\(/);assert.match(html,/ArcadeScore\?\.finish\(/);
  assert.doesNotMatch(html,/<iframe\b|srcdoc\s*=/);
  for(const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi))if(!/\bsrc\s*=|\btype\s*=\s*["']module/i.test(m[1]))assert.doesNotThrow(()=>new Function(m[2]));
 }
 assert.equal(files.size,9);assert.equal(originalGameURL('../admin',false,base),null);
 const app=await readFile(new URL('app.mjs',import.meta.url),'utf8'),host=await readFile(new URL('original-host.mjs',import.meta.url),'utf8');
 assert.match(app,/location\.replace\(target\.href\)/);assert.doesNotMatch(app+host,/<iframe|createElement\(['"]iframe|postMessage|srcdoc/);
 const suika=await readFile(new URL('games/suika/index.html',import.meta.url),'utf8');assert.match(suika,/src="matter\.min\.js"/);assert.doesNotMatch(suika,/cdnjs\.cloudflare/);
 const matter=await readFile(new URL('games/suika/matter.min.js',import.meta.url),'utf8');assert.match(matter,/matter-js 0\.19\.0/);
});
test('original score hooks emit a fresh run once, reject imported runs and support board selection',async()=>{
 const code=await readFile(new URL('original-score.js',import.meta.url),'utf8'),ctx={},storage=new Map();let n=0;
 new Function('globalThis','location','crypto','localStorage',code)(ctx,{pathname:'/virtual/arcade/games/board-games/index.html',search:'?game=shogi'},{randomUUID:()=>String(++n)},{setItem:(key,value)=>storage.set(key,value)});
 assert.equal(storage.get('linkBaseLastPlayedGameV1'),'shogi');
 const api=ctx.ArcadeScore,events=[];
 api.start('level-5','shogi');api.finish(1);api.finish(1);api.selectGame('chess');api.start('level-20','chess');api.invalidate();api.finish(1);api.connect(e=>events.push(e));
 assert.deepEqual(events.map(e=>[e.type,e.game]),[['start','shogi'],['finish','shogi'],['select','chess'],['start','chess'],['invalid','chess']]);
 api.start('level-1','chess');api.finish(0);assert.equal(events.at(-1).points,0);
 assert.equal(storage.get('linkBaseLastPlayedGameV1'),'chess');
});
test('original-format save restore does not delete an incompatible native snapshot or invalid transfer',async()=>{
 const code=await readFile(new URL('original-progress.js',import.meta.url),'utf8'),ctx={ArcadeScore:{invalidate(){}}},values=new Map([['lb-native-suika','native backup'],['lb-import-code:suika','SUIKA7-incompatible']]),storage={getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 const make=()=>new Function('globalThis','localStorage','setInterval','addEventListener','document',code)(ctx,storage,()=>{},()=>{},{addEventListener(){}});
 make();ctx.ArcadeProgress.register('suika',{snapshot:()=>null,restore:()=>false,status(){}});assert.equal(values.get('lb-native-suika'),'native backup');assert.equal(values.get('lb-import-code:suika'),'SUIKA7-incompatible');
 values.set('lb-import-code:suika','SUIKA6-valid');make();ctx.ArcadeProgress.register('suika',{snapshot:()=>null,restore:()=>true});assert.equal(values.get('lb-original-progress:suika'),'SUIKA6-valid');assert.equal(values.has('lb-import-code:suika'),false);assert.equal(values.get('lb-native-suika'),'native backup');
});

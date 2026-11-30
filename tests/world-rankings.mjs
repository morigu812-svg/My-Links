import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {rankingGames,racePoints,cityPoints,formatRankingScore,createProgressRanking} from '../virtual/arcade/world-ranking.mjs';
test('all fourteen games have unique ranking IDs and the original eleven are retained',()=>{
 assert.equal(rankingGames.length,14);
 assert.equal(new Set(rankingGames.map(g=>g.id)).size,14);
 for(const id of ['shogi','othello','chess','suika','garden-gnome','pacman','floppy2048','floppy-bird','tetris','block-blast','2048','neon-race','quarry','flow-foundry'])assert.ok(rankingGames.find(g=>g.id===id));
});
test('race uses descending score to rank faster times first and formats exact milliseconds',()=>{
 const race=rankingGames.find(g=>g.id==='neon-race');
 assert.ok(racePoints(42.123)>racePoints(43.123));
 assert.equal(formatRankingScore(race,racePoints(42.123)),'00:42.123');
 assert.equal(racePoints(Infinity),null);assert.equal(racePoints(0),null);
});
test('world progress uses shipment counts and district-first city ranks',()=>{
 assert.ok(cityPoints(1,0)>cityPoints(0,50));
 assert.ok(cityPoints(0,50)>cityPoints(0,49));
 assert.equal(formatRankingScore(rankingGames.find(g=>g.id==='flow-foundry'),cityPoints(2,14)),'街区3 / CITY 15');
 assert.equal(formatRankingScore(rankingGames.find(g=>g.id==='quarry'),1234),'1,234個');
});
test('factory checkpoints are positive, throttled, monotonic and only sent during gameplay',()=>{
 let now=0,points=0;const events=[];
 const tracker=createProgressRanking(()=>points,()=>({checkpoint(p){events.push(p);return true;}}),()=>now);
 tracker.tick();tracker.start();assert.deepEqual(events,[]);
 points=8;tracker.tick();assert.deepEqual(events,[8]);
 now=1000;points=16;tracker.tick();tracker.stop();assert.deepEqual(events,[8]);
 now=3000;tracker.start();assert.deepEqual(events,[8,16]);
 now=32999;points=24;tracker.tick();assert.deepEqual(events,[8,16]);
 now=33000;tracker.tick();tracker.stop();assert.deepEqual(events,[8,16,24]);
 now=70000;points=20;tracker.start();assert.deepEqual(events,[8,16,24]);
});
test('score bridge accepts explicit world IDs and permits checkpoints only for continuous worlds',async()=>{
 const source=await readFile(new URL('../virtual/arcade/original-score.js',import.meta.url),'utf8');
 const mock=(id)=>{const ctx={},events=[];let serial=0;new Function('globalThis','location','document','crypto',source)(ctx,{pathname:'/virtual/'+id+'/',search:''},{currentScript:{dataset:{game:id}}},{randomUUID:()=>String(++serial)});ctx.ArcadeScore.connect(e=>events.push(e));return {api:ctx.ArcadeScore,events};};
 const race=mock('neon-race');
 assert.equal(race.api.checkpoint(10),false);race.api.start();race.api.invalidate();race.api.finish(123);assert.deepEqual(race.events.map(e=>e.type),['start','invalid']);
 race.api.start();race.api.finish(123);race.api.finish(123);assert.deepEqual(race.events.map(e=>e.type),['start','invalid','start','finish']);
 for(const id of ['quarry','flow-foundry']){const a=mock(id);assert.equal(a.api.checkpoint(0),false);assert.equal(a.api.checkpoint(12),true);assert.equal(a.events[0].game,id);assert.equal(a.events[0].points,12);assert.equal(a.events[0].type,'checkpoint');}
});
test('all world entry pages load the ranking UI without changing their game route',async()=>{
 for(const [file,id]of [['race/index.html','neon-race'],['factory/index.html','quarry'],['factory/quarry.html','quarry'],['factory/flow-foundry.html','flow-foundry']]){
  const html=await readFile(new URL('../virtual/'+file,import.meta.url),'utf8');
  assert.ok(html.includes('data-game="'+id+'"'));assert.ok(html.includes('original-host.mjs?v=2'));assert.ok(html.includes('data-lb-ranking'));
 }
 const race=await readFile(new URL('../virtual/race/game.js',import.meta.url),'utf8');
 assert.ok(race.includes("if(nextMode==='race'&&!tutorialActive)globalThis.ArcadeScore?.start('normal')"));
 assert.ok(race.includes("begin(run.mode);globalThis.ArcadeScore?.invalidate();"));
});

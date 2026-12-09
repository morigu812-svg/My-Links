import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createDemoEntertainment } from './demo-entertainment.mjs';

const plain=v=>JSON.parse(JSON.stringify(v));
const script=path=>readFileSync(new URL(path,import.meta.url),'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
const core=runInNewContext(script('./gas/EntertainmentClient.html')+'\nEntertainmentCore;');
test('existing game and track catalog remains opt-in, with fixed destinations',()=>{
  const empty=createDemoEntertainment().snapshot();
  assert.equal(empty.games.length,13);
  assert.equal(empty.tracks.length,10);
  assert.deepEqual(empty.games.filter(g=>g.local).map(g=>g.id),['2048']);
  assert.ok(empty.games.every(g=>g.launch===null));
  assert.ok(empty.tracks.every(t=>t.src===null));
  const data=createDemoEntertainment({gameOrigin:'https://games.example',mediaOrigin:'https://music.example'}).snapshot();
  assert.equal(data.games.find(g=>g.id==='othello').launch,'https://games.example/virtual/arcade/games/board-games/index.html?game=othello');
  assert.equal(data.tracks[0].src,'https://music.example/audio/bgm/track-1.mp3');
  assert.equal(data.tracks[9].src,'https://music.example/audio/bgm/track-10.mp3');
  for(const value of ['http://example.com','https://example.com/path','https://user:pass@example.com','https://example.com/','javascript:alert(1)'])assert.throws(()=>createDemoEntertainment({mediaOrigin:value}));
  const original=JSON.parse(readFileSync(new URL('../audio/bgm/playlist.json',import.meta.url),'utf8'));
  assert.deepEqual(data.tracks.map(t=>t.title),original.map(t=>t.title));
});
test('2048 board functions match the existing source exactly',()=>{
  const original=readFileSync(new URL('../virtual/arcade/games/2048/index.html',import.meta.url),'utf8');
  const reused=script('./gas/EntertainmentClient.html');
  for(const [start,end] of [['function emptyGrid','function start('],['function calculateMove','function move('],['function hasLegalMove','function canMove(']]){
    const i=original.indexOf(start),j=original.indexOf(end,i+1);
    assert.ok(i>=0&&j>i);
    assert.ok(reused.includes(original.slice(i,j).trim()));
  }
});
test('2048 merges, scoring, no-op, new tile, and game-over',()=>{
  const board=[[2,2,2,2],[4,0,4,4],[0,0,0,0],[0,0,0,0]];
  const left=core.calculateMove(board,'left');
  assert.deepEqual(plain(left.next),[[4,4,0,0],[8,4,0,0],[0,0,0,0],[0,0,0,0]]);
  assert.equal(left.gained,16);
  assert.deepEqual(plain(core.calculateMove(board,'right').next[0]),[0,0,4,4]);
  assert.deepEqual(plain(core.calculateMove([[2,0,0,0],[2,0,0,0],[4,0,0,0],[4,0,0,0]],'up').next),[[4,0,0,0],[8,0,0,0],[0,0,0,0],[0,0,0,0]]);
  assert.deepEqual(plain(core.calculateMove([[2,0,0,0],[2,0,0,0],[4,0,0,0],[4,0,0,0]],'down').next),[[0,0,0,0],[0,0,0,0],[4,0,0,0],[8,0,0,0]]);
  const first=core.newGame(()=>0);
  assert.equal(first.board.flat().filter(Boolean).length,2);
  assert.equal(first.score,0);
  const state={board:[[2,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0]],score:0,over:false};
  assert.deepEqual(plain(core.move(state,'left',()=>0)),state);
  assert.equal(core.move(state,'right',()=>0).board.flat().filter(Boolean).length,2);
  assert.equal(core.move({board,score:0,over:false},'left',()=>0).score,16);
  assert.deepEqual(board[0],[2,2,2,2]);
  const dead={board:[[2,4,2,4],[4,2,4,2],[2,4,2,4],[4,2,4,2]],score:12,over:false};
  assert.equal(core.hasLegalMove(dead.board),false);
  assert.equal(core.move(dead,'left',()=>0).over,true);
  assert.equal(core.move(state,'invalid',()=>0),state);
});
test('Finder entertainment client and inline page parse',()=>{
  new Function(script('./gas/FinderClient.html'));
  new Function(script('./gas/Finder.html'));
  const html=readFileSync(new URL('./gas/Finder.html',import.meta.url),'utf8');
  for(const id of ['gamesNav','musicNav','gameBoard','gameControls','musicAudio','musicCatalog','entertainmentView'])assert.equal(html.split('id="'+id+'"').length,2);
  assert.ok(html.includes("createHtmlOutputFromFile('EntertainmentClient')"));
  assert.ok(!/<audio[^>]*\bautoplay\b/i.test(html));
});

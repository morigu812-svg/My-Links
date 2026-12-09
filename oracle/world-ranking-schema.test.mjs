import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {rankingGames,racePoints,cityPoints,formatRankingScore} from '../virtual/arcade/world-ranking.mjs';
import {WORLD_GAMES,validWorldScore,initializeWorldRankingSchema,insertWorldRankingFixture,readWorldRankingSchema,fixtureWorldRanking} from './legacy/world-ranking-schema.mjs';

const patch=readFileSync(new URL('../sql/arcade-rankings-world-games.sql',import.meta.url),'utf8');
const original=readFileSync(new URL('../sql/arcade-rankings.sql',import.meta.url),'utf8');
const id=n=>'00000000-0000-4000-8000-'+n.toString(16).padStart(12,'0');
const date='2026-12-09T01:00:00.000Z',earlier='2026-12-09T00:00:00.000Z';
const score=(n,game,value,updatedAt=date)=>({playerId:id(n),game,mode:'normal',score:value,updatedAt});
const definitions=Object.fromEntries(rankingGames.map(g=>[g.id,g]));
function fixture(){
  return {
    players:Array.from({length:55},(_,i)=>({id:id(i+1),nickname:i<2?'同じ名前':i===2?'架空の記録🏎️':'fixture-'+(i+1)})),
    scores:[
      ...Array.from({length:55},(_,i)=>score(i+1,'neon-race',racePoints(60+i))),
      score(1,'quarry',500),score(2,'quarry',500,earlier),score(3,'quarry',400),
      score(1,'flow-foundry',cityPoints(1,50)),score(2,'flow-foundry',cityPoints(2,0)),score(3,'flow-foundry',cityPoints(1,50)),
    ],
  };
}
function withDb(run){const db=new DatabaseSync(':memory:');try{initializeWorldRankingSchema(db);return run(db);}finally{db.close();}}
test('world IDs, normal modes and ranking order match source contracts',()=>{
  assert.deepEqual(WORLD_GAMES,['neon-race','quarry','flow-foundry']);
  for(const game of WORLD_GAMES){
    assert.deepEqual(definitions[game].modes.map(m=>m.id),['normal']);
    assert.ok(patch.includes("'"+game+"'"));
  }
  assert.match(patch,/then m='normal' else false end/);
  assert.match(original,/dense_rank\(\) over\(order by s\.score desc\)/i);
  assert.match(original,/order by s\.score desc,s\.updated_at,p\.id limit 50/i);
  assert.match(original,/primary key\(player_id,game,mode\)/i);
  assert.match(original,/greatest\(s\.score,excluded\.score\)/i);
  // Source inspection only: this test does not execute or deploy the Postgres SQL.
});
test('existing game score transforms preserve fastest time and highest progress',()=>{
  assert.equal(racePoints(1),999999000);
  assert.equal(racePoints(1000000),null);
  assert.equal(racePoints(0.999),null);
  assert.ok(racePoints(45.123)>racePoints(45.124));
  assert.equal(formatRankingScore(definitions['neon-race'],racePoints(60.25)),'01:00.250');
  assert.equal(cityPoints(0,0),1);
  assert.ok(cityPoints(2,0)>cityPoints(1,50));
  assert.equal(cityPoints(1,51),0);
  assert.equal(formatRankingScore(definitions['flow-foundry'],cityPoints(2,0)),'街区3 / CITY 01');
  for(const game of WORLD_GAMES)assert.equal(validWorldScore(game,1),true);
  assert.equal(validWorldScore('neon-race',999999000),true);
  assert.equal(validWorldScore('neon-race',999999001),false);
  assert.equal(validWorldScore('quarry',1000000000),true);
  assert.equal(validWorldScore('quarry',1000000001),false);
  assert.equal(validWorldScore('flow-foundry',51),true);
  assert.equal(validWorldScore('flow-foundry',52),false);
  assert.equal(validWorldScore('flow-foundry',100),false);
  assert.equal(validWorldScore('flow-foundry',101),true);
  assert.equal(validWorldScore('other',1),false);
});
test('on-disk round trip and all three ranking projections retain source semantics',()=>{
  const expected=fixture(),dir=mkdtempSync(join(tmpdir(),'world-ranking-fixture-'));let db;
  try{
    const path=join(dir,'world.sqlite');
    db=new DatabaseSync(path);initializeWorldRankingSchema(db);
    assert.deepEqual(insertWorldRankingFixture(db,expected),{players:55,scores:61,games:3});
    db.close();db=new DatabaseSync(path);
    assert.deepEqual(readWorldRankingSchema(db),expected);
    const race=fixtureWorldRanking(db,'neon-race');
    assert.equal(race.length,50);assert.equal(race[0].score,racePoints(60));assert.equal(race[49].score,racePoints(109));
    const quarry=fixtureWorldRanking(db,'quarry');
    assert.deepEqual(quarry.map(r=>r.rank),[1,1,2]);
    assert.deepEqual(quarry.map(r=>r.updated_at),[earlier,date,date]);
    const city=fixtureWorldRanking(db,'flow-foundry');
    assert.deepEqual(city.map(r=>[r.rank,r.score]),[[1,201],[2,151],[2,151]]);
    assert.deepEqual(city.map(r=>r.nickname),['同じ名前','同じ名前','架空の記録🏎️']);
    assert.ok([...race,...quarry,...city].every(r=>Object.keys(r).join(',')==='rank,nickname,score,updated_at'));
    assert.throws(()=>fixtureWorldRanking(db,'quarry','other'),/Unknown/);
    assert.throws(()=>insertWorldRankingFixture(db,expected),/empty/);
    assert.deepEqual(readWorldRankingSchema(db),expected);
  }finally{db?.close();rmSync(dir,{recursive:true,force:true});}
});
test('invalid, orphaned and duplicate records cannot leave partial inserts',()=>withDb(db=>{
  const p={id:id(1),nickname:'fictional'},s=score(1,'quarry',10);
  for(const bad of [
    {...s,playerId:id(2)},{...s,game:'other'},{...s,mode:'hard'},
    {...s,score:0},{...s,score:1.1},{...s,score:-1},{...s,score:1000000001},
    {...s,game:'neon-race',score:999999001},{...s,game:'flow-foundry',score:52},
    {...s,updatedAt:'invalid'},{...s,updatedAt:'2026-02-30T00:00:00.000Z'},
    {...s,secret:'not-stored'},undefined,
  ]){
    assert.throws(()=>insertWorldRankingFixture(db,{players:[p],scores:[s,bad]}),/Invalid/);
    assert.deepEqual(readWorldRankingSchema(db),{players:[],scores:[]});
  }
  for(const bad of [{...p,id:'bad'},{...p,nickname:'https://example.invalid'},{...p,nickname:'x'.repeat(21)},{...p,secretHash:'not-stored'}]){
    assert.throws(()=>insertWorldRankingFixture(db,{players:[bad],scores:[s]}),/Invalid/);
    assert.deepEqual(readWorldRankingSchema(db),{players:[],scores:[]});
  }
  assert.throws(()=>insertWorldRankingFixture(db,{players:[p,p],scores:[]}),/duplicate/);
  assert.throws(()=>insertWorldRankingFixture(db,{players:[p],scores:[s,s]}),/Duplicate/);
  assert.throws(()=>insertWorldRankingFixture(db,{players:Array(1001).fill(p),scores:[]}),/Unsupported/);
  assert.equal(insertWorldRankingFixture(db,{players:[p],scores:[s,score(1,'neon-race',100)]}).scores,2);
}));
test('database constraints and schema checks reject corruption and foreign databases',()=>{
  withDb(db=>{
    const p={id:id(1),nickname:'fictional'};
    insertWorldRankingFixture(db,{players:[p],scores:[score(1,'flow-foundry',101)]});
    assert.throws(()=>db.exec('UPDATE fixture_world_scores SET score=52'));
    assert.throws(()=>db.exec("UPDATE fixture_world_scores SET mode='other'"));
    assert.throws(()=>db.exec('DELETE FROM fixture_world_players'));
    db.exec("UPDATE fixture_world_scores SET updated_at='invalid'");
    assert.throws(()=>readWorldRankingSchema(db),/Invalid/);
    db.exec('DROP INDEX fixture_world_rank_order');
    assert.throws(()=>readWorldRankingSchema(db),/schema/);
  });
  const db=new DatabaseSync(':memory:');
  try{
    db.exec("CREATE TABLE unrelated(value TEXT); INSERT INTO unrelated VALUES ('keep');");
    assert.throws(()=>initializeWorldRankingSchema(db),/empty database/);
    assert.throws(()=>readWorldRankingSchema(db),/version/);
    assert.equal(db.prepare('SELECT value FROM unrelated').get().value,'keep');
  }finally{db.close();}
});

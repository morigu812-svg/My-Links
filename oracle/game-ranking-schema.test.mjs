import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {divisions} from '../virtual/arcade/gas-ranking.mjs';
import {GAS_RANKING_BOARDS,GAS_RANKING_HEADERS,initializeGasRankingSchema,insertGasRankingFixture,readGasRankingSchema,fixtureGasRanking} from './legacy/game-ranking-schema.mjs';

const source=readFileSync(new URL('../docs/mini-games-ranking/Code.gs',import.meta.url),'utf8');
const legacy=runInNewContext(source+'\n({boards:RANKING_BOARDS,headers:RANKING_HEADER,limit:RANKING_LIMIT,parse:rankingRead_,list:rankingList_,id:rankingId_});');
const plain=v=>JSON.parse(JSON.stringify(v));
const date='2026-12-09T01:02:03.000Z';
const cpu=new Set(['shogi','othello','chess']);
const id=n=>n.toString(16).padStart(32,'0');
const row=(n,name,score,createdAt=date)=>['id:'+id(n),JSON.stringify(name),'s:'+score,createdAt];
function fixtures(){
  const result=new Map();
  for(const board of GAS_RANKING_BOARDS){
    result.set(board,[
      row(1,'架空プレイヤー🕹️',cpu.has(board)?12:100),
      row(2,'テスト記録',cpu.has(board)?20:200,'2026-12-09T00:00:00.000Z'),
      row(3,'別の記録',cpu.has(board)?20:200),
      row(4,'テスト記録',cpu.has(board)?3:0),
    ]);
  }
  // Stored historical name, not a new automated score or bot authorization.
  result.get('2048').push(row(5,'bot',1024),row(6,'=fixture',512));
  for(let i=7;i<=75;i++)result.get('2048').push(row(i,'fixture-'+i,128));
  return result;
}
function records(groups){
  return [...groups].flatMap(([board,rows])=>rows.map(r=>{
    const parsed=plain(legacy.parse(r));
    assert.ok(parsed);
    return {board,id:legacy.id(r[0].slice(3)),...parsed};
  }));
}
function originalList(rows){
  return plain(legacy.list({
    getLastRow:()=>rows.length+1,
    getRange:(r,c,n,w)=>{assert.deepEqual([r,c,n,w],[2,1,rows.length,4]);return {getValues:()=>rows};},
  }));
}
function dbTest(run){
  const db=new DatabaseSync(':memory:');
  try{initializeGasRankingSchema(db);return run(db);}finally{db.close();}
}
test('all 17 common GAS divisions match legacy backend and client catalog',()=>{
  assert.equal(GAS_RANKING_BOARDS.length,17);
  assert.deepEqual([...GAS_RANKING_BOARDS].sort(),Object.keys(legacy.boards).sort());
  assert.deepEqual([...GAS_RANKING_BOARDS].sort(),divisions.map(d=>d.key).sort());
  assert.equal(new Set(divisions.map(d=>d.game)).size,11);
  assert.deepEqual([...GAS_RANKING_HEADERS],plain(legacy.headers));
  assert.equal(legacy.limit,50);
});
test('on-disk ranking fixture preserves records and reproduces the original top 50 for every division',()=>{
  const groups=fixtures(),expected=records(groups);
  const dir=mkdtempSync(join(tmpdir(),'ranking-rehearsal-'));let db;
  try{
    const file=join(dir,'ranking.sqlite');
    db=new DatabaseSync(file);initializeGasRankingSchema(db);
    assert.deepEqual(insertGasRankingFixture(db,expected),{records:expected.length,divisions:17});
    db.close();db=new DatabaseSync(file);
    assert.deepEqual(readGasRankingSchema(db),expected);
    for(const [board,rows] of groups)assert.deepEqual(fixtureGasRanking(db,board),originalList(rows));
    assert.equal(fixtureGasRanking(db,'2048').length,50);
    assert.equal(fixtureGasRanking(db,'shogi')[0].score,20);
    assert.ok(fixtureGasRanking(db,'2048').every(r=>!Object.hasOwn(r,'id')));
    assert.throws(()=>fixtureGasRanking(db,'other-game'),/Unknown/);
    assert.throws(()=>insertGasRankingFixture(db,expected),/empty/);
    assert.deepEqual(readGasRankingSchema(db),expected);
  }finally{db?.close();rmSync(dir,{recursive:true,force:true});}
});
test('ranking validation rejects bad scores, duplicate IDs within a board, and unexpected fields atomically',()=>dbTest(db=>{
  const sample=records(fixtures())[0],next={...sample,id:id(999)};
  const invalid=[
    {...next,id:sample.id},{...next,board:'other'},{...next,id:'not-an-id'},
    {...next,name:'x'.repeat(25)},{...next,name:'a\nb'},{...next,name:'\ud800'},
    {...next,score:-1},{...next,score:1.5},{...next,score:Number.MAX_SAFE_INTEGER+1},
    {...next,board:'shogi',score:0},{...next,board:'chess',score:21},
    {...next,createdAt:'not-a-date'},{...next,createdAt:'2026-02-30T00:00:00.000Z'},
    {...next,key:'not-stored'},{...next,playerId:'not-part-of-this-source'},
  ];
  for(const record of invalid){
    assert.throws(()=>insertGasRankingFixture(db,[sample,record]),/Invalid|Duplicate/);
    assert.deepEqual(readGasRankingSchema(db),[]);
  }
  assert.throws(()=>insertGasRankingFixture(db,[sample,,next]),/Invalid/);
  assert.throws(()=>insertGasRankingFixture(db,Array(10001).fill(sample)),/count/);
  // Submission IDs are scoped to a division; name is not an identity key.
  const valid=[sample,{...sample,board:'pacman'},{...next,score:Number.MAX_SAFE_INTEGER}];
  assert.equal(insertGasRankingFixture(db,valid).records,3);
  assert.deepEqual(readGasRankingSchema(db),valid);
}));
test('SQLite constraints and schema checks reject corruption without replacing a foreign database',()=>{
  dbTest(db=>{
    const r=records(fixtures())[0];
    insertGasRankingFixture(db,[r]);
    assert.throws(()=>db.exec('UPDATE legacy_gas_ranking SET score=-1'));
    assert.throws(()=>db.exec("UPDATE legacy_gas_ranking SET board='unknown'"));
    db.exec("UPDATE legacy_gas_ranking SET created_at='invalid'");
    assert.throws(()=>readGasRankingSchema(db),/Invalid/);
    db.exec('DROP INDEX legacy_gas_rank_order');
    assert.throws(()=>readGasRankingSchema(db),/schema/);
  });
  const db=new DatabaseSync(':memory:');
  try{
    db.exec("CREATE TABLE unrelated(value TEXT); INSERT INTO unrelated VALUES('keep');");
    assert.throws(()=>initializeGasRankingSchema(db),/empty database/);
    assert.throws(()=>readGasRankingSchema(db),/version/);
    assert.equal(db.prepare('SELECT value FROM unrelated').get().value,'keep');
  }finally{db.close();}
});

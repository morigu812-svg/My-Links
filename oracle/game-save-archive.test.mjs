import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {SAVE_KEYS,validateSaveBundle,initializeGameSaveArchive,insertGameSaveFixture,readGameSaveArchive,exportGameSaveFixture} from './legacy/game-save-archive.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const migration=read('virtual/arcade/migration.js');
const progress=read('virtual/arcade/original-progress.js');
const score=read('virtual/arcade/original-score.js');
const game2048=read('virtual/arcade/games/2048/index.html');
const date='2026-12-09T01:00:00.000Z';
const board={grid:[[2,4,8,16],[32,64,128,256],[512,1024,0,0],[0,0,0,0]],score:1234,best:2000,won:false,over:false,hasShownWin:false};
const boardText=JSON.stringify(board);
const originalKeys=JSON.parse(migration.match(/const keys=(\[[^\n]+\]);/)[1].replaceAll("'",'"'));
function fixture(){
  return {format:'link-base-mini-games',version:1,createdAt:date,
    storage:{
      ...Object.fromEntries(SAVE_KEYS.map(key=>[key,'fixture-only'])),
      '2048_game_save_v3':boardText,'2048_game_best_v3':'2000','2048_theme_v3':'dark',
      floppyBest:'20',gnomeBest:'50',suikaBest:'123',
      'lb-original-progress:suika':'SUIKA6-fictional-original',
      'lb-native-suika':'SUIKA7-fictional-incompatible',
      'lb-original-progress:pacman':'fictional-old-pacman',
      'lb-native-pacman':'fictional-native-pacman',
      floppy2048_history:'[{"note":"架空の履歴 🌱"}]',
    },
    codes:{suika:'SUIKA7-fictional-queued',pacman:'fictional-pacman-transfer'},
  };
}
const storageFor=entries=>{
  const values=new Map(Object.entries(entries));
  return {values,storage:{getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)}};
};
function browserMigration(initial,mode='import'){
  const {values,storage}=storageFor(initial);
  let downloaded=null,confirmed=0;
  const els=Object.fromEntries(['status','export','file','apply'].map(id=>[id,{textContent:'',disabled:false}]));
  const document={body:{dataset:{transfer:mode}},getElementById:id=>els[id]??null,createElement:tag=>{assert.equal(tag,'a');return {click(){}};}};
  runInNewContext(migration,{document,localStorage:storage,confirm:()=>{confirmed++;return true;},
    URL:{createObjectURL:blob=>{downloaded=blob;return 'blob:fixture';},revokeObjectURL(){}},Blob,setTimeout:()=>{}});
  return {values,els,get confirmed(){return confirmed;},
    async export(){els.export.onclick();assert.ok(downloaded);return JSON.parse(await downloaded.text());},
    async import(json){els.file.files=[{size:Buffer.byteLength(json),text:async()=>json}];await els.file.onchange();},
    apply(){els.apply.onclick();}};
}
function dbTest(run){const db=new DatabaseSync(':memory:');try{initializeGameSaveArchive(db);return run(db);}finally{db.close();}}
test('archive uses exactly the original transfer allowlist and accepts an original exported bundle',async()=>{
  assert.deepEqual(SAVE_KEYS,originalKeys);
  assert.equal(SAVE_KEYS.length,20);
  const f=fixture();
  const source=browserMigration({...f.storage,
    'lb-import-code:suika':f.codes.suika,'lb-import-code:pacman':f.codes.pacman,
    token:'fictional-credential','linkBaseVirtualSaveV1:player':'fictional-identity',
    'linkBaseVirtualSaveV1:wallet':'fictional-wallet'},'export');
  const exported=await source.export();
  const normalized=validateSaveBundle(exported);
  assert.deepEqual(normalized.storage,f.storage);
  assert.deepEqual(normalized.codes,f.codes);
  assert.equal(Object.hasOwn(exported.storage,'token'),false);
  assert.ok(!JSON.stringify(exported).includes('fictional-identity'));
  assert.ok(!JSON.stringify(exported).includes('fictional-wallet'));
});
test('archive survives close/reopen and restores the original v1 transfer bundle without overwriting it',()=>{
  const f=fixture(),dir=mkdtempSync(join(tmpdir(),'game-save-archive-'));let db;
  try{
    const path=join(dir,'game-save.sqlite');
    db=new DatabaseSync(path);initializeGameSaveArchive(db);
    assert.equal(readGameSaveArchive(db),null);
    assert.throws(()=>exportGameSaveFixture(db),/empty/);
    const result=insertGameSaveFixture(db,f);
    assert.equal(result.storageFields,20);assert.equal(result.transferCodes,2);assert.match(result.sha256,/^[a-f0-9]{64}$/);
    db.close();db=new DatabaseSync(path);
    assert.deepEqual(readGameSaveArchive(db),f);
    assert.deepEqual(JSON.parse(exportGameSaveFixture(db)),f);
    assert.throws(()=>insertGameSaveFixture(db,{...f,createdAt:'2026-12-09T02:00:00.000Z'}),/already exists/);
    assert.deepEqual(readGameSaveArchive(db),f);
  }finally{db?.close();rmSync(dir,{recursive:true,force:true});}
});
test('existing transfer UI can read an archived bundle and keep higher records and unrelated storage',async()=>{
  const f=fixture(),db=new DatabaseSync(':memory:');
  try{
    initializeGameSaveArchive(db);insertGameSaveFixture(db,f);
    const target=browserMigration({floppyBest:'99','2048_game_best_v3':'3000',
      token:'fictional-credential','linkBaseVirtualSaveV1:player':'fictional-identity',
      'lb-native-suika':'previous-native-data'});
    await target.import(exportGameSaveFixture(db));
    assert.equal(target.els.apply.disabled,false);assert.equal(target.confirmed,0);
    assert.equal(target.values.has('2048_game_save_v3'),false);
    target.apply();
    assert.equal(target.confirmed,1);
    assert.equal(target.values.get('2048_game_save_v3'),boardText);
    assert.equal(target.values.get('2048_game_best_v3'),'3000');
    assert.equal(target.values.get('floppyBest'),'99');
    assert.equal(target.values.get('lb-import-code:suika'),f.codes.suika);
    assert.equal(target.values.get('lb-native-suika'),f.storage['lb-native-suika']);
    assert.equal(target.values.get('token'),'fictional-credential');
    assert.equal(target.values.get('linkBaseVirtualSaveV1:player'),'fictional-identity');
    assert.match(target.els.status.textContent,/ランキング対象外/);
    assert.deepEqual(readGameSaveArchive(db),f);
    // Use the original 2048 game's actual validator, not a replacement parser.
    const start=game2048.indexOf('function valid(data)'),end=game2048.indexOf('function save(){',start);
    assert.ok(start>=0&&end>start);
    const valid=runInNewContext(game2048.slice(start,end)+'\nvalid;');
    assert.equal(valid(JSON.parse(target.values.get('2048_game_save_v3'))),true);
    assert.equal(valid({...board,grid:[[3,0,0,0],...board.grid.slice(1)]}),false);
  }finally{db.close();}
});
test('restored progress is invalidated for ranking and incompatible queued and native formats survive',()=>{
  const f=fixture();
  const {values,storage}=storageFor({...f.storage,'lb-import-code:suika':f.codes.suika});
  let serial=0;const events=[],restores=[];
  const ctx={location:{pathname:'/virtual/arcade/games/suika/index.html',search:''},URLSearchParams,
    crypto:{randomUUID:()=>String(++serial)},localStorage:storage,setInterval:()=>{},addEventListener:()=>{},
    document:{addEventListener(){},hidden:false}};
  runInNewContext(score,ctx);runInNewContext(progress,ctx);
  ctx.ArcadeScore.connect(e=>events.push(e));
  ctx.ArcadeScore.start('normal','suika');
  ctx.ArcadeProgress.register('suika',{restore(code){restores.push(code);return code===f.storage['lb-original-progress:suika'];},snapshot:()=>null,status(){}});
  ctx.ArcadeScore.finish(500);
  assert.deepEqual(restores,[f.codes.suika,f.storage['lb-original-progress:suika']]);
  assert.deepEqual(events.map(e=>e.type),['start','invalid']);
  assert.equal(values.get('lb-import-code:suika'),f.codes.suika);
  assert.equal(values.get('lb-native-suika'),f.storage['lb-native-suika']);
  assert.equal(values.get('lb-original-progress:suika'),f.storage['lb-original-progress:suika']);
  ctx.ArcadeScore.start('normal','suika');ctx.ArcadeScore.finish(10);
  assert.deepEqual(events.map(e=>e.type),['start','invalid','start','finish']);
});
test('invalid formats, unknown fields, credentials and oversized bundles fail before writing',()=>dbTest(db=>{
  const f=fixture();
  for(const bad of [
    {...f,version:2},{...f,createdAt:'invalid'},{...f,identity:'not-stored'},
    {...f,storage:{token:'not-stored'}},{...f,storage:{'linkBaseVirtualSaveV1:player':'not-stored'}},
    {...f,storage:{floppyBest:100}},{...f,storage:{floppyBest:'\ud800'}},
    {...f,storage:{floppyBest:'x'.repeat(500001)}},{...f,codes:{other:'invalid'}},
    {...f,codes:{suika:'invalid'}},{...f,codes:[]},{...f,storage:[]},
    {...f,storage:Object.fromEntries(SAVE_KEYS.slice(0,5).map(k=>[k,'x'.repeat(500000)]))},
  ]){
    assert.throws(()=>insertGameSaveFixture(db,bad));
    assert.equal(readGameSaveArchive(db),null);
  }
  assert.equal(insertGameSaveFixture(db,f).storageFields,20);
}));
test('archive checksum and schema checks reject corruption and unrelated databases',()=>{
  dbTest(db=>{
    insertGameSaveFixture(db,fixture());
    db.exec("UPDATE game_save_archive SET bundle='{}'");
    assert.throws(()=>readGameSaveArchive(db),/checksum/);
    db.exec('ALTER TABLE game_save_archive ADD COLUMN unexpected TEXT');
    assert.throws(()=>readGameSaveArchive(db),/schema/);
  });
  const db=new DatabaseSync(':memory:');
  try{
    db.exec("CREATE TABLE unrelated(value TEXT); INSERT INTO unrelated VALUES('keep');");
    assert.throws(()=>initializeGameSaveArchive(db),/empty database/);
    assert.throws(()=>readGameSaveArchive(db),/version/);
    assert.equal(db.prepare('SELECT value FROM unrelated').get().value,'keep');
  }finally{db.close();}
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import * as THREE from '../virtual/vendor/three.module.min.js';
import {createState as quarryState} from '../virtual/factory/quarry-state.js';
import {createState as factoryState,snapshot as factorySnapshot} from '../virtual/factory/state.js';
import {WORLD_SAVE_KEYS,validateWorldSave,validateWorldSaveBundle,initializeWorldSaveArchive,insertWorldSaveFixture,readWorldSaveArchive,exportWorldSaveFixture} from './legacy/world-save-archive.mjs';

const source=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const saveSource=source('virtual/save.js');
const raceSource=source('virtual/race/game.js');
const quarrySource=source('virtual/factory/quarry-game.js');
const factorySource=source('virtual/factory/game.js');
const scoreSource=source('virtual/arcade/original-score.js');
const date='2026-12-09T01:00:00.000Z',now=Date.parse(date);
const id='00000000-0000-4000-8000-000000000001';
const [quarryKey,factoryKey,raceKey]=WORLD_SAVE_KEYS;
const plain=v=>JSON.parse(JSON.stringify(v));
function extract(s,start,end){
  const a=s.indexOf(start),b=s.indexOf(end,a+1);
  assert.ok(a>=0&&b>a,'Original source anchor missing');
  return s.slice(a,b);
}
function local(entries={}){
  const values=new Map(Object.entries(entries));
  const localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)};
  const api=runInNewContext(saveSource.replace(/^export /gm,'')+'\n({readSave,writeSave});',{localStorage,Date});
  return {values,localStorage,api};
}
function payloads(){
  const quarry={...quarryState(null,id),sold:96,cash:375.5,raw:2,goods:4,oreBuffer:50,output:14,
    refiners:2,miners:1,loaders:1,truck:3,trip:2.5,manifest:16,paid:true,
    autoMine:.25,seconds:123.5,position:{x:4.25,z:-3.5}};
  const factory=factorySnapshot({...factoryState(null,id),districts:4,bank:1500,stash:20.25,total:123456,
    mines:5,forges:3,drones:2,taps:42,claimed:5},now);
  const race={tutorialVersion:1,trackVersion:2,recentTimes:[80.25,78],records:{bestTime:78,bestLap:78,races:2,wins:1},
    run:{rewardId:id,mode:'race',progress:180,speed:90,lane:-4.5,energy:70,time:20.5,bestLap:null,lapStarted:0,lastLap:0,
      phase:'racing',countdown:0,rivals:Array.from({length:5},(_,i)=>({progress:200+i*10,lane:i-2,speed:85})),eventSeen:[1,3]},
    sound:false};
  return {quarry,factory,race};
}
function fixture(){
  const {api,values}=local(),p=payloads();
  for(const [name,value] of Object.entries(p))assert.equal(api.writeSave(name,value),true);
  return {format:'link-base-world-saves',version:1,createdAt:date,storage:Object.fromEntries(WORLD_SAVE_KEYS.map(k=>[k,values.get(k)]))};
}
function withDb(run){const db=new DatabaseSync(':memory:');try{initializeWorldSaveArchive(db);return run(db);}finally{db.close();}}
function raceValidator(){
  const track=extract(raceSource,'const points=[','const samples=');
  return runInNewContext(track+'\nconst laps=1;\n'+extract(raceSource,'function validRun(run){','if(savedRace?.trackVersion===2&&validRun')+'\n({validRun,length,WIDTH});',{THREE});
}
test('archive keys, envelopes and payload fixtures correspond to original game writers',()=>{
  assert.match(saveSource,/const PREFIX='linkBaseVirtualSaveV1:'/);
  assert.match(quarrySource,/writeSave\('quarry',\{\.\.\.s,mineProgress:0,refineProgress:0,loadProgress:0,position:\{x:pos\.x,z:pos\.z\}\}\)/);
  assert.match(factorySource,/writeSave\('factory',snapshot\(s,Date\.now\(\)\)\)/);
  assert.match(raceSource,/writeSave\('race',\{tutorialVersion:tutorialDone\?1:0,trackVersion:2,recentTimes,records:/);
  const f=fixture(),p=payloads();
  assert.deepEqual(WORLD_SAVE_KEYS,['quarry','factory','race'].map(name=>'linkBaseVirtualSaveV1:'+name));
  for(const [name,key] of Object.entries({quarry:quarryKey,factory:factoryKey,race:raceKey})){
    assert.deepEqual(validateWorldSave(key,f.storage[key]).payload,p[name]);
  }
  assert.deepEqual(validateWorldSaveBundle(f),f);
});
test('world archive preserves exact raw saves after restart and allows original loaders to read them',()=>{
  const f=fixture(),dir=mkdtempSync(join(tmpdir(),'world-save-rehearsal-'));let db;
  try{
    const path=join(dir,'world.sqlite');
    db=new DatabaseSync(path);initializeWorldSaveArchive(db);
    assert.equal(readWorldSaveArchive(db),null);
    assert.throws(()=>exportWorldSaveFixture(db),/empty/);
    const result=insertWorldSaveFixture(db,f);
    assert.equal(result.saves,3);assert.match(result.sha256,/^[a-f0-9]{64}$/);
    db.close();db=new DatabaseSync(path);
    const restored=JSON.parse(exportWorldSaveFixture(db));
    assert.deepEqual(restored,f);assert.deepEqual(readWorldSaveArchive(db),f);
    const target=local({...restored.storage,'linkBaseVirtualSaveV1:wallet':'untouched','linkBaseVirtualSaveV1:player':'untouched'});
    const quarry=plain(target.api.readSave('quarry'));
    const factory=plain(target.api.readSave('factory'));
    const race=plain(target.api.readSave('race'));
    const q=quarryState(quarry,'fallback-id');
    const {position,...qSaved}=quarry;
    assert.deepEqual(q,qSaved);
    assert.deepEqual(position,{x:4.25,z:-3.5});
    assert.equal(q.trip,2.5);assert.equal(q.paid,true);assert.equal(q.manifest,16);
    assert.deepEqual(factoryState(factory,'fallback-id'),factory);
    assert.equal(factory.districts,4);
    const validator=raceValidator();
    assert.ok(validator.length>180);
    assert.equal(validator.validRun(race.run),true);
    assert.equal(validator.validRun({...race.run,progress:validator.length,lastLap:1}),false);
    assert.equal(validator.validRun({...race.run,lastLap:2}),false);
    assert.equal(target.values.get('linkBaseVirtualSaveV1:wallet'),'untouched');
    assert.equal(target.values.get('linkBaseVirtualSaveV1:player'),'untouched');
    assert.throws(()=>insertWorldSaveFixture(db,f),/already exists/);
    assert.deepEqual(readWorldSaveArchive(db),f);
  }finally{db?.close();rmSync(dir,{recursive:true,force:true});}
});
test('original race resume path invalidates the ordinary ranking run and preserves the saved reward ID',()=>{
  const race=payloads().race;
  const events=[];let serial=0;
  const nodes=new Map();
  const $=key=>{if(!nodes.has(key))nodes.set(key,{append(){},textContent:'',hidden:false});return nodes.get(key);};
  const ctx={THREE,$,URLSearchParams,location:{pathname:'/virtual/race/',search:''},
    document:{currentScript:{dataset:{game:'neon-race'}},addEventListener(){},createElement(){return {style:{},onclick:null};}},
    localStorage:{setItem(){}},crypto:{randomUUID:()=>String(++serial)},
    readSave:name=>{assert.equal(name,'race');return race;},savedRace:race,
    validRun:raceValidator().validRun,audioChosen:true,tutorialDone:true,resumeRequested:false,
    positive:v=>Number.isFinite(v)&&v>0?v:null};
  runInNewContext(scoreSource,ctx);
  ctx.ArcadeScore.connect(e=>events.push(e));
  const resume=extract(raceSource,'if(savedRace?.trackVersion===2&&validRun','addEventListener(\'pagehide\',persistRace);');
  const restored=runInNewContext(
    "let resumeSavedRace,rewardId,progress,speed,lane,energy,time,lapStarted,lastLap,bestLap,state,count,ready,eventSeen;const rivals=Array.from({length:5},()=>({}));let saved=0;"+
    "function begin(mode){if(mode==='race')ArcadeScore.start('normal');}function persistRace(){saved++;}function message(){}\n"+
    resume+"\nresumeSavedRace();ArcadeScore.finish(999);({rewardId,progress,speed,lane,time,energy,state,saved,rivals});",ctx);
  assert.deepEqual(events.map(e=>e.type),['start','invalid']);
  assert.equal(restored.rewardId,id);
  assert.equal(restored.progress,race.run.progress);assert.equal(restored.time,race.run.time);
  assert.equal(restored.state,'racing');assert.equal(restored.saved,1);
  assert.deepEqual(plain(restored.rivals),race.run.rivals);
});
test('invalid or unsupported envelopes and foreign storage are rejected without writing',()=>withDb(db=>{
  const f=fixture(),q=JSON.parse(f.storage[quarryKey]),r=JSON.parse(f.storage[raceKey]);
  const update=(key,value)=>({...f,storage:{...f.storage,[key]:JSON.stringify(value)}});
  for(const bad of [
    {...f,version:2},{...f,storage:{}},{...f,identity:'not-stored'},
    {...f,storage:{...f.storage,'linkBaseVirtualSaveV1:player':'{}'}},
    {...f,storage:{...f.storage,'linkBaseVirtualSaveV1:wallet':'{}'}},
    {...f,storage:{...f.storage,token:'fictional'}},
    {...f,storage:{...f.storage,[quarryKey]:'{invalid'}},
    {...f,storage:{...f.storage,[quarryKey]:'x'.repeat(100001)}},
    update(quarryKey,{...q,version:2}),
    update(quarryKey,{...q,payload:{...q.payload,schema:1}}),
    update(quarryKey,{...q,payload:{...q.payload,secret:'not-stored'}}),
    update(quarryKey,{...q,payload:{...q.payload,sold:-1}}),
    update(quarryKey,{...q,payload:{...q.payload,position:{x:18,z:0}}}),
    update(raceKey,{...r,payload:{...r.payload,trackVersion:1}}),
    update(raceKey,{...r,payload:{...r.payload,run:{...r.payload.run,rivals:[]}}}),
    update(raceKey,{...r,payload:{...r.payload,run:{...r.payload.run,energy:101}}}),
  ]){
    assert.throws(()=>insertWorldSaveFixture(db,bad));
    assert.equal(readWorldSaveArchive(db),null);
  }
  assert.equal(insertWorldSaveFixture(db,f).saves,3);
}));
test('partial archive and completed race with no active run remain valid',()=>withDb(db=>{
  const f=fixture(),r=JSON.parse(f.storage[raceKey]);r.payload.run=null;
  const only={...f,storage:{[raceKey]:JSON.stringify(r)}};
  assert.equal(insertWorldSaveFixture(db,only).saves,1);
  assert.deepEqual(readWorldSaveArchive(db),only);
}));
test('world archive checksum, schema and foreign database safeguards fail closed',()=>{
  withDb(db=>{
    insertWorldSaveFixture(db,fixture());
    db.exec("UPDATE world_save_archive SET bundle='{}'");
    assert.throws(()=>readWorldSaveArchive(db),/checksum/);
    db.exec('ALTER TABLE world_save_archive ADD COLUMN unexpected TEXT');
    assert.throws(()=>readWorldSaveArchive(db),/schema/);
  });
  const db=new DatabaseSync(':memory:');
  try{
    db.exec("CREATE TABLE unrelated(value TEXT); INSERT INTO unrelated VALUES('keep');");
    assert.throws(()=>initializeWorldSaveArchive(db),/empty database/);
    assert.throws(()=>readWorldSaveArchive(db),/version/);
    assert.equal(db.prepare('SELECT value FROM unrelated').get().value,'keep');
  }finally{db.close();}
});

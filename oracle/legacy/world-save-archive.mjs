// Offline world-save archive rehearsal. No browser writes, player identity,
// wallet, score registration, game execution or production data import.
import {createHash} from 'node:crypto';

export const WORLD_SAVE_KEYS=Object.freeze([
  'linkBaseVirtualSaveV1:quarry','linkBaseVirtualSaveV1:factory','linkBaseVirtualSaveV1:race',
]);
const keys=new Set(WORLD_SAVE_KEYS),appId=1279411280,format='link-base-world-saves';
const maxValue=100000,maxBundle=2000000;
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(v,fields)=>obj(v)&&Object.keys(v).length===fields.length&&fields.every(k=>Object.hasOwn(v,k));
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const nonnegative=v=>finite(v)&&v>=0;
const count=v=>Number.isSafeInteger(v)&&v>=0;
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const runId=v=>typeof v==='string'&&/^[a-z0-9-]{10,64}$/i.test(v);
const positiveOrNull=v=>v===null||(finite(v)&&v>0);
const digest=v=>createHash('sha256').update(v,'utf8').digest('hex');
const quarryNumbers=['cash','sold','raw','goods','oreBuffer','output','cargo','pick','refiners','loaders','miners','truck','trip','dispatch','manifest','mineProgress','refineProgress','loadProgress','autoMine','autoRefine','autoLoad','seconds','claimed'];
const factoryNumbers=['districts','bank','stash','total','mines','forges','drones','taps','claimed','combo','comboTime','boost','delivery','deliveryClock','autoClock','savedAt'];
const raceNumbers=['progress','speed','energy','time','lapStarted','lastLap','countdown'];
function validQuarry(p){
  return exact(p,['schema','id','paid','position',...quarryNumbers])&&p.schema===2&&runId(p.id)&&typeof p.paid==='boolean'&&
    quarryNumbers.every(k=>nonnegative(p[k]))&&
    ['sold','raw','goods','oreBuffer','output','cargo','pick','refiners','loaders','miners','truck','manifest','claimed'].every(k=>count(p[k]))&&
    exact(p.position,['x','z'])&&finite(p.position.x)&&finite(p.position.z)&&Math.abs(p.position.x)<=17&&Math.abs(p.position.z)<=11;
}
function validFactory(p){
  return exact(p,['schema','runId',...factoryNumbers])&&p.schema===1&&runId(p.runId)&&
    factoryNumbers.every(k=>nonnegative(p[k]))&&
    ['districts','mines','forges','drones','taps','claimed','savedAt'].every(k=>count(p[k]));
}
function validRaceRun(r){
  if(r===null)return true;
  return exact(r,['rewardId','mode','lane','bestLap','phase','rivals','eventSeen',...raceNumbers])&&runId(r.rewardId)&&
    ['race','practice'].includes(r.mode)&&['countdown','racing'].includes(r.phase)&&
    raceNumbers.every(k=>nonnegative(r[k]))&&count(r.lastLap)&&r.lapStarted<=r.time&&r.speed<=400&&r.energy<=100&&
    r.progress<=1e8&&r.time<=1e7&&finite(r.lane)&&Math.abs(r.lane)<=33&&positiveOrNull(r.bestLap)&&
    Array.isArray(r.rivals)&&r.rivals.length===5&&r.rivals.every(v=>exact(v,['progress','lane','speed'])&&
      nonnegative(v.progress)&&v.progress<1e8&&finite(v.lane)&&Math.abs(v.lane)<=33&&nonnegative(v.speed)&&v.speed<=400)&&
    Array.isArray(r.eventSeen)&&r.eventSeen.length<=10000&&r.eventSeen.every(Number.isSafeInteger);
}
function validRace(p){
  return exact(p,['tutorialVersion','trackVersion','recentTimes','records','run','sound'])&&p.trackVersion===2&&[0,1].includes(p.tutorialVersion)&&
    typeof p.sound==='boolean'&&Array.isArray(p.recentTimes)&&p.recentTimes.length<=8&&p.recentTimes.every(v=>finite(v)&&v>0)&&
    exact(p.records,['bestTime','bestLap','races','wins'])&&positiveOrNull(p.records.bestTime)&&positiveOrNull(p.records.bestLap)&&
    count(p.records.races)&&count(p.records.wins)&&validRaceRun(p.run);
}
export function validateWorldSave(key,raw){
  if(!keys.has(key)||typeof raw!=='string'||!raw.length||raw.length>maxValue||!raw.isWellFormed()||raw.includes('\0'))
    throw Error('Invalid world save field');
  let value;
  try{value=JSON.parse(raw);}catch{throw Error('Invalid world save JSON');}
  if(!exact(value,['version','savedAt','payload'])||value.version!==1||!date(value.savedAt)||!obj(value.payload))
    throw Error('Unsupported world save envelope');
  const validator=key===WORLD_SAVE_KEYS[0]?validQuarry:key===WORLD_SAVE_KEYS[1]?validFactory:validRace;
  if(!validator(value.payload))throw Error('Unsupported world save payload');
  // Structural checks only. Original game loaders still decide actual gameplay validity.
  return value;
}
export function validateWorldSaveBundle(bundle){
  if(!exact(bundle,['format','version','createdAt','storage'])||bundle.format!==format||bundle.version!==1||!date(bundle.createdAt)||!obj(bundle.storage))
    throw Error('Invalid world archive format');
  const entries=Object.entries(bundle.storage);
  if(!entries.length||entries.length>keys.size)throw Error('Invalid world archive size');
  for(const [key,raw] of entries)validateWorldSave(key,raw);
  const canonical={format,version:1,createdAt:bundle.createdAt,
    storage:Object.fromEntries(WORLD_SAVE_KEYS.filter(k=>Object.hasOwn(bundle.storage,k)).map(k=>[k,bundle.storage[k]]))};
  if(Buffer.byteLength(JSON.stringify(canonical),'utf8')>maxBundle)throw Error('World archive size limit');
  return canonical;
}
const ddl='CREATE TABLE world_save_archive (id INTEGER PRIMARY KEY CHECK(id=1), bundle TEXT NOT NULL, sha256 TEXT NOT NULL CHECK(length(sha256)=64)) STRICT';
function version(db){return [db.prepare('PRAGMA application_id').get().application_id,db.prepare('PRAGMA user_version').get().user_version];}
function requireSchema(db){
  const [id,v]=version(db);
  if(id!==appId||v!==1)throw Error('Unexpected world archive database version');
  const tables=db.prepare("SELECT type,name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'").all();
  if(tables.length!==1||tables[0].type!=='table'||tables[0].name!=='world_save_archive'||tables[0].sql!==ddl)
    throw Error('Unexpected world archive schema');
}
export function initializeWorldSaveArchive(db){
  db.exec('BEGIN IMMEDIATE');
  try{
    const [id,v]=version(db);
    if(id!==0||v!==0||db.prepare('SELECT count(*) AS n FROM sqlite_schema').get().n!==0)throw Error('Rehearsal requires a new empty database');
    db.exec(ddl+'; PRAGMA application_id='+appId+'; PRAGMA user_version=1; COMMIT;');
  }catch(error){try{db.exec('ROLLBACK');}catch{}throw error;}
}
function read(db){
  const rows=db.prepare('SELECT id,bundle,sha256 FROM world_save_archive LIMIT 2').all();
  if(!rows.length)return null;
  const row=rows[0];
  if(rows.length!==1||row.id!==1||typeof row.bundle!=='string'||Buffer.byteLength(row.bundle,'utf8')>maxBundle||
     !/^[0-9a-f]{64}$/.test(row.sha256)||digest(row.bundle)!==row.sha256)throw Error('World archive checksum mismatch');
  const value=validateWorldSaveBundle(JSON.parse(row.bundle));
  if(JSON.stringify(value)!==row.bundle)throw Error('World archive serialization mismatch');
  return value;
}
export function readWorldSaveArchive(db){
  requireSchema(db);
  if(Object.values(db.prepare('PRAGMA quick_check(1)').get())[0]!=='ok')throw Error('World archive integrity check failed');
  return read(db);
}
export function insertWorldSaveFixture(db,bundle){
  requireSchema(db);
  const json=JSON.stringify(validateWorldSaveBundle(bundle)),sha256=digest(json);
  db.exec('BEGIN IMMEDIATE');
  try{
    if(db.prepare('SELECT count(*) AS n FROM world_save_archive').get().n!==0)throw Error('World archive already exists');
    db.prepare('INSERT INTO world_save_archive VALUES (1,?,?)').run(json,sha256);
    const value=read(db);
    if(JSON.stringify(value)!==json)throw Error('World archive round-trip mismatch');
    db.exec('COMMIT');return {saves:Object.keys(value.storage).length,sha256};
  }catch(error){try{db.exec('ROLLBACK');}catch{}throw error;}
}
export function exportWorldSaveFixture(db){
  const bundle=readWorldSaveArchive(db);
  if(!bundle)throw Error('World archive is empty');
  return JSON.stringify(bundle);
}

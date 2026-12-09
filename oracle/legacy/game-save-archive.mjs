// Offline archive rehearsal for the existing mini-games transfer bundle.
// Treat game values as opaque strings: archive validity is not gameplay validity.
// No browser credentials, identity, live storage access, or ranking API.
import {createHash} from 'node:crypto';

export const SAVE_KEYS=Object.freeze([
  'lb-original-progress:suika','lb-original-progress:pacman','lb-native-suika','lb-native-pacman',
  'rainbowTetrisBest','floppyBest','floppyViews','gnomeBest','gnomePlays','gnomeSound',
  'floppy2048_best','floppy2048_plays','floppy2048_history','floppy2048_level_plays','blockBlastBest',
  '2048_game_save_v3','2048_game_best_v3','2048_theme_v3','suikaBest','suikaPlays',
]);
const CODE_KEYS=Object.freeze(['suika','pacman']);
const storageKeys=new Set(SAVE_KEYS),codeKeys=new Set(CODE_KEYS);
const format='link-base-mini-games',appId=1279411279,maxBytes=2000000,maxValue=500000;
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(v,keys)=>object(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const validString=v=>typeof v==='string'&&v.length<=maxValue&&v.isWellFormed()&&!v.includes('\0');
const digest=value=>createHash('sha256').update(value,'utf8').digest('hex');
export function validateSaveBundle(bundle){
  if(!exact(bundle,['format','version','createdAt','storage','codes'])||bundle.format!==format||bundle.version!==1||
     !date(bundle.createdAt)||!object(bundle.storage)||!object(bundle.codes))throw Error('Invalid game archive format');
  for(const [key,value] of Object.entries(bundle.storage)){
    if(!storageKeys.has(key)||!validString(value))throw Error('Invalid game storage field');
  }
  for(const [key,value] of Object.entries(bundle.codes)){
    if(!codeKeys.has(key)||!validString(value)||(key==='suika'&&!value.startsWith('SUIKA')))throw Error('Invalid game transfer field');
  }
  const canonical={
    format,version:1,createdAt:bundle.createdAt,
    storage:Object.fromEntries(SAVE_KEYS.filter(k=>Object.hasOwn(bundle.storage,k)).map(k=>[k,bundle.storage[k]])),
    codes:Object.fromEntries(CODE_KEYS.filter(k=>Object.hasOwn(bundle.codes,k)).map(k=>[k,bundle.codes[k]])),
  };
  const json=JSON.stringify(canonical);
  if(Buffer.byteLength(json,'utf8')>maxBytes)throw Error('Game archive exceeds transfer size limit');
  return canonical;
}
const ddl="CREATE TABLE game_save_archive (id INTEGER PRIMARY KEY CHECK(id=1), bundle TEXT NOT NULL, sha256 TEXT NOT NULL CHECK(length(sha256)=64)) STRICT";
function version(db){
  return [db.prepare('PRAGMA application_id').get().application_id,db.prepare('PRAGMA user_version').get().user_version];
}
function requireSchema(db){
  const [id,v]=version(db);
  if(id!==appId||v!==1)throw Error('Unexpected game archive database version');
  const tables=db.prepare("SELECT type,name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'").all();
  if(tables.length!==1||tables[0].type!=='table'||tables[0].name!=='game_save_archive'||tables[0].sql!==ddl)throw Error('Unexpected game archive schema');
}
export function initializeGameSaveArchive(db){
  db.exec('BEGIN IMMEDIATE');
  try{
    const [id,v]=version(db);
    if(id!==0||v!==0||db.prepare('SELECT count(*) AS n FROM sqlite_schema').get().n!==0)throw Error('Rehearsal requires a new empty database');
    db.exec(ddl+'; PRAGMA application_id='+appId+'; PRAGMA user_version=1; COMMIT;');
  }catch(error){try{db.exec('ROLLBACK');}catch{}throw error;}
}
function read(db){
  const rows=db.prepare('SELECT id,bundle,sha256 FROM game_save_archive LIMIT 2').all();
  if(!rows.length)return null;
  const row=rows[0];
  if(rows.length!==1||row.id!==1||typeof row.bundle!=='string'||Buffer.byteLength(row.bundle,'utf8')>maxBytes||
     !/^[0-9a-f]{64}$/.test(row.sha256)||digest(row.bundle)!==row.sha256)throw Error('Game archive checksum mismatch');
  const bundle=validateSaveBundle(JSON.parse(row.bundle));
  if(JSON.stringify(bundle)!==row.bundle)throw Error('Game archive serialization mismatch');
  return bundle;
}
export function readGameSaveArchive(db){
  requireSchema(db);
  if(Object.values(db.prepare('PRAGMA quick_check(1)').get())[0]!=='ok')throw Error('Game archive integrity check failed');
  return read(db);
}
export function insertGameSaveFixture(db,bundle){
  requireSchema(db);
  const canonical=validateSaveBundle(bundle),json=JSON.stringify(canonical),sha256=digest(json);
  db.exec('BEGIN IMMEDIATE');
  try{
    if(db.prepare('SELECT count(*) AS n FROM game_save_archive').get().n!==0)throw Error('Game archive already exists');
    db.prepare('INSERT INTO game_save_archive VALUES (1,?,?)').run(json,sha256);
    if(JSON.stringify(read(db))!==json)throw Error('Game archive round-trip mismatch');
    db.exec('COMMIT');
    return {storageFields:Object.keys(canonical.storage).length,transferCodes:Object.keys(canonical.codes).length,sha256};
  }catch(error){try{db.exec('ROLLBACK');}catch{}throw error;}
}
// The only restore output is the existing portable v1 bundle, not writes to localStorage.
// Existing game code must decide whether it can interpret each saved value.
export function exportGameSaveFixture(db){
  const bundle=readGameSaveArchive(db);
  if(!bundle)throw Error('Game archive is empty');
  return JSON.stringify(bundle);
}

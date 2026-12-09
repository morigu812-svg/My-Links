// Primary store for the four core collections. Activate explicitly from a verified
// offline stage; this database is independent of the demo and immutable backups.
import {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
import {lstatSync,realpathSync,openSync,closeSync,rmSync} from 'node:fs';
import {resolve,dirname,isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {loadVerifiedCoreStage} from './legacy/core-import.mjs';
import {validateLinkRecord,LINK_FIELDS} from './legacy/link-schema.mjs';
import {validateAuxiliaryRecord,TRASH_FIELDS,OFFICIAL_FIELDS,MEMO_FIELDS} from './legacy/auxiliary-schema.mjs';

import {engagementDefs,seedEngagement,readEngagement,engagementStatus,isEngagementRead,isEngagementOperation,engagementOperation} from './legacy/core-engagement.mjs';

const appId=1279411290;
const names=['Links','Trash','OfficialLinks','Memos'];
const maxRows=1000,maxBytes=16*1024*1024;
const defs={
  ...engagementDefs,
  core_identity:"CREATE TABLE core_identity (slot INTEGER PRIMARY KEY CHECK(slot=1), dataset_id TEXT NOT NULL, captured_at TEXT NOT NULL) STRICT",
  core_records:"CREATE TABLE core_records (collection TEXT NOT NULL CHECK(collection IN ('Links','Trash','OfficialLinks','Memos')), id TEXT NOT NULL, position INTEGER NOT NULL, body TEXT NOT NULL CHECK(json_valid(body) AND json_type(body)='object'), PRIMARY KEY(collection,id), UNIQUE(collection,position)) STRICT",
  core_receipts:"CREATE TABLE core_receipts (nonce TEXT PRIMARY KEY, expires_at INTEGER NOT NULL) STRICT",
};
const fields={Links:LINK_FIELDS,Trash:TRASH_FIELDS,OfficialLinks:OFFICIAL_FIELDS,Memos:MEMO_FIELDS};
const validators={Links:validateLinkRecord,Trash:v=>validateAuxiliaryRecord('trash',v),
  OfficialLinks:v=>validateAuxiliaryRecord('official',v),Memos:v=>validateAuxiliaryRecord('memos',v)};
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const obj=v=>v&&typeof v==='object'&&!Array.isArray(v);
const isId=v=>typeof v==='string'&&v.length>0&&v.length<=200&&v.trim()===v&&v.isWellFormed()&&!v.includes('\0');
const isDate=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const goodDataset=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
const safeUrl=v=>typeof v==='string'&&v.length<=2000&&/^https?:\/\/[^\s/$.?#][^\s]*$/i.test(v)&&!/[<>"\\\x00-\x1f]/.test(v);
const safeThumbnail=v=>v===''||typeof v==='string'&&v.length<=2000&&(/^\.\/assets\/site-thumbnails\/[a-zA-Z0-9_-]+\.(webp|png|jpg|jpeg)$/.test(v)||/^https:\/\/[^\s<>"'\\]+$/i.test(v)&&!/^https:\/\/[^/]*@/i.test(v));
const kinds={Links:'links',Trash:'trash',OfficialLinks:'official',Memos:'memos'};
const reads=Object.freeze({'links.get':'Links','trash.get':'Trash','official.get':'OfficialLinks','memos.get':'Memos'});
const writes=new Set(['links.save','links.delete','trash.restore','trash.delete','trash.empty','official.save','official.delete','memos.save','memos.delete']);
export const isCoreRead=op=>Object.hasOwn(reads,op)||isEngagementRead(op);
export const isCoreOperation=op=>isCoreRead(op)||writes.has(op)||isEngagementOperation(op);
export class CoreError extends Error { constructor(code){super(code);this.code=code;} }
const bad=()=>{throw new CoreError('invalid_input');};
function privatePath(path,dir=false){
  if(typeof path!=='string'||!isAbsolute(path)||resolve(path)!==path||realpathSync(path)!==path)throw Error('Canonical private path required');
  const s=lstatSync(path);
  if((dir?!s.isDirectory():!s.isFile()||s.nlink!==1)||(s.mode&0o077)!==0||
     (process.getuid&&s.uid!==process.getuid()))throw Error('Private owned core path required');
}
function setup(db){db.exec('PRAGMA trusted_schema=OFF; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;');}
function validated(name,record){
  if(!validators[name](record))bad();
  return Object.fromEntries(fields[name].map(([,key])=>[key,record[key]]));
}
function collection(db,name){
  const rows=db.prepare('SELECT id,body FROM core_records WHERE collection=? ORDER BY position LIMIT ?').all(name,maxRows+1);
  if(rows.length>maxRows)throw Error('Core collection exceeds row limit');
  let size=0;
  const records=rows.map(row=>{
    size+=Buffer.byteLength(row.body);
    if(size>maxBytes)throw Error('Core collection exceeds byte limit');
    const record=validated(name,JSON.parse(row.body));
    if(row.id!==record.id)throw Error('Core record ID mismatch');
    return record;
  });
  if(name==='Memos')records.sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)));
  return records;
}
function resultFor(name,records){return name==='Trash'?{trash:records}:name==='Memos'?{memos:records}:{links:records};}
function find(db,name,id){
  const row=db.prepare('SELECT body FROM core_records WHERE collection=? AND id=?').get(name,id);
  if(!row)return null;
  const record=validated(name,JSON.parse(row.body));
  if(record.id!==id)throw Error('Core record ID mismatch');
  return record;
}
function insert(db,name,record,prepend=false){
  const position=db.prepare(prepend?'SELECT COALESCE(MIN(position),1)-1 AS n FROM core_records WHERE collection=?':'SELECT COALESCE(MAX(position),-1)+1 AS n FROM core_records WHERE collection=?').get(name).n;
  if(!Number.isSafeInteger(position))throw Error('Invalid record position');
  db.prepare('INSERT INTO core_records(collection,id,position,body) VALUES (?,?,?,?)').run(name,record.id,position,JSON.stringify(validated(name,record)));
}
function upsert(db,name,record){
  const canonical=validated(name,record);
  if(find(db,name,record.id))db.prepare('UPDATE core_records SET body=? WHERE collection=? AND id=?').run(JSON.stringify(canonical),name,record.id);
  else insert(db,name,canonical);
}
function remove(db,name,id){db.prepare('DELETE FROM core_records WHERE collection=? AND id=?').run(name,id);}
function check(db){
  if(db.prepare('PRAGMA application_id').get().application_id!==appId||db.prepare('PRAGMA user_version').get().user_version!==2)throw Error('Not an activated core database');
  const schema=db.prepare("SELECT type,name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'").all();
  if(schema.length!==Object.keys(defs).length||schema.some(r=>r.type!=='table'||!Object.hasOwn(defs,r.name)||defs[r.name]!==r.sql))throw Error('Unexpected core schema');
  if(Object.values(db.prepare('PRAGMA quick_check(1)').get())[0]!=='ok')throw Error('Core integrity check failed');
  const rows=db.prepare('SELECT dataset_id,captured_at FROM core_identity').all();
  if(rows.length!==1||!goodDataset(rows[0].dataset_id)||!isDate(rows[0].captured_at))throw Error('Invalid core identity');
  const all=Object.fromEntries(names.map(n=>[n,collection(db,n)]));
  const ids=new Set(all.Links.map(r=>r.id));
  if(all.Trash.some(r=>ids.has(r.id)))throw Error('Active/trash conflict');
  return {datasetId:rows[0].dataset_id,capturedAt:rows[0].captured_at,counts:Object.fromEntries(names.map(n=>[n,all[n].length])),engagement:engagementStatus(db)};
}
// Validate a database without opening it for writes or changing its journal mode.
export function inspectCoreDatabase(path){
  privatePath(dirname(path),true);privatePath(path);
  const db=new DatabaseSync(path,{readOnly:true});
  try{
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; PRAGMA busy_timeout=5000;');
    return check(db);
  }finally{db.close();}
}
export function activateCoreStage(stage,path){
  const {summary,records,engagement}=loadVerifiedCoreStage(stage);
  privatePath(dirname(path),true);
  if(!isAbsolute(path)||resolve(path)!==path)throw Error('Use an absolute canonical database path');
  closeSync(openSync(path,'wx',0o600));
  let db;
  try{
    db=new DatabaseSync(path);setup(db);
    db.exec('BEGIN IMMEDIATE');
    for(const sql of Object.values(defs))db.exec(sql);
    db.exec('PRAGMA application_id='+appId+'; PRAGMA user_version=2;');
    const datasetId=randomBytes(16).toString('hex');
    db.prepare('INSERT INTO core_identity VALUES (1,?,?)').run(datasetId,summary.capturedAt);
    for(const n of names)for(const record of records[n])insert(db,n,record);
    seedEngagement(db,engagement);
    db.exec('COMMIT');
    const status=check(db);
    for(const n of names)if(JSON.stringify(collection(db,n))!==JSON.stringify(records[n].map(r=>validated(n,r))))throw Error('Activation read-back mismatch');
    if(engagement){const saved=readEngagement(db);const order=x=>x.slice().sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
      if(JSON.stringify(saved.favorites)!==JSON.stringify(engagement.favorites)||JSON.stringify(order(saved.views))!==JSON.stringify(order(engagement.views))||
        saved.favoritesPresent!==engagement.favoritesPresent||saved.viewsSource!==engagement.viewsSource)throw Error('Engagement activation read-back mismatch');}
    db.close();db=null;
    return {...status,missingSourceTables:summary.missingSourceTables};
  }catch(error){
    try{db?.close();}catch{}
    for(const suffix of ['','-journal','-wal','-shm'])try{rmSync(path+suffix,{force:true});}catch{}
    throw error;
  }
}
function write(db,op,args,time){
  const timestamp=new Date(time).toISOString();
  if(op==='trash.empty'){
    if(!exact(args,[]))bad();
    const deleted=Number(db.prepare("DELETE FROM core_records WHERE collection='Trash'").run().changes);
    return {ok:true,deleted,trash:[]};
  }
  if(!obj(args)||!isId(args.id))bad();
  const id=args.id;
  if(op==='links.save'){
    const required=['id','title','url','category','memo','visibleToVisitors','openMode','isNew'];
    const optional=['thumbnailUrl','excludedFilters'];
    if(!required.every(k=>Object.hasOwn(args,k))||Object.keys(args).some(k=>!required.includes(k)&&!optional.includes(k))||
       !safeUrl(args.url)||Object.hasOwn(args,'thumbnailUrl')&&!safeThumbnail(args.thumbnailUrl)||
       Object.hasOwn(args,'excludedFilters')&&!Array.isArray(args.excludedFilters))bad();
    if(find(db,'Trash',id))throw new CoreError('id_in_trash');
    const old=find(db,'Links',id);
    const record={...args,favorite:old?.favorite===true,createdAt:old?.createdAt||timestamp,updatedAt:timestamp,
      thumbnailUrl:Object.hasOwn(args,'thumbnailUrl')?args.thumbnailUrl:old?.thumbnailUrl||'',
      excludedFilters:Object.hasOwn(args,'excludedFilters')?args.excludedFilters:old?old.excludedFilters:[]};
    upsert(db,'Links',record);
    return {links:collection(db,'Links'),operation:{action:old?'編集':'追加',id,title:record.title}};
  }
  if(op==='official.save'||op==='memos.save'){
    const official=op==='official.save',name=official?'OfficialLinks':'Memos';
    if(!exact(args,official?['id','name','url','description','icon','kind']:['id','title','body'])||official&&!safeUrl(args.url))bad();
    const old=find(db,name,id);
    upsert(db,name,{...args,createdAt:old?.createdAt||timestamp,updatedAt:timestamp});
    return resultFor(name,collection(db,name));
  }
  if(!exact(args,['id']))bad();
  if(op==='links.delete'){
    const record=find(db,'Links',id);
    if(record){
      if(find(db,'Trash',id))throw new CoreError('id_in_trash');
      insert(db,'Trash',{...record,deletedAt:timestamp},true);remove(db,'Links',id);
      collection(db,'Trash');
    }
    return {links:collection(db,'Links'),...(record?{operation:{action:'削除',id,title:record.title}}:{})};
  }
  if(op==='trash.restore'){
    const record=find(db,'Trash',id);
    if(!record)throw new CoreError('not_found');
    if(find(db,'Links',id))throw new CoreError('id_in_links');
    const {deletedAt,...link}=record;insert(db,'Links',link);remove(db,'Trash',id);
    return {links:collection(db,'Links')};
  }
  const name={'trash.delete':'Trash','official.delete':'OfficialLinks','memos.delete':'Memos'}[op];
  if(!name)bad();
  remove(db,name,id);
  return resultFor(name,collection(db,name));
}
export function openCoreStore(path){
  privatePath(dirname(path),true);privatePath(path);
  const db=new DatabaseSync(path);
  try{
    setup(db);const status=check(db);
    return {datasetId:status.datasetId,status,
      execute(op,args,{nonce,time=Date.now()}={}){
        if(!isCoreOperation(op))bad();
        if(isCoreRead(op)){
          if(isEngagementRead(op))return engagementOperation(db,op,args,time,CoreError);
          if(!exact(args,[]))bad();
          const name=reads[op];return resultFor(name,collection(db,name));
        }
        if(typeof nonce!=='string'||!/^[a-f0-9]{32}$/.test(nonce)||!Number.isSafeInteger(time))bad();
        db.exec('BEGIN IMMEDIATE');
        try{
          db.prepare('DELETE FROM core_receipts WHERE expires_at<?').run(time);
          if(db.prepare('SELECT 1 FROM core_receipts WHERE nonce=?').get(nonce))throw new CoreError('replayed_request');
          if(db.prepare('SELECT count(*) AS n FROM core_receipts').get().n>=4096)throw new CoreError('request_capacity');
          db.prepare('INSERT INTO core_receipts VALUES (?,?)').run(nonce,time+61000);
          const result=isEngagementOperation(op)?engagementOperation(db,op,args,time,CoreError):write(db,op,args,time);
          db.exec('COMMIT');return result;
        }catch(error){try{db.exec('ROLLBACK');}catch{}throw error;}
      },close:()=>db.close()};
  }catch(error){db.close();throw error;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [command,...args]=process.argv.slice(2);
  try{
    if(command==='activate'&&args.length===2)console.log(JSON.stringify(activateCoreStage(...args),null,2));
    else if(command==='inspect'&&args.length===1){const s=openCoreStore(args[0]);try{console.log(JSON.stringify(s.status,null,2));}finally{s.close();}}
    else throw Error('Usage: core-store.mjs activate VERIFIED_STAGE NEW_PRIVATE_DB | inspect PRIVATE_DB');
  }catch(error){console.error('Core database operation stopped. Verify source, destination, schema and permissions.');process.exitCode=1;}
}

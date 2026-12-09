// Offline fixture-only schemas for legacy OfficialLinks, Trash and Memos.
// Each collection uses its own newly initialized DB, not the live API or demo DBs.
// No access checks are replaced, no network or file import, and no URLs are executed.
import {LINK_FIELDS,validateLinkRecord} from './link-schema.mjs';

const freeze=fields=>Object.freeze(fields.map(Object.freeze));
export const OFFICIAL_FIELDS=freeze([
  ['ID','id','id',200],['サイト名','name','name',200],['URL','url','url',2000],
  ['説明','description','description',1000],['アイコン','icon','icon',20],
  ['種別','kind','kind',40],['作成日時','createdAt','created_at',256],
  ['更新日時','updatedAt','updated_at',256],
]);
export const TRASH_FIELDS=freeze([
  ...LINK_FIELDS.slice(0,11),['削除日時','deletedAt','deleted_at',256],...LINK_FIELDS.slice(11),
]);
export const MEMO_FIELDS=freeze([
  ['ID','id','id',200],['タイトル','title','title',200],['本文','body','body',20000],
  ['作成日時','createdAt','created_at',256],['更新日時','updatedAt','updated_at',256],
]);
const specs=Object.freeze({
  official:Object.freeze({fields:OFFICIAL_FIELDS,table:'legacy_official_records',appId:1279411273,required:['id','name']}),
  trash:Object.freeze({fields:TRASH_FIELDS,table:'legacy_trash_records',appId:1279411274,required:['id','title']}),
  memos:Object.freeze({fields:MEMO_FIELDS,table:'legacy_memo_records',appId:1279411275,required:['id','title','body']}),
});
const flags=new Set(['favorite','visibleToVisitors','isNew']);
const maxRecords=1000,maxBytes=16*1024*1024;
const exact=(v,fields)=>v&&typeof v==='object'&&!Array.isArray(v)&&
  Object.keys(v).length===fields.length&&fields.every(f=>Object.hasOwn(v,f[1]));
const text=(v,max)=>typeof v==='string'&&v.length<=max&&v.isWellFormed()&&!v.includes('\0');
function specFor(kind){
  if(!Object.hasOwn(specs,kind))throw Error('Unknown rehearsal collection');
  return specs[kind];
}
function valid(spec,record){
  if(!exact(record,spec.fields))return false;
  if(spec===specs.trash){
    const {deletedAt,...link}=record;
    return text(deletedAt,256)&&validateLinkRecord(link);
  }
  return spec.fields.every(([,key,,max])=>text(record[key],max)&&
    (!spec.required.includes(key)||record[key].trim().length>0));
}
export function validateAuxiliaryRecord(kind,record){return valid(specFor(kind),record);}
function batch(spec,records){
  if(!Array.isArray(records)||records.length>maxRecords)throw Error('Unsupported record count');
  let bytes=0;
  const ids=new Set();
  for(let i=0;i<records.length;i++){
    const record=records[i];
    if(!valid(spec,record)||ids.has(record.id))throw Error('Invalid or duplicate normalized record at row '+(i+1));
    ids.add(record.id);bytes+=Buffer.byteLength(JSON.stringify(record));
    if(bytes>maxBytes)throw Error('Rehearsal batch exceeds size limit');
  }
}
function ddl(spec){
  const columns=spec.fields.map(([,key,col])=>{
    if(flags.has(key))return col+' INTEGER NOT NULL CHECK('+col+' IN (0,1))';
    if(key==='excludedFilters')return col+" TEXT CHECK("+col+" IS NULL OR (json_valid("+col+") AND json_type("+col+")='array'))";
    if(key==='openMode')return col+" TEXT NOT NULL CHECK("+col+" IN ('internal','external'))";
    return col+' TEXT NOT NULL'+(key==='id'?' UNIQUE':'')+(spec.required.includes(key)?' CHECK(length('+col+')>0)':'');
  });
  return 'CREATE TABLE '+spec.table+' (position INTEGER PRIMARY KEY CHECK(position>=0), '+columns.join(', ')+') STRICT';
}
function version(db){
  return [db.prepare('PRAGMA application_id').get().application_id,db.prepare('PRAGMA user_version').get().user_version];
}
function requireSchema(db,spec){
  const [id,v]=version(db);
  if(id!==spec.appId||v!==1)throw Error('Unexpected rehearsal database version');
  const tables=db.prepare("SELECT type,name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'").all();
  if(tables.length!==1||tables[0].type!=='table'||tables[0].name!==spec.table||tables[0].sql!==ddl(spec))
    throw Error('Unexpected rehearsal schema');
}
export function initializeAuxiliarySchema(db,kind){
  const spec=specFor(kind);
  db.exec('BEGIN IMMEDIATE');
  try{
    const [id,v]=version(db);
    if(id!==0||v!==0||db.prepare('SELECT count(*) AS n FROM sqlite_schema').get().n!==0)throw Error('Rehearsal requires a new empty database');
    db.exec(ddl(spec)+'; PRAGMA application_id='+spec.appId+'; PRAGMA user_version=1; COMMIT;');
  }catch(error){try{db.exec('ROLLBACK');}catch{}throw error;}
}
function read(db,spec){
  const columns=spec.fields.map(f=>f[2]);
  const rows=db.prepare('SELECT position,'+columns.join(',')+' FROM '+spec.table+' ORDER BY position LIMIT '+(maxRecords+1)).all();
  const records=rows.map((row,i)=>{
    if(row.position!==i)throw Error('Unexpected record order');
    return Object.fromEntries(spec.fields.map(([,key,col])=>{
      const value=row[col];
      if(flags.has(key)){
        if(value!==0&&value!==1)throw Error('Invalid stored flag');
        return [key,value===1];
      }
      if(key==='excludedFilters')return [key,value===null?null:JSON.parse(value)];
      return [key,value];
    }));
  });
  batch(spec,records);return records;
}
export function readAuxiliarySchema(db,kind){
  const spec=specFor(kind);requireSchema(db,spec);
  if(Object.values(db.prepare('PRAGMA quick_check(1)').get())[0]!=='ok')throw Error('Rehearsal database integrity check failed');
  return read(db,spec);
}
export function insertAuxiliaryRecords(db,kind,records){
  const spec=specFor(kind);requireSchema(db,spec);batch(spec,records);
  db.exec('BEGIN IMMEDIATE');
  try{
    if(db.prepare('SELECT count(*) AS n FROM '+spec.table).get().n!==0)throw Error('Rehearsal table must be empty');
    const columns=spec.fields.map(f=>f[2]);
    const insert=db.prepare('INSERT INTO '+spec.table+'(position,'+columns.join(',')+') VALUES ('+Array(columns.length+1).fill('?').join(',')+')');
    records.forEach((record,position)=>insert.run(position,...spec.fields.map(([,key])=>{
      const v=record[key];
      if(flags.has(key))return v?1:0;
      if(key==='excludedFilters')return v===null?null:JSON.stringify(v);
      return v;
    })));
    const restored=read(db,spec);
    const canonical=records.map(record=>Object.fromEntries(spec.fields.map(([,key])=>[key,record[key]])));
    if(JSON.stringify(restored)!==JSON.stringify(canonical))throw Error('Record round-trip mismatch');
    db.exec('COMMIT');
    return {count:restored.length,fields:spec.fields.length};
  }catch(error){try{db.exec('ROLLBACK');}catch{}throw error;}
}

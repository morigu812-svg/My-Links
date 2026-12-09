// Offline record schema rehearsal: not a public API, importer or access decision.
// The record shape is the normalized result of the existing Code.gs rowToLink_.
// Values are stored as inert data. The original GAS authorization remains authoritative.
export const LINK_FIELDS=Object.freeze([
  ['ID','id','id',200],
  ['タイトル','title','title',200],
  ['URL','url','url',2000],
  ['カテゴリ','category','category',50],
  ['メモ','memo','memo',10000],
  ['お気に入り','favorite','favorite'],
  ['作成日時','createdAt','created_at',256],
  ['更新日時','updatedAt','updated_at',256],
  ['利用者に公開','visibleToVisitors','visible_to_visitors'],
  ['開き方','openMode','open_mode'],
  ['NEWラベル','isNew','is_new'],
  ['非公開フィルター','excludedFilters','excluded_filters'],
  ['サムネイルURL','thumbnailUrl','thumbnail_url',2000],
].map(Object.freeze));
const appId=1279411272;
const keys=LINK_FIELDS.map(f=>f[1]);
const columns=LINK_FIELDS.map(f=>f[2]);
const flags=new Set(['favorite','visibleToVisitors','isNew']);
const maxRecords=1000;
const maxPayload=16*1024*1024;
const validString=(v,max)=>typeof v==='string'&&v.length<=max&&v.isWellFormed()&&!v.includes('\0');
export function validateLinkRecord(record){
  if(!record||typeof record!=='object'||Array.isArray(record)||
     Object.keys(record).length!==keys.length||!keys.every(key=>Object.hasOwn(record,key)))return false;
  for(const [,key,,limit] of LINK_FIELDS){
    const value=record[key];
    if(limit!==undefined){
      if(!validString(value,limit)||(key==='id'&&!value.trim())||(key==='title'&&!value.trim()))return false;
    }else if(flags.has(key)){
      if(typeof value!=='boolean')return false;
    }else if(key==='openMode'){
      if(!['internal','external'].includes(value))return false;
    }else if(key==='excludedFilters'){
      // null is the existing parser's invalid/review state, not the empty array.
      if(value!==null&&(!Array.isArray(value)||value.length>50||
        !value.every(v=>validString(v,100)&&v.trim().length>0)))return false;
    }else return false;
  }
  return true;
}
function validateBatch(records){
  if(!Array.isArray(records)||records.length>maxRecords)throw Error('Unsupported record count');
  const ids=new Set();let bytes=0;
  records.forEach((record,i)=>{
    if(!validateLinkRecord(record)||ids.has(record.id))throw Error('Invalid or duplicate normalized record at row '+(i+1));
    ids.add(record.id);bytes+=Buffer.byteLength(JSON.stringify(record));
    if(bytes>maxPayload)throw Error('Record batch exceeds rehearsal size limit');
  });
}
const ddl=String.raw`
  CREATE TABLE legacy_link_records (
    position INTEGER PRIMARY KEY CHECK(position>=0),
    id TEXT NOT NULL UNIQUE CHECK(length(id)>0),
    title TEXT NOT NULL CHECK(length(title)>0),
    url TEXT NOT NULL,
    category TEXT NOT NULL,
    memo TEXT NOT NULL,
    favorite INTEGER NOT NULL CHECK(favorite IN (0,1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    visible_to_visitors INTEGER NOT NULL CHECK(visible_to_visitors IN (0,1)),
    open_mode TEXT NOT NULL CHECK(open_mode IN ('internal','external')),
    is_new INTEGER NOT NULL CHECK(is_new IN (0,1)),
    excluded_filters TEXT CHECK(excluded_filters IS NULL OR
      (json_valid(excluded_filters) AND json_type(excluded_filters)='array')),
    thumbnail_url TEXT NOT NULL
  ) STRICT;
`;
function schemaVersion(db){
  return [db.prepare('PRAGMA application_id').get().application_id,
    db.prepare('PRAGMA user_version').get().user_version];
}
function requireSchema(db){
  const [id,version]=schemaVersion(db);
  if(id!==appId||version!==1)throw Error('Unexpected rehearsal database version');
  const tables=db.prepare("SELECT type,name FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'").all();
  if(tables.length!==1||tables[0].type!=='table'||tables[0].name!=='legacy_link_records')throw Error('Unexpected rehearsal schema');
  const info=db.prepare("PRAGMA table_info('legacy_link_records')").all();
  if(JSON.stringify(info.map(col=>col.name))!==JSON.stringify(['position',...columns]))throw Error('Unexpected rehearsal columns');
}
export function initializeLinkSchema(db){
  const [id,version]=schemaVersion(db);
  if(id!==0||version!==0||db.prepare("SELECT count(*) AS n FROM sqlite_schema").get().n!==0)throw Error('Rehearsal requires a new empty database');
  db.exec('BEGIN IMMEDIATE');
  try{
    db.exec(ddl+' PRAGMA application_id='+appId+'; PRAGMA user_version=1; COMMIT;');
  }catch(error){try{db.exec('ROLLBACK');}catch{}throw error;}
}
function readRecords(db){
  const rows=db.prepare('SELECT position,'+columns.join(',')+' FROM legacy_link_records ORDER BY position LIMIT '+(maxRecords+1)).all();
  const records=rows.map((row,i)=>{
    if(row.position!==i)throw Error('Unexpected record order');
    return Object.fromEntries(LINK_FIELDS.map(([,key,column])=>{
      const value=row[column];
      if(flags.has(key)){
        if(value!==0&&value!==1)throw Error('Invalid stored flag');
        return [key,value===1];
      }
      if(key==='excludedFilters')return [key,value===null?null:JSON.parse(value)];
      return [key,value];
    }));
  });
  validateBatch(records);return records;
}
export function readLinkSchema(db){
  requireSchema(db);
  if(Object.values(db.prepare('PRAGMA quick_check(1)').get())[0]!=='ok')throw Error('Rehearsal database integrity check failed');
  return readRecords(db);
}
export function insertRehearsalRecords(db,records){
  requireSchema(db);validateBatch(records);
  // Never merge, overwrite or delete existing data. Insert once into an empty fixture table.
  db.exec('BEGIN IMMEDIATE');
  try{
    if(db.prepare('SELECT count(*) AS n FROM legacy_link_records').get().n!==0)throw Error('Rehearsal table must be empty');
    const insert=db.prepare('INSERT INTO legacy_link_records(position,'+columns.join(',')+') VALUES ('+Array(columns.length+1).fill('?').join(',')+')');
    records.forEach((record,position)=>insert.run(position,...keys.map(key=>{
      const value=record[key];
      if(flags.has(key))return value?1:0;
      if(key==='excludedFilters')return value===null?null:JSON.stringify(value);
      return value;
    })));
    // Refuse any lossy conversion before committing.
    const restored=readRecords(db);
    const canonical=records.map(record=>Object.fromEntries(keys.map(key=>[key,record[key]])));
    if(JSON.stringify(restored)!==JSON.stringify(canonical))throw Error('Record round-trip mismatch');
    db.exec('COMMIT');
    return {count:restored.length,fields:keys.length};
  }catch(error){try{db.exec('ROLLBACK');}catch{}throw error;}
}

import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, lstatSync, openSync, closeSync } from 'node:fs';
import { isAbsolute, resolve, join } from 'node:path';
import { createDemoStore } from './demo-auth.mjs';

const appId=1279411269;
const filename='linkbase-demo-items.sqlite';
const limit=1024*1024;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&
  Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const clean=(v,max)=>typeof v==='string'&&v.length>0&&v.length<=max&&v===v.trim()&&!/[\u0000-\u001f\u007f]/.test(v);
function validate(snapshot){
  if(!exact(snapshot,['revision','items'])||!Number.isSafeInteger(snapshot.revision)||snapshot.revision<0||
    !Array.isArray(snapshot.items)||snapshot.items.length>20)throw Error('Invalid demo database state');
  const seen=new Set();
  for(const item of snapshot.items){
    if(!exact(item,['id','title','category'])||typeof item.id!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(item.id)||
       seen.has(item.id)||!clean(item.title,160)||!clean(item.category,64))throw Error('Invalid demo database item');
    seen.add(item.id);
  }
  return snapshot;
}
function ownedPrivate(stat,kind){
  if((kind==='dir'?!stat.isDirectory():!stat.isFile()||stat.nlink!==1)||
     (stat.mode&0o077)!==0||(process.getuid&&stat.uid!==process.getuid()))throw Error('Demo storage must be private and owned by the service user');
}

// Synthetic item storage only. The caller never chooses the path or SQL.
// POSIX local disk or dedicated Docker volume. Never point at a production database.
export function createPersistentDemoStore(directory){
  if(typeof directory!=='string'||!isAbsolute(directory)||resolve(directory)!==directory||directory==='/')throw Error('DEMO_DATA_DIR must be a dedicated absolute directory');
  try{mkdirSync(directory,{mode:0o700});}catch(error){if(error.code!=='EEXIST')throw Error('Cannot create demo storage directory');}
  ownedPrivate(lstatSync(directory),'dir');
  const path=join(directory,filename);
  let created=false;
  try{const fd=openSync(path,'wx',0o600);closeSync(fd);created=true;}
  catch(error){if(error.code!=='EEXIST')throw Error('Cannot create demo database');}
  const stat=lstatSync(path);ownedPrivate(stat,'file');
  if(stat.size>limit)throw Error('Demo database exceeds size limit');
  const db=new DatabaseSync(path);
  let closed=false;
  try{
    db.exec('PRAGMA busy_timeout=250; PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF;');
    if(created){
      const initial=validate(createDemoStore().snapshot());
      db.exec('BEGIN IMMEDIATE');
      db.exec('PRAGMA application_id='+appId+'; PRAGMA user_version=1; CREATE TABLE demo_items_state (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL CHECK(revision>=0), items TEXT NOT NULL) STRICT;');
      db.prepare('INSERT INTO demo_items_state VALUES (1,?,?)').run(initial.revision,JSON.stringify(initial.items));
      db.exec('COMMIT');
    }
    if(db.prepare('PRAGMA application_id').get().application_id!==appId||
       db.prepare('PRAGMA user_version').get().user_version!==1)throw Error('Unrecognized demo database');
    if(db.prepare('PRAGMA journal_mode').get().journal_mode!=='delete')throw Error('Unsupported demo database journal mode');
    const schema=db.prepare("SELECT type,name FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'").all();
    if(schema.length!==1||schema[0].type!=='table'||schema[0].name!=='demo_items_state')throw Error('Unexpected demo database schema');
    if(Object.values(db.prepare('PRAGMA quick_check(1)').get())[0]!=='ok')throw Error('Demo database integrity check failed');
    const read=db.prepare('SELECT id,revision,items FROM demo_items_state');
    const write=db.prepare('UPDATE demo_items_state SET revision=?,items=? WHERE id=1 AND revision=?');
    function snapshot(){
      const rows=read.all();
      if(rows.length!==1||rows[0].id!==1||typeof rows[0].items!=='string'||Buffer.byteLength(rows[0].items)>65536)throw Error('Invalid demo database state');
      return validate({revision:rows[0].revision,items:JSON.parse(rows[0].items)});
    }
    snapshot(); // Never silently recreate a damaged or foreign database.
    return Object.freeze({
      persistent:true,snapshot,
      mutate(body){
        let transaction=false;
        try{
          db.exec('BEGIN IMMEDIATE');transaction=true;
          const before=snapshot();
          const result=createDemoStore({initial:before}).mutate(body);
          if(result.status!==200){db.exec('ROLLBACK');transaction=false;return result;}
          const next=validate({revision:result.revision,items:result.items});
          if(write.run(next.revision,JSON.stringify(next.items),before.revision).changes!==1)throw Error('Unexpected revision');
          db.exec('COMMIT');transaction=false;
          return result;
        }catch{
          if(transaction)try{db.exec('ROLLBACK');}catch{}
          return {status:503,error:'demo_data_unavailable'};
        }
      },
      close(){if(!closed){closed=true;db.close();}},
    });
  }catch(error){
    try{db.close();}catch{}
    throw new Error('Cannot open demo database safely: '+(error.message.includes('demo database')?error.message:'storage initialization failed'));
  }
}

// Separate versioned databases preserve the existing item schema unchanged.
const collectionIds=Object.freeze({notices:1279411270,surveys:1279411271});
export function createPersistentCollection(directory,kind,validateItems){
  if(!Object.hasOwn(collectionIds,kind)||typeof validateItems!=='function')throw Error('Invalid demo collection');
  if(typeof directory!=='string'||!isAbsolute(directory)||resolve(directory)!==directory||directory==='/')throw Error('Invalid demo data directory');
  try{mkdirSync(directory,{mode:0o700});}catch(error){if(error.code!=='EEXIST')throw error;}
  ownedPrivate(lstatSync(directory),'dir');
  const path=join(directory,'linkbase-demo-'+kind+'.sqlite');
  let created=false;
  try{const fd=openSync(path,'wx',0o600);closeSync(fd);created=true;}catch(error){if(error.code!=='EEXIST')throw error;}
  const stat=lstatSync(path);ownedPrivate(stat,'file');
  if(stat.size>4*limit)throw Error('Demo collection exceeds size limit');
  const db=new DatabaseSync(path);
  let closed=false;
  try{
    db.exec('PRAGMA busy_timeout=250; PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF;');
    if(created){
      db.exec('BEGIN IMMEDIATE; PRAGMA application_id='+collectionIds[kind]+'; PRAGMA user_version=1; CREATE TABLE demo_collection (id INTEGER PRIMARY KEY CHECK(id=1), records TEXT NOT NULL) STRICT; INSERT INTO demo_collection VALUES (1,\'[]\'); COMMIT;');
    }
    if(db.prepare('PRAGMA application_id').get().application_id!==collectionIds[kind]||
       db.prepare('PRAGMA user_version').get().user_version!==1||
       db.prepare('PRAGMA journal_mode').get().journal_mode!=='delete')throw Error('Unrecognized demo collection');
    const schema=db.prepare("SELECT type,name FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'").all();
    if(schema.length!==1||schema[0].type!=='table'||schema[0].name!=='demo_collection')throw Error('Unexpected demo collection schema');
    if(Object.values(db.prepare('PRAGMA quick_check(1)').get())[0]!=='ok')throw Error('Demo collection integrity check failed');
    const read=db.prepare('SELECT id,records FROM demo_collection');
    const write=db.prepare('UPDATE demo_collection SET records=? WHERE id=1');
    const validate=records=>{
      if(!validateItems(records))throw Error('Invalid demo collection records');
      const json=JSON.stringify(records);
      if(Buffer.byteLength(json)>2*limit)throw Error('Demo collection size limit');
      return json;
    };
    function snapshot(){
      const rows=read.all();
      if(rows.length!==1||rows[0].id!==1||typeof rows[0].records!=='string'||Buffer.byteLength(rows[0].records)>2*limit)throw Error('Invalid demo collection state');
      const records=JSON.parse(rows[0].records);validate(records);return records;
    }
    snapshot();
    return Object.freeze({
      persistent:true,snapshot,
      update(change){
        let transaction=false;
        try{
          db.exec('BEGIN IMMEDIATE');transaction=true;
          const result=change(snapshot());
          if(result.status!==200){db.exec('ROLLBACK');transaction=false;return result;}
          if(write.run(validate(result.records)).changes!==1)throw Error('Collection update failed');
          db.exec('COMMIT');transaction=false;return result;
        }catch{
          if(transaction)try{db.exec('ROLLBACK');}catch{}
          return {status:503,error:'demo_data_unavailable'};
        }
      },
      close(){if(!closed){closed=true;db.close();}},
    });
  }catch{
    try{db.close();}catch{}
    throw Error('Cannot open demo '+kind+' collection safely');
  }
}

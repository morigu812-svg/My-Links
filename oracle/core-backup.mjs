// Private, consistent SQLite backup. No HTTP routes and no secret/config export.
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {lstatSync,realpathSync,mkdirSync,openSync,readSync,closeSync,fsyncSync,writeFileSync,readFileSync,readdirSync,copyFileSync,chmodSync,constants,rmSync} from 'node:fs';
import {resolve,dirname,join,isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {inspectCoreDatabase} from './core-store.mjs';

const databaseName='core.sqlite',manifestName='backup.json',maxFile=2*1024*1024*1024;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
function pathCheck(path){
  if(typeof path!=='string'||!isAbsolute(path)||resolve(path)!==path||dirname(path)===path)throw Error('Use canonical absolute private paths');
}
function owned(path,dir=false){
  pathCheck(path);const stat=lstatSync(path);
  if(realpathSync(path)!==path||(dir?!stat.isDirectory():!stat.isFile()||stat.nlink!==1)||(stat.mode&0o077)!==0||
    (process.getuid&&stat.uid!==process.getuid()))throw Error('Private owned regular paths required');
  return stat;
}
function syncFile(path){const fd=openSync(path,'r');try{fsyncSync(fd);}finally{closeSync(fd);}}
function fingerprint(path){
  const s=owned(path);
  if(s.size<1||s.size>maxFile)throw Error('Database exceeds supported backup size');
  const hash=createHash('sha256'),buffer=Buffer.allocUnsafe(1024*1024);let total=0;
  const fd=openSync(path,'r');
  try{
    for(;;){const n=readSync(fd,buffer,0,buffer.length,null);if(!n)break;total+=n;if(total>maxFile)throw Error('File grew during inspection');hash.update(buffer.subarray(0,n));}
  }finally{closeSync(fd);}
  if(total!==s.size||owned(path).size!==s.size)throw Error('Backup file changed during inspection');
  return {size:total,sha256:hash.digest('hex')};
}
function same(a,b){return JSON.stringify(a)===JSON.stringify(b);}
function readManifest(directory){
  owned(directory,true);
  const entries=readdirSync(directory);
  if(entries.length!==2||!entries.includes(databaseName)||!entries.includes(manifestName))throw Error('Incomplete or unexpected backup contents');
  const path=join(directory,manifestName),stat=owned(path);
  if(stat.size<1||stat.size>32768)throw Error('Invalid backup manifest');
  let value;
  try{value=JSON.parse(readFileSync(path,'utf8'));}catch{throw Error('Invalid backup manifest');}
  if(!exact(value,['format','version','createdAt','database','status'])||value.format!=='link-base-core-backup-db'||value.version!==1||
     typeof value.createdAt!=='string'||!Number.isFinite(Date.parse(value.createdAt))||new Date(value.createdAt).toISOString()!==value.createdAt||
     !exact(value.database,['size','sha256'])||!Number.isSafeInteger(value.database.size)||value.database.size<1||value.database.size>maxFile||
     typeof value.database.sha256!=='string'||!/^[a-f0-9]{64}$/.test(value.database.sha256))throw Error('Invalid backup manifest');
  return value;
}
function verified(directory){
  const manifest=readManifest(directory),path=join(directory,databaseName);
  const before=fingerprint(path);
  if(!same(before,manifest.database))throw Error('Backup checksum mismatch');
  const status=inspectCoreDatabase(path);
  if(!same(status,manifest.status)||!same(fingerprint(path),before))throw Error('Backup validation mismatch');
  return {manifest,path};
}
export function inspectCoreBackup(directory){return verified(directory).manifest;}
export function backupCoreDatabase(source,directory){
  owned(dirname(source),true);owned(source);pathCheck(directory);owned(dirname(directory),true);
  // Source can be live: SQLite VACUUM INTO captures a consistent committed snapshot.
  // It may wait for locks and temporarily delay writers; schedule during quiet periods.
  mkdirSync(directory,{mode:0o700});
  const path=join(directory,databaseName);
  let db;
  try{
    closeSync(openSync(path,'wx',0o600));
    db=new DatabaseSync(source,{readOnly:true});
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=5000;');
    db.prepare('VACUUM INTO ?').run(path);
    db.close();db=null;
    chmodSync(path,0o600);syncFile(path);
    const status=inspectCoreDatabase(path),database=fingerprint(path);
    const manifest={format:'link-base-core-backup-db',version:1,createdAt:new Date().toISOString(),database,status};
    const mp=join(directory,manifestName);
    writeFileSync(mp,JSON.stringify(manifest,null,2)+'\n',{flag:'wx',mode:0o600});
    syncFile(mp);
    return inspectCoreBackup(directory);
  }catch(error){try{db?.close();}catch{};try{rmSync(directory,{recursive:true,force:true});}catch{}throw error;}
}
export function restoreCoreDatabase(directory,destination){
  const {manifest,path}=verified(directory);
  pathCheck(destination);owned(dirname(destination),true);
  // Exclusive creation, then validate the copied bytes and schema. Never overwrite.
  closeSync(openSync(destination,'wx',0o600));
  try{
    // The newly allocated file is private and belongs to this invocation.
    copyFileSync(path,destination);chmodSync(destination,0o600);
    const status=inspectCoreDatabase(destination);
    if(!same(fingerprint(destination),manifest.database)||!same(status,manifest.status)||!same(fingerprint(path),manifest.database))throw Error('Restore verification mismatch');
    syncFile(destination);
    return status;
  }catch(error){try{rmSync(destination,{force:true});}catch{}throw error;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [op,...args]=process.argv.slice(2);
  try{
    if(op==='backup'&&args.length===2)console.log(JSON.stringify(backupCoreDatabase(...args),null,2));
    else if(op==='inspect'&&args.length===1)console.log(JSON.stringify(inspectCoreBackup(args[0]),null,2));
    else if(op==='restore'&&args.length===2)console.log(JSON.stringify(restoreCoreDatabase(...args),null,2));
    else throw Error('Usage: core-backup.mjs backup DB NEW_PRIVATE_DIR | inspect DIR | restore DIR NEW_PRIVATE_DB');
  }catch(error){console.error('Core backup operation stopped. Verify paths, permissions, storage, integrity and service state.');process.exitCode=1;}
}

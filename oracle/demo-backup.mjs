// Offline backup/restore of synthetic data only. Stop the isolated service first.
// Never uses existing credentials or modifies a live database; never overwrites a destination.
import {createHash} from 'node:crypto';
import {copyFileSync, constants, lstatSync, realpathSync, mkdirSync, readFileSync, writeFileSync, rmSync} from 'node:fs';
import {join,isAbsolute,resolve,relative,dirname,basename} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createPersistentDemoStore,createPersistentCollection} from './demo-persistence.mjs';
import {validateDemoNotices} from './demo-communications.mjs';
import {validateDemoSurveys} from './demo-surveys.mjs';

const names=['linkbase-demo-items.sqlite','linkbase-demo-notices.sqlite','linkbase-demo-surveys.sqlite'];
const manifestName='linkbase-demo-backup.json';
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
function normalized(path){
  if(typeof path!=='string'||!isAbsolute(path)||resolve(path)!==path||path==='/')throw Error('Use dedicated absolute directories');
  return path;
}
function optionalStat(path){try{return lstatSync(path);}catch(error){if(error.code==='ENOENT')return null;throw error;}}
function checkPrivate(stat,dir=false){
  if(!stat||(dir?!stat.isDirectory():!stat.isFile()||stat.nlink!==1)||(stat.mode&0o077)!==0||
     (process.getuid&&stat.uid!==process.getuid()))throw Error('Backup paths must be private and owned by the current user');
}
function assertSeparate(src,dst){
  // relative() uses the platform separator; reject either separator for safety.
  const within=(a,b)=>{const r=relative(a,b);return r===''||(!r.startsWith('../')&&!r.startsWith('..\\')&&r!=='..'&&!isAbsolute(r));};
  if(within(src,dst)||within(dst,src))throw Error('Source and destination must be separate directories');
}
function inspect(dir){
  checkPrivate(lstatSync(dir),true);
  const files=[];
  for(const name of names){
    const path=join(dir,name);
    for(const suffix of ['-journal','-wal','-shm'])if(optionalStat(path+suffix))throw Error('SQLite sidecar present; stop service and resolve recovery first');
    const stat=optionalStat(path);
    if(!stat)continue;
    checkPrivate(stat);
    const max=name===names[0]?1048576:4194304;
    if(stat.size<1||stat.size>max)throw Error('Invalid database size');
    const data=readFileSync(path);
    files.push({name,size:data.length,sha256:createHash('sha256').update(data).digest('hex')});
  }
  if(files[0]?.name!==names[0])throw Error('Missing synthetic item database');
  return files;
}
function verifyCopies(dir,files){
  if(JSON.stringify(inspect(dir))!==JSON.stringify(files))throw Error('Backup checksum mismatch');
  createPersistentDemoStore(dir).close();
  if(files.some(f=>f.name===names[1]))createPersistentCollection(dir,'notices',validateDemoNotices).close();
  if(files.some(f=>f.name===names[2]))createPersistentCollection(dir,'surveys',validateDemoSurveys).close();
  if(JSON.stringify(inspect(dir))!==JSON.stringify(files))throw Error('Database changed during verification');
}
function readManifest(dir){
  const path=join(dir,manifestName),stat=lstatSync(path);checkPrivate(stat);
  if(stat.size>4096)throw Error('Invalid backup manifest size');
  const value=JSON.parse(readFileSync(path,'utf8'));
  if(!exact(value,['format','createdAt','files'])||value.format!==1||typeof value.createdAt!=='string'||
     !Number.isFinite(Date.parse(value.createdAt))||!Array.isArray(value.files)||value.files.length<1||
     value.files.length>3||value.files[0]?.name!==names[0]||
     value.files.some((f,i)=>!exact(f,['name','size','sha256'])||!names.includes(f.name)||
       (i>0&&names.indexOf(f.name)<=names.indexOf(value.files[i-1].name))||
       !Number.isSafeInteger(f.size)||f.size<1||f.size>4194304||typeof f.sha256!=='string'||!/^[a-f0-9]{64}$/.test(f.sha256)))throw Error('Invalid backup manifest');
  return value;
}
function transfer(src,dst,restoring){
  normalized(src);normalized(dst);
  checkPrivate(lstatSync(src),true);
  const realSource=realpathSync(src),realDestination=join(realpathSync(dirname(dst)),basename(dst));
  assertSeparate(realSource,realDestination);
  if(realSource!==src||realDestination!==dst)throw Error('Use canonical directories without symlink aliases');
  const files=inspect(src);
  const manifest=restoring?readManifest(src):{format:1,createdAt:new Date().toISOString(),files};
  if(JSON.stringify(files)!==JSON.stringify(manifest.files))throw Error('Backup checksum mismatch');
  // mkdir without recursive/force means existing directories are never replaced.
  mkdirSync(dst,{mode:0o700});
  try{
    for(const f of files)copyFileSync(join(src,f.name),join(dst,f.name),constants.COPYFILE_EXCL);
    verifyCopies(dst,files);
    if(JSON.stringify(inspect(src))!==JSON.stringify(files))throw Error('Source changed while copying');
    if(!restoring)writeFileSync(join(dst,manifestName),JSON.stringify(manifest,null,2)+'\n',{mode:0o600,flag:'wx'});
    return {files:files.length,restored:restoring};
  }catch(error){rmSync(dst,{recursive:true,force:true});throw error;}
}
export const backupDemoDirectory=(source,destination)=>transfer(source,destination,false);
export const restoreDemoDirectory=(source,destination)=>transfer(source,destination,true);
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [action,source,destination]=process.argv.slice(2);
  if(!['backup','restore'].includes(action)||process.argv.length!==5)throw Error('Usage: node demo-backup.mjs backup|restore SOURCE NEW_DESTINATION (service stopped)');
  const result=(action==='backup'?backupDemoDirectory:restoreDemoDirectory)(source,destination);
  console.log(action+' verified: '+result.files+' database file(s)');
}

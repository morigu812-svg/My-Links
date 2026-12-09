// Manage a coherent, OFFLINE set of nine independent rehearsal databases.
// Not a migration of production data, a shared application DB, or an API.
// All operations require a dedicated private directory and an exclusive operator.
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {basename,dirname,isAbsolute,join,relative,resolve} from 'node:path';
import {closeSync,constants,copyFileSync,lstatSync,mkdirSync,openSync,readFileSync,readdirSync,realpathSync,rmSync,rmdirSync,writeFileSync} from 'node:fs';
import {initializeLinkSchema,insertRehearsalRecords,readLinkSchema} from './link-schema.mjs';
import {initializeAuxiliarySchema,insertAuxiliaryRecords,readAuxiliarySchema} from './auxiliary-schema.mjs';
import {initializeEngagementSchema,insertEngagementFixture,readEngagementSchema} from './engagement-schema.mjs';
import {initializeGasRankingSchema,insertGasRankingFixture,readGasRankingSchema} from './game-ranking-schema.mjs';
import {initializeWorldRankingSchema,insertWorldRankingFixture,readWorldRankingSchema} from './world-ranking-schema.mjs';
import {initializeGameSaveArchive,insertGameSaveFixture,readGameSaveArchive} from './game-save-archive.mjs';
import {initializeWorldSaveArchive,insertWorldSaveFixture,readWorldSaveArchive} from './world-save-archive.mjs';

const auxiliary=kind=>({
  init:db=>initializeAuxiliarySchema(db,kind),
  insert:(db,data)=>insertAuxiliaryRecords(db,kind,data),
  read:db=>readAuxiliarySchema(db,kind),
});
const registry=Object.freeze({
  links:{init:initializeLinkSchema,insert:insertRehearsalRecords,read:readLinkSchema},
  official:auxiliary('official'),
  trash:auxiliary('trash'),
  memos:auxiliary('memos'),
  engagement:{init:initializeEngagementSchema,insert:insertEngagementFixture,read:readEngagementSchema},
  gasRanking:{init:initializeGasRankingSchema,insert:insertGasRankingFixture,read:readGasRankingSchema},
  worldRanking:{init:initializeWorldRankingSchema,insert:insertWorldRankingFixture,read:readWorldRankingSchema},
  miniSaves:{init:initializeGameSaveArchive,insert:insertGameSaveFixture,read:readGameSaveArchive},
  worldSaves:{init:initializeWorldSaveArchive,insert:insertWorldSaveFixture,read:readWorldSaveArchive},
});
const kinds=Object.keys(registry);
const fileName=kind=>'rehearsal-'+kind+'.sqlite';
const files=kinds.map(fileName);
const manifestName='rehearsal-set.json',format='link-base-offline-rehearsal';
const maxFile=64*1024*1024,maxTotal=128*1024*1024,maxManifest=16384;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const timestamp=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
function absolute(path){
  if(typeof path!=='string'||!isAbsolute(path)||resolve(path)!==path||path===dirname(path))throw Error('Use a dedicated canonical absolute directory');
}
function privateStat(stat,isDir){
  if((isDir?!stat.isDirectory():!stat.isFile()||stat.nlink!==1)||(stat.mode&0o077)!==0||
     (process.getuid&&stat.uid!==process.getuid()))throw Error('Rehearsal paths must be private and owned by the current user');
}
function sourceDir(path){
  absolute(path);privateStat(lstatSync(path),true);
  if(realpathSync(path)!==path)throw Error('Symlink aliases are not supported');
}
function newDir(path){
  absolute(path);
  if(join(realpathSync(dirname(path)),basename(path))!==path)throw Error('Symlink aliases are not supported');
  mkdirSync(path,{mode:0o700}); // Fails on an existing path; never replaces it.
}
function separate(src,dst){
  const inside=(a,b)=>{const r=relative(a,b);return r===''||(r!=='..'&&!r.startsWith('../')&&!r.startsWith('..\\')&&!isAbsolute(r));};
  if(inside(src,dst)||inside(dst,src))throw Error('Rehearsal directories must be separate');
}
function inventory(dir,hasManifest,totalLimit=maxTotal){
  sourceDir(dir);
  const expected=hasManifest?[...files,manifestName]:files;
  const found=readdirSync(dir);
  if(found.length!==expected.length||!expected.every(f=>found.includes(f)))throw Error('Missing or unexpected rehearsal files (including SQLite sidecars)');
  let total=0;
  return files.map(name=>{
    const path=join(dir,name),stat=lstatSync(path);privateStat(stat,false);
    if(stat.size<1||stat.size>maxFile||(total+=stat.size)>totalLimit)throw Error('Rehearsal file size limit');
    const data=readFileSync(path);
    if(data.length!==stat.size)throw Error('Rehearsal file changed during read');
    return {name,size:data.length,sha256:createHash('sha256').update(data).digest('hex')};
  });
}
function readManifest(dir){
  const path=join(dir,manifestName),stat=lstatSync(path);privateStat(stat,false);
  if(stat.size<1||stat.size>maxManifest)throw Error('Invalid rehearsal manifest size');
  const manifest=JSON.parse(readFileSync(path,'utf8'));
  if(!exact(manifest,['format','version','createdAt','files'])||manifest.format!==format||manifest.version!==1||
     !timestamp(manifest.createdAt)||!Array.isArray(manifest.files)||manifest.files.length!==files.length||
     manifest.files.some((f,i)=>!exact(f,['name','size','sha256'])||f.name!==files[i]||!Number.isSafeInteger(f.size)||
       f.size<1||f.size>maxFile||typeof f.sha256!=='string'||!/^[a-f0-9]{64}$/.test(f.sha256)))throw Error('Invalid rehearsal manifest');
  return manifest;
}
function sameInventory(a,b){return a.length===b.length&&a.every((f,i)=>f.name===b[i].name&&f.size===b[i].size&&f.sha256===b[i].sha256);}
function crossCheck(data){
  // The engagement mirror must reference exactly the ordered active-link IDs.
  // Deleted items belong to Trash and must not simultaneously be active.
  const ids=data.links.map(r=>r.id),active=new Set(ids);
  if(data.engagement.linkIds.length!==ids.length||data.engagement.linkIds.some((id,i)=>id!==ids[i]))throw Error('Active link and engagement reference mismatch');
  if(data.trash.some(r=>active.has(r.id)))throw Error('Link appears in both active links and trash');
  if(!data.miniSaves||!data.worldSaves)throw Error('Missing game save fixture archive');
}
function inspectRecords(dir){
  const data={};
  for(const kind of kinds){
    const db=new DatabaseSync(join(dir,fileName(kind)),{readOnly:true});
    try{data[kind]=registry[kind].read(db);}
    finally{db.close();}
  }
  crossCheck(data);
  return {
    links:data.links.length,official:data.official.length,trash:data.trash.length,memos:data.memos.length,
    favorites:data.engagement.favorites.length,viewCounts:data.engagement.views.length,
    commonScores:data.gasRanking.length,worldPlayers:data.worldRanking.players.length,worldScores:data.worldRanking.scores.length,
    miniSaveFields:Object.keys(data.miniSaves.storage).length,miniTransferCodes:Object.keys(data.miniSaves.codes).length,
    worldSaves:Object.keys(data.worldSaves.storage).length,
  };
}
function verify(dir,manifest,hasManifest,totalLimit=maxTotal){
  const before=inventory(dir,hasManifest,totalLimit);
  if(!sameInventory(before,manifest.files))throw Error('Rehearsal checksum mismatch');
  const counts=inspectRecords(dir);
  if(!sameInventory(inventory(dir,hasManifest,totalLimit),before))throw Error('Rehearsal files changed during verification');
  return counts;
}
export function inspectRehearsalSet(dir,{maxTotalBytes=maxTotal}={}){
  if(!Number.isSafeInteger(maxTotalBytes)||maxTotalBytes<1||maxTotalBytes>maxTotal)throw Error('Invalid inspection size limit');
  sourceDir(dir);
  const manifest=readManifest(dir);
  const counts=verify(dir,manifest,true,maxTotalBytes);
  return {format,version:1,createdAt:manifest.createdAt,databases:files.length,counts};
}
function writeManifest(dir,manifest){
  writeFileSync(join(dir,manifestName),JSON.stringify(manifest,null,2)+'\n',{mode:0o600,flag:'wx'});
}
function cleanFailed(dir){
  // Only called after this operation exclusively creates its destination.
  // Preserve unrecognized files instead of deleting recursively.
  for(const name of [manifestName,...files,...files.flatMap(f=>['-journal','-wal','-shm'].map(s=>f+s))]){
    try{rmSync(join(dir,name),{force:true});}catch{}
  }
  // No recursive directory deletion. If cleanup cannot finish, leave the failed
  // directory for explicit review, not a usable validated set.
  try{rmdirSync(dir);}catch{}
}
export function createRehearsalSet(dir,data){
  if(!exact(data,kinds))throw Error('Complete fictional fixture set required');
  newDir(dir);
  try{
    for(const kind of kinds){
      const path=join(dir,fileName(kind));
      closeSync(openSync(path,'wx',0o600));
      const db=new DatabaseSync(path);
      try{
        db.exec('PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF;');
        registry[kind].init(db);registry[kind].insert(db,data[kind]);
      }finally{db.close();}
    }
    const manifest={format,version:1,createdAt:new Date().toISOString(),files:inventory(dir,false)};
    verify(dir,manifest,false);
    writeManifest(dir,manifest);
    return inspectRehearsalSet(dir);
  }catch(error){cleanFailed(dir);throw error;}
}
function copySet(src,dst){
  sourceDir(src);absolute(dst);separate(src,dst);
  const manifest=readManifest(src);
  verify(src,manifest,true);
  newDir(dst);
  try{
    for(const name of files)copyFileSync(join(src,name),join(dst,name),constants.COPYFILE_EXCL);
    verify(dst,manifest,false);
    verify(src,manifest,true);
    writeManifest(dst,manifest);
    return inspectRehearsalSet(dst);
  }catch(error){cleanFailed(dst);throw error;}
}
// Identical validation for backup and restore. The original set is never edited.
export const backupRehearsalSet=copySet;
export const restoreRehearsalSet=copySet;

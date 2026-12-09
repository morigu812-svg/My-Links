// Offline import of actual operator-exported core backup, not demo seeding.
// No network, credential transfer, automatic cutover or access-policy changes.
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {readFileSync,lstatSync,realpathSync,readdirSync,mkdirSync,openSync,closeSync,writeFileSync,rmSync,rmdirSync} from 'node:fs';
import {resolve,dirname,join,isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {LINK_FIELDS,initializeLinkSchema,insertRehearsalRecords,readLinkSchema} from './link-schema.mjs';
import {OFFICIAL_FIELDS,TRASH_FIELDS,MEMO_FIELDS,initializeAuxiliarySchema,insertAuxiliaryRecords,readAuxiliarySchema} from './auxiliary-schema.mjs';

import {normalizeEngagement,validateEngagement} from './core-engagement.mjs';
const engagementFile='engagement.json';
const stageFiles=version=>[...Object.values(specs).map(s=>s.file),...(version===2?[engagementFile]:[])];

const aux=kind=>({init:db=>initializeAuxiliarySchema(db,kind),insert:(db,rows)=>insertAuxiliaryRecords(db,kind,rows),read:db=>readAuxiliarySchema(db,kind)});
const specs=Object.freeze({
  Links:{fields:LINK_FIELDS,file:'links.sqlite',init:initializeLinkSchema,insert:insertRehearsalRecords,read:readLinkSchema},
  OfficialLinks:{fields:OFFICIAL_FIELDS,file:'official.sqlite',...aux('official')},
  Trash:{fields:TRASH_FIELDS,file:'trash.sqlite',...aux('trash')},
  Memos:{fields:MEMO_FIELDS,file:'memos.sqlite',...aux('memos')},
});
const names=Object.keys(specs),manifestName='core-stage.json',format='link-base-core-stage';
const maxInput=8*1024*1024,maxFile=24*1024*1024;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const iso=s=>typeof s==='string'&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s;
const flagKeys=new Set(['favorite','visibleToVisitors','isNew']);
const str=v=>String(v||'');
const filterKey=v=>String(v||'').normalize('NFKC').trim().toLowerCase().replace(/[\s\u3000]+/g,'').replace(/[‐‑‒–—−]/g,'-');
function excluded(v){
  if(v==null||v==='')return [];
  try{
    const array=JSON.parse(v);
    if(!Array.isArray(array)||array.length>50)throw Error();
    const result=new Map();
    for(const value of array){
      if(typeof value!=='string'||!value.trim()||value.trim().length>100)throw Error();
      result.set(filterKey(value.trim()),value.trim());
    }
    return [...result.values()];
  }catch{return null;}
}
function cell(v){return typeof v==='string'&&v.isWellFormed()&&!v.includes('\0')||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v);}
function normalizeTable(name,table){
  if(table===null&&name!=='Links')return [];
  const spec=specs[name];
  if(!Array.isArray(table)||table.length<1||table.length>1001||!Array.isArray(table[0])||table[0].length<1||table[0].length>32)throw Error('Invalid table dimensions: '+name);
  const headers=table[0],expected=spec.fields.map(f=>f[0]);
  const optional=name==='Links'?['非公開フィルター','サムネイルURL']:[];
  if(headers.some(h=>typeof h!=='string'||!expected.includes(h))||new Set(headers).size!==headers.length||
     expected.some(h=>!headers.includes(h)&&!optional.includes(h)))throw Error('Unsupported headers: '+name);
  const pos=new Map(headers.map((h,i)=>[h,i]));
  const records=[];
  for(let i=1;i<table.length;i++){
    const row=table[i];
    if(!Array.isArray(row)||row.length!==headers.length||!row.every(cell))throw Error('Invalid cell at '+name+' row '+(i+1));
    if(row.every(v=>v===''))continue; // Only entirely empty rows may be ignored.
    const record={};
    for(const [header,key] of spec.fields){
      const v=row[pos.get(header)]??'';
      if(flagKeys.has(key)){
        if(v!==''&&v!==true&&v!==false&&!['true','false'].includes(String(v).toLowerCase()))throw Error('Unrecognized flag at '+name+' row '+(i+1));
        record[key]=v===true||String(v).toLowerCase()==='true';
      }else if(key==='openMode'){
        const mode=String(v||'internal').toLowerCase();
        if(!['internal','external'].includes(mode))throw Error('Unrecognized open mode at '+name+' row '+(i+1));
        record[key]=mode;
      }else if(key==='excludedFilters')record[key]=excluded(v);
      else if(key==='kind')record[key]=String(v||'custom');
      else record[key]=str(v);
    }
    if(!record.id.trim())throw Error('Nonempty row without ID at '+name+' row '+(i+1));
    records.push(record);
  }
  if(name==='Trash')records.reverse();
  if(name==='Memos')records.sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)));
  return records;
}
function crossCheck(records){
  const ids=new Set(records.Links.map(x=>x.id));
  if(records.Trash.some(x=>ids.has(x.id)))throw Error('Active and trashed IDs overlap; reconcile the backup');
}
export function normalizeCoreSnapshot(snapshot){
  if(!snapshot||![1,2].includes(snapshot.version)||!exact(snapshot,['format','version','capturedAt','tables',...(snapshot.version===2?['engagement']:[])])||snapshot.format!=='link-base-core-backup'||
     !iso(snapshot.capturedAt)||!exact(snapshot.tables,names))throw Error('Invalid core backup format');
  const records=Object.fromEntries(names.map(n=>[n,normalizeTable(n,snapshot.tables[n])]));
  crossCheck(records);
  return {capturedAt:snapshot.capturedAt,absent:names.filter(n=>snapshot.tables[n]===null),records,...(snapshot.version===2?{engagement:normalizeEngagement(snapshot.engagement)}:{})};
}
function canonical(path){if(typeof path!=='string'||!isAbsolute(path)||resolve(path)!==path||path===dirname(path))throw Error('Use dedicated canonical absolute paths');}
function privatePath(path,directory=false){
  canonical(path);
  const stat=lstatSync(path);
  if((directory?!stat.isDirectory():!stat.isFile()||stat.nlink!==1)||(stat.mode&0o077)!==0||
      (process.getuid&&stat.uid!==process.getuid())||realpathSync(path)!==path)
    throw Error('Use private owned paths without symlinks');
  return stat;
}
function bytes(path,limit){
  const stat=privatePath(path);
  if(stat.size<1||stat.size>limit)throw Error('Unsupported file size');
  const buf=readFileSync(path);
  if(buf.length!==stat.size)throw Error('File changed while reading');
  return buf;
}
function parse(buf){try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buf));}catch{throw Error('Invalid UTF-8 JSON');}}
function inventory(directory,withManifest,version=1){
  privatePath(directory,true);
  const files=stageFiles(version);
  const expected=withManifest?[...files,manifestName]:files;
  const found=readdirSync(directory);
  if(found.length!==expected.length||!expected.every(f=>found.includes(f)))throw Error('Unexpected or missing stage files/SQLite sidecars');
  return files.map(name=>{const data=bytes(join(directory,name),maxFile);return {name,size:data.length,sha256:sha(data)};});
}
function recordsFromStage(directory){
  const result={};
  for(const name of names){
    const spec=specs[name],db=new DatabaseSync(join(directory,spec.file),{readOnly:true});
    try{db.exec('PRAGMA trusted_schema=OFF');result[name]=spec.read(db);}
    finally{db.close();}
  }
  crossCheck(result);
  return result;
}
function report(records,manifest,engagement){
  return {format,version:manifest.version,capturedAt:manifest.capturedAt,counts:Object.fromEntries(names.map(n=>[n,records[n].length])),
    missingSourceTables:manifest.absent.slice(),invalidExclusionRecords:records.Links.filter(r=>r.excludedFilters===null).length,
    active:false,...(engagement?{engagement:{favoriteCount:engagement.favorites.length,viewCount:engagement.views.length,favoritesPresent:engagement.favoritesPresent,viewsSource:engagement.viewsSource}}:{})};
}
function same(a,b){return JSON.stringify(a)===JSON.stringify(b);}
function verify(directory,manifest,withManifest,includeRecords=false){
  const before=inventory(directory,withManifest,manifest.version);
  if(!same(before,manifest.files))throw Error('Stage checksum mismatch');
  const records=recordsFromStage(directory);
  const engagement=manifest.version===2?validateEngagement(parse(bytes(join(directory,engagementFile),maxFile))):null;
  if(!same(before,inventory(directory,withManifest,manifest.version)))throw Error('Stage changed while inspecting');
  if(manifest.absent.some(n=>records[n].length!==0))throw Error('Missing table metadata mismatch');
  const summary=report(records,manifest,engagement);
  return includeRecords?{summary,records,engagement}:summary;
}
export function loadVerifiedCoreStage(directory){
  privatePath(directory,true);
  const m=parse(bytes(join(directory,manifestName),16384));
  if(!exact(m,['format','version','capturedAt','sourceSha256','absent','files'])||m.format!==format||![1,2].includes(m.version)||
     !iso(m.capturedAt)||typeof m.sourceSha256!=='string'||!/^[a-f0-9]{64}$/.test(m.sourceSha256)||
     !Array.isArray(m.absent)||!m.absent.every(n=>n!=='Links'&&names.includes(n))||new Set(m.absent).size!==m.absent.length||
     !Array.isArray(m.files)||m.files.length!==stageFiles(m.version).length||m.files.some((f,i)=>!exact(f,['name','size','sha256'])||
       f.name!==stageFiles(m.version)[i]||!Number.isSafeInteger(f.size)||f.size<1||f.size>maxFile||typeof f.sha256!=='string'||!/^[a-f0-9]{64}$/.test(f.sha256)))throw Error('Invalid stage manifest');
  return verify(directory,m,true,true);
}
export function inspectCoreStage(directory){return loadVerifiedCoreStage(directory).summary;}
export function importCoreBackup(source,directory){
  const original=bytes(source,maxInput),normalized=normalizeCoreSnapshot(parse(original));
  canonical(directory);
  if(realpathSync(dirname(directory))!==dirname(directory))throw Error('Symlink destination parent');
  mkdirSync(directory,{mode:0o700}); // exclusively create, no overwrite
  try{
    for(const name of names){
      const spec=specs[name],path=join(directory,spec.file);
      closeSync(openSync(path,'wx',0o600));
      const db=new DatabaseSync(path);
      try{
        db.exec('PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF;');
        spec.init(db);spec.insert(db,normalized.records[name]);
      }finally{db.close();}
    }
    if(sha(bytes(source,maxInput))!==sha(original))throw Error('Source changed during import');
    const version=normalized.engagement?2:1;
    if(normalized.engagement)writeFileSync(join(directory,engagementFile),JSON.stringify(normalized.engagement),{mode:0o600,flag:'wx'});
    const manifest={format,version,capturedAt:normalized.capturedAt,sourceSha256:sha(original),absent:normalized.absent,files:inventory(directory,false,version)};
    verify(directory,manifest,false);
    writeFileSync(join(directory,manifestName),JSON.stringify(manifest,null,2)+'\n',{mode:0o600,flag:'wx'});
    return inspectCoreStage(directory);
  }catch(error){
    for(const name of [...names.flatMap(n=>['','-journal','-wal','-shm'].map(s=>specs[n].file+s)),engagementFile,manifestName]){
      try{rmSync(join(directory,name),{force:true});}catch{}
    }
    try{rmdirSync(directory);}catch{}
    throw error;
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [command,...args]=process.argv.slice(2);
  try{
    if(command==='import'&&args.length===2)console.log(JSON.stringify(importCoreBackup(...args),null,2));
    else if(command==='inspect'&&args.length===1)console.log(JSON.stringify(inspectCoreStage(args[0]),null,2));
    else throw Error('Usage: core-import.mjs import PRIVATE_JSON NEW_DIRECTORY | inspect DIRECTORY');
  }catch(error){
    // Do not dump raw spreadsheet records, stack traces, or source paths.
    console.error('Core migration stopped: '+(error.code?'filesystem/database error':error.message));
    process.exitCode=1;
  }
}

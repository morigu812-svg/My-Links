// Recovery export from an already verified, private SQLite backup.
 // Produces a private legacy-format JSON for reconciliation, never writes to Sheets.
import {DatabaseSync} from 'node:sqlite';
import {isDeepStrictEqual} from 'node:util';
import {lstatSync,realpathSync,openSync,closeSync,writeFileSync,fsyncSync,rmSync} from 'node:fs';
import {resolve,dirname,join,isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {inspectCoreBackup} from './core-backup.mjs';
import {normalizeCoreSnapshot} from './legacy/core-import.mjs';
import {readEngagement} from './legacy/core-engagement.mjs';
import {LINK_FIELDS} from './legacy/link-schema.mjs';
import {OFFICIAL_FIELDS,TRASH_FIELDS,MEMO_FIELDS} from './legacy/auxiliary-schema.mjs';

const fields={Links:LINK_FIELDS,OfficialLinks:OFFICIAL_FIELDS,Trash:TRASH_FIELDS,Memos:MEMO_FIELDS};
const maxInput=8*1024*1024;
function privateDestination(path){
  if(typeof path!=='string'||!isAbsolute(path)||resolve(path)!==path)throw Error('Canonical absolute private path required');
  const parent=dirname(path),stat=lstatSync(parent);
  if(!stat.isDirectory()||realpathSync(parent)!==parent||(stat.mode&0o077)!==0||
      (process.getuid&&stat.uid!==process.getuid()))throw Error('Private owned destination required');
}
export function buildRecoverySnapshot(directory){
  const manifest=inspectCoreBackup(directory);
  const db=new DatabaseSync(join(directory,'core.sqlite'),{readOnly:true});
  let snapshot,records,engagement;
  try{
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; BEGIN;');
    records=Object.fromEntries(Object.keys(fields).map(n=>[
      n,db.prepare('SELECT body FROM core_records WHERE collection=? ORDER BY position').all(n).map(r=>JSON.parse(r.body))
    ]));
    records.Memos.sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)));
    engagement=readEngagement(db);
    const tables={};
    for(const [name,definition] of Object.entries(fields)){
      const values=name==='Trash'?records[name].slice().reverse():records[name];
      tables[name]=[definition.map(f=>f[0]),...values.map(r=>definition.map(([,key])=>
        key==='excludedFilters'?JSON.stringify(r[key]):r[key]))];
    }
    snapshot={format:'link-base-core-backup',version:engagement.ready?2:1,capturedAt:manifest.createdAt,tables};
    if(engagement.ready)snapshot.engagement={
      favorites:[['利用者','リンクID'],...engagement.favorites.map(r=>[r.profile,r.linkId])],
      views:[['リンクID','閲覧数','公開'],...engagement.views.map(r=>[r.id,r.count,r.public])],
      viewsSource:'LinkViewCounts',
    };
    db.exec('COMMIT;');
  }finally{db.close();}
  if(!isDeepStrictEqual(inspectCoreBackup(directory),manifest))throw Error('Backup changed during recovery export');
  const normalized=normalizeCoreSnapshot(snapshot);
  if(!isDeepStrictEqual(normalized.records,records))throw Error('Recovery record conversion mismatch');
  if(engagement.ready&&(!isDeepStrictEqual(normalized.engagement.favorites,engagement.favorites)||
      !isDeepStrictEqual(normalized.engagement.views,engagement.views)))throw Error('Recovery engagement conversion mismatch');
  return snapshot;
}
export function exportCoreRecovery(directory,destination){
  privateDestination(destination);
  const snapshot=buildRecoverySnapshot(directory),json=JSON.stringify(snapshot);
  if(Buffer.byteLength(json)>maxInput)throw Error('Recovery export exceeds compatible legacy format size');
  let fd;
  try{fd=openSync(destination,'wx',0o600);}catch(error){throw error;}
  try{writeFileSync(fd,json+'\n');fsyncSync(fd);closeSync(fd);fd=undefined;}
  catch(error){try{if(fd!==undefined)closeSync(fd);}catch{}try{rmSync(destination,{force:true});}catch{}throw error;}
  const n=normalizeCoreSnapshot(snapshot);
  return {version:snapshot.version,capturedAt:snapshot.capturedAt,
    counts:Object.fromEntries(Object.keys(fields).map(k=>[k,n.records[k].length])),
    ...(n.engagement?{favoriteCount:n.engagement.favorites.length,viewCount:n.engagement.views.length}:{}),
    automaticRollback:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    if(process.argv.length!==4)throw Error('Usage: core-recovery.mjs VERIFIED_BACKUP NEW_PRIVATE_JSON');
    console.log(JSON.stringify(exportCoreRecovery(process.argv[2],process.argv[3]),null,2));
  }catch(error){console.error('Recovery export stopped. Verify backup, destination, and supported size.');process.exitCode=1;}
}

// Offline rehearsal for a private operator-exported version-2 spreadsheet snapshot.
// Does not start an HTTP server, create a credential, change any live configuration,
// read a production service, or activate a database as the authoritative store.
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {lstatSync,realpathSync,mkdirSync,readFileSync,writeFileSync,readdirSync,rmSync} from 'node:fs';
import {dirname,resolve,join,isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual as equal} from 'node:util';
import {importCoreBackup,loadVerifiedCoreStage,normalizeCoreSnapshot} from '../legacy/core-import.mjs';
import {readEngagement} from '../legacy/core-engagement.mjs';
import {activateCoreStage,inspectCoreDatabase} from '../core-store.mjs';
import {backupCoreDatabase,inspectCoreBackup,restoreCoreDatabase} from '../core-backup.mjs';
import {buildRecoverySnapshot} from '../core-recovery.mjs';

const names=['Links','OfficialLinks','Trash','Memos'];
const orderViews=views=>views.slice().sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
function canonical(path){
  if(typeof path!=='string'||!isAbsolute(path)||resolve(path)!==path||path===dirname(path))throw Error('Canonical private path required');
}
function owned(path,directory=false){
  canonical(path);const s=lstatSync(path);
  if(realpathSync(path)!==path||(directory?!s.isDirectory():!s.isFile()||s.nlink!==1)||(s.mode&0o077)!==0||
    (process.getuid&&s.uid!==process.getuid()))throw Error('Private owned path required');
  return s;
}
function readPrivate(path,max){
  const before=owned(path);
  if(before.size<1||before.size>max)throw Error('Unsupported private file size');
  const bytes=readFileSync(path),after=owned(path);
  if(bytes.length!==before.size||before.size!==after.size||before.ino!==after.ino||before.mtimeMs!==after.mtimeMs)
    throw Error('Private file changed');
  return bytes;
}
function compareEngagement(actual,expected){
  if(!actual.ready||actual.favoritesPresent!==expected.favoritesPresent||actual.viewsSource!==expected.viewsSource||
    !equal(actual.favorites,expected.favorites)||!equal(orderViews(actual.views),orderViews(expected.views)))
    throw Error('Engagement data mismatch');
}
function compareDb(path,stage,expectedStatus){
  const before=inspectCoreDatabase(path);
  if(!equal(before,expectedStatus)||before.capturedAt!==stage.summary.capturedAt||!before.engagement.ready||
    before.engagement.clickEvents!==0||!equal(before.counts,stage.summary.counts))
    throw Error('Database metadata mismatch');
  const db=new DatabaseSync(path,{readOnly:true});
  try{
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; BEGIN;');
    for(const name of names){
      const rows=db.prepare('SELECT body FROM core_records WHERE collection=? ORDER BY position').all(name).map(r=>JSON.parse(r.body));
      if(name==='Memos')rows.sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt)));
      if(!equal(rows,stage.records[name]))throw Error('Core record mismatch: '+name);
    }
    compareEngagement(readEngagement(db),stage.engagement);
    if(db.prepare('SELECT count(*) AS n FROM core_receipts').get().n!==0)throw Error('Unexpected mutation receipt');
    db.exec('COMMIT;');
  }finally{db.close();}
  if(!equal(inspectCoreDatabase(path),before))throw Error('Database changed during rehearsal');
}
function verifyData(directory){
  owned(directory,true);
  const stage=loadVerifiedCoreStage(join(directory,'stage'));
  if(stage.summary.version!==2||!stage.engagement)throw Error('Version-2 snapshot required');
  const backup=inspectCoreBackup(join(directory,'backup'));
  const primary=join(directory,'core.sqlite'),restored=join(directory,'restore-check.sqlite');
  compareDb(primary,stage,backup.status);
  compareDb(restored,stage,backup.status);
  const restoredBytes=readPrivate(restored,32*1024*1024);
  if(restoredBytes.length!==backup.database.size||hash(restoredBytes)!==backup.database.sha256)throw Error('Restored database checksum mismatch');
  // Independently verify that the backup can be converted back to legacy records.
  // Missing-source and aggregate-provenance flags are retained in the SQLite stage,
  // not the recovery JSON representation.
  const recovery=normalizeCoreSnapshot(buildRecoverySnapshot(join(directory,'backup')));
  if(!equal(recovery.records,stage.records)||!equal(recovery.engagement.favorites,stage.engagement.favorites)||
    !equal(orderViews(recovery.engagement.views),orderViews(stage.engagement.views)))
    throw Error('Recovery round-trip mismatch');
  const s=stage.summary;
  return {
    format:'link-base-core-data-rehearsal',version:1,capturedAt:s.capturedAt,
    counts:s.counts,favoriteCount:s.engagement.favoriteCount,viewCount:s.engagement.viewCount,
    missingSourceTables:s.missingSourceTables,invalidExclusionRecords:s.invalidExclusionRecords,
    favoritesPresent:s.engagement.favoritesPresent,viewsSource:s.engagement.viewsSource,
    fullRecordComparison:true,backupAndRestoreVerified:true,recoveryRoundTripVerified:true,
    reviewRequired:s.missingSourceTables.length>0||s.invalidExclusionRecords>0||!s.engagement.favoritesPresent||s.engagement.viewsSource==='none',
    liveDataActivated:false,liveChecksRequired:true
  };
}
export function verifyCoreDataRehearsal(directory){
  owned(directory,true);
  const expected=['backup','core.sqlite','restore-check.sqlite','stage','summary.json'].sort();
  if(!equal(readdirSync(directory).sort(),expected))throw Error('Unexpected rehearsal contents');
  const stored=JSON.parse(readPrivate(join(directory,'summary.json'),65536).toString('utf8'));
  const report=verifyData(directory);
  if(!equal(stored,report))throw Error('Rehearsal report mismatch');
  return report;
}
export function prepareCoreDataRehearsal(source,destination){
  canonical(source);canonical(destination);owned(dirname(source),true);owned(dirname(destination),true);
  const original=readPrivate(source,8*1024*1024);
  const decoded=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(original));
  const normalized=normalizeCoreSnapshot(decoded);
  if(decoded.version!==2||!normalized.engagement)throw Error('Version-2 snapshot required');
  mkdirSync(destination,{mode:0o700}); // exclusively create; never replace an existing result
  try{
    const stage=join(destination,'stage'),primary=join(destination,'core.sqlite'),backup=join(destination,'backup');
    importCoreBackup(source,stage);
    const imported=loadVerifiedCoreStage(stage);
    if(!equal(imported.records,normalized.records)||!equal(imported.engagement,normalized.engagement)||
      imported.summary.capturedAt!==normalized.capturedAt||!equal(imported.summary.missingSourceTables,normalized.absent)||
      !readPrivate(source,8*1024*1024).equals(original))throw Error('Source data changed during import');
    // This creates a new private SQLite file, not a deployment or live activation.
    activateCoreStage(stage,primary);
    backupCoreDatabase(primary,backup);
    restoreCoreDatabase(backup,join(destination,'restore-check.sqlite'));
    const report=verifyData(destination);
    writeFileSync(join(destination,'summary.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});
    return verifyCoreDataRehearsal(destination);
  }catch(error){rmSync(destination,{recursive:true,force:true});throw error;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const [op,...args]=process.argv.slice(2);
    if(op==='prepare'&&args.length===2)console.log(JSON.stringify(prepareCoreDataRehearsal(...args),null,2));
    else if(op==='verify'&&args.length===1)console.log(JSON.stringify(verifyCoreDataRehearsal(...args),null,2));
    else throw Error('Usage: core-data-rehearsal.mjs prepare PRIVATE_JSON NEW_PRIVATE_DIR | verify PRIVATE_DIR');
  }catch{
    // Do not print paths, record contents, browser identifiers, or raw error stacks.
    console.error('CORE DATA REHEARSAL STOPPED: review the private export, schema, size, permissions and checksums. No deployment was performed.');
    process.exitCode=1;
  }
}

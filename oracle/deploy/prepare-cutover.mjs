// One offline preparation command for the real application release and the six
// already supported primary collections. Never deploys or opens a network port.
import {randomBytes,createHash} from 'node:crypto';
import {lstatSync,realpathSync,mkdirSync,writeFileSync,rmSync,readFileSync,readdirSync,openSync,readSync,closeSync} from 'node:fs';
import {dirname,resolve,join,isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {importCoreBackup,inspectCoreStage} from '../legacy/core-import.mjs';
import {activateCoreStage,inspectCoreDatabase} from '../core-store.mjs';
import {backupCoreDatabase,restoreCoreDatabase,inspectCoreBackup} from '../core-backup.mjs';
import {prepareRelease,verifyRelease} from './release.mjs';

function privateParent(path){
  if(typeof path!=='string'||!isAbsolute(path)||resolve(path)!==path||dirname(path)===path)throw Error('Canonical absolute paths required');
  const parent=dirname(path),s=lstatSync(parent);
  if(!s.isDirectory()||realpathSync(parent)!==parent||(s.mode&0o077)!==0||
    (process.getuid&&s.uid!==process.getuid()))throw Error('Use a private operator-owned destination parent');
}
function privateWrite(path,value){writeFileSync(path,value,{mode:0o600,flag:'wx'});}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function privateFile(path,max){
  privateParent(path);
  const s=lstatSync(path);
  if(!s.isFile()||s.nlink!==1||realpathSync(path)!==path||(s.mode&0o077)!==0||
    (process.getuid&&s.uid!==process.getuid())||s.size<1||s.size>max)throw Error('Invalid private cutover file');
  return s;
}
function fingerprint(path){
  const limit=2*1024*1024*1024,s=privateFile(path,limit);
  const h=createHash('sha256'),buf=Buffer.allocUnsafe(1024*1024),fd=openSync(path,'r');
  let total=0;
  try{
    for(;;){
      const n=readSync(fd,buf,0,buf.length,null);
      if(!n)break;
      total+=n;
      if(total>limit)throw Error('Cutover database exceeds size limit');
      h.update(buf.subarray(0,n));
    }
  }finally{closeSync(fd);}
  const after=privateFile(path,limit);
  if(total!==s.size||after.size!==s.size||after.mtimeMs!==s.mtimeMs||after.ino!==s.ino)throw Error('Cutover file changed');
  return {size:total,sha256:h.digest('hex')};
}
function smallText(path){
  privateFile(path,65536);
  return readFileSync(path,'utf8');
}
// Read-only verification of a FRESH, DISABLED preparation. Never use on a
// running/activated database. The report must not include configuration secrets.
export function verifyPreparedCutover(directory){
  privateParent(join(directory,'summary.json'));
  const entries=['backup','core.sqlite','gas-properties.json','oracle.env','release','restore-check.sqlite','stage','summary.json'].sort();
  if(!same(readdirSync(directory).sort(),entries))throw Error('Unexpected cutover contents');
  const summary=JSON.parse(smallText(join(directory,'summary.json')));
  if(summary.format!=='link-base-cutover-preparation'||summary.version!==2||
    summary.activated!==false||summary.liveChecksRequired!==true||
    summary.backupAndRestoreVerified!==true||summary.releaseVerified!==true)throw Error('Not a fresh cutover preparation');
  const release=verifyRelease(join(directory,'release'));
  if(summary.commit!==release.commit||summary.publicFiles!==release.publicFiles||
    summary.bridgeSourceAllowsOrigin!==release.bridgeSourceAllowsOrigin)throw Error('Release report mismatch');
  const stage=inspectCoreStage(join(directory,'stage'));
  const db=join(directory,'core.sqlite'),restored=join(directory,'restore-check.sqlite');
  const backup=inspectCoreBackup(join(directory,'backup'));
  const before=fingerprint(db);
  if(!same(before,summary.primaryDatabase)||!same(fingerprint(restored),backup.database))throw Error('Cutover database checksum mismatch');
  const status=inspectCoreDatabase(db);
  if(!same(status,backup.status)||!same(status,inspectCoreDatabase(restored))||
    !same(status.counts,summary.counts)||!same(status.engagement,summary.engagement)||
    !same(status.counts,stage.counts)||status.capturedAt!==stage.capturedAt||
    !same(stage.missingSourceTables,summary.missingSourceTables)||stage.version!==2||
    status.engagement.ready!==true||!same(fingerprint(db),before))throw Error('Cutover data report mismatch');
  const gas=JSON.parse(smallText(join(directory,'gas-properties.json')));
  if(!gas||typeof gas!=='object'||Array.isArray(gas)||Object.keys(gas).length!==6||
    gas.ORACLE_CORE_ENABLED!=='0'||gas.ORACLE_CORE_ENGAGEMENT_ENABLED!=='0'||
    gas.ORACLE_CORE_API_ORIGIN!==release.origin||gas.ORACLE_CORE_DATASET_ID!==status.datasetId||
    !/^linkbase-core-[a-f0-9]{24}$/.test(gas.ORACLE_CORE_ISSUER||'')||
    !/^[a-f0-9]{64}$/.test(gas.ORACLE_CORE_SHARED_KEY||''))throw Error('GAS configuration mismatch');
  const expected=environmentText({ORACLE_CORE_ENABLED:'0',ORACLE_CORE_DB:db,
    ORACLE_CORE_DATASET_ID:status.datasetId,ORACLE_CORE_ISSUER:gas.ORACLE_CORE_ISSUER,
    ORACLE_CORE_SHARED_KEY:gas.ORACLE_CORE_SHARED_KEY});
  if(smallText(join(directory,'oracle.env'))!==expected)throw Error('Oracle configuration mismatch');
  return {ok:true,commit:release.commit,counts:status.counts,engagement:status.engagement,
    missingSourceTables:stage.missingSourceTables,activated:false,liveChecksRequired:true};
}
function environmentText(variables){
  const quote=value=>'"'+String(value).replace(/\\/g,'\\\\').replace(/"/g,'\\"').replace(/\$/g,'\\
  privateParent(destination);
  if(/[\r\n]/.test(destination))throw Error('Invalid destination');
  let u;
  try{u=new URL(origin);}catch{throw Error('Exact HTTPS origin required');}
  if(u.protocol!=='https:'||u.origin!==origin)throw Error('Exact HTTPS origin required');
  mkdirSync(destination,{mode:0o700});
  try{
    const stage=join(destination,'stage'),db=join(destination,'core.sqlite'),backup=join(destination,'backup'),restored=join(destination,'restore-check.sqlite');
    const imported=importCoreBackup(source,stage);
    if(imported.version!==2||!imported.engagement)throw Error('Use the combined version 2 export; do not activate an incomplete snapshot');
    const activation=activateCoreStage(stage,db);
    if(!activation.engagement.ready)throw Error('Engagement not migrated');
    const archived=backupCoreDatabase(db,backup);
    const recovery=restoreCoreDatabase(backup,restored);
    if(JSON.stringify(archived.status)!==JSON.stringify(recovery)||JSON.stringify(inspectCoreDatabase(db))!==JSON.stringify(recovery))
      throw Error('Backup recovery did not preserve the source');
    // Keep the verified restore as a separate private database. It is not active.
    const release=prepareRelease(join(destination,'release'),origin);
    verifyRelease(join(destination,'release'));
    const issuer='linkbase-core-'+randomBytes(12).toString('hex'),key=randomBytes(32).toString('hex');
    const variables={
      ORACLE_CORE_ENABLED:'0',ORACLE_CORE_DB:db,ORACLE_CORE_DATASET_ID:activation.datasetId,
      ORACLE_CORE_ISSUER:issuer,ORACLE_CORE_SHARED_KEY:key,
    };
    // EnvironmentFile quoting: absolute paths may contain spaces, but not line breaks.
    const quote=value=>'"'+String(value).replace(/\\/g,'\\\\').replace(/"/g,'\\"').replace(/\$/g,'\\$').replace(/\x60/g,'\\\x60')+'"';
    privateWrite(join(destination,'oracle.env'),Object.entries(variables).map(([k,v])=>k+'='+quote(v)).join('\n')+'\n');
    privateWrite(join(destination,'gas-properties.json'),JSON.stringify({
      ORACLE_CORE_ENABLED:'0',ORACLE_CORE_ENGAGEMENT_ENABLED:'0',ORACLE_CORE_API_ORIGIN:origin,
      ORACLE_CORE_DATASET_ID:activation.datasetId,ORACLE_CORE_ISSUER:issuer,ORACLE_CORE_SHARED_KEY:key,
    },null,2)+'\n');
    const summary={
      format:'link-base-cutover-preparation',version:2,commit:release.commit,
      primaryDatabase:fingerprint(db),
      counts:activation.counts,engagement:activation.engagement,missingSourceTables:activation.missingSourceTables,
      backupAndRestoreVerified:true,releaseVerified:true,bridgeSourceAllowsOrigin:release.bridgeSourceAllowsOrigin,
      publicFiles:release.publicFiles,activated:false,
      remainingDependencies:['existing GAS authentication and remaining sheets','existing chat/notice/survey services and attachment storage','existing game ranking and browser-save storage'],
      liveChecksRequired:true,
    };
    privateWrite(join(destination,'summary.json'),JSON.stringify(summary,null,2)+'\n');
    verifyPreparedCutover(destination);
    return summary;
  }catch(error){
    rmSync(destination,{recursive:true,force:true});
    throw error;
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    if(process.argv.length===4&&process.argv[2]==='verify')console.log(JSON.stringify(verifyPreparedCutover(process.argv[3]),null,2));
    else if(process.argv.length===5)console.log(JSON.stringify(prepareCutover(process.argv[2],process.argv[3],process.argv[4]),null,2));
    else throw Error('Usage: prepare-cutover.mjs PRIVATE_EXPORT_JSON NEW_PRIVATE_DIR HTTPS_ORIGIN | verify PRIVATE_PREPARATION');
  }catch(error){console.error('Cutover preparation stopped; no deployment was performed. Check the private input, file paths, source commit and database validation.');process.exitCode=1;}
}
).replace(/\x60/g,'\\\x60')+'"';
  return Object.entries(variables).map(([k,v])=>k+'='+quote(v)).join('\n')+'\n';
}
export function prepareCutover(source,destination,origin){
  privateParent(destination);
  if(/[\r\n]/.test(destination))throw Error('Invalid destination');
  let u;
  try{u=new URL(origin);}catch{throw Error('Exact HTTPS origin required');}
  if(u.protocol!=='https:'||u.origin!==origin)throw Error('Exact HTTPS origin required');
  mkdirSync(destination,{mode:0o700});
  try{
    const stage=join(destination,'stage'),db=join(destination,'core.sqlite'),backup=join(destination,'backup'),restored=join(destination,'restore-check.sqlite');
    const imported=importCoreBackup(source,stage);
    if(imported.version!==2||!imported.engagement)throw Error('Use the combined version 2 export; do not activate an incomplete snapshot');
    const activation=activateCoreStage(stage,db);
    if(!activation.engagement.ready)throw Error('Engagement not migrated');
    const archived=backupCoreDatabase(db,backup);
    const recovery=restoreCoreDatabase(backup,restored);
    if(JSON.stringify(archived.status)!==JSON.stringify(recovery)||JSON.stringify(inspectCoreDatabase(db))!==JSON.stringify(recovery))
      throw Error('Backup recovery did not preserve the source');
    // Keep the verified restore as a separate private database. It is not active.
    const release=prepareRelease(join(destination,'release'),origin);
    verifyRelease(join(destination,'release'));
    const issuer='linkbase-core-'+randomBytes(12).toString('hex'),key=randomBytes(32).toString('hex');
    const variables={
      ORACLE_CORE_ENABLED:'0',ORACLE_CORE_DB:db,ORACLE_CORE_DATASET_ID:activation.datasetId,
      ORACLE_CORE_ISSUER:issuer,ORACLE_CORE_SHARED_KEY:key,
    };
    // EnvironmentFile quoting: absolute paths may contain spaces, but not line breaks.
    privateWrite(join(destination,'oracle.env'),environmentText(variables));
    privateWrite(join(destination,'gas-properties.json'),JSON.stringify({
      ORACLE_CORE_ENABLED:'0',ORACLE_CORE_ENGAGEMENT_ENABLED:'0',ORACLE_CORE_API_ORIGIN:origin,
      ORACLE_CORE_DATASET_ID:activation.datasetId,ORACLE_CORE_ISSUER:issuer,ORACLE_CORE_SHARED_KEY:key,
    },null,2)+'\n');
    const summary={
      format:'link-base-cutover-preparation',version:1,commit:release.commit,
      counts:activation.counts,engagement:activation.engagement,missingSourceTables:activation.missingSourceTables,
      backupAndRestoreVerified:true,releaseVerified:true,bridgeSourceAllowsOrigin:release.bridgeSourceAllowsOrigin,
      publicFiles:release.publicFiles,activated:false,
      remainingDependencies:['existing GAS authentication and remaining sheets','existing chat/notice/survey services and attachment storage','existing game ranking and browser-save storage'],
      liveChecksRequired:true,
    };
    privateWrite(join(destination,'summary.json'),JSON.stringify(summary,null,2)+'\n');
    return summary;
  }catch(error){
    rmSync(destination,{recursive:true,force:true});
    throw error;
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    if(process.argv.length!==5)throw Error('Usage: prepare-cutover.mjs PRIVATE_EXPORT_JSON NEW_PRIVATE_DIR HTTPS_ORIGIN');
    console.log(JSON.stringify(prepareCutover(process.argv[2],process.argv[3],process.argv[4]),null,2));
  }catch(error){console.error('Cutover preparation stopped; no deployment was performed. Check the private input, file paths, source commit and database validation.');process.exitCode=1;}
}

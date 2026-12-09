// One offline preparation command for the real application release and the six
// already supported primary collections. Never deploys or opens a network port.
import {randomBytes} from 'node:crypto';
import {lstatSync,realpathSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {dirname,resolve,join,isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {importCoreBackup} from '../legacy/core-import.mjs';
import {activateCoreStage,inspectCoreDatabase} from '../core-store.mjs';
import {backupCoreDatabase,restoreCoreDatabase} from '../core-backup.mjs';
import {prepareRelease,verifyRelease} from './release.mjs';

function privateParent(path){
  if(typeof path!=='string'||!isAbsolute(path)||resolve(path)!==path||dirname(path)===path)throw Error('Canonical absolute paths required');
  const parent=dirname(path),s=lstatSync(parent);
  if(!s.isDirectory()||realpathSync(parent)!==parent||(s.mode&0o077)!==0||
    (process.getuid&&s.uid!==process.getuid()))throw Error('Use a private operator-owned destination parent');
}
function privateWrite(path,value){writeFileSync(path,value,{mode:0o600,flag:'wx'});}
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
    const quote=value=>'"'+String(value).replace(/\\/g,'\\\\').replace(/"/g,'\\"').replace(/\$/g,'\\$').replace(/\x60/g,'\\\x60')+'"';
    privateWrite(join(destination,'oracle.env'),Object.entries(variables).map(([k,v])=>k+'='+quote(v)).join('\n')+'\n');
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

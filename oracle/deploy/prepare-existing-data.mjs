// Source-only packaging for an authorized existing-data deployment.
// Keep the existing production storage, auth, communication routes and settings.
// Never fetch live data, read credentials, change a deployment, or publish an artifact.
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync,lstatSync,realpathSync,readdirSync,rmSync} from 'node:fs';
import {dirname,resolve,join,isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual as equal} from 'node:util';
import {prepareRelease,verifyRelease} from './release.mjs';

const flags=Object.freeze({ORACLE_CORE_ENABLED:'0',ORACLE_CORE_ENGAGEMENT_ENABLED:'0',ORACLE_MIGRATION_CHECK_ENABLED:'0'});
const preflightSource=new URL('../legacy/ExistingDataCheck.gs',import.meta.url);
function privateDirectory(path){
  if(!isAbsolute(path)||resolve(path)!==path||path===dirname(path))throw Error('Canonical private path required');
  const s=lstatSync(path);
  if(!s.isDirectory()||realpathSync(path)!==path||(s.mode&0o077)!==0||(process.getuid&&s.uid!==process.getuid()))throw Error('Private directory required');
}
function smallFile(path,max=65536){
  const s=lstatSync(path);
  if(!s.isFile()||s.nlink!==1||realpathSync(path)!==path||s.size<1||s.size>max||(s.mode&0o077)!==0||(process.getuid&&s.uid!==process.getuid()))throw Error('Private regular file required');
  return readFileSync(path);
}
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const write=(path,value)=>writeFileSync(path,value,{mode:0o600,flag:'wx'});
function report(release,bytes){
  return {format:'link-base-existing-data-release',version:1,mode:'existing-data',commit:release.commit,
    publicFiles:release.publicFiles,originalBackendPackaged:true,preflightSHA256:hash(bytes),
    expectedMigrationFlags:flags,liveApplicationVerified:false,deployed:false};
}
export function verifyExistingDataRelease(directory){
  privateDirectory(directory);
  const expected=['ExistingDataCheck.gs','expected-disabled-flags.json','release','summary.json'].sort();
  if(!equal(readdirSync(directory).sort(),expected))throw Error('Unexpected existing-data preparation contents');
  const release=verifyRelease(join(directory,'release'));
  if(release.origin!==null||release.activated!==false)throw Error('Unexpected release configuration');
  const bytes=smallFile(join(directory,'ExistingDataCheck.gs'));
  if(!bytes.equals(readFileSync(preflightSource)))throw Error('Preflight source mismatch');
  if(!equal(JSON.parse(smallFile(join(directory,'expected-disabled-flags.json')).toString('utf8')),flags))throw Error('Expected flags mismatch');
  const actual=report(release,bytes),stored=JSON.parse(smallFile(join(directory,'summary.json')).toString('utf8'));
  if(!equal(stored,actual))throw Error('Existing-data summary mismatch');
  return actual;
}
export function prepareExistingDataRelease(directory){
  if(!isAbsolute(directory)||resolve(directory)!==directory||directory===dirname(directory))throw Error('Canonical destination required');
  privateDirectory(dirname(directory));
  mkdirSync(directory,{mode:0o700});
  try{
    const release=prepareRelease(join(directory,'release'));
    const bytes=readFileSync(preflightSource);
    write(join(directory,'ExistingDataCheck.gs'),bytes);
    // These are expectations only, never a replacement for the live project properties.
    write(join(directory,'expected-disabled-flags.json'),JSON.stringify(flags,null,2)+'\n');
    const summary=report(release,bytes);
    write(join(directory,'summary.json'),JSON.stringify(summary,null,2)+'\n');
    return verifyExistingDataRelease(directory);
  }catch(error){rmSync(directory,{recursive:true,force:true});throw error;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const [op,path,...rest]=process.argv.slice(2);
    if(rest.length||!path||!['prepare','verify'].includes(op))throw Error('Usage: prepare-existing-data.mjs prepare NEW_PRIVATE_DIR | verify PRIVATE_DIR');
    console.log(JSON.stringify(op==='prepare'?prepareExistingDataRelease(path):verifyExistingDataRelease(path),null,2));
  }catch(error){console.error('Existing-data source preparation stopped: '+error.message);process.exitCode=1;}
}

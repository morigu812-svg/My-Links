// Explicitly enabled, admin-only synthetic rehearsal inspection provider.
// A worker keeps file hashing and synchronous SQLite reads off the HTTP loop.
// No request supplies a directory, query, filename or record payload.
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {isAbsolute,resolve,dirname} from 'node:path';
import {inspectRehearsalSet} from './legacy/rehearsal-set.mjs';

const COUNT_KEYS=Object.freeze(['links','official','trash','memos','favorites','viewCounts','commonScores',
  'worldPlayers','worldScores','miniSaveFields','miniTransferCodes','worldSaves']);
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const iso=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
export function normalizeRehearsalReport(report){
  if(!exact(report,['format','version','createdAt','databases','counts','checkedAt'])||
     report.format!=='link-base-offline-rehearsal'||report.version!==1||report.databases!==9||
     !iso(report.createdAt)||!iso(report.checkedAt)||!exact(report.counts,COUNT_KEYS)||
     !COUNT_KEYS.every(k=>Number.isSafeInteger(report.counts[k])&&report.counts[k]>=0&&report.counts[k]<=10000))
    throw Error('Invalid rehearsal report');
  return {format:report.format,version:1,createdAt:report.createdAt,databases:9,checkedAt:report.checkedAt,
    counts:Object.fromEntries(COUNT_KEYS.map(k=>[k,report.counts[k]]))};
}
if(!isMainThread){
  try{parentPort.postMessage({ok:true,report:normalizeRehearsalReport({...inspectRehearsalSet(workerData.directory,{maxTotalBytes:24*1024*1024}),checkedAt:new Date().toISOString()})});}
  catch{parentPort.postMessage({ok:false});}
}
function inspect(directory){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL(import.meta.url),{workerData:{directory},resourceLimits:{maxOldGenerationSizeMb:128}});
    let done=false;
    const finish=(error,result)=>{
      if(done)return;done=true;clearTimeout(timer);
      // Release the worker before allowing the next inspection to start.
      worker.terminate().catch(()=>{}).then(()=>{
        if(error)reject(Error('Rehearsal inspection unavailable'));else resolve(result);
      });
    };
    const timer=setTimeout(()=>finish(true),5000);
    worker.once('error',()=>finish(true));
    worker.once('exit',()=>finish(true));
    worker.once('message',message=>{
      try{
        if(message?.ok!==true)throw Error('Inspection failed');
        finish(false,normalizeRehearsalReport(message.report));
      }catch{finish(true);}
    });
  });
}
export function createRehearsalStatus(directory){
  if(typeof directory!=='string'||!isAbsolute(directory)||resolve(directory)!==directory||directory===dirname(directory))
    throw Error('DEMO_REHEARSAL_DIR must be a dedicated canonical absolute directory');
  let pending=null,last=null,expires=0;
  return async function read(){
    if(pending)return pending;
    if(Date.now()<expires){
      if(last===null)throw Error('Rehearsal inspection unavailable');
      return normalizeRehearsalReport(last);
    }
    pending=inspect(directory).then(report=>{
      last=report;return normalizeRehearsalReport(report);
    },()=>{
      last=null;throw Error('Rehearsal inspection unavailable');
    }).finally(()=>{expires=Date.now()+5000;pending=null;});
    return pending;
  };
}

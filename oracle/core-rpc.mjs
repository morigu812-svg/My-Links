import {createHmac,timingSafeEqual} from 'node:crypto';
import {openCoreStore,isCoreOperation,CoreError} from './core-store.mjs';

// Trusted GAS service only. No browser login endpoint, role selection, password,
// token exchange, public CORS or arbitrary URL/SQL forwarding.
export const coreRpcPath='/api/v1/linkbase/core/rpc';
const audience='linkbase-oracle-core-v1';
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const validIssuer=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{8,80}$/.test(v);
const validKey=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const failure=(status,error)=>[status,{ok:false,error}];
const maxBody=256*1024;
async function readEnvelope(req){
  if(!/^application\/json(?:\s*;.*)?$/i.test(req.headers['content-type']||''))return failure(415,'invalid_body');
  if(req.headers['content-encoding']!==undefined)return failure(415,'invalid_body');
  const chunks=[];let size=0;
  for await(const chunk of req.iterator({destroyOnReturn:false})){
    size+=chunk.length;
    if(size>maxBody){req.resume();return failure(413,'invalid_body');}
    chunks.push(chunk);
  }
  try{
    const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
    if(!exact(body,['payload','signature'])||typeof body.payload!=='string'||body.payload.length>maxBody||
      typeof body.signature!=='string'||!/^[a-f0-9]{64}$/.test(body.signature))return failure(400,'invalid_body');
    return body;
  }catch{return failure(400,'invalid_body');}
}
export function createCoreRpc({store,issuer,key,now=Date.now}={}){
  if(!store||typeof store.execute!=='function'||!/^[a-f0-9]{32}$/.test(store.datasetId)||!validIssuer(issuer)||!validKey(key))
    throw Error('Invalid core RPC configuration');
  const seen=new Map();
  return async req=>{
    if(req.headers.origin!==undefined)return failure(403,'server_only');
    if(req.method!=='POST')return failure(405,'method_not_allowed');
    const envelope=await readEnvelope(req);
    if(Array.isArray(envelope))return envelope;
    const signature=createHmac('sha256',key).update(envelope.payload,'utf8').digest();
    if(!timingSafeEqual(signature,Buffer.from(envelope.signature,'hex')))return failure(401,'invalid_signature');
    let proof;
    try{proof=JSON.parse(envelope.payload);}catch{return failure(400,'invalid_proof');}
    if(!exact(proof,['v','aud','iss','datasetId','iat','nonce','op','args'])||proof.v!==1||proof.aud!==audience||
      proof.iss!==issuer||proof.datasetId!==store.datasetId||!Number.isSafeInteger(proof.iat)||
      typeof proof.nonce!=='string'||!/^[a-f0-9]{32}$/.test(proof.nonce)||typeof proof.op!=='string'||!isCoreOperation(proof.op)||
      !proof.args||typeof proof.args!=='object'||Array.isArray(proof.args))return failure(400,'invalid_proof');
    const time=now();
    if(Math.abs(time-proof.iat)>30000)return failure(401,'expired_proof');
    for(const [n,expires] of seen)if(expires<time)seen.delete(n);
    if(seen.has(proof.nonce))return failure(409,'replayed_request');
    if(seen.size>=4096)return failure(503,'request_capacity');
    seen.set(proof.nonce,time+61000);
    try{
      const result=store.execute(proof.op,proof.args,{nonce:proof.nonce,time});
      return [200,{ok:true,v:1,datasetId:store.datasetId,nonce:proof.nonce,op:proof.op,result}];
    }catch(error){
      if(error instanceof CoreError){
        const status={invalid_input:400,not_found:404,id_in_trash:409,id_in_links:409,replayed_request:409,event_conflict:409,engagement_not_ready:409,request_capacity:503}[error.code];
        if(status)return failure(status,error.code);
      }
      return failure(500,'core_operation_failed');
    }
  };
}
export function coreRpcFromEnv(env){
  if(env.ORACLE_CORE_ENABLED!=='1')return null;
  if(!validIssuer(env.ORACLE_CORE_ISSUER)||!validKey(env.ORACLE_CORE_SHARED_KEY)||
      !/^[a-f0-9]{32}$/.test(env.ORACLE_CORE_DATASET_ID||'')||!env.ORACLE_CORE_DB)
    throw Error('Incomplete core RPC configuration');
  // Keep the active service and the earlier test proof on distinct credentials.
  if(env.ORACLE_MIGRATION_CHECK_ENABLED==='1'&&env.ORACLE_MIGRATION_SHARED_KEY===env.ORACLE_CORE_SHARED_KEY)
    throw Error('Core and migration-check keys must be distinct');
  const store=openCoreStore(env.ORACLE_CORE_DB);
  try{
    if(store.datasetId!==env.ORACLE_CORE_DATASET_ID)throw Error('Wrong core dataset');
    return {handler:createCoreRpc({store,issuer:env.ORACLE_CORE_ISSUER,key:env.ORACLE_CORE_SHARED_KEY}),close:()=>store.close()};
  }catch(error){store.close();throw error;}
}

import { createHmac, timingSafeEqual } from 'node:crypto';

// Read-only proof of a legacy GAS authorization/data check, not a login or token exchange.
export const migrationCheckPath='/api/v1/linkbase/migration/check';
const audience='linkbase-oracle-migration-check-v1';
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const fail=(status,error)=>[status,{ok:false,error}];
const validIssuer=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{8,80}$/.test(v);
const validKey=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const validCount=v=>Number.isSafeInteger(v)&&v>=0&&v<=1000000;

async function readEnvelope(req){
  if(!/^application\/json(?:\s*;.*)?$/i.test(req.headers['content-type']||''))return fail(415,'invalid_body');
  const chunks=[];let size=0;
  for await(const chunk of req.iterator({destroyOnReturn:false})){
    size+=chunk.length;
    if(size>4096){req.resume();return fail(413,'invalid_body');}
    chunks.push(chunk);
  }
  let envelope;
  try{envelope=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{return fail(400,'invalid_body');}
  if(!exact(envelope,['payload','signature'])||typeof envelope.payload!=='string'||envelope.payload.length>1024||
     typeof envelope.signature!=='string'||!/^[a-f0-9]{64}$/.test(envelope.signature))return fail(400,'invalid_body');
  return envelope;
}

export function createMigrationCheck({issuer,key,now=Date.now}={}){
  if(!validIssuer(issuer)||!validKey(key))throw Error('Invalid migration check configuration');
  // The check issues no credential and persists no authorization state.
  // Replay protection is local to one running instance; use a single instance for testing.
  const seen=new Map();
  return async req=>{
    if(req.headers.origin!==undefined)return fail(403,'server_only');
    if(req.method!=='POST')return fail(405,'method_not_allowed');
    const envelope=await readEnvelope(req);
    if(Array.isArray(envelope))return envelope;
    const expected=createHmac('sha256',key).update(envelope.payload,'utf8').digest();
    if(!timingSafeEqual(expected,Buffer.from(envelope.signature,'hex')))return fail(401,'invalid_proof');
    let proof;
    try{proof=JSON.parse(envelope.payload);}catch{return fail(400,'invalid_proof');}
    if(!exact(proof,['v','aud','iss','iat','nonce','role','expiresAt','gate','linkCount','categoryCount'])||
       proof.v!==1||proof.aud!==audience||proof.iss!==issuer||
       !Number.isSafeInteger(proof.iat)||!Number.isSafeInteger(proof.expiresAt)||
       typeof proof.nonce!=='string'||!/^[a-f0-9]{32}$/.test(proof.nonce)||
       !['visitor','admin'].includes(proof.role)||!['ready','terms','profile','reply'].includes(proof.gate)||
       (proof.role==='admin'&&proof.gate!=='ready')||!validCount(proof.linkCount)||!validCount(proof.categoryCount)||
       (proof.gate!=='ready'&&(proof.linkCount!==0||proof.categoryCount!==0)))return fail(400,'invalid_proof');
    const time=now();
    if(Math.abs(time-proof.iat)>30000||proof.expiresAt<=time||proof.expiresAt<=proof.iat)return fail(401,'expired_proof');
    for(const [nonce,deadline] of seen)if(deadline<time)seen.delete(nonce);
    if(seen.has(proof.nonce))return fail(409,'replayed_proof');
    if(seen.size>=1024)return fail(503,'proof_capacity');
    seen.set(proof.nonce,time+61000);
    return [200,{ok:true,service:'linkbase',migrationCheck:true,role:proof.role,expiresAt:proof.expiresAt,
      gate:proof.gate,linkCount:proof.linkCount,categoryCount:proof.categoryCount}];
  };
}

export function migrationCheckFromEnv(env){
  if(env.ORACLE_MIGRATION_CHECK_ENABLED!=='1')return null;
  return createMigrationCheck({issuer:env.ORACLE_MIGRATION_ISSUER,key:env.ORACLE_MIGRATION_SHARED_KEY});
}

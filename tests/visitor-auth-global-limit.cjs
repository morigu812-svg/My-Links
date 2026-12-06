const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const source=fs.readFileSync(path.join(__dirname,'../Code.gs'),'utf8');
const start=source.indexOf('function verifyVisitorPassword_('),end=source.indexOf('\n}',start)+2;
assert.ok(start>=0&&end>start);
const values=new Map(),cache={get:key=>values.get(key)||null,put:(key,value)=>values.set(key,value),remove:key=>values.delete(key)};
let next=0,now=Date.now();
const ctx={Date:{now:()=>now},PropertiesService:{getScriptProperties:()=>({getProperty:()=> 'correct'})},
 getAuthRateState_:()=>({key:'rotating-user-'+(++next),cache}),
 LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
 Utilities:{DigestAlgorithm:{SHA_256:1},computeDigest:()=>[]},securityEvent_(){}};
const verify=new Function('ctx','with(ctx){'+source.slice(start,end)+';return verifyVisitorPassword_}')(ctx);
for(let i=0;i<120;i++)assert.throws(()=>verify('wrong-'+i,'',false),/違います/);
assert.throws(()=>verify('correct','',false),/上限/,'rotating a caller key cannot bypass the shared cap');
now+=900001;
assert.doesNotThrow(()=>verify('correct','',false),'a lock expires after 15 minutes');
console.log('PASS global visitor guess cap across changing GAS user keys');

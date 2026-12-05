const fs=require('node:fs'),path=require('node:path');
function run(gs){
 const assert=(v,m)=>{if(!v)throw Error(m)};
 const extract=n=>{const a=gs.indexOf('function '+n+'('),b=gs.indexOf('\n}',a);assert(a>=0&&b>a,n);return gs.slice(a,b+2)};
 const cache=new Map();let now=1000000,sessions=0;
 const ctx={PropertiesService:{getScriptProperties:()=>({getProperty:()=> 'dummy-password'})},getAuthRateState_:()=>({key:'rate',cache:{get:k=>cache.get(k),put:(k,v)=>cache.set(k,v),remove:k=>cache.delete(k)}}),LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},Date:{now:()=>now},Utilities:{DigestAlgorithm:{SHA_256:1},computeDigest:(_,s)=>Array.from({length:32},(_,i)=>(s.charCodeAt(i%s.length)+i)&255)},securityEvent_:()=>{},parallelVisitorLoginKey_:()=> 'attempt',createVisitorSession_:()=>{sessions++;return {ok:true}},privateChatBrowserId_:s=>s==='a'.repeat(64)?'valid-inbox':'',supabaseChatMode_:()=> 'supabase',supabaseChatRequest_:()=>[{inbox:'valid-inbox'}],isVisitorBanned_:()=>true,visitorDowntimeState_:()=>({active:true}),visitorWarning_:()=>({message:'dummy-warning'}),requireLinkViewer_:()=>{throw Error('no session')},validStaffBrowserId_:id=>/^staff-[0-9a-f]{32}$/.test(id),activityActor_:()=>({verifiedStaff:true,identityId:staffId})};
 const names=['verifyVisitorPassword_','authenticateVisitor','hasVisitorStatusProof_','checkViewerSession','verifyAdminDeviceContext_','requireStaffIdentity_'];
 const api=new Function('ctx','with(ctx){'+names.map(extract).join('\n')+';return {'+names.join(',')+'}}')(ctx);
 function rejects(fn,m){let failed=false;try{fn()}catch(_){failed=true}assert(failed,m);}
 for(let i=0;i<5;i++)rejects(()=>api.authenticateVisitor('wrong','browser123','',{}),'wrong password');
 rejects(()=>api.authenticateVisitor('dummy-password','browser123','',{}),'sixth request locked');assert(sessions===0,'no session during lock');
 now+=900001;assert(api.authenticateVisitor('dummy-password','browser123','',{}).ok,'recovery after lock');
 rejects(()=>api.verifyVisitorPassword_('wrong','attempt',true),'speculation rejected');rejects(()=>api.verifyVisitorPassword_('wrong','attempt',false),'matching auth rejected');assert(JSON.parse(cache.get('rate')).count===1,'parallel attempt deduplicated');
 const unverified=api.checkViewerSession('','browser123','b'.repeat(64));assert(!unverified.banned&&!unverified.warning&&!unverified.downtime,'no private status without proof');
 const verified=api.checkViewerSession('','browser123','a'.repeat(64));assert(verified.banned&&verified.warning.message==='dummy-warning','verified status retained');
 assert(!api.checkViewerSession('','browser123').warning,'legacy unauthenticated status is neutral');
 const proof='1'.repeat(64),staffId='staff-'+ctx.Utilities.computeDigest(1,proof).map(b=>(b&255).toString(16).padStart(2,'0')).join('').slice(0,32);
 assert(api.verifyAdminDeviceContext_({browserId:staffId,identityId:staffId,staffProof:proof}).verifiedStaff,'valid identity');
 rejects(()=>api.verifyAdminDeviceContext_({browserId:staffId,identityId:staffId,staffProof:'2'.repeat(64)}),'cannot claim another identity');
 rejects(()=>api.requireStaffIdentity_('dummy-token','staff-'+'a'.repeat(32)),'cross-identity operation denied');
 assert(api.requireStaffIdentity_('dummy-token',staffId)===staffId,'correct identity accepted');
 assert(!api.verifyAdminDeviceContext_({browserId:staffId,identityId:staffId}).verifiedStaff,'legacy claimed identity not trusted');
 return 'PASS visitor rate lockout, expiry, parallel deduplication, private status and staff identity';
}
if(require.main===module)console.log(run(fs.readFileSync(path.join(__dirname,'..','Code.gs'),'utf8')));
module.exports=run;

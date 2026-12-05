const fs=require('node:fs'),path=require('node:path');
function run(gs,js){
 const assert=(v,m)=>{if(!v)throw Error(m)};
 const extract=(s,n,indent='')=>{const a=s.indexOf(indent+'function '+n+'('),b=s.indexOf('\n'+indent+'}',a);assert(a>=0&&b>a,n);return s.slice(a,b+indent.length+2)};
 const digest=s=>Array.from({length:32},(_,i)=>(s.charCodeAt(i%s.length)+i)&255);
 const hex=b=>b.map(x=>x.toString(16).padStart(2,'0')).join('');
 const verify=new Function('Utilities',extract(gs,'verifyAdminDeviceContext_')+';return verifyAdminDeviceContext_;')({DigestAlgorithm:{SHA_256:1},computeDigest:(_,s)=>digest(s)});
 const proof='1'.repeat(64),id='staff-'+hex(digest(proof)).slice(0,32),legacy='staff-'+'a'.repeat(32),context={browserId:legacy,identityId:legacy,verifiedIdentityId:id,staffProof:proof};
 assert(verify(context).identityId===id,'only verified identity');
 assert(!verify({browserId:id,identityId:id}).verifiedStaff,'no proof no staff identity');
 let blocked=false;try{verify({...context,verifiedIdentityId:legacy})}catch(_){blocked=true}assert(blocked,'mismatched proof denied');
 const mem=new Map(),ctx={staffIdentityMode:'',staffBrowserId:'',staffDeviceProof:'',staffBrowserPattern:/^staff-[0-9a-f]{32}$/,adminSession:{setItem:(k,v)=>mem.set(k,v)},STAFF_SESSION_ID_KEY:'id',STAFF_SESSION_MODE_KEY:'mode'};
 const apply=new Function('ctx','with(ctx){'+extract(js,'applyStaffLoginIdentity','  ')+';return applyStaffLoginIdentity;}')(ctx);
 apply({},context);assert(ctx.staffBrowserId===legacy&&ctx.staffIdentityMode==='legacy','legacy preserved');
 apply({staffIdentityVersion:1,staffIdentityId:id},context);assert(ctx.staffBrowserId===id&&ctx.staffDeviceProof===proof,'verified identity used');
 apply({staffIdentityVersion:1,staffIdentityId:''},context);assert(!ctx.staffBrowserId&&!ctx.staffDeviceProof,'no fallback on new GAS');
 blocked=false;try{apply({staffIdentityVersion:1,staffIdentityId:legacy},context)}catch(_){blocked=true}assert(blocked,'mismatched result denied');
 return 'PASS legacy/verified identity compatibility and no privilege fallback';
}
console.log(run(fs.readFileSync(path.join(__dirname,'../Code.gs'),'utf8'),fs.readFileSync(path.join(__dirname,'../admin-page.js'),'utf8')));

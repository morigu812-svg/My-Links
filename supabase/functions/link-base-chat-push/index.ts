import webpush from "npm:web-push@3.6.7";
const base=Deno.env.get("SUPABASE_URL")!;
const service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const anon=Deno.env.get("SUPABASE_ANON_KEY")!;
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json","Cache-Control":"no-store"};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:cors});
async function rpc(name:string,body:Record<string,unknown>,token?:string){
 const key=token?anon:service;
 const r=await fetch(base+"/rest/v1/rpc/link_base_push_"+name,{method:"POST",headers:{apikey:key,Authorization:"Bearer "+(token||service),"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(6000)});
 if(!r.ok)throw Error("RPC failed");return r.json();
}
const validChannel=(role:unknown,channel:unknown)=>role==="admin"&&(channel==="staff"||channel==="personal")||role==="visitor"&&channel==="personal";
const validRevoke=(x:unknown)=>typeof x==="string"&&/^[0-9a-f]{64}$/.test(x);
function safeEndpoint(value:unknown){
 if(typeof value!=="string"||value.length>2048)return false;
 try{const u=new URL(value),h=u.hostname;
 return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&!u.hash&&u.pathname!=="/"&&
 (h==="fcm.googleapis.com"||h==="updates.push.services.mozilla.com"||h==="push.services.mozilla.com"||h.endsWith(".push.apple.com")||h.endsWith(".notify.windows.com"));
 }catch{return false;}
}
function validSubscription(s:any){
 return s&&safeEndpoint(s.endpoint)&&typeof s.keys?.p256dh==="string"&&/^B[A-Za-z0-9_-]{86}$/.test(s.keys.p256dh)&&
 typeof s.keys?.auth==="string"&&/^[A-Za-z0-9_-]{22}$/.test(s.keys.auth);
}
async function dispatch(secret:string){
 if(!validRevoke(secret))return reply({error:"unauthorized"},401);
 const candidate=webpush.generateVAPIDKeys();
 const keys=await rpc("worker_key",{secret_arg:secret,public_arg:candidate.publicKey,private_arg:candidate.privateKey});
 if(!keys?.publicKey||!keys?.privateKey)return reply({error:"unauthorized"},401);
 const jobs=await rpc("claim",{});
 let sent=0,failed=0;
 for(let i=0;i<jobs.length;i+=5){
 await Promise.all(jobs.slice(i,i+5).map(async(job:any)=>{
 let outcome="failed";
 try{
  const subscription={endpoint:job.endpoint,keys:{p256dh:job.p256dh,auth:job.auth}};
  if(!validChannel(job.role,job.channel)||!validSubscription(subscription))outcome="gone";
  else{
   // The database returns preview text only for the authorized recipient's opt-in.
   const preview=typeof job.preview==="string"?Array.from(job.preview).slice(0,181).join(""):"";
   await webpush.sendNotification(subscription,JSON.stringify({kind:"lb-chat-device-v1",role:job.role,channel:job.channel,...(preview?{preview}:{})}),
   {vapidDetails:{subject:"https://github.com/morigu812-svg/My-Links",publicKey:keys.publicKey,privateKey:keys.privateKey},TTL:120,urgency:"high",timeout:5000});
   outcome="sent";sent++;
  }
 }catch(e:any){const code=Number(e?.statusCode||0);outcome=code===404||code===410?"gone":!code||code===429||code>=500?"retry":"failed";failed++;}
 await rpc("finish",{job_arg:job.job,attempt_arg:job.attempt,outcome_arg:outcome}).catch(()=>{});
 }));
 }
 return reply({ok:true,claimed:jobs.length,sent,failed});
}
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return reply({error:"method"},405);
 try{
  if(Number(req.headers.get("content-length")||0)>8192)return reply({error:"request too large"},413);
  const raw=await req.text();if(raw.length>8192)return reply({error:"request too large"},413);
  const b=JSON.parse(raw);
  if(b.action==="dispatch")return await dispatch(req.headers.get("x-lb-push-secret")||"");
  if(b.action==="revoke"){
   if(!validRevoke(b.revokeKey))return reply({error:"invalid request"},400);
   await rpc("revoke",{revoke_arg:b.revokeKey});return reply({ok:true});
  }
  if(!validChannel(b.role,b.channel))return reply({error:"invalid channel"},400);
  const token=req.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if(!token)return reply({error:"unauthorized"},401);
  const identity=await rpc("identity",{role_arg:b.role,channel_arg:b.channel},token).catch(()=>null);
  if(typeof identity!=="string"||!identity)return reply({error:"unauthorized"},403);
  if(b.action==="key"){
   const publicKey=await rpc("public_key",{});
   return typeof publicKey==="string"?reply({publicKey}):reply({error:"not ready"},503);
  }
  if(b.action==="preview"){
   if(typeof b.showPreview!=="boolean"||!validRevoke(b.revokeKey))return reply({error:"invalid preview setting"},400);
   const result=await rpc("set_preview",{role_arg:b.role,channel_arg:b.channel,identity_arg:identity,revoke_arg:b.revokeKey,show_arg:b.showPreview});
   return typeof result?.showPreview==="boolean"?reply({ok:true,showPreview:result.showPreview}):reply({error:"subscription not active"},409);
  }
  if(b.action!=="register"||!validSubscription(b.subscription)||!validRevoke(b.revokeKey))return reply({error:"invalid subscription"},400);
  const result=await rpc("register",{role_arg:b.role,channel_arg:b.channel,identity_arg:identity,
   endpoint_arg:b.subscription.endpoint,key_arg:b.subscription.keys.p256dh,auth_arg:b.subscription.keys.auth,revoke_arg:b.revokeKey});
  return reply({ok:true,expiresAt:result.expiresAt,showPreview:result.showPreview===true});
 }catch{return reply({error:"push service unavailable"},503);}
});

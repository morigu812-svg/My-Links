'use strict';
// Dedicated, opt-in router runtime. Never serve Render API credentials to the browser.
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const ROOT=path.resolve(__dirname,'..');
const TARGETS=Object.freeze(Array.from({length:6},(_,i)=>'https://link-base'+(i+1)+'.onrender.com'));
const ENTRY_ALLOWED=['https://my-links-test.onrender.com','https://my-links-phdf.onrender.com','https://my-links-fzej.onrender.com'];
const HOUR=3600000,GB=1000000000,MARKER='LINK_BASE_ROUTING_RECEIVER_V4';
const CACHE_MS=5*60000,RECEIVER_CACHE_MS=15000,HANDOFF_MS=90000,MAX_CIPHER=700000,MAX_RELAY_BYTES=8000000;
const env=process.env;
function split(s){return String(s||'').split(',').map(x=>x.trim()).filter(Boolean)}
function origin(s){try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password&&u.pathname==='/'&&!u.search&&!u.hash?u.origin:null}catch{return null}}
function configuration(){
 const entries=split(env.ROUTER_ENTRY_ORIGINS||ENTRY_ALLOWED[0]);
 if(entries.some(x=>!ENTRY_ALLOWED.includes(x)))throw Error('Invalid entry origin');
 const publicValue=env.ROUTER_PUBLIC_ORIGIN||env.RENDER_EXTERNAL_URL||'';
 const publicOrigin=publicValue?origin(publicValue):null;
 if(publicValue&&!publicOrigin)throw Error('ROUTER_PUBLIC_ORIGIN must be an HTTPS origin');
 const keys=[...new Set(split(env.RENDER_ROUTER_API_KEYS||env.RENDER_API_KEY))];
 const budgets=JSON.parse(env.ROUTER_WORKSPACE_BUDGETS_GB||'{}');
 if(!budgets||Array.isArray(budgets)||typeof budgets!=='object'||Object.entries(budgets).some(([k,v])=>!/^(tea|usr)-[a-z0-9]+$/.test(k)||typeof v!=='number'||!Number.isFinite(v)||v<=0))throw Error('Invalid workspace budget configuration');
 const reserve=Number(env.ROUTER_RESERVE_GB||'0.5')*GB;
 if(!Number.isFinite(reserve)||reserve<0)throw Error('Invalid reserve');
 return {entries,publicOrigin,keys,budgets,reserve};
}
function monthStart(now){const d=new Date(now);return Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1)}
function bytes(value,unit){
 if(typeof value!=='number'||!Number.isFinite(value)||value<0)throw Error('Invalid bandwidth number');
 const u=String(unit||'').toLowerCase().trim();
 const mult={b:1,byte:1,bytes:1,kb:1000,mb:1000000,gb:GB,tb:1000*GB,kib:1024,mib:1048576,gib:1073741824,tib:1099511627776}[u];
 if(!mult)throw Error('Unknown bandwidth unit');
 const n=value*mult;if(!Number.isFinite(n))throw Error('Bandwidth overflow');return n;
}
// The official bandwidth endpoint returns hourly usage amounts, not a cumulative counter.
// Reject ambiguous/missing data rather than treating it as zero.
function sumMetric(raw,start,end,id,maxAge=4*HOUR){
 if(!Array.isArray(raw)||!raw.length)throw Error('Missing bandwidth series');
 let series=raw.filter(s=>Array.isArray(s.labels)&&s.labels.some(l=>['resource','service'].includes(l.field)&&l.value===id));
 if(!series.length&&raw.length===1&&Array.isArray(raw[0].labels)&&!raw[0].labels.some(l=>['resource','service'].includes(l.field)))series=raw;
 if(series.length!==1)throw Error('Ambiguous bandwidth series');
 const s=series[0];if(!Array.isArray(s.values)||!s.values.length)throw Error('Missing bandwidth values');
 let total=0;const seen=new Set(),included=[];
 for(const p of s.values){
  const t=Date.parse(p.timestamp);
  if(!Number.isFinite(t)||seen.has(t))throw Error('Invalid/duplicate bandwidth hour');
  seen.add(t);
  // Timestamp is the end of the measurement window. Exclude the previous month's closing sample.
  if(t<=start||t>end)continue;
  total+=bytes(p.value,p.unit||s.unit);included.push(t);
 }
 if(!included.length||!Number.isFinite(total))throw Error('Invalid bandwidth total');
 const latest=Math.max(...included);
 if(latest<end-maxAge||latest<=start)throw Error('Bandwidth data stale or missing this month');
 return {total,latest};
}
function bandwidthMargin(budget,total,latest,now){
 const delayed=now-latest>4*HOUR;
 // Keep an additional 20% of the monthly budget in reserve during reporting gaps.
 const remaining=Math.max(0,budget-total-(delayed?budget*0.2:0));
 return {remaining,delayed};
}
function pick(nodes,reserve,excluded=''){
 return nodes.filter(x=>TARGETS.includes(x.origin)&&x.origin!==excluded&&x.ready&&Number.isFinite(x.remaining)&&x.remaining>reserve)
   .sort((a,b)=>Number(!!a.delayed)-Number(!!b.delayed)||b.remaining-a.remaining||a.origin.localeCompare(b.origin))[0]||null;
}
async function api(key,endpoint,params={}){
 const u=new URL('https://api.render.com/v1/'+endpoint);
 for(const [k,v] of Object.entries(params))if(v!==undefined)u.searchParams.set(k,String(v));
 const r=await fetch(u,{headers:{Authorization:'Bearer '+key,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error('Render API '+r.status);
 return r.json();
}
async function list(key,endpoint,params={}){
 const rows=[];let cursor;
 for(let i=0;i<40;i++){
  const page=await api(key,endpoint,{...params,limit:100,cursor});
  if(!Array.isArray(page))throw Error('Invalid list response');
  rows.push(...page);
  if(page.length<100)return rows;
  const next=page.at(-1)?.cursor;if(!next||next===cursor)throw Error('Invalid pagination');
  cursor=next;
 }
 throw Error('Too many pages');
}
async function mapLimit(items,n,fn){
 const out=new Array(items.length);let i=0;
 await Promise.all(Array.from({length:Math.min(n,items.length)},async()=>{while(i<items.length){const k=i++;out[k]=await fn(items[k])}}));
 return out;
}
async function health(o,receiver=false,routerOrigin=null){
 try{
  const url=o+(receiver?'/routing-receive.html':'/');
  const res=await fetch(url,{method:receiver?'GET':'HEAD',redirect:'error',signal:AbortSignal.timeout(6000),headers:{'Cache-Control':'no-cache'}});
  if(!res.ok)return false;
  if(!receiver)return true;
  if(!routerOrigin)return false;
  const config=await fetch(o+'/routing-config.js',{redirect:'error',signal:AbortSignal.timeout(6000),headers:{'Cache-Control':'no-cache'}});
  if(!config.ok||Number(config.headers.get('content-length')||0)>4096)return false;
  const configText=await config.text();
  if(configText.length>4096||!configText.includes('window.LINK_BASE_ROUTER_ORIGIN='+JSON.stringify(routerOrigin)+';'))return false;
  const reader=res.body.getReader(),decoder=new TextDecoder();let chunk='',size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>32768)return false;chunk+=decoder.decode(value,{stream:true});if(chunk.includes(MARKER))return true}return false}
  finally{await reader.cancel().catch(()=>{})}
 }catch{return false}
}
// Log only fixed categories and non-secret identifiers. Never log credentials or response bodies.
function failureCode(e){
 const m=String(e?.message||'');
 if(/^Render API [1-5][0-9]{2}$/.test(m))return m.replaceAll(' ','_');
 if(['Invalid list response','Invalid pagination','Too many pages','Invalid service listing','Missing bandwidth series','Ambiguous bandwidth series','Missing bandwidth values','Invalid/duplicate bandwidth hour','Invalid bandwidth total','Bandwidth data stale or missing this month','Invalid bandwidth number','Unknown bandwidth unit','Bandwidth overflow'].includes(m))return m.toLowerCase().replace(/[^a-z0-9]+/g,'_');
 return e?.name==='TimeoutError'||e?.name==='AbortError'?'request_timeout':'request_failed';
}
function diagnostic(event,fields){console.warn('[router] '+JSON.stringify({event,...fields}))}
async function discover(cfg,now=Date.now()){
 if(!cfg.keys.length)throw Error('router_credentials_missing');
 if(!Object.keys(cfg.budgets).length)throw Error('router_budgets_missing');
 // List services directly, without requiring a separate /owners permission.
 const start=monthStart(now),groupsByOwner=new Map();
 // Quiet sites can have sparse hourly samples. Never infer a zero from a missing series.
 const maxAge=24*HOUR;
 await mapLimit(cfg.keys,3,async key=>{
  const slot=cfg.keys.indexOf(key)+1;
  try{
   const rows=await list(key,'services',{includePreviews:false});
   const services=rows.map(x=>x.service);
   if(services.some(s=>!s||!s.ownerId||!s.id))throw Error('Invalid service listing');
   const grouped=new Map();
   for(const s of services){
    if(!Object.hasOwn(cfg.budgets,s.ownerId))continue;
    if(!grouped.has(s.ownerId))grouped.set(s.ownerId,[]);
    grouped.get(s.ownerId).push(s);
   }
   for(const [owner,visible] of grouped){
    if(!groupsByOwner.has(owner))groupsByOwner.set(owner,[]);
    groupsByOwner.get(owner).push({key,slot,services:visible});
   }
   diagnostic('key_service_listing',{slot,matchedWorkspaces:grouped.size});
  }catch(e){diagnostic('key_service_listing_failed',{slot,reason:failureCode(e)})}
 });
 for(const owner of Object.keys(cfg.budgets)){
  if(!groupsByOwner.has(owner))diagnostic('workspace_not_visible',{workspace:owner});
 }
 const groups=await mapLimit([...groupsByOwner],3,async ([owner,access])=>{
  const byId=new Map();
  for(const a of access)for(const s of a.services){
   if(!byId.has(s.id))byId.set(s.id,{service:s,access:[]});
   byId.get(s.id).access.push(a);
  }
  const services=[...byId.values()];
  const candidates=services.filter(({service:s})=>TARGETS.includes(origin(s.serviceDetails?.url))&&s.suspended==='not_suspended');
  if(!candidates.length){diagnostic('no_active_candidate',{workspace:owner});return []}
  try{
   const readings=await mapLimit(services,4,async ({service:s,access:keys})=>{
    let last;
    for(const a of keys){
     try{return sumMetric(await api(a.key,'metrics/bandwidth',{resource:s.id,startTime:new Date(start).toISOString(),endTime:new Date(now).toISOString()}),start,now,s.id,maxAge)}
     catch(e){last=e;diagnostic('bandwidth_read_failed',{workspace:owner,service:s.id,slot:a.slot,reason:failureCode(e)})}
    }
    throw last||Error('Missing bandwidth series');
   });
   const total=readings.reduce((a,x)=>a+x.total,0),latest=Math.min(...readings.map(x=>x.latest));
   const {remaining,delayed}=bandwidthMargin(cfg.budgets[owner]*GB,total,latest,now);
   const nodes=await mapLimit(candidates,3,async ({service:s})=>{const o=origin(s.serviceDetails.url);const ready=await health(o);return {origin:o,remaining,delayed,latest,ready,receiver:ready&&await health(o,true,cfg.publicOrigin)}});
   diagnostic('workspace_measured',{workspace:owner,services:services.length,ready:nodes.filter(n=>n.ready).length,receivers:nodes.filter(n=>n.receiver).length,measuredAt:new Date(latest).toISOString(),ageMinutes:Math.round((now-latest)/60000),maxAgeHours:maxAge/HOUR});
   return nodes;
  }catch(e){diagnostic('workspace_excluded',{workspace:owner,reason:failureCode(e)});return []}
 });
 const nodes=groups.flat();
 diagnostic('refresh_summary',{configuredWorkspaces:Object.keys(cfg.budgets).length,visibleWorkspaces:groupsByOwner.size,measuredCandidates:nodes.length,readyCandidates:nodes.filter(n=>n.ready).length,receiverCandidates:nodes.filter(n=>n.receiver).length});
 return nodes;
}
function createApp(cfg,{discoverNodes=discover,probeReceiver=o=>health(o,true,cfg.publicOrigin),clock=Date.now}={}){
 const handoffs=new Map();let snapshot=null,inflight=null,receiverInflight=null,nextAttempt=0;
 async function refresh(){
  const now=clock();
  if(snapshot&&now-snapshot.at<CACHE_MS&&monthStart(snapshot.at)===monthStart(now))return snapshot.nodes;
  if(inflight)return inflight;
  if(now<nextAttempt)throw Error('metrics_unavailable');
  inflight=(async()=>{try{const nodes=await discoverNodes(cfg);if(!nodes.length)throw Error('metrics_unavailable');snapshot={at:clock(),receiverAt:clock(),nodes};return nodes}catch(e){snapshot=null;nextAttempt=clock()+30000;throw e}finally{inflight=null}})();
  return inflight;
 }
 // Keep receiver checks independent of the bandwidth snapshot.
 async function refreshReceivers(){
  const nodes=await refresh(),base=snapshot;
  if(!base||clock()-base.receiverAt<RECEIVER_CACHE_MS)return nodes;
  if(!receiverInflight){
   receiverInflight=(async()=>{
    const next=await mapLimit(base.nodes,3,async n=>{
     if(!n.ready||!Number.isFinite(n.remaining)||n.remaining<=cfg.reserve)return {...n,receiver:false};
     let receiver=false;try{receiver=!!(await probeReceiver(n.origin))}catch{}
     return {...n,receiver};
    });
    if(snapshot===base){base.nodes=next;base.receiverAt=clock();}
    diagnostic('receiver_refresh',{readyReceivers:next.filter(n=>n.receiver).map(n=>n.origin)});
    return next;
   })().finally(()=>{receiverInflight=null});
  }
  const checked=await receiverInflight;
  return snapshot===base?checked:(snapshot?.nodes||nodes);
 }
 function prune(){const now=Date.now();for(const [k,v] of handoffs)if(v.expires<=now)handoffs.delete(k)}
 function json(res,status,value){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});res.end(JSON.stringify(value))}
 async function body(req,limit=20000){
  if(!String(req.headers['content-type']||'').toLowerCase().startsWith('application/json'))throw Error('JSON required');
  let size=0,parts=[];for await(const p of req){size+=p.length;if(size>limit)throw Error('Payload too large');parts.push(p)}
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
 }
 function file(res,name){const data=fs.readFileSync(path.join(ROOT,name));res.writeHead(200,{'Content-Type':name.endsWith('.js')?'text/javascript; charset=utf-8':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'});res.end(data)}
 const allowed=new Set([...cfg.entries,...TARGETS,...(cfg.publicOrigin?[cfg.publicOrigin]:[])]);
 return async(req,res)=>{
  try{
   const u=new URL(req.url,'http://localhost'),o=req.headers.origin;
   if(o&&allowed.has(o)){res.setHeader('Access-Control-Allow-Origin',o);res.setHeader('Vary','Origin')}
   if(req.method==='OPTIONS'){if(!allowed.has(o))return json(res,403,{error:'origin'});res.writeHead(204,{'Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600'});return res.end()}
   if(req.method==='GET'&&u.pathname==='/health')return json(res,200,{ok:true,configured:cfg.keys.length>0&&Object.keys(cfg.budgets).length>0,credentialsConfigured:cfg.keys.length>0,budgetsConfigured:Object.keys(cfg.budgets).length>0,publicOriginConfigured:!!cfg.publicOrigin});
   if(req.method==='GET'&&['/','/routing-live.html','/routing-receive.html','/routing-client.js'].includes(u.pathname))return file(res,u.pathname==='/'?'routing-live.html':u.pathname.slice(1));
   if(req.method==='GET'&&u.pathname==='/routing-config.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'});return res.end('window.LINK_BASE_ROUTER_ORIGIN='+JSON.stringify(cfg.publicOrigin||'')+';window.LINK_BASE_ROUTER_SAME_ORIGIN=true;')}
   if(o&&!allowed.has(o))return json(res,403,{error:'origin'});
   if(req.method==='GET'&&u.pathname==='/api/route'){
    if(o&&!cfg.entries.includes(o)&&o!==cfg.publicOrigin)return json(res,403,{error:'entry'});
    if(!cfg.keys.length)return json(res,503,{error:'router_credentials_missing'});
    if(!Object.keys(cfg.budgets).length)return json(res,503,{error:'router_budgets_missing'});
    const receiverRequired=u.searchParams.get('receiver')==='1',nodes=await (receiverRequired?refreshReceivers():refresh());
    const selected=pick(receiverRequired?nodes.filter(n=>n.receiver):nodes,cfg.reserve,o||'');
    if(!selected)return json(res,503,{error:receiverRequired?'no_migration_destination':'no_available_destination'});
    return json(res,200,{destination:selected.origin,receiver:selected.receiver,receiverVersion:selected.receiver?4:null,measuredAt:new Date(selected.latest).toISOString(),measurementDelayed:Date.now()-selected.latest>4*HOUR});
   }
   if(req.method==='POST'&&u.pathname==='/api/handoff'){
    if(!o||(!cfg.entries.includes(o)&&o!==cfg.publicOrigin))return json(res,403,{error:'entry'});
    const b=await body(req,MAX_CIPHER+1024),nodes=await refreshReceivers();
    // A change in ranking must not invalidate an already chosen, still eligible receiver.
    const selected=pick(nodes.filter(n=>n.receiver&&n.origin===b.destination),cfg.reserve,o);
    if(!selected)return json(res,409,{error:'destination_changed_or_unavailable'});
    if(!/^[A-Za-z0-9_-]{16}$/.test(b.iv||'')||typeof b.ciphertext!=='string'||b.ciphertext.length<24||b.ciphertext.length>MAX_CIPHER||!/^[A-Za-z0-9_-]+$/.test(b.ciphertext))return json(res,400,{error:'ciphertext'});
    prune();let relayBytes=0;for(const x of handoffs.values())relayBytes+=x.ciphertext.length;if(handoffs.size>=300||relayBytes+b.ciphertext.length>MAX_RELAY_BYTES)return json(res,503,{error:'busy'});
    const code=crypto.randomBytes(32).toString('base64url');
    handoffs.set(code,{destination:selected.origin,iv:b.iv,ciphertext:b.ciphertext,expires:Date.now()+HANDOFF_MS});
    return json(res,201,{code});
   }
   if(req.method==='POST'&&u.pathname==='/api/redeem'){
    if(!TARGETS.includes(o))return json(res,403,{error:'target'});
    const b=await body(req);prune();const x=handoffs.get(b.code);
    if(!x||x.destination!==o)return json(res,404,{error:'expired_or_invalid'});
    handoffs.delete(b.code);return json(res,200,{iv:x.iv,ciphertext:x.ciphertext});
   }
   return json(res,404,{error:'not_found'});
  }catch(e){const code=['metrics_unavailable','router_credentials_missing','router_budgets_missing'].includes(e?.message)?e.message:'router_unavailable';return json(res,503,{error:code})}
 };
}
module.exports={bandwidthMargin,sumMetric,pick,bytes,monthStart,createApp,discover};
if(require.main===module){
 const cfg=configuration(),server=http.createServer(createApp(cfg));
 server.requestTimeout=30000;server.headersTimeout=15000;server.listen(Number(env.PORT)||8080,'0.0.0.0',()=>console.log('LINK BASE router listening'));
}

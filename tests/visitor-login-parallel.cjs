const fs=require('node:fs'),path=require('node:path');

async function run(gs,js){
 const assert=(v,m)=>{if(!v)throw Error(m)};
 const eq=(a,b,m)=>assert(JSON.stringify(a)===JSON.stringify(b),m+': '+JSON.stringify(a)+' != '+JSON.stringify(b));
 const fn=(s,n)=>{const i=s.indexOf('function '+n+'('),end=s.indexOf('\n}',i)+2;assert(i>=0&&end>i,n);return s.slice(s.slice(i-6,i)==='async '?i-6:i,end)};
 const bind=(s,names,c)=>new Function('ctx','with(ctx){'+names.map(n=>fn(s,n)).join('\n')+';return {'+names.join(',')+'};}')(c);
 const id='1'.repeat(64),secret='2'.repeat(64),browser='browser123',token='test-token';
 const cache=new Map(),cacheApi={get:k=>cache.get(k)||null,put:(k,v)=>cache.set(k,v),putAll:o=>Object.keys(o).forEach(k=>cache.set(k,o[k])),remove:k=>cache.delete(k)};
 let clock=0,sleepCount=0,step=()=>{},valid=true,logs=0,flushes=0,termsRequired=false,replyRequired=false,profile={school:'School',filter:'filter'},events=[],phaseKey='',authReply=null;
 const digest=input=>{let hash=2166136261;for(let i=0;i<input.length;i++)hash=Math.imul(hash^input.charCodeAt(i),16777619);return Array.from({length:32},(_,i)=>(hash>>>((i%4)*8))^i)};
 const c={Date:{now:()=>clock},PropertiesService:{getScriptProperties:()=>({getProperty:()=> 'password'})},verifyVisitorPassword_:(value)=>{if(value!=='password')throw Error('サイトのパスワードが違います。')},hasVisitorStatusProof_:()=>true,CacheService:{getScriptCache:()=>cacheApi},Utilities:{DigestAlgorithm:{SHA_256:1},computeDigest:(_,s)=>digest(s),getUuid:()=> 'uuid',sleep:ms=>{clock+=ms;sleepCount++;step()}},SpreadsheetApp:{flush:()=>{flushes++;events.push('flush')}},SESSION_TTL_SECONDS:1800,LINKS_CACHE_TTL_SECONDS:30,isVisitorBanned_:()=>false,requireVisitorTimeAllowed_(){},supabaseChatMode_:()=> 'supabase',privateChatBrowserId_:()=> 'dm',supabaseChatRequest_:()=>true,securityEvent_(){},storeSession_(role,t,g,opts){for(const [k,v] of Object.entries(opts?.bindings||{}))cache.set(k+t,v);return {expiresIn:1800,expiresAt:clock+1800000}},visitorProfileBrowser_:(b,t)=>{if(!valid||b!==browser||typeof t!=='string')throw Error('denied');return browser},recordVisitorLogin_:()=>{logs++;assert(JSON.parse(cache.get(phaseKey)).phase==='verified','verified before history');events.push('log')},visitorWarning_:()=>{events.push('warning');return null},readVisitorChatProfile_:()=>{events.push('profile');return profile},getVisitorChatProfile:()=>profile,visitorTermsStatusForBrowser_:()=>{events.push('terms');assert(JSON.parse(cache.get(phaseKey)).phase==='complete','terms after auth complete');return {version:'1.0',accepted:!termsRequired,required:termsRequired}},visitorReplyGate_:()=>replyRequired,visitorProfileRequired_:()=>false,readChunkedJsonCache_:()=>{events.push('links');return {links:[{id:'a',category:'one',visibleToVisitors:true},{id:'b',category:'private',visibleToVisitors:false},{id:'c',category:'filtered',visibleToVisitors:true,excludedFilters:['filter']}],categories:[]}},linkVisibleForFilter_:(l,f)=>l.visibleToVisitors===true&&!l.excludedFilters?.includes(f),visitorBlockedLinkIds_:()=>['a'],isSessionValid_:()=>false};
 const api=bind(gs,['authenticateVisitor','createVisitorSession_','parallelVisitorLoginKey_','writeParallelVisitorLogin_','readParallelVisitorLogin_','awaitParallelVisitorLogin_','parallelVisitorLinks_','getLinks','visitorProfileComplete_','visitorLinksForValidatedSession_','getLinksForToken_'],c);
 phaseKey=api.parallelVisitorLoginKey_(id,browser,secret);
 assert(phaseKey!==api.parallelVisitorLoginKey_(id,browser,'3'.repeat(64)),'different browser secret gives separate key');
 const args={id,browserId:browser,browserSecret:secret,password:'password'};
 const request=(a=args)=>api.getLinks('',{parallelLogin:a});
 // Auth publishes only a server-created token; history and warning precede completion.
 authReply=api.authenticateVisitor('password',browser,secret,{deferInitial:true,loginAttempt:id});
 assert(authReply.parallelLogin&&authReply.initialPending,'parallel auth supported');
 eq(events,['log','warning','flush'],'history, warning and flush before completion');
 eq(logs,1,'one login history');eq(flushes,1,'one flush');
 eq(JSON.parse(cache.get(phaseKey)).token,authReply.token,'cache server token');
 eq(JSON.parse(cache.get(phaseKey)).phase,'complete','complete only after auth');
 // Schedule the two simulated executions so links/profile start while auth is still verified.
 cache.clear();events=[];clock=0;sleepCount=0;
 step=()=>{if(sleepCount===1){api.writeParallelVisitorLogin_(phaseKey,token,'verified');events.push('verified')}else if(sleepCount===2){api.writeParallelVisitorLogin_(phaseKey,token,'complete');events.push('complete')}};
 let data=request();
 eq(events,['verified','profile','links','complete','terms'],'profile and actual link lookup before auth completes');
 eq(data.links.map(x=>x.id),['a'],'publication filtering');eq(data.blockedLinkIds,['a'],'blocked links');
 eq(data.loginAttempt,id,'matched attempt');assert(data.bootstrapVersion===1&&!data.token,'no token disclosed by getLinks');
 // Wrong passwords, mismatched secret and missing handoff never load private data.
 events=[];eq(request({...args,password:'wrong'}),{parallelPending:true},'wrong password');eq(events,[],'no reads for bad password');
 clock=0;sleepCount=0;step=()=>{};eq(request({...args,browserSecret:'3'.repeat(64)}),{parallelPending:true},'wrong secret');eq(events,[],'no reads for unknown proof');
 cache.clear();clock=0;sleepCount=0;eq(request(),{parallelPending:true},'missing handoff');assert(clock>=6000&&clock<=6250,'bounded wait');eq(events,[],'no reads for missing handoff');
 api.writeParallelVisitorLogin_(phaseKey,token,'verified');clock=0;events=[];eq(request(),{parallelPending:true},'verified but never complete');assert(!events.includes('terms'),'no response before completed login');
 // No reuse if the handoff changes or a session is revoked between the two phases.
 clock=0;sleepCount=0;step=()=>api.writeParallelVisitorLogin_(phaseKey,'different-token','complete');
 eq(request(),{parallelPending:true},'different token cannot replace verified one');
 api.writeParallelVisitorLogin_(phaseKey,token,'complete');step=()=>{};valid=false;
 let rejected=false;try{request()}catch(e){rejected=true}assert(rejected,'revoked session rejected');valid=true;
 termsRequired=true;data=request();assert(data.termsRequired&&!data.links.length&&!data.blockedLinkIds,'terms gate discards prepared links');termsRequired=false;
 profile={school:'',filter:'filter'};data=request();assert(data.profileRequired&&!data.links.length,'profile gate');profile={school:'School',filter:'filter'};
 replyRequired=true;data=request();assert(data.replyRequired&&!data.links.length,'reply gate');replyRequired=false;
 // Frontend launches both requests before either resolves.
 let calls=[],resolveAuth,resolveLinks;
 const start=bind(js,['startParallelVisitorLogin'],{crypto:{getRandomValues:a=>a.fill(7)},call:(m,...a)=>{calls.push([m,...a]);return new Promise(resolve=>{if(m==='authenticateVisitor')resolveAuth=resolve;else resolveLinks=resolve})}});
 const pair=start.startParallelVisitorLogin('password',{browserId:browser,secret});
 eq(calls.map(a=>a[0]),['authenticateVisitor','getLinks'],'both RPCs dispatched immediately');
 eq(calls[0][4].loginAttempt,calls[1][2].parallelLogin.id,'same random attempt');
 eq(calls[1][1],'','no guessed token');
 resolveAuth({token,parallelLogin:true,initialPending:true});resolveLinks({loginAttempt:'other'});
 assert((await pair.auth).token===token,'auth separate');eq(await pair.links,null,'mismatched reply ignored');
 const nodes=new Map(),node=()=>({hidden:false,inert:false,value:'',textContent:'',classList:{add(){},remove(){}},setAttribute(){},replaceChildren(){}});
 const $=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id)};
 let screen=false,applied=[],requests=[],renderCount=0;
 $('linksPanel').classList.remove=()=>{screen=true};
 const clientData={bootstrapVersion:1,profile:{school:'School',filter:'filter'},termsStatus:{required:false,version:'1.0',accepted:true},links:[{id:'parallel'}]};
 const ctx={requestAnimationFrame:()=>1,visitorTermsReadyToken:'',visitorTermsAccepted:false,noticeBrowserId:'',NOTICE_BROWSER_KEY:'id',writeNoticeStorage(){},visitorToken:'',visitorChatProfile:null,saveVisitorSession(){},stopViewerExpiry(){},watchSessionExpiry:()=>()=>{},showVisitorLogin(){},$,document:{createElement:node,querySelector:node},window:{},links:[],categories:[],renderedSidebarLinks:null,ensureVisitorTerms:async()=>true,ensureVisitorChatProfile:async()=>true,call:async m=>{requests.push(m);return {...clientData,links:[{id:'fallback'}]}},visitorViewCounts:new Map(),applyVisitorLinks:d=>applied.push(d.links[0]?.id),getNoticeBrowserId:()=>browser,view:'all',selectedCategory:'',render:()=>renderCount++,linkVisitDuration:{resume(){}},paintVisitorNickname(){},syncVisitorDeviceInfo(){},refreshVisitorOnline(){},checkVisitorDmNotice(){},refreshLinkViewCounts(){},refreshVisitorCounter(){},loadVisitorFavorites(){}};
 const client=bind(js,['finishVisitorLogin'],ctx);
 let finishLinks;const pending=new Promise(resolve=>finishLinks=resolve);
 const finished=client.finishVisitorLogin({token,browserId:browser,initialPending:true,parallelLogin:true},Date.now()+60000,pending);
 assert(screen&&$('linksPanel').inert&&applied.length===0,'loading screen immediately after auth, before links resolve');
 finishLinks(clientData);await finished;eq(applied,['parallel'],'use parallel response');eq(requests,[],'no redundant third call');assert(!$('linksPanel').inert,'interactive after load');
 applied=[];await client.finishVisitorLogin({token,browserId:browser,initialPending:true,parallelLogin:true},Date.now()+60000,Promise.resolve(null));eq(requests,['getLinks'],'authenticated fallback');eq(applied,['fallback'],'fallback data');
 applied=[];requests=[];await client.finishVisitorLogin({token,browserId:browser,initialPending:true,parallelLogin:false},Date.now()+60000,Promise.resolve(clientData));eq(requests,['getLinks'],'old backend ignores speculative result');eq(applied,['fallback'],'legacy fallback');
 return 'PASS: independent dispatch, early screen, overlap, token/proof binding, authorization gates, bounded wait, fallback, no duplicate successful link request';
}

run(fs.readFileSync(path.join(__dirname,'..','Code.gs'),'utf8'),fs.readFileSync(path.join(__dirname,'..','index-page.js'),'utf8')).then(console.log).catch(e=>{console.error(e);process.exitCode=1});

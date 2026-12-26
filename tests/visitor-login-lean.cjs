const fs=require('node:fs'),path=require('node:path');

async function run(gs,js){
 const ok=(v,m)=>{if(!v)throw Error(m)};
 const eq=(a,b,m)=>ok(JSON.stringify(a)===JSON.stringify(b),m+' '+JSON.stringify(a)+' != '+JSON.stringify(b));
 const fn=(s,n)=>{const i=s.indexOf('function '+n+'('),end=s.indexOf('\n}',i)+2;ok(i>=0&&end>i,n);return s.slice(s.slice(i-6,i)==='async '?i-6:i,end)};
 const bind=(source,names,ctx)=>new Function('ctx','with(ctx){'+names.map(n=>fn(source,n)).join('\n')+';return {'+names.join(',')+'};}')(ctx);
 let terms={required:false,version:'1.0',accepted:true},profile={school:'School',filter:'filter'},reads=0,termsReads=0,logs=0,ban=false,downtime=false,bound=true,reply=false,valid=true,events=[];
 const browser='browser123',cache=new Map(),token='sessiontoken',links=[{id:'visible',category:'one',visibleToVisitors:true},{id:'private',category:'two',visibleToVisitors:false},{id:'filtered',category:'three',visibleToVisitors:true,excludedFilters:['filter']}];
 const ctx={SESSION_TTL_SECONDS:1800,LINKS_CACHE_TTL_SECONDS:30,PropertiesService:{getScriptProperties:()=>({getProperty:()=> 'pw'})},Utilities:{getUuid:()=> 'uuid'},CacheService:{getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v),putAll:o=>Object.keys(o).forEach(k=>cache.set(k,o[k]))})},isVisitorBanned_:()=>ban,requireVisitorTimeAllowed_:()=>{if(downtime)throw Error('downtime')},supabaseChatMode_:()=> 'supabase',privateChatBrowserId_:()=> 'inbox',supabaseChatRequest_:()=>bound,securityEvent_:n=>events.push(n),storeSession_(role,t,g,opts){for(const [k,v] of Object.entries(opts?.bindings||{}))cache.set(k+t,v);return {expiresIn:1800,expiresAt:Date.now()+1800000}},visitorProfileBrowser_:()=>{if(!valid||ban||downtime)throw Error('revoked');return browser},recordVisitorLogin_:()=>{logs++},visitorWarning_:()=>null,visitorTermsStatusForBrowser_:()=>{termsReads++;return terms},getVisitorChatProfile:()=>{reads++;return profile},readVisitorChatProfile_:()=>{reads++;return profile},isSessionValid_:(r,t)=>valid&&!ban&&!downtime&&(r==='ADMIN'?t==='admin':t===token),visitorProfileRequired_:()=>false,visitorReplyGate_:()=>reply,readChunkedJsonCache_:()=>({links,categories:['one','two','three']}),linkVisibleForFilter_:(l,f)=>l.visibleToVisitors!==false&&!l.excludedFilters?.includes(f),visitorBlockedLinkIds_:(b,f,l)=>l.map(x=>x.id),linkPublicationOptions_:()=>[]};
 Object.assign(ctx,{deskMemberId_:()=>'',deskMember_:()=>null});
 const api=bind(gs,['deskOwnerSession_','deskSnapshot_','authenticateVisitor','createVisitorSession_','getLinks','visitorLinksForValidatedSession_','visitorProfileComplete_','getLinksForToken_'],ctx);
 let auth=api.authenticateVisitor('pw',browser,'secret',{deferInitial:true});
 ok(auth.initialPending&&!auth.profile&&!auth.termsStatus,'deferred response');eq(reads,0,'no profile before screen');eq(termsReads,0,'no terms read before screen');eq(logs,1,'login history still saved');
 cache.set('LINK_CORE_VISITOR_BROWSER_'+token,browser);
 let data=api.getLinks(token,{visitorBootstrap:true});
 eq(data.links.map(l=>l.id),['visible'],'visible filters');eq(data.blockedLinkIds,['visible'],'blocked IDs from same profile');eq(reads,1,'exactly one profile read');eq(termsReads,1,'exactly one terms read');eq(data.bootstrapVersion,1,'bootstrap version');
 terms={...terms,required:true,accepted:false};data=api.getLinks(token,{visitorBootstrap:true});ok(data.termsRequired&&data.links.length===0,'terms gate');terms={...terms,required:false};
 profile={school:'',filter:'filter'};data=api.getLinks(token,{visitorBootstrap:true});ok(data.profileRequired&&!data.links.length,'profile gate');
 profile={school:'School',filter:'filter',filterCorrectionRequired:true};ok(api.getLinks(token,{visitorBootstrap:true}).profileRequired,'correction gate');
 profile={school:'School',filter:'filter'};reply=true;data=api.getLinks(token,{visitorBootstrap:true});ok(data.replyRequired&&!data.links.length,'required reply gate');reply=false;
 valid=false;try{api.getLinks(token,{visitorBootstrap:true});throw Error('not rejected')}catch(e){ok(e.message!=='not rejected','invalid token rejected')}valid=true;
 const old=api.authenticateVisitor('pw',browser,'secret');ok(old.profile&&old.termsStatus&&!old.initialPending,'legacy protocol');
 const admin=api.getLinks('admin');eq(admin.links.length,3,'admin path unchanged');
 eq(admin.staffAccess.features,[],'legacy session gets no extra permissions');eq(admin.staffAccess.needsLogin,true,'legacy session must sign in for the staff desk');
 for(const state of ['password','ban','downtime','identity']){ban=state==='ban';downtime=state==='downtime';bound=state!=='identity';const prior=logs;let denied=false;try{api.authenticateVisitor(state==='password'?'wrong':'pw',browser,'secret',{deferInitial:true})}catch(e){denied=true}ok(denied&&logs===prior,'deny '+state)}ban=false;downtime=false;bound=true;
 // Verify actual Sheets date/consent and blocked-report reads, not a simulated implementation.
 let valueReads=0,searches=0;
 function sheet(rows){return {getLastRow:()=>rows.length,getRange:(start,col,count,width)=>({createTextFinder:(needle)=>({matchEntireCell(){return this},matchCase(){return this},findAll(){searches++;return rows.slice(start-1,start-1+count).flatMap((row,i)=>String(row[col-1])===needle?[{getRow:()=>start+i}]:[])}}),getValues(){valueReads++;return rows.slice(start-1,start-1+count).map(row=>row.slice(col-1,col-1+width))},getValue(){throw Error('per-row getValue forbidden')}})}}
 const now=Date.now(),d=86400000;
 const login=sheet([['date','id'],[new Date(now-5*d),browser],[new Date(now-8*d),'other'],[new Date(now-d),browser]]);
 const consents=sheet([['browser','version'],[browser,'0.9'],['other','1.0'],[browser,1]]);
 const reports=sheet([['id','link','filter','school','result','date'],[browser,'a','filter','S','blocked','2026-01-01'],['other','b','filter','S','blocked','2026-01-05'],[browser,'a','filter','S','allowed','2026-02-01'],[browser,'b','filter','S','blocked','2026-02-02'],[browser,'c','other','S','blocked','2026-02-01'],[browser,'secret','filter','S','blocked','2026-02-01']]);
 const ss={getSheetByName:name=>name==='VisitorLoginLogs'?login:name==='FilterAccessReports'?reports:null};
 const sheetCtx={VISITOR_TERMS_VERSION_:'1.0',CacheService:ctx.CacheService,visitorAccessSpreadsheet_:()=>ss,visitorTermsSheet_:()=>consents,filterAccessSpreadsheet_:()=>ss,toIso_:x=>x};
 const sheetApi=bind(gs,['visitorTermsDay_','visitorTermsStatusForBrowser_','visitorBlockedLinkIds_'],sheetCtx);
 const stat=sheetApi.visitorTermsStatusForBrowser_(browser,true);eq(stat.loginDayNumber,6,'earliest login day');ok(stat.accepted&&!stat.required,'legacy numeric consent');eq(valueReads,2,'two batch date/version reads');
 eq(sheetApi.visitorBlockedLinkIds_(browser,'filter',[{id:'a'},{id:'b'},{id:'c'}]),['b'],'only newest visible matching report');eq(valueReads,3,'one report read');eq(sheetApi.visitorBlockedLinkIds_(browser,'filter',[]),[],'skip empty list');eq(valueReads,3,'no sheet read for empty list');
 // Client: the new initial response is reused only after all interactive gates pass.
 const node=()=>({inert:false,hidden:false,value:'',textContent:'',classList:{add(){},remove(){}},setAttribute(){},replaceChildren(){}});
 const clientData={bootstrapVersion:1,profile:{school:'School',filter:'filter'},termsStatus:{required:false,version:'1.0',accepted:true},links:[{id:'visible'}]};
 let requests=[],renders=0,gate='none',shown=0,applied=[];
 const c={invalidateLinkRead(){},requestAnimationFrame:()=>1,visitorTermsReadyToken:'',visitorTermsAccepted:false,noticeBrowserId:'',NOTICE_BROWSER_KEY:'id',writeNoticeStorage(){},visitorToken:'',visitorChatProfile:null,saveVisitorSession(){},stopViewerExpiry(){},watchSessionExpiry:()=>()=>{},showVisitorLogin:()=>{shown++},$:()=>node(),document:{createElement:node,querySelector:()=>node()},window:{},links:[],categories:[],renderedSidebarLinks:null,ensureVisitorTerms:async status=>gate!=='decline',ensureVisitorChatProfile:async()=>true,call:async(m,t,o)=>{requests.push(m);if(m==='logoutCurrentSession')return {};if(o?.visitorBootstrap){if(gate==='terms'||gate==='decline')return {...clientData,termsStatus:{required:true,version:'1.0'},termsRequired:true,links:[]};if(gate==='profile')return {...clientData,profile:{school:'',filter:'filter'},profileRequired:true,links:[]};return clientData}return {links:[{id:'fresh'}]}},visitorViewCounts:new Map(),applyVisitorLinks:d=>applied.push(d.links[0]?.id),getNoticeBrowserId:()=>browser,view:'all',selectedCategory:'',render:()=>renders++,linkVisitDuration:{resume(){}},paintVisitorNickname(){},syncVisitorDeviceInfo(){},refreshVisitorOnline(){},checkVisitorDmNotice(){},refreshLinkViewCounts(){},refreshVisitorCounter(){},loadVisitorFavorites(){},visitorDeviceNotifications:{resume(){}}};
 const client=bind(js,['finishVisitorLogin'],c);
 await client.finishVisitorLogin({token,browserId:browser,initialPending:true},now+60000);eq(requests,['getLinks'],'new client uses one post-auth request');eq(applied,['visible'],'uses bootstrap links');eq(renders,1,'one render');
 for(const name of ['terms','profile']){requests=[];applied=[];gate=name;await client.finishVisitorLogin({token,browserId:browser,initialPending:true},now+60000);eq(requests,['getLinks','getLinks'],'reload after '+name);eq(applied,['fresh'],'no gated links reused')}
 gate='decline';requests=[];applied=[];await client.finishVisitorLogin({token,browserId:browser,initialPending:true},now+60000);eq(requests,['getLinks','logoutCurrentSession'],'decline logout');eq(applied,[],'decline not rendered');ok(shown>0,'login restored');
 gate='none';requests=[];applied=[];await client.finishVisitorLogin({token,browserId:browser,profile:clientData.profile,termsStatus:clientData.termsStatus},now+60000);eq(requests,['getLinks'],'old GAS fallback');eq(applied,['fresh'],'legacy render');
 return 'PASS: authentication, identity/BAN/downtime, terms/profile/reply gates, one profile read, legacy protocol, Sheets batch reads, blocked filtering, admin path, client bootstrap and interactive-gate refetch';
}

run(fs.readFileSync(path.join(__dirname,'..','Code.gs'),'utf8'),fs.readFileSync(path.join(__dirname,'..','index-page.js'),'utf8')).then(console.log).catch(e=>{console.error(e);process.exitCode=1;});

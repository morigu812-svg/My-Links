/* LINK BASE opt-in Render routing and encrypted visitor handoff. */
(async()=>{
'use strict';
const $=id=>document.getElementById(id);
const targets=Array.from({length:6},(_,i)=>'https://link-base'+(i+1)+'.onrender.com');
const ID='linkCoreNoticeBrowserIdV1',SECRET='linkCorePrivateChatSecretV1',SESSION='linkCoreVisitorSessionV1';
const COOKIE_VALUES={linkBaseDisplayModeV2:['standard','luxury'],linkBaseWallpaperV1:["california","nordic","miami","ocean","aurora","amethyst","sunset","forest","ice","rose","midnight","lagoon","dune"],linkBaseSeasonEffectsV1:['off','on','calm','intense']};
const localKeys=['linkCoreReadNewLinksV1','linkCoreReadSideTabsV1'];
const preferenceKeys=['linkBaseSeasonalEmojiV1','lb-gas-ranking-name'];
const legacyGameKeys=['lb-native-suika','lb-native-pacman','lb-import-code:suika','lb-import-code:pacman'];
function visitorKeys(id){return id?['linkCoreVisitorDmRead:'+id,'linkBaseSidebarV1:visitor:'+id,'linkBaseMusicOrderV1:visitor:'+id,'linkBaseAcknowledgedWarningV1:'+id,'linkBaseRegisteredBrowserV1']:[]}
function savedKeys(settings,id){return [...localKeys,...preferenceKeys,...visitorKeys(id),...gameKeys,...(id?Object.keys(settings||{}).filter(k=>k.startsWith('linkBaseOpenedLinkV1:'+id+':')):[])]}

const scoreKeys=['2048_game_best_v3','blockBlastBest','rainbowTetrisBest','floppyBest','floppyViews','floppy2048_best','floppy2048_plays','gnomeBest','gnomePlays','suikaBest','suikaPlays'];
const virtualKeys=['city','race','life','voxel','factory','quarry'].map(x=>'linkBaseVirtualSaveV1:'+x);
const gameKeys=['2048_game_save_v3','2048_theme_v3','2048_autoplay_checkpoint_v1','lb-original-progress:suika','lb-original-progress:pacman','linkBaseLastPlayedGameV1','gnomeSound','lb-original-menu-corner','floppy2048_history','floppy2048_level_plays',...legacyGameKeys,...scoreKeys,...virtualKeys];
const levels=['easy','normal','hard','extreme'];
const isCounter=n=>Number.isSafeInteger(n)&&n>=0;
const isHistoryRow=x=>!!x&&levels.includes(x.level)&&isCounter(x.score)&&isCounter(x.value)&&x.value>=2&&Number.isFinite(x.time)&&Math.abs(x.time)<=8640000000000000;
const isLevelCounts=x=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>levels.includes(k)&&isCounter(x[k]));
const AUTO_CONSENT='linkBaseRoutingAutoV2',MAX_PLAIN=2000000,MAX_WIRE=512000,MAX_HINTS=512,WARM_CACHE='link-base-routing-warm-v4';
const PUBLIC_ASSETS=new Set(["/startup-features.js?v=startup-fix1","/right-site-panel.css?v=12","/right-site-panel.js?v=8","/right-sidebar-usage.js?v=2","/sidebar-resize.js?v=2","/site-refresh.js?v=1","/thumbnail-editor.js?v=720","/thumbnail-editor.css?v=1","/ui-mobile-sidebar.js?v=3","/ui-page-guide.js?v=2","/ui-qrcode.js?v=1","/ui-qrcode-loader.js?v=1","/ui-viewport.js?v=1","/ui-visitor-chat-and-status.css?v=2","/ui-visitor-finder.css?v=4","/ui-visitor-glass-final.css?v=combined-v89","/ui-visitor-guide.css?v=1","/ui-visitor-mobile.css?v=1","/ui-visitor-share.css?v=1","/ui-visitor-terms.css?v=1","/display-mode.css?v=21","/virtual/games-library.css?v=4","/ui-interaction.css?v=scroll3","/toolbar-search.js?v=power-idle1","/assets/liquid-glass-wallpaper.svg?v=3","/assets/wallpapers/aurora.svg?v=1","/assets/wallpapers/amethyst.svg?v=1","/assets/wallpapers/sunset.svg?v=1","/assets/wallpapers/forest.svg?v=1","/assets/wallpapers/ice.svg?v=1","/assets/wallpapers/rose.svg?v=1","/assets/wallpapers/midnight.svg?v=1","/assets/wallpapers/lagoon.svg?v=1","/assets/wallpapers/dune.svg?v=1","/display-mode.js?v=bright1","/audio/bgm/now-playing-square.jpg","/buttons.css?v=10","/chat-device-notifications.js?v=4","/chat-device-notifications.css?v=2","/emoji-broadcast.js?v=public-chat-off1","/emoji-broadcast.css?v=2","/index-page.css?v=4","/index-page.js?v=web-push22","/chat-html.js?v=1","/chat-html.css?v=1","/visitor-direct-chat.js?v=zip25","/visitor-main-panels.js?v=1","/broadcasts.js?v=notice-policy2","/broadcasts.css?v=4","/virtual/arcade/core.mjs","/virtual/arcade/common-ranking.mjs","/virtual/arcade/gas-ranking.mjs","/virtual/arcade/fullscreen.mjs","/virtual/arcade/catalog.mjs","/virtual/entry-guard.js?v=combined-v89","/virtual/visitor-downtime.js?v=3","/virtual/arcade/app.mjs?v=partner19","/virtual/arcade/partner-catalog.mjs?v=1","/virtual/arcade/assets/partner-game.svg","/virtual/arcade/entrance-scenes-a.mjs?v=1","/virtual/arcade/entrance-scenes-b.mjs?v=1","/virtual/arcade/original-routes.mjs?v=1","/virtual/arcade/world-ranking.mjs?v=1","/virtual/arcade/original-score.js?v=4","/virtual/arcade/original-host.mjs?v=4","/virtual/game-input.js?v=4","/virtual/game-interaction.js?v=2","/virtual/race/game.js?v=16","/virtual/factory/quarry-game.js?v=5","/virtual/factory/quarry.css?v=3","/virtual/factory/game.js?v=3","/virtual/factory/quarry-state.js?v=3","/virtual/factory/state.js?v=2","/virtual/arcade/original-progress.js?v=2","/virtual/arcade/games/board-games/board-3d.css?v=2","/virtual/arcade/games/board-games/board-effects.js?v=1","/virtual/arcade/games/board-games/cpu-client.js?v=ranked2","/virtual/arcade/games/board-games/cpu-worker.js?v=ranked1","/virtual/arcade/games/board-games/chess.js","/virtual/arcade/games/suika/matter.min.js","/virtual/arcade/style.css?v=native2","/virtual/arcade/rankings.mjs?v=2","/virtual/arcade/hub.mjs?v=3","/virtual/arcade/last-game.mjs","/blocked-links.js?v=1","/chat-links.js?v=saved1","/chat-links.css?v=saved1","/sidebar-layout.js?v=2","/sidebar-customize.js?v=recovery-v1","/sidebar-customize.css?v=4","/sidebar-layout.css?v=2","/site-thumbnails.js?v=thumb720-scroll1","/site-thumbnails.css?v=6","/mobile-layout.css?v=2","/mobile-layout.js?v=1","/chat-screenshot.js?v=1","/chat-realtime.js","/chat-realtime.js?v=staff-optimistic18","/chat-reply.js?v=links1","/chat-reply.css?v=2","/chat-preview.js?v=chunks1","/chat-preview.css","/visitor-direct-chat.js","/visitor-direct-chat.css?v=click-activity1","/link-core-icon.svg","/favicon.png","/chat-enter-submit.js?v=1","/apple-touch-icon.png"]);
function publicAsset(s){
 return typeof s==='string'&&s.length<=250&&(PUBLIC_ASSETS.has(s)||/^\/assets\/site-thumbnails\/[a-zA-Z0-9_-]+\.(?:webp|png|jpe?g)(?:\?v=[a-zA-Z0-9_.-]+)?$/.test(s));
}
function getAuto(id){
 try{const x=JSON.parse(localStorage.getItem(AUTO_CONSENT)||'null');return !!(id&&x?.id===id&&Number.isFinite(x.until)&&x.until>Date.now()&&x.until<=Date.now()+30*86400000)}catch{return false}
}
function saveAuto(id){try{if(id)localStorage.setItem(AUTO_CONSENT,JSON.stringify({id,until:Date.now()+30*86400000}))}catch{}}
function clearAuto(){try{localStorage.removeItem(AUTO_CONSENT)}catch{}}
function validMusicPath(p){return typeof p==='string'&&p.length<=500&&/\.mp3$/i.test(p)&&!/[\x00-\x1f\x7f\\?#:%]/.test(p)&&p.split('/').every(s=>s&&s!=='.'&&s!=='..')}
function playlistRows(rows){
 if(!Array.isArray(rows))return [];
 const ids=new Set();
 return rows.slice(0,50).filter(x=>x&&typeof x.id==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(x.id)&&!ids.has(x.id)&&typeof x.name==='string'&&x.name.length<=80&&Array.isArray(x.paths)&&(ids.add(x.id),true)).map(x=>({id:x.id,name:x.name,paths:[...new Set(x.paths.filter(validMusicPath))].slice(0,200)}));
}
function playlistStore(write,rows){
 return new Promise(resolve=>{
  if(typeof indexedDB==='undefined'){resolve(write?false:[]);return}
  let finished=false,db,req;const finish=value=>{if(finished)return;finished=true;clearTimeout(timer);try{db?.close()}catch{}resolve(value)};
  const timer=setTimeout(()=>finish(write?false:[]),2500);
  try{req=indexedDB.open('link-base-music-library',1)}catch{finish(write?false:[]);return}
  req.onupgradeneeded=()=>{if(finished||!write){try{req.transaction.abort()}catch{};return}try{req.result.createObjectStore('settings')}catch{try{req.transaction.abort()}catch{}}};
  req.onerror=req.onblocked=()=>finish(write?false:[]);
  req.onsuccess=()=>{
   db=req.result;if(finished){db.close();return}
   try{
    const tx=db.transaction('settings',write?'readwrite':'readonly'),store=tx.objectStore('settings'),get=store.get('playlists');
    let current=[],ok=false;
    get.onsuccess=()=>{
     current=playlistRows(get.result);
     if(!write)return;
     if(finished){try{tx.abort()}catch{}return}
     const merged=[...current,...rows.filter(x=>!current.some(y=>y.id===x.id))].slice(0,50);
     try{store.put(merged,'playlists');ok=true}catch{try{tx.abort()}catch{}}
    };
    tx.oncomplete=()=>finish(write?ok:current);tx.onerror=tx.onabort=()=>finish(write?false:[]);
   }catch{finish(write?false:[])}
  };
 });
}
async function cacheHints(){
 if(typeof caches==='undefined')return [];
 try{
  const out=new Set();
  for(const name of (await caches.keys()).filter(n=>n.startsWith('link-core-static-')||n.startsWith('link-base-routing-warm-'))){
   const cache=await caches.open(name);
   for(const req of await cache.keys()){
    const u=new URL(req.url);
    if(req.method==='GET'&&u.origin===location.origin&&!u.hash&&publicAsset(u.pathname+u.search))out.add(u.pathname+u.search);
    if(out.size>=MAX_HINTS)return [...out];
   }
  }return [...out];
 }catch{return []}
}
async function warmAssets(paths){
 if(!paths.length||typeof caches==='undefined')return {done:0,total:paths.length};
 let done=0,i=0;const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),8000);
 try{
  const cache=await caches.open(WARM_CACHE);
  async function worker(){while(i<paths.length&&!abort.signal.aborted){
   const p=paths[i++];if(!publicAsset(p))continue;
   try{
    const url=location.origin+p;
    const image=/\.(svg|png|jpe?g|webp|ico)(?:\?|$)/i.test(p),css=/\.css(?:\?|$)/i.test(p);
    const good=r=>{const t=r?.headers.get('content-type')||'';return !!r?.ok&&!r.redirected&&!/private|no-store/i.test(r.headers.get('cache-control')||'')&&(image?/^image\//i.test(t):css?/^text\/css/i.test(t):/(?:java|ecma)script/i.test(t))};
    const cached=await cache.match(url);if(good(cached)){done++;continue}
    const r=await fetch(url,{credentials:'omit',redirect:'error',cache:image?'default':'no-cache',referrerPolicy:'no-referrer',signal:abort.signal});
    if(!good(r))continue;
    const size=Number(r.headers.get('content-length')||0);if(size>2000000)continue;
    // Only fetch trusted destination content; never import executable response bodies from another origin.
    if(abort.signal.aborted)continue;
    await cache.put(url,r);done++;
   }catch{}
  }}
  await Promise.all(Array.from({length:4},worker));
 }catch{}finally{clearTimeout(timer)}
 return {done,total:paths.length}
}
const encoder=new TextEncoder(),decoder=new TextDecoder();
// Compression is optional; relay limits and encryption remain unchanged.
async function readLimited(stream,limit){
 const reader=stream.getReader(),chunks=[];let length=0;
 try{for(;;){const r=await reader.read();if(r.done)break;length+=r.value.byteLength;if(length>limit)throw Error('payload_too_large');chunks.push(r.value)}}
 catch(e){try{await reader.cancel()}catch{}throw e}
 finally{reader.releaseLock()}
 const result=new Uint8Array(length);let at=0;for(const chunk of chunks){result.set(chunk,at);at+=chunk.byteLength}return result;
}
async function packPlain(p){
 const plain=encoder.encode(JSON.stringify(p));if(plain.byteLength>MAX_PLAIN)throw Error('payload_too_large');
 if(plain.byteLength>=65536&&typeof CompressionStream==='function'){
  try{const packed=await readLimited(new Blob([plain]).stream().pipeThrough(new CompressionStream('gzip')),MAX_WIRE);
   if(packed.byteLength<plain.byteLength)return packed;
  }catch{}
 }
 if(plain.byteLength>MAX_WIRE)throw Error('payload_too_large');return plain;
}
async function unpackPlain(bytes){
 if(bytes.byteLength>MAX_WIRE)throw Error('payload_too_large');
 if(bytes[0]===31&&bytes[1]===139){
  if(typeof DecompressionStream!=='function')throw Error('compressed_payload_unsupported');
  return readLimited(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')),MAX_PLAIN);
 }
 return bytes;
}
const message=t=>{$('status').textContent=t};
function b64(a){const v=new Uint8Array(a);let s='';for(let i=0;i<v.length;i+=8192)s+=String.fromCharCode(...v.subarray(i,i+8192));return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
function unb64(s){if(!/^[A-Za-z0-9_-]+$/.test(s))throw Error('invalid encoding');return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0))}
function validId(v){return typeof v==='string'&&/^[A-Za-z0-9_-]{8,100}$/.test(v)}
function validSecret(v){return typeof v==='string'&&/^[0-9a-f]{64}$/.test(v)}
function validSession(s,id){return s&&s.browserId===id&&typeof s.token==='string'&&s.token.length>0&&s.token.length<=2048&&Number.isFinite(s.expiresAt)&&s.expiresAt>Date.now()&&s.expiresAt<=Date.now()+14*3600000}
function checkedRouter(){
 const configured=window.LINK_BASE_ROUTER_ORIGIN||(window.LINK_BASE_ROUTER_SAME_ORIGIN===true?location.origin:'');
 if(!configured)throw Error('router_not_configured');
 let u;try{u=new URL(configured)}catch{throw Error('router_invalid_config')}
 if(u.protocol!=='https:'&&!(u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname)))throw Error('router_invalid_config');
 if(u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('router_invalid_config');
 return u.origin;
}
async function call(endpoint,data){
 const router=checkedRouter(),c=new AbortController(),timer=setTimeout(()=>c.abort(),endpoint.startsWith('/api/route')?75000:30000);
 try{
  let res;try{res=await fetch(router+endpoint,{method:data===undefined?'GET':'POST',headers:data===undefined?{}:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data),credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:c.signal})}catch{throw Error(c.signal.aborted?'router_timeout':'router_network')}
  let payload;try{payload=await res.json()}catch{throw Error('router_not_deployed')}
  if(!res.ok)throw Error(typeof payload?.error==='string'?payload.error:'router_http_error');
  if(!payload||typeof payload!=='object')throw Error('router_invalid_response');
  return payload;
 }finally{clearTimeout(timer)}
}
function gameDataValid(kind,x){
 if(!x||typeof x!=='object'||Array.isArray(x)||!isCounter(x.score))return false;
 if(kind==='suika')return Array.isArray(x.fruits)&&x.fruits.length<=500&&x.fruits.every(f=>f&&Number.isInteger(f.level)&&f.level>=0&&f.level<=10&&Number.isFinite(f.x)&&Number.isFinite(f.y))&&[x.current??x.currentLevel,x.next??x.nextLevel].every(n=>Number.isInteger(n)&&n>=0&&n<=10);
 return [3,4,5].includes(x.version)&&Number.isInteger(x.life)&&x.life>=0&&x.life<=3&&Number.isSafeInteger(x.stage)&&x.stage>=1&&Array.isArray(x.map)&&x.map.length===25&&x.map.every(r=>Array.isArray(r)&&r.length===25&&r.every(n=>n===0||n===1))&&Array.isArray(x.pellets)&&x.pellets.length<=625&&Array.isArray(x.powerPellets)&&x.powerPellets.length<=625&&x.player&&typeof x.player==='object'&&Array.isArray(x.ghosts)&&x.ghosts.length===4;
}
function gameSaveValid(k,v){
 const kind=k.endsWith('suika')?'suika':'pacman';
 try{
  if(k.startsWith('lb-native-'))return gameDataValid(kind,JSON.parse(v));
  const raw=kind==='suika'?v.replace(/^SUIKA[567]-/,''):v;
  if(!/^[A-Za-z0-9+/]+={0,2}$/.test(raw))return false;
  return gameDataValid(kind,JSON.parse(atob(raw)));
 }catch{return false}
}
function settingValid(k,v,id){
 if(typeof v!=='string'||v.length>500000)return false;
 if(k==='2048_theme_v3')return v==='dark'||v==='light';
 if(k==='linkBaseSeasonalEmojiV1')return v==='0'||v==='1';
 if(k==='lb-gas-ranking-name')return !!v.trim()&&Array.from(v).length<=24&&!/[\x00-\x1f\x7f-\x9f\u2028\u2029]/.test(v)&&v.normalize('NFKC').toLowerCase()!=='bot';
 if(id&&k==='linkBaseAcknowledgedWarningV1:'+id)return /^[0-9a-f-]{36}$/i.test(v);
 if(id&&k==='linkBaseRegisteredBrowserV1'){try{const x=JSON.parse(v);return x?.browserId===id&&x.registered===true&&Object.keys(x).length===2}catch{return false}}
 if(legacyGameKeys.includes(k)||k==='lb-original-progress:suika'||k==='lb-original-progress:pacman')return gameSaveValid(k,v);
 if(scoreKeys.includes(k))return /^\d{1,16}$/.test(v)&&isCounter(Number(v));
 if(k==='gnomeSound')return v==='0'||v==='1';
 if(k==='lb-original-menu-corner')return /^[0-3]$/.test(v);
 if(k==='floppy2048_history'||k==='floppy2048_level_plays'){
  try{const x=JSON.parse(v);return k==='floppy2048_history'?Array.isArray(x)&&x.length<=1000&&x.every(isHistoryRow):isLevelCounts(x)}catch{return false}
 }
 if(virtualKeys.includes(k)){
  try{const x=JSON.parse(v);return v.length<=100000&&x?.version===1&&typeof x.savedAt==='string'&&Number.isFinite(Date.parse(x.savedAt))&&x.payload&&typeof x.payload==='object'&&!Array.isArray(x.payload)}catch{return false}
 }
 if(k==='linkBaseLastPlayedGameV1')return /^[a-z0-9-]{1,60}$/.test(v);
 if(k==='2048_game_save_v3'||k==='2048_autoplay_checkpoint_v1'){
  try{const x=JSON.parse(v);return !!x&&typeof x==='object'&&!Array.isArray(x)&&Array.isArray(x.grid)&&x.grid.length===4&&x.grid.every(row=>Array.isArray(row)&&row.length===4&&row.every(n=>Number.isSafeInteger(n)&&n>=0))}catch{return false}
 }

 const h=id?'linkBaseOpenedLinkV1:'+id+':':'';
 if(h&&k.startsWith(h))return /^[a-zA-Z0-9_-]{1,150}$/.test(k.slice(h.length))&&/^\d{1,16}$/.test(v)&&Number(v)>0&&Number(v)<=Date.now();
 try{
  const x=JSON.parse(v);
  if(!Array.isArray(x))return false;
  if(id&&k==='linkBaseSidebarV1:visitor:'+id)return x.length<=100&&x.every(y=>y&&typeof y.id==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(y.id)&&typeof y.hidden==='boolean');
  if(id&&k==='linkBaseMusicOrderV1:visitor:'+id)return x.length<=200&&x.every(validMusicPath);
  return (localKeys.includes(k)||(id&&k==='linkCoreVisitorDmRead:'+id))&&x.length<=10000&&x.every(y=>typeof y==='string'&&y.length<=150);
 }catch{return false}
}
function sanitize(p){
 if(!p||![1,2].includes(p.v)||typeof p!=='object')throw Error('invalid payload');
 const out={v:2,identity:null,session:null,settings:{},cookies:{},assets:[],playlists:[],omitted:0};
 if(p.identity!==null&&p.identity!==undefined){
  if(!validId(p.identity.id)||!validSecret(p.identity.secret))throw Error('invalid identity');
  out.identity={id:p.identity.id,secret:p.identity.secret};
 }
 const id=out.identity?.id;
 if(out.identity&&validSession(p.session,id))out.session={token:p.session.token,expiresAt:p.session.expiresAt,browserId:p.session.browserId};
 for(const [k,values] of Object.entries(COOKIE_VALUES))if(values.includes(p.cookies?.[k]))out.cookies[k]=p.cookies[k];
 out.assets=[...new Set(Array.isArray(p.assets)?p.assets.filter(publicAsset):[])].slice(0,MAX_HINTS);
 // Supported data is never silently dropped merely to meet the aggregate limit.
 for(const k of savedKeys(p.settings,id)){
  const v=p.settings?.[k];
  if(v===undefined)continue;
  if(!settingValid(k,v,id)){out.omitted++;continue}
  out.settings[k]=v;
 }
 out.playlists=playlistRows(p.playlists);
 if(Number.isSafeInteger(p.omitted)&&p.omitted>0)out.omitted+=Math.min(p.omitted,2000);
 if(encoder.encode(JSON.stringify(out)).byteLength>MAX_PLAIN)throw Error('payload_too_large');
 return out;
}
async function collect(){
 const id=localStorage.getItem(ID),secret=localStorage.getItem(SECRET);
 if((id||secret)&&(!validId(id)||!validSecret(secret)))throw Error('incomplete identity');
 const p={v:2,identity:id?{id,secret}:null,session:null,settings:{},cookies:{},assets:[],playlists:[]};
 if(id){try{p.session=JSON.parse(sessionStorage.getItem(SESSION)||'null')}catch{}}
 const keys=Object.fromEntries(Array.from({length:localStorage.length},(_,i)=>[localStorage.key(i),true]));
 for(const k of savedKeys(keys,id)){const v=localStorage.getItem(k);if(v!==null)p.settings[k]=v}
 for(const pair of document.cookie.split(';')){const i=pair.indexOf('=');if(i<0)continue;const k=pair.slice(0,i).trim();if(Object.hasOwn(COOKIE_VALUES,k))p.cookies[k]=pair.slice(i+1)}
 [p.assets,p.playlists]=await Promise.all([cacheHints(),playlistStore(false)]);
 return sanitize(p);
}
function restore(p){
 const oldId=localStorage.getItem(ID),oldSecret=localStorage.getItem(SECRET);
 if(p.identity&&((oldId&&oldId!==p.identity.id)||(oldSecret&&oldSecret!==p.identity.secret)))throw Error('identity conflict');
 if(!p.identity&&(oldId||oldSecret))return {skipped:Object.keys(p.settings).length+Object.keys(p.cookies).length+p.playlists.length,personal:false};
 const writes={};let skipped=0;
 for(const [k,v] of Object.entries(p.settings)){
  const old=localStorage.getItem(k);
  if(old===null||old===v){writes[k]=v;continue}
  if(localKeys.includes(k)||k.startsWith('linkCoreVisitorDmRead:')){
   try{const merged=[...new Set([...JSON.parse(old),...JSON.parse(v)])];const text=JSON.stringify(merged);if(settingValid(k,text,p.identity?.id)){writes[k]=text;continue}}catch{}
  }
  if(scoreKeys.includes(k)||k.startsWith('linkBaseOpenedLinkV1:')){writes[k]=String(Math.max(settingValid(k,old,p.identity?.id)?Number(old):0,Number(v)));continue}
  if(k==='floppy2048_level_plays'){
   try{const prev=JSON.parse(old),next=JSON.parse(v);if(isLevelCounts(prev)){writes[k]=JSON.stringify(Object.fromEntries(levels.map(level=>[level,Math.max(prev[level]||0,next[level]||0)])));continue}}catch{}
  }
  if(k==='floppy2048_history'){
   try{const prev=JSON.parse(old),next=JSON.parse(v);if(Array.isArray(prev)&&prev.every(isHistoryRow)){
    const unique=new Map([...prev,...next].map(x=>[JSON.stringify([x.time,x.level,x.score,x.value]),x]));
    writes[k]=JSON.stringify([...unique.values()].sort((x,y)=>x.time-y.time).slice(-1000));continue
   }}catch{}
  }
  if(virtualKeys.includes(k)&&p.identity&&oldId===p.identity.id&&oldSecret===p.identity.secret){
   try{if(settingValid(k,old,p.identity.id)&&Date.parse(JSON.parse(v).savedAt)>Date.parse(JSON.parse(old).savedAt)){writes[k]=v;continue}}catch{}
  }
  // A different save, sidebar order or music order on the destination is never overwritten.
  skipped++;
 }
 if(p.identity){writes[ID]=p.identity.id;writes[SECRET]=p.identity.secret}
 const before=new Map(Object.keys(writes).map(k=>[k,localStorage.getItem(k)])),oldSession=sessionStorage.getItem(SESSION);
 try{
  for(const [k,v] of Object.entries(writes))localStorage.setItem(k,v);
  if(p.session&&p.identity&&validSession(p.session,p.identity.id)){
   let existing;try{existing=JSON.parse(oldSession||'null')}catch{}
   if(!validSession(existing,p.identity.id)||existing.expiresAt<p.session.expiresAt)sessionStorage.setItem(SESSION,JSON.stringify(p.session));
  }
  for(const [k,v] of Object.entries(p.cookies)){
   if(document.cookie.split(';').some(x=>x.trim().startsWith(k+'='))){if(!document.cookie.split(';').some(x=>x.trim()===k+'='+v))skipped++;continue}
   document.cookie=k+'='+v+'; Max-Age=31536000; Path=/; SameSite=Lax; Secure';
  }
 }catch(e){
  for(const [k,v] of before){try{v===null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch{}}
  try{oldSession===null?sessionStorage.removeItem(SESSION):sessionStorage.setItem(SESSION,oldSession)}catch{}
  throw e;
 }
 return {skipped,personal:true};
}
function openDestination(o){if(!targets.includes(o))throw Error('invalid destination');location.replace(o+'/')}
function setRoutingBusy(busy){const p=$('routingProgress');if(p)p.hidden=!busy}
function choice(label,handler){setRoutingBusy(false);const b=$('action');b.hidden=false;b.textContent=label;b.onclick=handler}
// A completed assignment skips repeated transfers from a now-stale entry.
const primary='https://my-links-phdf.onrender.com',secondary='https://my-links-fzej.onrender.com';
function pinKey(){
 let id;
 try{id=localStorage.getItem(ID)}catch{}
 return 'linkBaseRouteV1:'+(validId(id)?id:'guest');
}
function readPin(key){
 try{const value=localStorage.getItem(key);if(targets.includes(value))return value}catch{}
 return '';
}
function rememberPin(key,value){
 if(!targets.includes(value))return;
 try{localStorage.setItem(key,value)}catch{}
}
// Use a top-level visit once, so Safari does not need third-party storage.
// Only a destination number crosses origins. No visitor IDs or login secrets.
function viaPrimary(){
 const match=/^#assigned-([1-6])$/.exec(location.hash);
 if(match)return targets[Number(match[1])-1];
 location.replace(primary+'/routing-live.html#choose-secondary');
 return '';
}
function replyToSecondary(destination){
 location.replace(secondary+'/routing-live.html#assigned-'+(targets.indexOf(destination)+1));
}
async function chooseForSecondary(){
 const key=pinKey(),hint=key+':preferred';
 let destination=readPin(key)||readPin(hint);
 if(!destination){
  try{
   const route=await call('/api/route?receiver=1');
   if(!targets.includes(route.destination)||!route.receiver||route.receiverVersion!==4)throw Error('invalid route');
   destination=route.destination;
  }catch{destination=targets[0]}
  destination=readPin(key)||readPin(hint)||destination;
  rememberPin(hint,destination);
 }
 replyToSecondary(destination);
}
async function entry(){
 if(new URLSearchParams(location.search).get('resetConsent')==='1')clearAuto();
 if(location.origin===primary&&location.hash==='#choose-secondary')return chooseForSecondary();
 const keyForVisitor=pinKey(),fixed=readPin(keyForVisitor);
 if(fixed){openDestination(fixed);return}
 const preferred=location.origin===secondary?viaPrimary():readPin(keyForVisitor+':preferred');
 if(location.origin===secondary&&!preferred)return;
 message('端末に保存されているデータを確認しています。');
 const state=await collect();
 const hasPersonal=!!state.identity||Object.keys(state.settings).length>0||Object.keys(state.cookies).length>0||state.playlists.length>0||state.omitted>0;
 const hasState=hasPersonal||state.assets.length>0;
 message('Renderの通信量と引き継ぎ可能な配信先を確認しています。');
 const route=preferred?{destination:preferred,receiver:true,receiverVersion:4}:await call('/api/route'+(hasPersonal?'?receiver=1':''));
 if(!targets.includes(route.destination)||route.destination===location.origin)throw Error('router_invalid_response');
 $('detail').textContent=preferred?preferred.slice(8):route.destination.replace('https://','')+' ／ 計測 '+new Date(route.measuredAt).toLocaleString('ja-JP');
 if(route.measurementDelayed)$('detail').textContent+=' ／ 計測遅延中（参考値）';
 if(!hasState||(!hasPersonal&&(!route.receiver||route.receiverVersion!==4))){const chosen=readPin(keyForVisitor)||route.destination;rememberPin(keyForVisitor,chosen);openDestination(chosen);return}
 if(!route.receiver||route.receiverVersion!==4)throw Error('no_migration_destination');
 async function transfer(remember=false){
  $('action').disabled=true;setRoutingBusy(true);message('キャッシュと保存データを引き継いでいます。');
  if($('autoConsentRow'))$('autoConsentRow').hidden=true;
  try{
   const key=crypto.getRandomValues(new Uint8Array(32)),iv=crypto.getRandomValues(new Uint8Array(12));
   const aes=await crypto.subtle.importKey('raw',key,'AES-GCM',false,['encrypt']);
   const plain=await packPlain(state);
   const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(route.destination)},aes,plain);
   const r=await call('/api/handoff',{destination:route.destination,iv:b64(iv),ciphertext:b64(cipher)});
   if(!/^[A-Za-z0-9_-]{43}$/.test(r.code))throw Error('invalid code');
   if(remember&&state.identity)saveAuto(state.identity.id);
   const target=new URL('/routing-receive.html',route.destination);
   target.hash='v=1&code='+r.code+'&key='+b64(key);
   const concurrent=readPin(keyForVisitor);
   if(concurrent){openDestination(concurrent);return}
   rememberPin(keyForVisitor,route.destination);
   location.replace(target.href);
  }catch{fallback()}
 }
 // Public cache hints and non-credential settings move automatically.
 // Private login identity/playlist data require explicit consent, which can be remembered for 30 days.
 if(!state.identity&&!state.playlists.length&&!state.settings['lb-gas-ranking-name']){await transfer();return}
 if(state.identity&&getAuto(state.identity.id)){await transfer();return}
 message('利用者情報と保存データを、選択されたLINK BASE配信先へ暗号化して引き継ぎます。');
 const row=$('autoConsentRow');if(row&&state.identity)row.hidden=false;
 choice('引き継いで移動',()=>transfer(!!$('autoConsent')?.checked));
}
async function receive(){
 if(!targets.includes(location.origin))throw Error('invalid receiver');
 const m=/^#v=1&code=([A-Za-z0-9_-]{43})&key=([A-Za-z0-9_-]{43})$/.exec(location.hash);
 // Remove capability from the current history entry before further work.
 history.replaceState(null,'',location.pathname);
 if(!m)throw Error('expired_or_invalid');
 message('利用者情報を引き継いでいます。');
 const r=await call('/api/redeem',{code:m[1]}),iv=unb64(r.iv);
 if(iv.length!==12)throw Error('invalid IV');
 const aes=await crypto.subtle.importKey('raw',unb64(m[2]),'AES-GCM',false,['decrypt']);
 const wire=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:encoder.encode(location.origin)},aes,unb64(r.ciphertext));
 const plain=await unpackPlain(new Uint8Array(wire));
 const p=sanitize(JSON.parse(decoder.decode(plain)));
 const restored=restore(p);
 message('公開キャッシュを準備しています。');
 const [playlistOK,warmed]=await Promise.all([p.playlists.length&&restored.personal?playlistStore(true,p.playlists):Promise.resolve(!p.playlists.length),warmAssets(p.assets)]);
 const issues=restored.skipped+p.omitted+(playlistOK?0:1);
 if(issues||warmed.done<warmed.total){
  message('引き継ぎが完了しました。一部の保存データは既存の内容を優先し、未取得の公開ファイルは通常の読み込みで取得します。');
  $('detail').textContent='公開キャッシュ '+warmed.done+'/'+warmed.total+' ／ 保護・省略 '+issues;
  // Continue automatically; retain original data on source.
  await new Promise(resolve=>setTimeout(resolve,1200));
 }else message('引き継ぎが完了しました。');
 openDestination(location.origin);
}
try{if(document.body.dataset.routingPage==='receive')await receive();else await entry()}
catch{fallback()}
function fallback(){
 // Never forward the handoff fragment, query or credentials on failure.
 if(document.body.dataset.routingPage==='entry'&&!readPin(pinKey()))rememberPin(pinKey(),targets[0]);
 location.replace('https://link-base1.onrender.com/');
}
})();

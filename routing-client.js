/* LINK BASE opt-in Render routing and encrypted visitor handoff. */
(async()=>{
'use strict';
const $=id=>document.getElementById(id);
const targets=Array.from({length:6},(_,i)=>'https://link-base'+(i+1)+'.onrender.com');
const ID='linkCoreNoticeBrowserIdV1',SECRET='linkCorePrivateChatSecretV1',SESSION='linkCoreVisitorSessionV1';
const COOKIE_VALUES={linkBaseDisplayModeV2:['standard','luxury'],linkBaseWallpaperV1:['ocean','aurora','amethyst','sunset','forest','ice','rose','midnight','lagoon','dune'],linkBaseSeasonEffectsV1:['off','on','calm','intense']};
const localKeys=['linkCoreReadNewLinksV1','linkCoreReadSideTabsV1'];
const encoder=new TextEncoder(),decoder=new TextDecoder();
const message=t=>{$('status').textContent=t};
function b64(a){return btoa(String.fromCharCode(...new Uint8Array(a))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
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
 const router=checkedRouter(),c=new AbortController(),timer=setTimeout(()=>c.abort(),endpoint==='/api/route'?75000:30000);
 try{
  let res;try{res=await fetch(router+endpoint,{method:data===undefined?'GET':'POST',headers:data===undefined?{}:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data),credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:c.signal})}catch{throw Error(c.signal.aborted?'router_timeout':'router_network')}
  let payload;try{payload=await res.json()}catch{throw Error('router_not_deployed')}
  if(!res.ok)throw Error(typeof payload?.error==='string'?payload.error:'router_http_error');
  if(!payload||typeof payload!=='object')throw Error('router_invalid_response');
  return payload;
 }finally{clearTimeout(timer)}
}
function sanitize(p){
 if(!p||p.v!==1||typeof p!=='object')throw Error('invalid payload');
 const out={v:1,identity:null,session:null,settings:{},cookies:{}};
 if(p.identity!==null&&p.identity!==undefined){
  if(!validId(p.identity.id)||!validSecret(p.identity.secret))throw Error('invalid identity');
  out.identity={id:p.identity.id,secret:p.identity.secret};
 }
 if(out.identity&&validSession(p.session,out.identity.id))out.session={token:p.session.token,expiresAt:p.session.expiresAt,browserId:p.session.browserId};
 const keys=[...localKeys,...(out.identity?['linkCoreVisitorDmRead:'+out.identity.id]:[])];
 for(const k of keys){const v=p.settings?.[k];if(typeof v==='string'&&v.length<=2000){try{const a=JSON.parse(v);if(Array.isArray(a)&&a.length<=2000&&a.every(x=>typeof x==='string'&&x.length<=150))out.settings[k]=v}catch{}}}
 for(const [k,values] of Object.entries(COOKIE_VALUES)){if(values.includes(p.cookies?.[k]))out.cookies[k]=p.cookies[k]}
 return out;
}
function collect(){
 const id=localStorage.getItem(ID),secret=localStorage.getItem(SECRET);
 // Do not migrate partial credentials, or silently create another browser identity.
 if((id||secret)&&(!validId(id)||!validSecret(secret)))throw Error('incomplete identity');
 const p={v:1,identity:id?{id,secret}:null,session:null,settings:{},cookies:{}};
 if(id){try{p.session=JSON.parse(sessionStorage.getItem(SESSION)||'null')}catch{}}
 for(const k of [...localKeys,...(id?['linkCoreVisitorDmRead:'+id]:[])]){const v=localStorage.getItem(k);if(v!==null)p.settings[k]=v}
 for(const pair of document.cookie.split(';')){const i=pair.indexOf('=');if(i<0)continue;const k=pair.slice(0,i).trim();if(Object.hasOwn(COOKIE_VALUES,k))p.cookies[k]=pair.slice(i+1)}
 return sanitize(p);
}
function restore(p){
 const oldId=localStorage.getItem(ID),oldSecret=localStorage.getItem(SECRET);
 // Never silently overwrite an identity already established on a different origin.
 if(p.identity&&((oldId&&oldId!==p.identity.id)||(oldSecret&&oldSecret!==p.identity.secret)))throw Error('identity conflict');
 const writes={...p.settings};if(p.identity){writes[ID]=p.identity.id;writes[SECRET]=p.identity.secret}
 const before=new Map(Object.keys(writes).map(k=>[k,localStorage.getItem(k)])),oldSession=sessionStorage.getItem(SESSION);
 try{
  for(const [k,v] of Object.entries(writes))localStorage.setItem(k,v);
  if(p.session&&validSession(p.session,p.identity.id))sessionStorage.setItem(SESSION,JSON.stringify(p.session));
  for(const [k,v] of Object.entries(p.cookies))document.cookie=k+'='+v+'; Max-Age=31536000; Path=/; SameSite=Lax; Secure';
 }catch(e){
  for(const [k,v] of before){try{v===null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch{}}
  try{oldSession===null?sessionStorage.removeItem(SESSION):sessionStorage.setItem(SESSION,oldSession)}catch{}
  throw e;
 }
}
function openDestination(o){if(!targets.includes(o))throw Error('invalid destination');location.replace(o+'/')}
function setRoutingBusy(busy){const p=$('routingProgress');if(p)p.hidden=!busy}
function choice(label,handler){setRoutingBusy(false);const b=$('action');b.hidden=false;b.textContent=label;b.onclick=handler}
async function entry(){
 message('Renderの通信量と配信先を確認しています。');
 const route=await call('/api/route');
 if(!targets.includes(route.destination)||route.destination===location.origin)throw Error('router_invalid_response');
 $('detail').textContent=route.destination.replace('https://','')+' ／ 計測 '+new Date(route.measuredAt).toLocaleString('ja-JP');
 if(route.measurementDelayed)$('detail').textContent+=' ／ 計測遅延中（参考値）';
 let state;
 try{state=collect()}catch{
  message('このブラウザの識別情報を安全に移行できません。既存データは変更していません。');
  choice('データを移行せず開く',()=>openDestination(route.destination));return;
 }
 const hasState=!!state.identity||Object.keys(state.settings).length>0||Object.keys(state.cookies).length>0;
 if(!hasState){openDestination(route.destination);return}
 if(!route.receiver){
  message('選択された配信先には、まだ引き継ぎ機能が配信されていません。データを失わないよう自動移動を停止しました。');
  choice('データを移行せず開く',()=>openDestination(route.destination));return;
 }
 // The explicit consent is for moving a browser identity and a private visitor session.
 message('選択された配信先へ、この端末の利用者情報と設定を暗号化して引き継げます。');
 choice('引き継いで移動',async()=>{
  $('action').disabled=true;setRoutingBusy(true);message('利用者情報を引き継いでいます。');
  try{
   const key=crypto.getRandomValues(new Uint8Array(32)),iv=crypto.getRandomValues(new Uint8Array(12));
   const aes=await crypto.subtle.importKey('raw',key,'AES-GCM',false,['encrypt']);
   const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(route.destination)},aes,encoder.encode(JSON.stringify(state)));
   const r=await call('/api/handoff',{destination:route.destination,iv:b64(iv),ciphertext:b64(cipher)});
   if(!/^[A-Za-z0-9_-]{43}$/.test(r.code))throw Error('invalid code');
   // The server only holds ciphertext. The key and one-use code are in the fragment, not sent in HTTP.
   const target=new URL('/routing-receive.html',route.destination);
   target.hash='v=1&code='+r.code+'&key='+b64(key);
   location.replace(target.href);
  }catch{setRoutingBusy(false);message('引き継ぎに失敗しました。再試行してください。既存データは変更していません。');$('action').disabled=false}
 });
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
 const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:encoder.encode(location.origin)},aes,unb64(r.ciphertext));
 const p=sanitize(JSON.parse(decoder.decode(plain)));
 try{restore(p)}catch(e){
  message(e.message==='identity conflict'?'この配信先には別の利用者情報があります。上書きしていません。':'設定を保存できませんでした。元の情報を保持しています。');
  choice('この配信先の既存データで開く',()=>openDestination(location.origin));return;
 }
 message('引き継ぎが完了しました。');
 openDestination(location.origin);
}
try{if(document.body.dataset.routingPage==='receive')await receive();else await entry()}
catch(e){
 const errors={
  router_not_configured:'振り分けサーバーの接続先が未設定です。',
  router_invalid_config:'振り分けサーバーのURL設定が正しくありません。',
  router_not_deployed:'指定した接続先に振り分けAPIが配信されていません。',
  router_credentials_missing:'振り分けサーバーにRender APIキーが設定されていません。',
  router_budgets_missing:'ワークスペースごとの通信量予算が未設定です。',
  metrics_unavailable:'Renderの通信量を確認できません。APIの権限や計測データを確認してください。',
  no_available_destination:'現在、安全に転送できる配信先がありません。',
  router_timeout:'振り分けサーバーの応答に時間がかかっています。再試行してください。',
  router_network:'振り分けサーバーとの通信に失敗しました。',
  entry:'この入口からのアクセスは許可されていません。',
  origin:'このサイトの接続が許可されていません。',
  target:'この引き継ぎ先は許可されていません。',
  expired_or_invalid:'引き継ぎコードが無効か期限切れです。入口からやり直してください。',
  router_invalid_response:'配信先の応答が正しくありません。'
 };
 const code=Object.hasOwn(errors,e?.message)?e.message:'router_unavailable';
 message(errors[code]||'振り分け処理が失敗しました。既存データは変更していません。');
 $('detail').textContent='エラーコード: '+code;
 if(document.body.dataset.routingPage==='receive'){
  choice('入口に戻る',()=>location.replace('https://my-links-test.onrender.com/routing-live.html'));
 }else choice('再試行',()=>location.reload());
}
})();


(() => {
'use strict';
const GAS_URL='https://script.google.com/macros/s/AKfycbyAEr3eYV3r11aZnrnd9rr8xLJ3N5_JmmZ8hHtI2vt9dhlx2vC71ch8a0RwdZSYPr7YIQ/exec';
const pending=new Map();let bridgeWindow=null,bridgeOrigin='',adminToken='',memoToken='',memos=[]; let requestSeq=0;
let readyResolve;const bridgeReady=new Promise(resolve=>readyResolve=resolve);const frame=document.getElementById('gasBridge');
const embedded=new URLSearchParams(location.search).get('embedded')==='1';
function isGasOrigin(origin){if(origin==='https://script.google.com'||origin==='https://script.googleusercontent.com')return true;try{const h=new URL(origin).hostname;return origin.startsWith('https://')&&(h==='googleusercontent.com'||h.endsWith('.googleusercontent.com'))}catch(_){return false}}
function isBridgeFrame(source) {
  // GAS の中継 iframe をたどり、設定したブリッジの配下か確認する。
  while (source && source !== window) {
    if (source === frame.contentWindow) return true;
    const parent = source.parent;
    if (parent === source) break;
    source = parent;
  }
  return false;
}
window.addEventListener('message',event=>{
 if(!isGasOrigin(event.origin))return;
 const d=event.data;if(!d||typeof d!=='object')return;
 if(d.type==='DAILY_CORE_BRIDGE_READY'){
  if(embedded || bridgeWindow || !isBridgeFrame(event.source))return;
  bridgeWindow=event.source;bridgeOrigin=event.origin;readyResolve();return;
 }
 if(d.type==='DAILY_CORE_RESPONSE'){
  if(embedded||event.source!==bridgeWindow||event.origin!==bridgeOrigin||!pending.has(d.id))return;
  const p=pending.get(d.id);pending.delete(d.id);d.ok?p.resolve(d.result):p.reject(new Error(d.error||'通信エラー'));
 }
});
if(!embedded)frame.src=GAS_URL+'?mode=bridge';
const GAS_TIMEOUT_MS = 30000;
function waitForBridge() {
  if (bridgeWindow && bridgeOrigin) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('GASとの接続に時間がかかっています。時間をおいて再試行してください。')), GAS_TIMEOUT_MS);
    bridgeReady.then(() => { clearTimeout(timer); resolve(); });
  });
}
function call(method,...args){if(embedded){return new Promise((resolve,reject)=>{const id='memo-'+Date.now()+'-'+(++requestSeq);const timer=setTimeout(()=>{pending.delete(id);reject(new Error('管理者ページとの通信がタイムアウトしました。メモ帳を閉じて開き直してください。'))},GAS_TIMEOUT_MS);pending.set(id,{resolve:v=>{clearTimeout(timer);resolve(v)},reject:e=>{clearTimeout(timer);reject(e)}});window.parent.postMessage({type:'LINK_CORE_MEMO_REQUEST',id,method,args},location.origin)})}return callBridge(method, ...args);
}
function callBridge(method, ...args) {
  return waitForBridge().then(() => new Promise((resolve, reject) => {
    const id = (crypto.randomUUID && crypto.randomUUID()) || String(Date.now() + Math.random());
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error('サーバーから応答がありません。時間をおいて再試行してください。'));
    }, GAS_TIMEOUT_MS);

    pending.set(id, {
      resolve: value => { clearTimeout(timer); resolve(value); },
      reject: error => { clearTimeout(timer); reject(error); }
    });
    try {
      bridgeWindow.postMessage({ type: 'DAILY_CORE_REQUEST', id, method, args }, bridgeOrigin);
    } catch (error) {
      pending.delete(id);
      clearTimeout(timer);
      reject(error);
    }
  }));
}
const $=id=>document.getElementById(id);
let memoOperation=null;
function syncMemoOperation(){
 const busy=!!memoOperation;
 for(const id of ['newButton','saveButton','cancelButton'])$(id).disabled=busy;
 for(const id of ['memoTitle','memoBody'])$(id).readOnly=busy;
 for(const button of $('memoList').querySelectorAll('[data-edit],[data-delete]'))button.disabled=busy;
}
function beginMemoOperation(){
 if(memoOperation||!memoToken||!adminToken)return null;
 const operation={memoToken,adminToken};
 memoOperation=operation;syncMemoOperation();return operation;
}
function currentMemoOperation(operation){return memoOperation===operation&&operation.memoToken===memoToken&&operation.adminToken===adminToken;}
function finishMemoOperation(operation){if(memoOperation===operation){memoOperation=null;syncMemoOperation();}}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function dateLabel(v){if(!v)return '';const d=new Date(v);return Number.isNaN(d.getTime())?String(v):d.toLocaleString('ja-JP',{dateStyle:'medium',timeStyle:'short'})}
function showMemoError(message){$('memoList').setAttribute('aria-busy','false');$('memoList').innerHTML='<div class="empty">メモの読み込みに失敗しました：'+esc(message||'通信エラー')+'<div class="actions" style="justify-content:center"><button class="secondary" id="retryMemosButton" type="button"><svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px;margin-right:5px"><path d="M20 7v5h-5"/><path d="M20 12a8 8 0 1 1-2.3-5.7L20 9"/></svg>再試行</button></div></div>';const b=$('retryMemosButton');if(b)b.addEventListener('click',async()=>{b.disabled=true;try{await loadMemos()}catch(err){showMemoError(err.message)}})}
function showMemoSkeleton(){ $('memoList').setAttribute('aria-busy','true'); $('memoList').innerHTML=Array.from({length:3},()=>'<div class="skeleton-card" aria-hidden="true"><div class="skeleton-line title"></div><div class="skeleton-line long"></div><div class="skeleton-line medium"></div><div class="skeleton-line short"></div></div>').join('') }
async function loadMemos(){const operation=beginMemoOperation();if(!operation)return;showMemoSkeleton();try{const data=await call('getMemos',operation.memoToken,operation.adminToken);if(!currentMemoOperation(operation))return;memos=Array.isArray(data.memos)?data.memos:[];render()}catch(error){if(currentMemoOperation(operation))throw error;}finally{if(currentMemoOperation(operation))$('memoList').setAttribute('aria-busy','false');finishMemoOperation(operation);}}
if(embedded){
 window.addEventListener('message', event => {
  if(event.origin!==location.origin||event.source!==window.parent)return;
  const data=event.data;
  if(!data||data.type!=='LINK_CORE_MEMO_RESPONSE'||!pending.has(data.id))return;
  const item=pending.get(data.id);pending.delete(data.id);
  data.ok?item.resolve(data.result):item.reject(new Error(data.error||'通信に失敗しました。'));
 });
 $('password').closest('label')?.classList.add('hidden');
 $('password').hidden = true;
 $('password').required = false;
 document.querySelector('label[for="password"]')?.classList.add('hidden');
 $('loginButton').disabled = true;
 window.addEventListener('message',async event=>{
  if(event.origin!==location.origin||event.source!==window.parent||!event.data||event.data.type!=='LINK_CORE_ADMIN_TOKEN'||typeof event.data.token!=='string'||!event.data.token)return;
  if(adminToken&&adminToken!==event.data.token){stopMemoExpiry();adminDeadline=0;memoToken='';memoOperation=null;memos=[];closeEditor();render();$('appPanel').classList.add('hidden');$('loginPanel').classList.remove('hidden');}
  adminToken=event.data.token;
  $('loginButton').disabled = false;
 });
} else {
 window.addEventListener('load',()=>{if(window.parent!==window)window.parent.postMessage({type:'MEMO_EMBED_READY'},location.origin)});
}
function render(){$('memoList').setAttribute('aria-busy','false');const q=$('search').value.trim().toLowerCase();const list=memos.filter(m=>(m.title+' '+m.body).toLowerCase().includes(q));$('memoList').innerHTML=list.length?list.map(m=>'<article class="memo"><h3>'+esc(m.title)+'</h3><div class="memo-body">'+esc(m.body)+'</div><div class="meta">更新：'+esc(dateLabel(m.updatedAt))+'</div><div class="actions"><button class="secondary" type="button" data-edit="'+esc(m.id)+'">編集</button><button class="danger" type="button" data-delete="'+esc(m.id)+'">削除</button></div></article>').join(''):'<div class="empty">メモはまだありません。</div>';syncMemoOperation();}
function openEditor(m){if(memoOperation)return;$('editor').classList.remove('hidden');$('editorHeading').textContent=m?'メモを編集':'新しいメモ';$('memoId').value=m?m.id:'';$('memoTitle').value=m?m.title:'';$('memoBody').value=m?m.body:'';$('saveStatus').textContent='';$('memoTitle').focus();$('editor').scrollIntoView({behavior:'smooth',block:'start'})}
function closeEditor(){$('editor').classList.add('hidden');$('memoForm').reset();$('memoId').value='';$('saveStatus').textContent=''}
$('loginForm').addEventListener('submit',async e=>{
 e.preventDefault(); if($('loginButton').disabled)return; $('loginButton').disabled=true; $('loginError').textContent='ログイン中…';
 try {
  if (!embedded) {
   const loginStartedAt = Date.now();
   const result = await call('authenticateAdmin', $('password').value);
   if (!result?.token) throw new Error('管理者認証を確認できませんでした。');
   adminToken = result.token;
   stopMemoExpiry();
   adminDeadline=loginSessionDeadline(result,loginStartedAt);
   if(!(adminDeadline>Date.now()))throw Error('管理者ログインの有効期限が切れました。');
   stopMemoExpiry=watchSessionExpiry(adminDeadline,()=>location.reload());
  }
  const authAdmin=adminToken,memoStartedAt=Date.now();
  const memoAuth = await call('authenticateMemo', $('memoPassword').value, authAdmin);
  if(authAdmin!==adminToken) return;
  if (!memoAuth?.token) throw new Error('メモ帳の認証を確認できませんでした。');
  const deadline=Math.min(adminDeadline||Infinity,loginSessionDeadline(memoAuth,memoStartedAt));
  if(!(deadline>Date.now()))throw Error('メモ帳の認証の有効期限が切れました。');
  stopMemoExpiry();stopMemoExpiry=watchSessionExpiry(deadline,()=>location.reload());
  memoToken = memoAuth.token;
  $('memoPassword').value = '';
  $('password').value = '';
  $('loginPanel').classList.add('hidden'); $('appPanel').classList.remove('hidden'); $('loginError').textContent='';
  try{await loadMemos()}catch(loadErr){showMemoError(loadErr.message||'通信エラー');return}
 } catch(err) { $('loginError').textContent=err.message||'ログインできませんでした。'; }
 finally { $('loginButton').disabled=false; }
});
$('memoForm').addEventListener('submit',async e=>{
 e.preventDefault();
 const operation=beginMemoOperation();if(!operation)return;
 $('saveStatus').textContent='保存中…';
 try{
  let id=$('memoId').value;
  if(!id){id=(crypto.randomUUID&&crypto.randomUUID())||('memo-'+Date.now()+'-'+Math.random().toString(36).slice(2));$('memoId').value=id;}
  const data=await call('saveMemo',{id,title:$('memoTitle').value,body:$('memoBody').value},operation.memoToken,operation.adminToken);
  if(!currentMemoOperation(operation))return;
  memos=Array.isArray(data.memos)?data.memos:[];render();closeEditor();
 }catch(err){if(currentMemoOperation(operation))$('saveStatus').textContent=err.message||'保存に失敗しました。';}
 finally{finishMemoOperation(operation);}
});
$('memoList').addEventListener('click',async e=>{
 if(memoOperation)return;
 const edit=e.target.closest('[data-edit]'),del=e.target.closest('[data-delete]');
 if(edit){const memo=memos.find(m=>m.id===edit.dataset.edit);if(memo)openEditor(memo);}
 if(del){const memo=memos.find(m=>m.id===del.dataset.delete);if(!memo||!confirm('「'+memo.title+'」を削除しますか？'))return;
  const operation=beginMemoOperation();if(!operation)return;
  try{const data=await call('deleteMemo',memo.id,operation.memoToken,operation.adminToken);if(!currentMemoOperation(operation))return;memos=Array.isArray(data.memos)?data.memos:[];if($('memoId').value===memo.id)closeEditor();render();}
  catch(err){if(currentMemoOperation(operation))alert(err.message||'削除に失敗しました。');}
  finally{finishMemoOperation(operation);}
 }
});
for(const id of ['memoLoginBack','memoWorkspaceBack'])$(id)?.addEventListener('click',()=>{if(memoOperation)return;if(!$('editor').classList.contains('hidden')){if(($('memoTitle').value||$('memoBody').value)&&!confirm('編集中のメモを破棄しますか？'))return;closeEditor();return;}if(embedded)window.parent.postMessage({type:'LINK_CORE_MEMO_CLOSE'},location.origin);else location.assign('./admin.html');});
$('newButton').addEventListener('click',()=>openEditor(null));$('cancelButton').addEventListener('click',()=>{if(!memoOperation)closeEditor();});$('search').addEventListener('input',()=>{if($('memoList').getAttribute('aria-busy')!=='true')render();});
function loginSessionDeadline(auth,startedAt) {
  const absolute=Number(auth.expiresAt),maxSeconds=14*3600;
  if(Number.isFinite(absolute)&&absolute>0)return Math.min(absolute,startedAt+maxSeconds*1000);
  const seconds=Number(auth.expiresIn);
  return startedAt+(Number.isFinite(seconds)&&seconds>=0?Math.min(seconds,maxSeconds):1800)*1000;
}
function watchSessionExpiry(deadline, onExpired) {
  function checkExpiry() {
    if (Date.now() < deadline) return;
    stopWatching();
    onExpired();
  }
  function stopWatching() {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', checkExpiry);
    window.removeEventListener('pageshow', checkExpiry);
  }
  const timer = setTimeout(checkExpiry, Math.max(0, deadline - Date.now()));
  document.addEventListener('visibilitychange', checkExpiry);
  window.addEventListener('pageshow', checkExpiry);
  return stopWatching;
}

let stopMemoExpiry = () => {}, adminDeadline=0;
$('logoutButton').addEventListener('click', async event => {
  event.currentTarget.disabled = true;
  stopMemoExpiry();
  const token = adminToken;
  adminToken = '';memoToken='';memoOperation=null;memos=[];syncMemoOperation();
  $('appPanel').classList.add('hidden');
  closeEditor();
  try { if (token && !embedded) await call('logoutCurrentSession', token); }
  catch (_) {}
  finally {
    if (embedded) window.parent.postMessage({type:'LINK_CORE_MEMO_CLOSE'},location.origin);
    else location.reload();
  }
});
})();

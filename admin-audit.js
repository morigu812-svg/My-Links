(()=>{'use strict';
const $=id=>document.getElementById(id),GAS_URL='https://script.google.com/macros/s/AKfycbyAEr3eYV3r11aZnrnd9rr8xLJ3N5_JmmZ8hHtI2vt9dhlx2vC71ch8a0RwdZSYPr7YIQ/exec';
let token='',expiry=0;try{token=sessionStorage.getItem('linkCoreAuditToken')||'';expiry=Number(sessionStorage.getItem('linkCoreAuditExpiresAt'))||0;}catch{}
let renderedAuditSignatures=[];
let overviewAt=0;let activeType='',logs=[],cursor=null,generation=0,loading=false,verified=false,bridgeWindow=null,bridgeOrigin='',bridgeReadyResolve;const pending=new Map(),ready=new Promise(resolve=>{bridgeReadyResolve=resolve});
const types={login:'管理者ログイン',logout:'ログアウト',link:'リンククリック',click:'ボタン操作',navigate:'画面表示',operation:'操作要求'};
const labels={sideClickLogs:'クリック履歴を表示',sideVisitorLogins:'利用者ログイン履歴を表示',sideStaffChat:'管理者チャットを表示',sideChat:'利用者チャットを表示',sideVisitorPersonalChat:'利用者個人チャットを表示',sideMemos:'メモ帳を表示',sideAdd:'リンクを追加',sideLogDashboard:'ログ分析を表示',sideVisitorDirectory:'利用者一覧を表示',sideOnlineVisitors:'オンラインの利用者を表示',sideVisitorWarning:'警告画面を表示',sideVisitorDowntime:'休止時間画面を表示',sideFilterAccess:'フィルター別アクセス状況を表示',sideVirtualGame:'LINK BASE GAMESを開く',saveLink:'リンク保存の要求',deleteLink:'リンク削除の要求',restoreTrash:'ごみ箱から復元の要求',deleteTrashPermanently:'完全削除の要求',emptyTrash:'ごみ箱を空にする要求',setVisitorBan:'BAN設定の要求',setVisitorWarning:'警告設定の要求',saveVisitorDowntime:'休止時間変更の要求',setStaffNickname:'管理者名変更の要求',setClickBrowserName:'ブラウザ名変更の要求',deleteClickLogs:'クリック履歴全削除の要求',deleteClickLog:'クリック履歴削除の要求',logoutAllBrowsers:'全員ログアウトの要求',logoutAllVisitors:'利用者全員ログアウトの要求',saveOfficialLink:'公式リンク保存の要求',deleteOfficialLink:'公式リンク削除の要求',setLinkViewVisibility:'閲覧数公開設定の要求',setLinkPageGroup:'集計グループ設定の要求',deleteStaffChatMessage:'管理者チャット削除の要求',deleteVisitorChatMessage:'利用者チャット削除の要求'};
const additionalLabels={"staffNicknameBadge":"自分の管理者名の設定を開く","sideAdd":"リンクを追加のボタンを押した","sideStaffChat":"管理者専用チャットのボタンを押した","sideVisitorPersonalChat":"利用者個人チャットのボタンを押した","sideChat":"利用者チャットのボタンを押した","sideMemos":"メモ帳のボタンを押した","sideFilterAccess":"フィルター別アクセス状況のボタンを押した","sideVisitorWarning":"警告のボタンを押した","sideVisitorDowntime":"休止時間のボタンを押した","sideVisitorDirectory":"利用者一覧のボタンを押した","sideOnlineVisitors":"オンラインの利用者のボタンを押した","sideBanAppeals":"異議申し立てのボタンを押した","sideLinkReports":"リンク報告のボタンを押した","sideClickLogs":"クリック履歴のボタンを押した","sideVisitorLogins":"利用者ログイン履歴のボタンを押した","sidePageGroups":"同じページの集計設定のボタンを押した","linkViewsSettings":"閲覧数・公開設定のボタンを押した","sideLogDashboard":"ログ分析のボタンを押した","sideSecurityEvents":"セキュリティ検知のボタンを押した","sideLinkOperations":"リンク操作履歴のボタンを押した","sideVisitorCounter":"来客数カウンターのボタンを押した","sideTrash":"ゴミ箱のボタンを押した","sideDiagnosis":"リンク診断のボタンを押した","sideShare":"このページを共有のボタンを押した","staffBrowserSettings":"サブブラウザを設定のボタンを押した","openAdminHelp":"管理者機能の使い方のボタンを押した","sidePageGuide":"このページの仕組みのボタンを押した","adminLogout":"ログアウトのボタンを押した","logoutAllVisitors":"利用者を全員ログアウトのボタンを押した","logoutAllBrowsers":"全ブラウザをログアウトのボタンを押した","addBtn":"リンクを追加のボタンを押した","adminVisitorCounterRefresh":"更新のボタンを押した","retryLoadButton":"再試行のボタンを押した","openVisitorDirectAdmin":"利用者との個人トークを開く","closeChat":"リンク一覧に戻るのボタンを押した","chatScreenshot":"写真を共有のボタンを押した","chatSend":"利用者全体チャットに送信する","staffBackToTalks":"トーク一覧に戻るのボタンを押した","closeStaffChat":"リンク一覧に戻るのボタンを押した","staffOpenEveryone":"管理者全体トークを開く","staffStartTalk":"トークを開くのボタンを押した","staffMailboxCopy":"自分の宛先コードをコピーのボタンを押した","staffAttachmentChoose":"ファイルを添付のボタンを押した","staffScreenshotChoose":"写真を添付のボタンを押した","staffChatSend":"管理者チャットに送信する","staffAttachmentClear":"添付を解除のボタンを押した","refreshClickLogs":"再読み込みのボタンを押した","deleteClickLogs":"履歴をすべて削除のボタンを押した","loadMoreClickLogs":"続きから再試行のボタンを押した","refreshOtherHistory":"再読み込みのボタンを押した","deleteVisitorLoginLogs":"利用者ログイン履歴をすべて削除する","refreshTrash":"再読み込みのボタンを押した","emptyTrash":"ゴミ箱を空にするのボタンを押した","runDiagnosis":"診断するのボタンを押した","undoToastRestore":"元に戻すのボタンを押した","cancelBtn":"リンクの編集を取り消す","saveBtn":"リンクを保存する","visitorChatNotice":"利用者チャットのボタンを押した","staffChatNotice":"管理者専用チャットのボタンを押した","staffBrowserClose":"閉じるのボタンを押した","staffBrowserUnlink":"連携を解除のボタンを押した","saveStaffNickname":"ニックネームを保存のボタンを押した","closeStaffNickname":"閉じるのボタンを押した","closeMemoOverlay":"リンク管理に戻るのボタンを押した","pageGroupsReload":"再読み込みのボタンを押した","pageGroupSave":"選択したリンクをまとめるのボタンを押した","pageGroupRemove":"選択したリンクの設定を解除のボタンを押した","pageGroupClear":"選択をクリアのボタンを押した","warningCheck":"現在の警告を確認のボタンを押した","warningSend":"利用者に警告を送る","warningClear":"利用者の警告を解除する","warningSettingsClose":"閉じるのボタンを押した","downtimeSave":"休止時間を保存する","downtimeCancel":"利用者選択に戻るのボタンを押した","downtimePeopleClose":"閉じるのボタンを押した","lc-share-copy":"URLをコピーのボタンを押した","markLinkReportChecked":"リンク報告を確認済みにする","requestVisitorProfileCorrection_":"学校名・フィルターの再入力を求める","deleteVisitorLoginLog":"利用者ログイン履歴を1件削除する","mergeFilterAccessNames":"フィルター名をまとめる","saveMemo":"メモを保存する","deleteMemo":"メモを削除する","nightModeBtn":"暗所モードを切り替える","toolbarShareBtn":"ページの共有画面を開く","lc-share-close":"共有画面を閉じる","lc-page-guide-close":"ページの説明を閉じる"};
function activityTarget(entry) {
 const target=String(entry.target||'');
 if(labels[target])return labels[target];
 if(additionalLabels[target])return additionalLabels[target];
 if(target.startsWith('表示:'))return '表示先：'+({all:'すべてのリンク',favorites:'お気に入り',official:'公式リンク',recent:'最近のリンク',new:'新着リンク'}[target.slice(3)]||target.slice(3));
 if(target.startsWith('リンク操作:'))return ({edit:'リンクを編集する',delete:'リンクを削除する',open:'リンクを開く',copy:'リンクをコピーする'}[target.slice(6)]||'リンクの操作メニューを使う');
 if((entry.type==='operation'||entry.type==='click')&&/^[A-Za-z][A-Za-z0-9_-]*$/.test(target))return entry.type==='operation'?'その他の管理操作を依頼':'その他のボタンを押した';
 return target;
}
function activityAction(entry) {
 if(entry.type==='login')return 'ログイン成功';
 if(entry.type==='logout')return 'ログアウト';
 if(entry.type==='operation')return '処理を依頼';
 return entry.action;
}

function text(node,value){node.textContent=String(value??'')}
function status(value,error=false){text($('auditStatus'),value);$('auditStatus').classList.toggle('error',error)}
let stopReview,ownerDesk;
function wipe(){ownerDesk?.stop();$('auditBrowsers').hidden=true;$('auditBrowserList').replaceChildren();stopReview?.();generation++;verified=false;$('auditLinkSortSettings').hidden=true;token='';logs=[];renderedAuditSignatures=[];$('auditRows').replaceChildren();$('auditExport').disabled=true;for(const id of ['auditTotal','auditActors','auditLinks'])text($(id),'—');try{sessionStorage.removeItem('linkCoreAuditToken');sessionStorage.removeItem('linkCoreAuditExpiresAt')}catch{}}
function returnToLogin(){wipe();location.replace('./admin.html?v=desk1')}
if(!/^[0-9a-f-]{72}$/i.test(token)||expiry<=Date.now()){returnToLogin();return;}
const frame=document.createElement('iframe');frame.hidden=true;frame.loading='eager';frame.title='LINK BASE audit bridge';
function isBridgeFrame(source){
  const visited=new Set();
  try { while(source&&source!==window&&!visited.has(source)){if(source===frame.contentWindow)return true;visited.add(source);const parent=source.parent;if(parent===source)break;source=parent;} } catch (_) { return false; }
  return false;
}
addEventListener('message',event=>{
  let u;try{u=new URL(event.origin)}catch{return}
  if(u.protocol!=='https:'||!(u.hostname==='script.google.com'||u.hostname==='script.googleusercontent.com'||u.hostname.endsWith('.googleusercontent.com')))return;
  const data=event.data;if(!data||typeof data!=='object')return;
  if(data.type==='DAILY_CORE_BRIDGE_READY'){
    if(bridgeWindow||!isBridgeFrame(event.source))return;
    bridgeWindow=event.source;bridgeOrigin=event.origin;bridgeReadyResolve();return;
  }
  if(event.source!==bridgeWindow||event.origin!==bridgeOrigin||data.type!=='DAILY_CORE_RESPONSE')return;
  const item=pending.get(data.id);if(!item)return;pending.delete(data.id);clearTimeout(item.timer);
  data.ok?item.resolve(data.result):item.reject(new Error(data.error||'通信に失敗しました'));
});
// Install the listener before navigation; GAS sends READY from its nested sandbox frame.
frame.src=GAS_URL+'?mode=bridge';document.body.append(frame);
async function call(method,...args){if(!token||Date.now()>=expiry){returnToLogin();throw Error('監査セッションの期限が切れました。')}let readyTimer;await Promise.race([ready,new Promise((_,reject)=>{readyTimer=setTimeout(()=>reject(Error('接続の準備ができません。GASのデプロイ版を確認してください。')),30000)})]).finally(()=>clearTimeout(readyTimer));return new Promise((resolve,reject)=>{const id=crypto.randomUUID(),timer=setTimeout(()=>{pending.delete(id);reject(Error('応答待ちがタイムアウトしました。再試行してください。'))},30000);pending.set(id,{resolve,reject,timer});bridgeWindow.postMessage({type:'DAILY_CORE_REQUEST',id,method,args:[...args,token]},bridgeOrigin);}).catch(error=>{if(/監査用ログイン|有効期限/.test(error.message))returnToLogin();throw error});}
let linkSortReady=false,linkSortBusy=false;
function setupBrowserGrants(){
 const manage=params=>window.linkBaseBrowserAccess(GAS_URL,'manageAuditBrowsers',params,token);
 const section=$('auditBrowsers'), form=$('auditBrowserForm'), input=$('auditBrowserId');
 const list=$('auditBrowserList'), message=$('auditBrowserMessage');
 let busy=false;
 section.hidden=false;
 async function renderGrants(){
   const {items}=await manage({operation:'list'});
   if(!verified)return;
   list.replaceChildren();
   if(!items.length)list.textContent='許可済みのブラウザはありません。';
   for(const item of items){
     const row=document.createElement('div'), label=document.createElement('span'), remove=document.createElement('button');
     label.textContent=item.name+' · '+item.id;
     remove.className='btn';remove.type='button';remove.textContent='解除';
     remove.onclick=()=>run(async()=>{
       if(!confirm(label.textContent+' の最高管理者権限を解除しますか？'))return;
       await manage({operation:'revoke',id:item.id,serial:item.serial});
       message.textContent='解除しました。';
       await renderGrants();
     });
     row.append(label,remove);list.append(row);
   }
 }
 async function run(work){
   if(!verified||busy)return;
   busy=true;
   message.textContent='';
   form.querySelector('button').disabled=true;
   try{await work();}catch(e){message.textContent=e.message;}
   finally{busy=false;form.querySelector('button').disabled=false;}
 }
 section.ontoggle=()=>{if(section.open)void run(renderGrants);};
 form.onsubmit=event=>{
   event.preventDefault();
   const id=input.value.trim();
   void run(async()=>{
     const preview=await manage({operation:'preview',id});
     if(!verified||id!==input.value.trim())return;
     const prompt=preview.name+'\n'+id+'\n確認番号　'+preview.code+'\n\nメインブラウザの確認番号と一致していますか？\n許可すると、操作履歴の閲覧や配信の承認などができるようになります。';
     if(!confirm(prompt))return;
     await manage({operation:'grant',id,serial:preview.serial});
     input.value='';
     message.textContent='許可しました。対象の管理者画面で「設定」を開き直してください。';
     await renderGrants();
   });
 };
}
function setupDelegatedAudit(){
 const button=$('auditLogout');
 button.querySelector('.lb-side-title').textContent='管理者画面へ戻る';
 button.setAttribute('aria-label','管理者画面へ戻る');
 let checking=false;
 async function validate(){
   if(!verified||checking||document.hidden)return;
   checking=true;
   try{
     const result=await call('checkAdminAuditSession');
     if(!result?.delegated)returnToLogin();
   }catch{if(verified)returnToLogin();}
   finally{checking=false;}
 }
 setInterval(validate,30000);
 document.addEventListener('visibilitychange',validate);
 addEventListener('pageshow',validate);
}

function setupReviewInbox(){
 const section=document.createElement('details');
 section.className='audit-section';
 section.innerHTML=`<summary>シークレットチャット<span data-count aria-live="polite"></span></summary>
 <form data-setup><label>最高管理者パスワード（K: を除く）<input type="password" required autocomplete="current-password"></label>
 <button>このブラウザを最高管理者として登録</button></form>
 <div data-controls hidden><button type="button" data-open>利用者を選ぶ</button>
 <button type="button" data-remove>登録を解除</button></div>
 <p role="status"></p>`;
 $('auditLinkSortSettings').before(section);
 const find=s=>section.querySelector(s),form=find('form'),status=find('p'),count=find('[data-count]');
 const key='lb.review.device.v1';
 let device,enabled=false,chat,busy=false;
 try{
   device=localStorage.getItem(key);
   if(!/^[0-9a-f]{64}$/.test(device||'')){
     device=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
     localStorage.setItem(key,device);
   }
 }catch{status.textContent='端末の保存設定を確認してください。';form.hidden=true;return;}
 function state(on){
   enabled=on;
   form.hidden=on;find('[data-controls]').hidden=!on;
   status.textContent=on?'オンにした利用者の次の送信から、ここだけに届きます。':'登録は1台のみです。登録すると前の端末は解除されます。';
   if(!on){badge.hidden=true;count.textContent='';chat?.close();}
 }
 async function request(p){
   try{
     const result=await call('reviewAdmin',{...p,device,peer:p.browser});
     if(!verified||Date.now()>=expiry)throw Error('再ログインしてください。');
     return result;
   }catch(e){if(/解除されました/.test(e.message))state(false);throw e;}
 }
 async function notice(){
   if(!verified||!enabled||document.hidden||busy)return;
   busy=true;
   try{
     const {unread}=await request({operation:'notice'});
     if(!enabled)return;
     count.textContent=unread?'未読 '+unread+'件':'';
     badge.hidden=!unread;badge.textContent='シークレットチャット · 未読 '+unread+'件';
   }catch(e){status.textContent=e.message;}finally{busy=false;}
 }
 const badge=document.createElement('button');
 badge.className='btn';badge.style.cssText='position:fixed;right:18px;bottom:24px;z-index:9999;background:#145dc1;color:white;padding:12px 18px;border:0;border-radius:18px;cursor:pointer';badge.hidden=true;
 badge.setAttribute('aria-live','polite');document.body.append(badge);
 chat=window.createVisitorDirectChat(async p=>{
   if(p.operation==='presence')return {online:false};
   const result=await request(p);
   if(p.operation==='markRead')void notice();
   if(p.operation!=='list')return result;
   const people=new Map(result.people.map(v=>[v.peer,v]));
   const configs=new Map(result.rooms.map(r=>[r.peer,r]));
   for(const r of result.rooms)if(!people.has(r.peer))people.set(r.peer,{peer:r.peer});
   return {rooms:Array.from(people.values(),v=>{
     const r=configs.get(v.peer);
     return {browserId:v.peer,browserName:v.name||v.peer,
       lastMessage:[r?.unread?'未読 '+r.unread+'件':'',r?.active?'オン':'オフ',v.school,v.peer].filter(Boolean).join(' · '),
       unread:r?.unread||0,active:!!r?.active,updated:r?.updated||0};
   }).sort((a,b)=>b.unread-a.unread||b.active-a.active||b.updated-a.updated)};
 },true,{review:true});
 badge.onclick=find('[data-open]').onclick=()=>{if(enabled)chat.open();};
 form.onsubmit=async e=>{
   e.preventDefault();
   const field=find('input'),password=field.value;field.value='';
   form.querySelector('button').disabled=true;
   try{state((await request({operation:'register',password})).registered);void notice();}
   catch(e){status.textContent=e.message;}finally{form.querySelector('button').disabled=false;}
 };
 find('[data-remove]').onclick=async()=>{
   if(!confirm('この端末の登録を解除しますか？ 専用の会話は通常管理者に転送されません。'))return;
   try{await request({operation:'unregister'});state(false);badge.hidden=true;}
   catch(e){status.textContent=e.message;}
 };
 form.hidden=true;
 request({operation:'status'}).then(r=>{state(r.registered);void notice();}).catch(e=>status.textContent=e.message);
 const timer=setInterval(notice,15000);
 document.addEventListener('visibilitychange',notice);
 window.addEventListener('pagehide',()=>chat.close());
 return ()=>{clearInterval(timer);state(false);badge.remove();section.remove();};
}

const linkSortModes=['popular','least','newest','oldest','title'];
function setLinkSortControls(){
 $('auditLinkSortMode').disabled=!verified||!linkSortReady||linkSortBusy;
 $('auditLinkSortSave').disabled=!verified||!linkSortReady||linkSortBusy;
 $('auditLinkSortReload').disabled=!verified||linkSortBusy;
}
async function loadLinkSortSettings(){
 if(!verified||linkSortBusy)return;
 const active=token;linkSortReady=false;linkSortBusy=true;setLinkSortControls();
 text($('auditLinkSortStatus'),'設定を読み込み中…');
 try{
  const result=await call('getLinkSortSettings');
  if(token!==active||!verified)return;
  if(!linkSortModes.includes(result?.sortMode))throw Error('GASの最新版への更新が必要です。');
  $('auditLinkSortMode').value=result.sortMode;linkSortReady=true;
  text($('auditLinkSortStatus'),'現在の並び順を表示しています。');
 }catch(error){if(token===active&&verified)text($('auditLinkSortStatus'),'設定を取得できません：'+error.message+'。GASの公開版を確認してください。');}
 finally{linkSortBusy=false;setLinkSortControls();}
}
$('auditLinkSortSettings').ontoggle=()=>{if($('auditLinkSortSettings').open&&!linkSortReady)void loadLinkSortSettings();};
$('auditLinkSortReload').onclick=()=>void loadLinkSortSettings();
$('auditLinkSortForm').onsubmit=async event=>{
 event.preventDefault();
 if(!verified||!linkSortReady||linkSortBusy)return;
 const active=token,mode=$('auditLinkSortMode').value;
 if(!linkSortModes.includes(mode))return;
 linkSortBusy=true;setLinkSortControls();text($('auditLinkSortStatus'),'保存中…');
 try{
  const result=await call('saveLinkSortSettings',mode);
  if(token!==active||!verified)return;
  if(!result?.ok||result.sortMode!==mode)throw Error('保存を確認できませんでした。');
  text($('auditLinkSortStatus'),'保存しました。管理者・利用者の一覧に順次反映されます。');
 }catch(error){if(token===active&&verified)text($('auditLinkSortStatus'),'保存できません：'+error.message);}
 finally{linkSortBusy=false;setLinkSortControls();}
};
function date(value){const d=new Date(value);return Number.isNaN(d.getTime())?'—':new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(d)}
function renderRows(){const body=$('auditRows');const signatures=logs.map(e=>JSON.stringify([e.id,e.date,e.name,e.browserId,e.type,e.action,e.target,e.url]));const append=renderedAuditSignatures.length<=signatures.length&&renderedAuditSignatures.every((value,i)=>value===signatures[i]);let start=append?renderedAuditSignatures.length:0;if(!append||!start)body.replaceChildren();for(const entry of logs.slice(start)){const row=document.createElement('tr');let cell=document.createElement('td');text(cell,date(entry.date));row.append(cell);cell=document.createElement('td');text(cell,entry.name||'管理者');const browser=document.createElement('small');text(browser,entry.browserId);cell.append(browser);row.append(cell);cell=document.createElement('td');const tag=document.createElement('span');tag.className='audit-type';text(tag,types[entry.type]||entry.type);cell.append(tag);row.append(cell);cell=document.createElement('td');text(cell,activityAction(entry));row.append(cell);cell=document.createElement('td');text(cell,activityTarget(entry));if(/^https?:\/\//i.test(entry.url)){const a=document.createElement('a');a.href=entry.url;a.target='_blank';a.rel='noopener noreferrer';text(a,entry.url);cell.append(a)}row.append(cell);body.append(row)}renderedAuditSignatures=signatures;$('auditExport').disabled=!logs.length;}
function options(){return {type:activeType,browserId:$('auditActor').value,query:$('auditSearch').value.trim(),start:$('auditStart').value,end:$('auditEnd').value}}
async function refreshOverview(){const activeToken=token,result=await call('getAdminActivityOverview');if(activeToken!==token||!verified)return;text($('auditTotal'),result.total.toLocaleString('ja-JP'));text($('auditActors'),result.admins.length);text($('auditLinks'),result.counts.link||0);text($('auditSample'),`管理者ブラウザ数とリンククリック数は直近${result.sample.toLocaleString('ja-JP')}件の集計です。`);const selected=$('auditActor').value;const choices=[new Option('すべて',''),...result.admins.map(a=>new Option(a.name+' / '+a.browserId,a.browserId))];if(selected&&!result.admins.some(a=>a.browserId===selected))choices.push(new Option(selected,selected));$('auditActor').replaceChildren(...choices);$('auditActor').value=selected;const nicknameSelected=$('auditNicknameActor').value;$('auditNicknameActor').replaceChildren(new Option('管理者を選択',''),...result.admins.map(a=>new Option(a.name+' / '+a.browserId,a.browserId)));$('auditNicknameActor').value=nicknameSelected;$('auditNicknameSave').disabled=!result.admins.length;}
async function load(reset=true){if(!verified)return;if($('auditStart').value&&$('auditEnd').value&&$('auditStart').value>$('auditEnd').value){status('開始日は終了日以前にしてください。',true);return;}if(loading&&!reset)return;const active=++generation;loading=true;$('auditRefresh').disabled=true;$('auditMore').disabled=true;if(reset){logs=[];cursor=null;renderRows()}status('管理者の操作履歴を読み込んでいます…');try{const result=await call('getAdminActivityLogs',{...options(),...(cursor?{beforeRow:cursor}:{})});if(active!==generation)return;const seen=new Set(logs.map(e=>e.id));logs.push(...result.logs.filter(e=>!seen.has(e.id)));cursor=result.nextCursor;renderRows();$('auditMore').hidden=!result.hasMore;status(logs.length?`${logs.length.toLocaleString('ja-JP')}件を表示しています。`:(result.hasMore?'この範囲に一致する記録がありません。さらに古いログを読み込めます。':'該当する記録はありません。導入前の管理者クリックは記録されていません。'));if(reset&&Date.now()-overviewAt>60000){overviewAt=Date.now();void refreshOverview().catch(e=>{if(active===generation)status('履歴は表示済みですが、集計を読み込めません：'+e.message,true)});} }catch(error){if(active===generation)status(error.message,true);}finally{if(active===generation){loading=false;$('auditRefresh').disabled=false;$('auditMore').disabled=false;}}}
for(const button of document.querySelectorAll('[data-type]'))button.onclick=()=>{activeType=button.dataset.type;for(const b of document.querySelectorAll('[data-type]'))b.classList.toggle('selected',b===button);text($('auditTitle'),activeType==='link'?'開いたリンク':activeType==='click'?'クリック履歴':types[activeType]||'すべてのログ');void load(true)};
$('auditRefresh').onclick=()=>{overviewAt=0;void load(true)};$('auditMore').onclick=()=>load(false);$('auditFilters').onsubmit=e=>{e.preventDefault();void load(true)};let searchTimer;$('auditSearch').oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>load(true),350)};
$('auditNicknameForm').onsubmit=async e=>{e.preventDefault();if(!verified)return;const browserId=$('auditNicknameActor').value,nickname=$('auditNickname').value.trim();if(!browserId||!nickname){status('管理者ブラウザとニックネームを入力してください。',true);return;}const activeToken=token;$('auditNicknameSave').disabled=true;try{await call('setAdminActivityNickname',browserId,nickname);if(token!==activeToken||!verified)return;for(const entry of logs)if(entry.browserId===browserId)entry.name=nickname;renderRows();await refreshOverview();status('ニックネームを保存しました。過去の履歴にも反映されます。');}catch(error){status(error.message,true)}finally{if(verified)$('auditNicknameSave').disabled=false;}};
$('auditLogout').onclick=async()=>{$('auditLogout').disabled=true;try{await call('logoutAdminAuditSession')}catch{}finally{returnToLogin()}};$('nightModeBtn').onclick=()=>{const on=document.body.classList.toggle('night-mode');$('nightModeBtn').setAttribute('aria-pressed',String(on))};
$('auditExport').onclick=()=>{if(!verified||!logs.length||Date.now()>=expiry)return;const escape=value=>{let s=String(value??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};const rows=[['日時（日本時間）','管理者名','ブラウザID','種別','操作','対象','URL'],...logs.map(e=>[date(e.date),e.name,e.browserId,types[e.type]||e.type,activityAction(e),activityTarget(e),e.url])];const blob=new Blob(['\uFEFF'+rows.map(r=>r.map(escape).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='admin_activity_'+new Date().toISOString().slice(0,10)+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
function checkExpiry(){if(Date.now()>=expiry)returnToLogin()}setTimeout(checkExpiry,Math.max(0,expiry-Date.now()));document.addEventListener('visibilitychange',checkExpiry);addEventListener('pageshow',checkExpiry);
(async()=>{try{const result=await call('checkAdminAuditSession');if(!result?.ok||result.role!=='audit')throw Error('監査権限を確認できません。');verified=true;
 if(result.delegated)setupDelegatedAudit();
 else {
   setupBrowserGrants();
   if(result.staffDesk)ownerDesk=window.LinkBaseStaffDesk?.setup({owner:true,gas:GAS_URL,getToken:()=>verified&&Date.now()<expiry?token:''});
 }
 if(!result.delegated)try{stopReview=setupReviewInbox();}catch(error){console.warn('専用受信箱を初期化できません。');}
  if(!document.getElementById('auditImprovementRequests')){const p=document.createElement('details');p.id='auditImprovementRequests';p.className='audit-section';const s=document.createElement('summary');s.textContent='改善リクエストの回答';const body=document.createElement('div');p.append(s,body);$('auditLinkSortSettings').after(p);const load=window.setupLinkBaseImprovementRequests?.({panel:body,reviewer:true,call:(method,...args)=>call(method,...args),getToken:()=>verified?'audit':''});p.addEventListener('toggle',()=>{if(p.open)load?.();});}
$('auditLinkSortSettings').hidden=false;setLinkSortControls();await load(true);
 window.setupLinkBaseViewHistory?.({root:$('finderWindow'),getSession:()=>verified&&Date.now()<expiry?token:'',getRoute:()=> 'audit',read:()=>({...options(),sections:[...document.querySelectorAll('details.audit-section')].map(d=>d.open)}),historyKey:(route,s)=>[route,s.type,s.browserId,Boolean(s.query),s.start,s.end,s.sections],canLeave:()=>!linkSortBusy,restore:async(route,s)=>{clearTimeout(searchTimer);const sections=[...document.querySelectorAll('details.audit-section')];sections.forEach((d,i)=>d.open=!!s.sections?.[i]);$('auditActor').value=s.browserId||'';$('auditSearch').value=s.query||'';$('auditStart').value=s.start||'';$('auditEnd').value=s.end||'';const target=[...document.querySelectorAll('[data-type]')].find(b=>b.dataset.type===s.type);if(target){activeType=s.type;for(const b of document.querySelectorAll('[data-type]'))b.classList.toggle('selected',b===target);text($('auditTitle'),activeType==='link'?'開いたリンク':activeType==='click'?'クリック履歴':types[activeType]||'すべてのログ');}await load(true);}});}catch(e){status(e.message,true)}})();
{const start=()=>window.setupLinkBaseBroadcasts({admin:true,reviewer:true,getToken:()=>verified&&Date.now()<expiry?token:'',issueSession:()=>call('getBroadcastApprovalSession')});if(window.LinkBaseStartup)window.LinkBaseStartup.run('broadcasts',start,[{src:document.querySelector('script[src*="broadcasts.js"]')?.src||'./broadcasts.js',available:()=>typeof window.setupLinkBaseBroadcasts==='function'}]);else{try{start();}catch(error){console.warn('[LINK BASE] broadcastsを初期化できませんでした。',error);}}}
})();




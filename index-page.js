
(() => {
'use strict';
const GAS_URL='https://script.google.com/macros/s/AKfycbyAEr3eYV3r11aZnrnd9rr8xLJ3N5_JmmZ8hHtI2vt9dhlx2vC71ch8a0RwdZSYPr7YIQ/exec';
const pending=new Map();let bridgeWindow=null,bridgeOrigin='',readyResolve;
const bridgeReady=new Promise(resolve=>readyResolve=resolve);
const frame=document.getElementById('gasBridge');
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
  // 設定したGASブリッジ配下の送信元を確認する。
  if(bridgeWindow || !isBridgeFrame(event.source))return;
  bridgeWindow=event.source;bridgeOrigin=event.origin;
  readyResolve();
  return;
 }
 if(d.type==='DAILY_CORE_RESPONSE'){
  if(event.source!==bridgeWindow||event.origin!==bridgeOrigin||!pending.has(d.id))return;
  const p=pending.get(d.id);pending.delete(d.id);d.ok?p.resolve(d.result):p.reject(new Error(d.error||'通信エラー'));
 }
});
frame.loading='eager';
frame.setAttribute('fetchpriority','high');
frame.src=GAS_URL+'?mode=bridge';
const GAS_TIMEOUT_MS = 30000;
function waitForBridge() {
  if (bridgeWindow && bridgeOrigin) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('GASとの接続に時間がかかっています。時間をおいて再試行してください。')), GAS_TIMEOUT_MS);
    bridgeReady.then(() => { clearTimeout(timer); resolve(); });
  });
}
let visitorWarningResponseSequence=0;
function call(method, ...args) {
  const warningSequence=(method==='checkViewerSession'||method==='authenticateVisitor')?++visitorWarningResponseSequence:0;
  const send = () => waitForBridge().then(() => new Promise((resolve, reject) => {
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
  // Retry only authenticated, read-only listing calls. Never replay login or writes.
  return send().catch(async error=>{
    if(method!=='getLinks'||!args[0]||args[0]!==visitorToken||
       !/通信エラー|ネットワーク|Failed to fetch|NetworkError|Load failed|サーバーから応答がありません|接続に時間がかかっています|Service unavailable/i.test(error.message))throw error;
    await new Promise(resolve=>setTimeout(resolve,650));
    if(args[0]!==visitorToken)throw error;
    return send();
  }).then(value=>{if(warningSequence&&warningSequence===visitorWarningResponseSequence&&value&&Object.prototype.hasOwnProperty.call(value,'warning'))applyVisitorWarning(value.warning);return value;}).catch(error=>{
  // The speculative request must not change the UI before authentication.
  // A failed parallel request is retried with the real authenticated token.
  if(!(method==='getLinks'&&args[1]?.parallelLogin))handleVisitorDowntime(error);
  throw error;
 });
}
const $=id=>document.getElementById(id);
let clickNoticeTimer=0;
function showClickLogNotice(message,isError){
 if (!isError) return;
 const box=$('clickLogNotice');if(!box)return;
 box.classList.toggle('error',!!isError);box.innerHTML='';
 const heading=document.createElement('strong');heading.textContent=isError?'クリック履歴を保存できませんでした':'クリック履歴';
 const detail=document.createElement('span');detail.textContent=message;
 box.append(heading,detail);box.classList.add('show');
 clearTimeout(clickNoticeTimer);clickNoticeTimer=setTimeout(()=>box.classList.remove('show'),isError?12000:2600);
}

let links=[],categories=[],view='all',selectedCategory='',visitorToken='';

const visitorWarningDialog=document.createElement('dialog');visitorWarningDialog.id='visitorWarningScreen';visitorWarningDialog.innerHTML='<div class="visitor-warning-symbol" aria-hidden="true">⚠️</div><h2>管理者からの警告</h2><p id="visitorWarningText"></p><button type="button" id="visitorWarningAcknowledge">確認しました</button>';document.body.append(visitorWarningDialog);
let currentVisitorWarning=null,acknowledgedWarning='';
visitorWarningDialog.addEventListener('cancel',event=>event.preventDefault());
function warningAcknowledgementKey(){return 'linkBaseAcknowledgedWarningV1:'+getNoticeBrowserId();}
function applyVisitorWarning(warning){
 if(!warning){currentVisitorWarning=null;if(visitorWarningDialog.open)visitorWarningDialog.close();return;}
 if(typeof warning.id!=='string'||!/^[0-9a-f-]{36}$/i.test(warning.id)||typeof warning.message!=='string')return;
 let previous=acknowledgedWarning;try{previous=localStorage.getItem(warningAcknowledgementKey())||previous;}catch(_){}
 if(previous===warning.id)return;
 currentVisitorWarning=warning;$('visitorWarningText').textContent=warning.message;
 if(!visitorWarningDialog.open)visitorWarningDialog.showModal();
}
$('visitorWarningAcknowledge').onclick=()=>{
 if(!currentVisitorWarning)return;acknowledgedWarning=currentVisitorWarning.id;
 try{localStorage.setItem(warningAcknowledgementKey(),acknowledgedWarning);}catch(_){}
 currentVisitorWarning=null;visitorWarningDialog.close();
};

const visitorDowntimeDialog=document.createElement('dialog');visitorDowntimeDialog.id='visitorDowntimeDialog';visitorDowntimeDialog.className='chat-profile-dialog';visitorDowntimeDialog.innerHTML='<h2>現在は休止時間です</h2><p>管理者が設定した時間帯のため、LINK BASEは利用できません。</p><p id="visitorDowntimeUntil"></p><p id="visitorDowntimeStatus" role="status"></p><button type="button" id="visitorDowntimeRetry">もう一度確認</button>';
document.body.append(visitorDowntimeDialog);
visitorDowntimeDialog.addEventListener('cancel',event=>event.preventDefault());
function handleVisitorDowntime(error){
 const invalid=/LINK_BASE_DOWNTIME_CONFIG_ERROR/.test(error?.message||'');
 const match=/LINK_BASE_DOWNTIME:(\d+)/.exec(error?.message||'');if(!match&&!invalid)return false;
 const date=match?new Date(Number(match[1])):null;$('visitorDowntimeUntil').textContent=invalid?'管理者に休止時間の再設定を依頼してください。':'再開予定：'+date.toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit'})+'（日本時間）';
 $('visitorDowntimeStatus').textContent='';
 document.querySelectorAll('dialog[open]').forEach(dialog=>{if(dialog!==visitorDowntimeDialog&&dialog!==visitorWarningDialog)dialog.close();});
 document.querySelectorAll('#chatOverlay.open').forEach(node=>node.classList.remove('open'));
 if(!visitorDowntimeDialog.open)visitorDowntimeDialog.showModal();
 if(visitorWarningDialog.open){visitorWarningDialog.close();visitorWarningDialog.showModal();}
 return true;
}
let checkingDowntime=false;
async function checkVisitorDowntime(){
 if(!visitorDowntimeDialog.open||checkingDowntime||document.hidden)return;
 checkingDowntime=true;$('visitorDowntimeRetry').disabled=true;
 try{
  const result=await call('checkViewerSession','',getNoticeBrowserId());
  if(result.banned){visitorDowntimeDialog.close();showVisitorBan();return;}
  if(result.downtime?.invalid){handleVisitorDowntime(new Error('LINK_BASE_DOWNTIME_CONFIG_ERROR'));}
  else if(result.downtime?.active){handleVisitorDowntime(new Error('LINK_BASE_DOWNTIME:'+result.downtime.until));}
  else{visitorDowntimeDialog.close();location.reload();}
 }catch(error){$('visitorDowntimeStatus').textContent=error.message||'確認できませんでした。';}
 finally{checkingDowntime=false;$('visitorDowntimeRetry').disabled=false;}
}
$('visitorDowntimeRetry').onclick=()=>void checkVisitorDowntime();
setInterval(()=>void checkVisitorDowntime(),30000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void checkVisitorDowntime();});

let favoriteIds=new Set(), favoritesReady=false;
let pendingFavorites=new Set();
const isVisitorFavorite=id=>favoriteIds.has(String(id));
function paintVisitorFavorites(){
 document.querySelectorAll('#list [data-link-id]').forEach(card=>{const button=card.querySelector('[data-visitor-favorite]');if(!button)return;const id=String(card.dataset.linkId),favorite=isVisitorFavorite(id);const label=favorite?'★':'☆',pressed=String(favorite),description=favorite?'お気に入りから外す':'お気に入りに追加',disabled=!favoritesReady||pendingFavorites.has(id);if(button.textContent!==label)button.textContent=label;if(button.getAttribute('aria-pressed')!==pressed)button.setAttribute('aria-pressed',pressed);if(button.getAttribute('aria-label')!==description)button.setAttribute('aria-label',description);if(button.disabled!==disabled)button.disabled=disabled;});
}


async function loadVisitorFavorites(token) {
 if (!token || token !== visitorToken || pendingFavorites.size) return;
 $('favoriteStatus').textContent='お気に入りを読み込んでいます…';
 try{
  const secret=await visitorIdentitySecret();
  if(token!==visitorToken)return;
  const data=await call('getVisitorFavorites',secret,token);
  if(token!==visitorToken || pendingFavorites.size)return;
  if(!Array.isArray(data?.ids))throw new Error('お気に入りの形式が不正です。');
  favoriteIds=new Set(data.ids.map(String));
  favoritesReady=true;
  if(view==='favorites'&&!selectedCategory&&!$('search').value.trim())render({preservePanels:true});
  else paintVisitorFavorites();
  $('favoriteStatus').textContent='';
 }catch(error){
  if(token!==visitorToken)return;
  if(isVisitorAuthError(error))showVisitorLogin();
  else $('favoriteStatus').textContent='お気に入りを読み込めませんでした：'+(error.message||'通信エラー');
 }
}

// ログイン中の公開リンク名・フォルダー名だけをローカルAIに渡す。
// URL、メモ、管理者専用リンク、認証トークンは渡さない。
window.getLinkCoreAiContext = () => ({
  role: 'viewer',
  links: visitorToken && !$('linksPanel').classList.contains('hidden')
    ? publicLinks(links).map(link => ({
        title: String(link.title || ''),
        category: String(link.category || ''),
        favorite: isVisitorFavorite(link.id)
      }))
    : []
});


const updateVisitorMenu = window.createPresenceMenu('visitor');
let visitorOnlineBusy = false, queuedPresence = null;
async function refreshVisitorOnline(active = !document.hidden) {
 const token = visitorToken;
 if (!token || visitorDowntimeDialog.open) return;
 if (visitorOnlineBusy) { queuedPresence={token,active}; return; }
 visitorOnlineBusy = true;
 try {
  const target = active && typeof viewerDirectChat !== 'undefined' ? viewerDirectChat.presenceTarget() : null;
  const result = await call('pulseVisitorOnline', active, token, target !== null);
  if (token !== visitorToken) return;
  if (!active) return;
  if (target !== null) viewerDirectChat.showPresence(target, result.online);
  const count = Number(result.count);
  if(!Number.isFinite(count)||count<0)throw new Error('オンライン人数の形式が不正です。');
  $('visitorOnlineCount').textContent = active && count === 1
    ? '自分だけがオンライン'
    : count.toLocaleString('ja-JP') + '人の利用者がオンライン';
  updateVisitorMenu(result);
 } catch (_) {
  if (token === visitorToken && active) {
   $('visitorOnlineCount').textContent = 'オンライン人数を確認できません';
   if (typeof updateVisitorMenu === 'function') updateVisitorMenu(null);
   if (typeof viewerDirectChat !== 'undefined') viewerDirectChat.showPresence(viewerDirectChat.presenceTarget(), null);
  }
 } finally {
  visitorOnlineBusy = false;
  const next=queuedPresence;
  queuedPresence=null;
  if(next && next.token===visitorToken && (next.token!==token || next.active!==active || next.active))void refreshVisitorOnline(next.active);
 }
}
setInterval(() => {
 if(document.hidden || viewerDirectChat.presenceTarget() !== null)return;
 void refreshVisitorOnline();
}, 60000);
setInterval(() => {
 if(document.hidden)return;
 const workspace=document.querySelector('#linksPanel .workspace');
 if(visitorToken&&workspace&&!workspace.hidden&&!document.getElementById('chatOverlay')?.classList.contains('open')&&$('list').querySelector('.lc-link-card[data-link-id]'))void refreshLinkViewCounts();
}, 30000); // Local check only. Network reads are gated by the five-minute cache.
document.addEventListener('visibilitychange', () => { void refreshVisitorOnline(!document.hidden); });
window.addEventListener('pagehide', () => { void refreshVisitorOnline(false); });

const READ_NEW_LINKS_KEY='linkCoreReadNewLinksV1';
let readNewLinkIds=new Set();
try{
 const saved=JSON.parse(localStorage.getItem(READ_NEW_LINKS_KEY)||'[]');
 if(Array.isArray(saved))readNewLinkIds=new Set(saved.map(String));
}catch(error){console.warn('[LINK BASE] NEW表示の既読情報を読み込めませんでした。',error);}
function markNewLinkAsRead(link){
 if(!link||!link.isNew)return;
 const id=String(link.id);
 if(readNewLinkIds.has(id))return;
 readNewLinkIds.add(id);
 try{localStorage.setItem(READ_NEW_LINKS_KEY,JSON.stringify(Array.from(readNewLinkIds)));}
 catch(error){console.warn('[LINK BASE] NEW表示の既読情報を保存できませんでした。',error);}
}
const READ_SIDE_TABS_KEY='linkCoreReadSideTabsV1';
let readSideTabIds=new Set();
try{
 const saved=JSON.parse(localStorage.getItem(READ_SIDE_TABS_KEY)||'[]');
 if(Array.isArray(saved))readSideTabIds=new Set(saved.map(String));
}catch(error){console.warn('[LINK BASE] サイドバーNEWの既読情報を読み込めませんでした。',error);}
function markSideTabAsRead(id){
 const key=String(id||'');
 if(!key||readSideTabIds.has(key))return;
 readSideTabIds.add(key);
 try{localStorage.setItem(READ_SIDE_TABS_KEY,JSON.stringify(Array.from(readSideTabIds)));}
 catch(error){console.warn('[LINK BASE] サイドバーNEWの既読情報を保存できませんでした。',error);}
 const button=document.getElementById(key);
 const badge=button&&button.querySelector('.new-badge');
 if(badge)badge.remove();
}
window.markLinkCoreSideTabAsRead=markSideTabAsRead;
document.querySelectorAll('.sidebar .side-item[id]').forEach(button=>{
 if(readSideTabIds.has(button.id)){const badge=button.querySelector('.new-badge');if(badge)badge.remove();}
});
function esc(s){return String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function folderParts(path){return String(path||'').split('/').map(part=>part.trim()).filter(Boolean)}
function folderParent(path){const parts=folderParts(path);parts.pop();return parts.join('/')}
function folderPath(path) { return folderParts(path).join('/'); }
function hasNewInFolder(key, sourceLinks) {
 return sourceLinks.some(link => link.isNew && !readNewLinkIds.has(String(link.id)) &&
  (key === '__uncategorized__' ? !folderPath(link.category) :
   folderPath(link.category) === key || folderPath(link.category).startsWith(key + '/')));
}
function childFolders(path, sourceLinks) {
  const prefix = path ? path + '/' : '';
  const counts = new Map();
  for (const link of sourceLinks) {
    const category = folderPath(link.category);
    if (!category.startsWith(prefix)) continue;
    const name = category.slice(prefix.length).split('/')[0];
    if (name) counts.set(name, (counts.get(name) || 0) + 1);
  }
  return Array.from(counts.keys()).sort((a, b) => a.localeCompare(b, 'ja')).map(name => ({
    name, key: prefix + name, count: counts.get(name)
  }));
}
function publicLinks(items) {
 const filterKey=value=>String(value||'').normalize('NFKC').trim().toLowerCase().replace(/[\s　]+/g,'').replace(/[‐‑‒–—−]/g,'-');
 const current=filterKey(visitorChatProfile?.filter);
 return Array.isArray(items)?items.filter(link=>{
  if(String(link.visibleToVisitors).toLowerCase()==='false')return false;
  if(link.excludedFilters===undefined)return true;
  if(!Array.isArray(link.excludedFilters))return false;
  return !link.excludedFilters.length||!!current&&!link.excludedFilters.some(name=>filterKey(name)===current);
 }):[];
}
function historyKeyPrefix(){
 return 'linkBaseOpenedLinkV1:'+getNoticeBrowserId()+':';
}
// One timestamp per link lets different tabs record visits independently.
const unsavedVisits=new Map();
function openedLinks(items){
 const prefix=historyKeyPrefix();
 return items.map(link=>{
  const key=prefix+link.id;
  const openedAt=unsavedVisits.get(key)||Number(readNoticeStorage(key));
  return {link,openedAt};
 }).filter(item=>Number.isFinite(item.openedAt)&&item.openedAt>0)
   .sort((a,b)=>b.openedAt-a.openedAt)
   .map(item=>item.link);
}
function recentPublishedLinks(items){const now=Date.now();return items.filter(x=>{const time=Date.parse(x.firstPublishedAt||'');return x.visibleToVisitors===true&&Number.isFinite(time)&&time<=now&&now-time<7*86400000;}).sort((a,b)=>Date.parse(b.firstPublishedAt)-Date.parse(a.firstPublishedAt));}
function sortLinksByPopularity(items, counts, mode='popular') {
 const rank = value => Number.isFinite(value) ? Math.max(0,value) : null;
 const stamp = link => String(link.createdAt||'');
 return items.slice().sort((a,b) => {
  const newest = stamp(b).localeCompare(stamp(a));
  let primary=0;
  if(mode==='newest')primary=newest;
  else if(mode==='oldest')primary=Number(!stamp(a))-Number(!stamp(b))||stamp(a).localeCompare(stamp(b));
  else if(mode==='title')primary=String(a.title||'').localeCompare(String(b.title||''),'ja',{numeric:true});
  else {
   const av=rank(counts.get(String(a.id))),bv=rank(counts.get(String(b.id)));
   // Unknown and hidden counts stay last in both count orders.
   primary=Number(av===null)-Number(bv===null)||(mode==='least'?(av??0)-(bv??0):(bv??0)-(av??0));
  }
  return primary||newest||String(a.id).localeCompare(String(b.id));
 });
}
function reorderLinkCards(list, orderedLinks, idKey) {
 const cards = Array.from(list.children).filter(card =>
  card.classList.contains('lc-link-card') && card.dataset[idKey] !== undefined);
 if(cards.length < 2 || cards.length !== orderedLinks.length) return;
 const byId = new Map(cards.map(card => [card.dataset[idKey],card]));
 const desired = orderedLinks.map(link => byId.get(String(link.id)));
 if(desired.some(card=>!card) || new Set(desired).size!==cards.length ||
    desired.every((card,i)=>card===cards[i])) return;
 // Reuse existing cards: no image reload, expanded-description loss or full redraw.
 const focused = document.activeElement;
 let next = cards[cards.length-1].nextSibling;
 for(let i=desired.length-1;i>=0;i--){
  const card = desired[i];
  if(card.nextSibling!==next) list.insertBefore(card,next);
  next=card;
 }
 if(focused && list.contains(focused) && document.activeElement!==focused)
  focused.focus({preventScroll:true});
}
function orderVisitorLinks(items){
 if(view==='history')return items;
 if(view==='recent')return recentPublishedLinks(items);
 return sortLinksByPopularity(items,visitorViewCounts,visitorLinkSortMode);
}
function visibleLinks(){
 const q=$('search').value.trim().toLowerCase();
 let source=links.filter(x=>view==='blocked'?browserBlockedLinks.has(x.id):!browserBlockedLinks.has(x.id));
 if(view==='history')source=openedLinks(source);
 let items=source;
 if(selectedCategory==='__uncategorized__')items=items.filter(x=>!folderPath(x.category));
 else if(selectedCategory)items=items.filter(x=>folderPath(x.category)===selectedCategory);
 else if(view==='favorites')items=items.filter(x=>isVisitorFavorite(x.id));
 if(q){const term=q.normalize('NFKC');items=items.filter(x=>[x.title,x.url,x.memo,x.category].some(v=>String(v||'').normalize('NFKC').toLowerCase().includes(term)));}
 return orderVisitorLinks(items);
}
let renderedCategories, renderedCategory, renderedNewLinkCount, renderedSidebarLinks;
const browserBlockedLinks=window.createBrowserBlockedLinks(()=>{renderedSidebarLinks=null;if(visitorToken)render({preservePanels:true});});
window.addEventListener('link-base-filter-report',event=>{const {id,result,filter}=event.detail||{};if(visitorToken&&id){browserBlockedLinks.configure(getNoticeBrowserId(),filter);browserBlockedLinks.update(id,result,filter);}});
window.setupVisitorFilterAccess($('list'),async(method,...args)=>{const token=visitorToken;const response=await call(method,...args,token);if(token!==visitorToken)throw new Error('ログイン情報が変わりました。');return response;});
function render({preservePanels=false}={}){
 if(!preservePanels)window.closeLinkBaseVisitorPanels?.();
 if(!preservePanels){
 document.getElementById('chatOverlay')?.classList.remove('open');
 document.querySelector('#linksPanel .workspace').hidden = false;
 const personalPanel = document.querySelector('#linksPanel .visitor-dm-main');
 if (personalPanel?.open) { personalPanel.classList.remove('open'); personalPanel.close(); }
 }
 if($('lbListSort'))$('lbListSort').textContent='並び順：'+(view==='recent'?'初回公開日が新しい順':view==='history'?'最後に開いた順':({popular:'閲覧数が多い順',least:'閲覧数が少ない順',newest:'追加日が新しい順',oldest:'追加日が古い順',title:'名前順'})[visitorLinkSortMode]||'閲覧数順');
 $('list').setAttribute('aria-busy','false');
 $('list').classList.remove('loading-skeleton');
 const folderIcon="<svg class=\"folder-icon\" viewBox=\"0 0 64 52\" aria-hidden=\"true\"><path d=\"M4 10a5 5 0 0 1 5-5h17l7 7h22a5 5 0 0 1 5 5v4H4z\" fill=\"currentColor\" opacity=\".72\"/><path d=\"M4 17a5 5 0 0 1 5-5h46a5 5 0 0 1 5 5v27a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z\" fill=\"currentColor\"/><path d=\"M4 22h56\" stroke=\"#fff\" stroke-opacity=\".35\" stroke-width=\"2\"/></svg>";
 const folderButton=(name,key,count)=>'<button type="button" class="folder-card" data-open-folder="'+esc(key)+'">'+folderIcon+'<span class="folder-card-name">'+esc(name)+'</span>'+'<span class="folder-card-count">'+count+' 個のリンク</span></button>';
 const visible=links.filter(x=>!browserBlockedLinks.has(x.id));
 if (renderedSidebarLinks !== links || renderedCategories !== categories || renderedCategory !== selectedCategory || renderedNewLinkCount !== readNewLinkIds.size) {
  renderedSidebarLinks = links;
  renderedCategories = categories;
  renderedCategory = selectedCategory;
  renderedNewLinkCount = readNewLinkIds.size;
 }
 document.querySelectorAll('[data-view]').forEach(btn=>btn.classList.toggle('selected',!selectedCategory&&btn.dataset.view===view));
 const titles={blocked:'制限されているリンク',desktop:'My Desktop',all:'すべてのリンク',favorites:'お気に入り',history:'過去に開いたリンク',recent:'最近追加された項目'};
 const query=$('search').value.trim();
 $('viewTitle').textContent=query?'リンクの検索結果':selectedCategory==='__uncategorized__'?'未分類':(selectedCategory||titles[view]||'すべてのリンク');
 if(!selectedCategory&&(view==='desktop'||view==='all')&&!query){
  const folders=childFolders('',visible);
  const uncategorized=visible.filter(x=>!folderPath(x.category)).length;
  if(uncategorized)folders.push({name:'未分類',key:'__uncategorized__',count:uncategorized});
  const blockedCount=links.filter(x=>browserBlockedLinks.has(x.id)).length;if(blockedCount)folders.push({name:'制限されているリンク',key:'__blocked__',count:blockedCount});
  $('count').textContent=folders.length+' フォルダ';
  $('list').innerHTML=folders.length?folders.map(f=>folderButton(f.name,f.key,f.count)).join(''):'<div class="empty">フォルダがありません。</div>';
  return;
 }
 const folderChildren=!query&&selectedCategory&&selectedCategory!=='__uncategorized__'?childFolders(selectedCategory,visible):[];
 const currentLinks=visibleLinks();
 const linkCards=currentLinks.map(x=>{
  const href=/^https?:\/\//i.test(x.url)?x.url:'#';
  const favorite=isVisitorFavorite(x.id);
  const description=x.memo?'<div class="lc-card-description"><div class="memo">'+esc(x.memo)+'</div><button type="button" class="lc-description-toggle" data-description-toggle aria-expanded="false" hidden>もっと見る</button></div>':'';
  return '<article class="item lc-link-card" data-link-id="'+esc(x.id)+'" data-thumbnail-url="'+esc(x.thumbnailUrl||'')+'"><div class="lc-link-info lc-card-heading"><button type="button" class="lc-visitor-favorite" data-visitor-favorite aria-label="'+(favorite?'お気に入りから外す':'お気に入りに追加')+'" aria-pressed="'+favorite+'"'+(!favoritesReady||pendingFavorites.has(String(x.id))?' disabled':'')+'>'+(favorite?'★':'☆')+'</button><div class="lc-link-main"><a class="title" data-open-mode="external" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">'+esc(x.title)+'</a>'+(x.isNew&&!readNewLinkIds.has(String(x.id))?'<span class="new-label">NEW</span>':'')+'</div></div><div class="lc-card-media"><span class="lc-thumbnail-placeholder">サムネイル未設定</span></div>'+description+'<div class="lc-card-footer"><div class="meta">'+esc((()=>{try{return new URL(x.url).hostname}catch(e){return x.category||''}})())+'</div>'+(query&&folderPath(x.category)?'<span class="lc-cat">'+esc(folderPath(x.category).split('/').join(' › '))+'</span>':'')+'<div class="filter-access-report"><button type="button" class="filter-access-blocked" data-filter-access>報告</button></div></div></article>';
 }).join('');
 const back=query?'':selectedCategory&&selectedCategory!=='__uncategorized__'?'<div class="folder-toolbar"><button type="button" data-folder-back>‹ '+(folderParent(selectedCategory)?'親フォルダーに戻る':'フォルダー一覧に戻る')+'</button><span>My Desktop　›　'+esc(selectedCategory.split('/').join('　›　'))+'</span></div>':(selectedCategory?'<div class="folder-toolbar"><button type="button" data-folder-back>‹ フォルダー一覧に戻る</button><span>My Desktop　›　未分類</span></div>':'');
 const childHtml=folderChildren.map(f=>folderButton(f.name,f.key,f.count)).join('');
 $('count').textContent=(folderChildren.length?folderChildren.length+' フォルダー / ':'')+currentLinks.length+' 件';
 $('list').innerHTML=back+childHtml+linkCards+(!folderChildren.length&&!currentLinks.length?'<div class="empty">'+(query?'検索条件に一致するリンクがありません。<button type="button" class="lc-empty-clear" data-clear-search>検索をクリア</button>':selectedCategory?'このフォルダーは空です。':view==='history'?'このブラウザで開いたリンクが、新しい順にここに表示されます。':view==='favorites'?(favoritesReady?'リンクカードの ☆ を押すと、ここに表示されます。':''):'表示できるリンクがありません。')+'</div>':'');
 
}
const chatOverlay=$('chatOverlay'),chatMessages=$('chatMessages'),chatForm=$('chatForm'),chatInput=$('chatInput'),chatSend=$('chatSend');let chatLoading=false,chatLoaded=false,viewerMessagesKey='';
document.querySelector('#linksPanel .finder-content').append(chatOverlay);
const viewerChatPreviews = window.createChatImagePreviews();
const viewerReply = window.createChatReply?.(chatInput);
let viewerScrollToLatest = false;
function scrollViewerToLatest(){
 if(!viewerScrollToLatest || !chatOverlay.classList.contains('open'))return;
 requestAnimationFrame(()=>{
  if(!viewerScrollToLatest || !chatOverlay.classList.contains('open'))return;
  chatMessages.scrollTop=chatMessages.scrollHeight;
  if(chatLoaded && !chatLoading)viewerScrollToLatest=false;
 });
}
function renderChat(messages){const key=JSON.stringify(messages);if(key===viewerMessagesKey){scrollViewerToLatest();return;}viewerMessagesKey=key;viewerChatPreviews.keep(messages.filter(item=>item.hasScreenshot).map(item=>item.id));const atBottom=chatMessages.scrollHeight-chatMessages.scrollTop-chatMessages.clientHeight<80;chatMessages.replaceChildren();if(!messages.length){const e=document.createElement('div');e.className='chat-empty';e.textContent='まだメッセージはありません。最初のメッセージを送ってみましょう。';chatMessages.appendChild(e);return;}messages.forEach(item=>{const bubble=document.createElement('article');bubble.className='chat-message'+(item.author==='管理者'?' admin':'');const meta=document.createElement('div');meta.className='chat-message-meta';const author=document.createElement('strong');author.textContent=item.author==='管理者'?'管理者':'利用者';const time=document.createElement('time');const date=new Date(item.createdAt);time.textContent=isNaN(date.getTime())?'':date.toLocaleString('ja-JP',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});const body=document.createElement('div');body.className='chat-message-body';window.LinkBaseChatLinks.render(body,item.message);if(item.hasScreenshot) showChatImageButton(body,item.id);meta.append(author,time);bubble.append(meta,body);if(viewerReply)window.bindChatReply(bubble,item,viewerReply,true);chatMessages.appendChild(bubble);});if(atBottom)chatMessages.scrollTop=chatMessages.scrollHeight;scrollViewerToLatest();}
function isVisitorBanError(error) {
  return /このブラウザは利用を停止されています/.test(String(error?.message || error || ''));
}
function isVisitorAuthError(error){return isVisitorBanError(error) || /閲覧にはサイトのパスワード認証が必要|利用者用パスワード|認証が必要|ログインの有効期限が切れ|ログインし直してください/.test(error&&error.message?error.message:String(error||''));}
let checkingViewerSession = false;
let viewerSessionCheckAvailable = true;

async function checkActiveViewerSession() {
  const token = visitorToken;
  if (!token || checkingViewerSession || !viewerSessionCheckAvailable || document.hidden || visitorDowntimeDialog.open) return;
  checkingViewerSession = true;
  try {
    const status=await call('checkViewerSession',token);
    if(token===visitorToken&&visitorTermsReadyToken===token&&status?.termsStatus?.required){
      const saved=readVisitorSession();if(!saved){showVisitorLogin();return;}
      await finishVisitorLogin({token,browserId:saved.browserId,profile:visitorChatProfile,termsStatus:status.termsStatus},saved.expiresAt);
    }
  } catch (error) {
    if (token !== visitorToken) return;
    if (isVisitorBanError(error)) showVisitorBan();
    else if (isVisitorAuthError(error)) showVisitorLogin();
    if (/不正なリクエスト/.test(error.message)) viewerSessionCheckAvailable = false;
  } finally {
    checkingViewerSession = false;
  }
}

document.addEventListener('visibilitychange', checkActiveViewerSession);
setInterval(checkActiveViewerSession, 30000);

function loginSessionDeadline(auth,startedAt) {
  const absolute=Number(auth.expiresAt),maxSeconds=14*3600;
  if(Number.isFinite(absolute)&&absolute>0)return Math.min(absolute,startedAt+maxSeconds*1000);
  const seconds=Number(auth.expiresIn);
  return startedAt+(Number.isFinite(seconds)&&seconds>=0?Math.min(seconds,maxSeconds):1800)*1000;
}
function watchSessionExpiry(deadline, onExpired) {
  let stopped = false;
  function checkExpiry() {
    if (stopped || Date.now() < deadline) return;
    stopWatching();
    onExpired();
  }
  function stopWatching() {
    stopped = true;
    clearTimeout(timer);
    clearInterval(interval);
    document.removeEventListener('visibilitychange', checkExpiry);
    window.removeEventListener('pageshow', checkExpiry);
    window.removeEventListener('focus', checkExpiry);
  }
  const timer = setTimeout(checkExpiry, Math.max(0, deadline - Date.now()));
  const interval = setInterval(checkExpiry, 1000);
  document.addEventListener('visibilitychange', checkExpiry);
  window.addEventListener('pageshow', checkExpiry);
  window.addEventListener('focus', checkExpiry);
  return stopWatching;
}

const VISITOR_SESSION_KEY = 'linkCoreVisitorSessionV1';
function readVisitorSession() {
 try {
  const saved = JSON.parse(sessionStorage.getItem(VISITOR_SESSION_KEY) || 'null');
  if (!saved || typeof saved.token !== 'string' || !saved.token ||
      !Number.isFinite(saved.expiresAt) || saved.expiresAt <= Date.now() ||
      saved.expiresAt > Date.now() + 14*3600000 ||
      typeof saved.browserId !== 'string' || !/^[A-Za-z0-9_-]{8,100}$/.test(saved.browserId)) {
   sessionStorage.removeItem(VISITOR_SESSION_KEY);
   return null;
  }
  return saved;
 } catch (_) { return null; }
}
function saveVisitorSession(token, expiresAt) {
 try { sessionStorage.setItem(VISITOR_SESSION_KEY, JSON.stringify({token,expiresAt,browserId:getNoticeBrowserId()})); } catch (_) {}
}
function clearVisitorSession() {
 try { sessionStorage.removeItem(VISITOR_SESSION_KEY); } catch (_) {}
}
let stopViewerExpiry = () => {};
$('visitorLogout').addEventListener('click', async event => {
  event.currentTarget.disabled = true;
  const token = visitorToken;
  try{sessionStorage.setItem('linkBaseSkipAdminSsoV1','1');}catch(_){}
  window.LinkBaseRightSidebarUsage?.setOpen(false);
  const pushLogout=globalThis.LinkBaseChatDeviceNotifications?.reset();
  showVisitorLogin('ログアウトしました。');
  try { await Promise.allSettled([pushLogout,token?call('logoutCurrentSession',token):null]); }
  catch (_) {}
  finally { location.reload(); }
});

function showVisitorBan() {
  if (!$('visitorBanPanel').hidden) return;
  showVisitorLogin('このブラウザは利用を停止されています。');
  $('loginPanel').classList.add('hidden');
  visitorDmNotice.hidden = true;
  $('visitorBanPanel').hidden = false;
  $('visitorBanTitle').focus();
}
function showVisitorLogin(message, preserveNotifications=false){
  // Keep an opted-in subscription on the scheduled login timeout only.
  if(!preserveNotifications)globalThis.LinkBaseChatDeviceNotifications?.reset();
  visitorTermsReadyToken='';visitorTermsAccepted=false;
  if(visitorTermsGate)visitorTermsGate.finish(false);
  if(visitorTermsDialog.open)visitorTermsDialog.close();
  clearVisitorSession();
  $('visitorPresencePanel').hidePopover?.();
  updateVisitorMenu(null);
  $('visitorOnlineCount').textContent = 'オンライン人数を確認中…';
  if (visitorToken) void call('pulseVisitorOnline', false, visitorToken).catch(() => {});
  if (!$('visitorBanPanel').hidden) return;
  visitorToken='';
  invalidateLinkRead();
  setVisitorReplyGate(false,true);
  viewerDirectChat?.close();
  viewerChatRealtime?.stop();
  viewerReply?.clear();
  stopViewerExpiry();
  $('visitorLogout').disabled = false;
  visitorToken='';
  if($('chatProfileDialog').open)$('chatProfileDialog').close();
  visitorChatProfile=null;
  document.getElementById('visitorNicknameDialog')?.close();
  document.querySelectorAll('.visitor-view-count').forEach(node=>node.remove());
  links=[];window.LinkBaseChatLinks?.setLinks(links);
  categories=[];
  browserBlockedLinks.reset();
  favoriteIds=new Set();
  pendingFavorites=new Set();
  favoritesReady=false;
  $('favoriteStatus').textContent='';
  $('list').replaceChildren();
  chatMessages.replaceChildren();
  viewerMessagesKey='';
  viewerChatPreviews.clear();
  $('chatScreenshotStatus').textContent='';
  chatLoaded=false;
  chatOverlay.classList.remove('open');
  $('linksPanel').classList.add('hidden');
  $('loginPanel').classList.remove('hidden');
  $('sitePassword').value='';
  $('loginButton').disabled=false;
  $('loginRetry').classList.add('hidden');
  $('identityRecoveryCopy').classList.add('hidden');
  $('loginError').textContent=message||'ログインの有効期限が切れました。もう一度サイトのパスワードを入力してください。';
  $('sitePassword').focus();
  if (message !== 'ログアウトしました。') void checkVisitorBanStatus();
}
async function visitorIdentitySecret() {
 if(typeof databaseVisitor!=='undefined'&&databaseVisitor)return databaseVisitor.secret;
 // Existing identity key also preserves favorites and current browser chat binding.
 const storageKey = 'linkCorePrivateChatSecretV1';
 try {
  let secret = localStorage.getItem(storageKey);
  if (!secret || !/^[0-9a-f]{64}$/.test(secret)) {
   secret = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2,'0')).join('');
   localStorage.setItem(storageKey, secret);
  }
  return secret;
 } catch (_) { return ''; }
}
function readViewerChat(token) {
 const fallback = () => call('getChatMessages', token);
 return viewerChatRealtime?.read({chat_type:'visitor'}, fallback) ?? fallback();
}
function sendViewerChat(message, token) {
 const target = viewerReply?.target;
 // The server resolves the nickname from this authenticated visitor's profile.
 // Direct Supabase writes only know the generic visitor role.
 if (target) return call('sendChatReply', message, 'public', '', target.id, '', crypto.randomUUID(), token);
 return call('sendChatMessage', message, token);
}
async function refreshChat(){
 const token=visitorToken;if(!token||chatLoading||visitorDowntimeDialog.open)return;
 chatLoading=true;
 try{const r=await readViewerChat(token);if(token!==visitorToken)return;renderChat(Array.isArray(r.messages)?r.messages.filter(item=>!item.private):[]);chatLoaded=true;}
 catch(e){if(token!==visitorToken)return;if(isVisitorAuthError(e))showVisitorLogin('ログインの有効期限が切れました。もう一度サイトのパスワードを入力してください。');else{viewerMessagesKey='';chatMessages.textContent='読み込みに失敗しました：'+(e.message||'通信エラー');}}
 finally{chatLoading=false;if(token!==visitorToken&&visitorToken&&!document.hidden)void refreshChat();}
}
const viewerChatRealtime = window.createChatRealtime?.(
  async () => {
    const token = visitorToken;
    const secret = await visitorIdentitySecret();
    if (!token || token !== visitorToken) return {enabled:false};
    return call('getChatRealtimeSession', token, secret, '');
  },
  topics => {
    if (topics.some(topic=>topic.startsWith('lc-chat-direct-vb_'))) {
      void viewerDirectChat?.refresh();
    }
    if (topics.some(topic=>!topic.startsWith('lc-chat-direct-vb_')) && !document.hidden && chatOverlay.classList.contains('open')) void refreshChat();
  }
);
const visitorDmNotice = document.createElement('button');
visitorDmNotice.type = 'button';
visitorDmNotice.className = 'visitor-dm-notification';
visitorDmNotice.hidden = true;
visitorDmNotice.setAttribute('aria-live', 'polite');
document.body.append(visitorDmNotice);
let visitorDmReadIds = new Set();
let visitorDmNoticeBrowser = '';
let visitorDmChecking = false;
function prepareVisitorDmRead() {
 const browser = getNoticeBrowserId();
 if (browser === visitorDmNoticeBrowser) return;
 visitorDmNoticeBrowser = browser;
 try {
  const saved = JSON.parse(localStorage.getItem('linkCoreVisitorDmRead:' + browser) || '[]');
  visitorDmReadIds = new Set(Array.isArray(saved) ? saved.map(String) : []);
 } catch (_) { visitorDmReadIds = new Set(); }
}
function markVisitorDmRead(messages) {
 if (!visitorToken) return;
 prepareVisitorDmRead();
 messages.filter(item => !item.own).forEach(item => visitorDmReadIds.add(String(item.id)));
 try { localStorage.setItem('linkCoreVisitorDmRead:' + visitorDmNoticeBrowser, JSON.stringify(Array.from(visitorDmReadIds).slice(-2000))); } catch (_) {}
 visitorDmNotice.hidden = true;
}

let visitorReplyLocked = false;
let linkReadRevision=0;
function invalidateLinkRead(){
 ++linkReadRevision;
 $('refreshLinks').disabled=false;
 $('loadStatus').textContent='';
}
const replyGateBanner = document.createElement('section');
replyGateBanner.setAttribute('role','status');
replyGateBanner.hidden = true;
replyGateBanner.className = 'visitor-reply-gate';
const replyGateText = document.createElement('p');
replyGateText.textContent = '管理者から返信必須のメッセージがあります。チャットの入力欄に返信を入力して送信してください。すべてに返信すると、リンクを閲覧できます。';
const replyGateButton = document.createElement('button');
replyGateButton.type = 'button';
replyGateButton.className = 'btn primary';
replyGateButton.textContent = '管理者とのチャットを開く';
replyGateButton.addEventListener('click', () => viewerDirectChat.open());
replyGateBanner.append(replyGateText, replyGateButton);
document.querySelector('#linksPanel .finder-content').prepend(replyGateBanner);
function setVisitorReplyGate(required,fromList=false) {
 const wasLocked = visitorReplyLocked;
 if(required!==wasLocked&&!fromList)invalidateLinkRead();
 visitorReplyLocked = required;
 document.body.classList.toggle('reply-required-locked', required);
 replyGateBanner.hidden = !required;
 if (required) {
  links = [];window.LinkBaseChatLinks?.setLinks(links); categories = [];
  document.querySelector('#list')?.replaceChildren();
  if (visitorToken && !document.querySelector('.visitor-dm')?.open) viewerDirectChat.open();
 } else if (wasLocked && visitorToken && !fromList) {
  void refreshVisitorLinks();
 }
}
document.querySelector('#linksPanel').addEventListener('click', event => {
 if (visitorReplyLocked && event.target.closest('a[href]')) {
  event.preventDefault(); event.stopImmediatePropagation();
  viewerDirectChat.open();
 }
}, true);

const viewerDirectChat = window.createVisitorDirectChat(params => call('visitorDirectChatProxy', params, visitorToken), false, {
 main:true,
 refreshPresence:()=>refreshVisitorOnline(true),
 container:document.querySelector('#linksPanel .finder-content'),
 onRead:markVisitorDmRead,
 onGate:setVisitorReplyGate,
 onOpen:panel => {
  window.closeLinkBaseVisitorPanels?.();
  chatOverlay.classList.remove('open');
  document.querySelector('#linksPanel .workspace').hidden = true;
  panel.classList.add('open');
 },
 onClose:() => {
  if (visitorReplyLocked && visitorToken) { setTimeout(() => viewerDirectChat.open(), 0); return; }
  document.querySelector('#linksPanel .workspace').hidden = false;
  document.querySelector('#linksPanel .visitor-dm-main')?.classList.remove('open');
 }
});
visitorDmNotice.addEventListener('click', () => {
 if (!visitorToken) return;
 viewerDirectChat.open();
 visitorDmNotice.hidden = true;
});
let visitorDeviceNotifications;
 const visitorDeviceOptions={
 role:'visitor',
 getContext:()=>{
  const saved=readVisitorSession();
  return visitorToken&&visitorTermsReadyToken===visitorToken&&saved?.token===visitorToken&&!visitorDowntimeDialog.open
   ? {token:visitorToken,identity:saved.browserId}:null;
 },
 issueSession:async token=>call('getChatRealtimeSession',token,await visitorIdentitySecret(),''),
 onOpen:()=>openVisitorPrivateChat()
};
 const mountvisitorDeviceNotifications=()=>{visitorDeviceNotifications=window.LinkBaseChatDeviceNotifications.create(visitorDeviceOptions);};
 if(window.LinkBaseChatDeviceNotifications)mountvisitorDeviceNotifications();
 else window.LinkBaseStartup?.run('device-notifications',mountvisitorDeviceNotifications,[{src:'./chat-device-notifications.js?v=7',available:()=>typeof window.LinkBaseChatDeviceNotifications?.create==='function'}]);
async function checkVisitorDmNotice() {
 if (!visitorToken || document.hidden || visitorDowntimeDialog.open) { visitorDmNotice.hidden = true; return; }
 if (visitorDmChecking || document.querySelector('#linksPanel .visitor-dm-main[open]')) return;
 const token = visitorToken;
 visitorDmChecking = true;
 try {
  prepareVisitorDmRead();
  const result = await call('visitorDirectChatProxy', {operation:'read',browser:'',summary:true}, token);
  if (token !== visitorToken) return;
  const incoming = (result.messages || []).filter(item => !item.own);
  const unread=incoming.filter(item=>!visitorDmReadIds.has(String(item.id)));
  if(document.hidden)return;
  setVisitorReplyGate(!!result.replyRequired);
  const count = unread.length;
  visitorDmNotice.textContent = '管理者から個人チャットが届いています · 未読 ' + count + '件';
  visitorDmNotice.hidden = count === 0;

 } catch (_) {
 } finally { visitorDmChecking = false; }
}
setInterval(() => { void checkVisitorDmNotice(); }, 15000);
document.addEventListener('visibilitychange', () => {
 if (!document.hidden) void checkVisitorDmNotice();
});

function openVisitorPrivateChat() {
 if (!visitorToken) { showVisitorLogin('先に利用者ログインをしてください。'); return; }
 viewerDirectChat.open();
}
$('openVisitorDirectChat').addEventListener('click', openVisitorPrivateChat);
$('openPrivateChat').addEventListener('click', openVisitorPrivateChat);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && visitorToken && chatOverlay.classList.contains('open')) {
    viewerChatRealtime?.start();
    void refreshChat();
  }
});
setInterval(() => {
  if (!document.hidden && chatOverlay.classList.contains('open') && !viewerChatRealtime?.isConnected()) void refreshChat();
}, 5000);
setInterval(() => {
  if (!document.hidden && chatOverlay.classList.contains('open') && viewerChatRealtime?.isConnected()) void refreshChat();
}, 30000);
let visitorChatProfile=null;
function syncSchoolProfileFields(){
 const regional=$('chatProfileSchoolMode').value==='region';
 $('chatProfileSchoolNameFields').hidden=regional;$('chatProfileSchool').disabled=regional;$('chatProfileSchool').required=!regional;
 $('chatProfileSchoolRegionFields').hidden=!regional;
 for(const id of ['chatProfilePrefecture','chatProfileSchoolType']){$(id).disabled=!regional;$(id).required=regional;}
}
function setSchoolProfileChoice(value){
 const match=/^学校名非公開：(.+)／(国立|都立|道立|府立|県立|市立|区立|町立|村立|組合立|私立|その他・わからない|公立)$/.exec(value||'');
 $('chatProfileSchoolMode').value=match?'region':'name';
 $('chatProfileSchool').value=match?'':value||'';
 $('chatProfilePrefecture').value=match?match[1]:'';
 $('chatProfileSchoolType').value=match?match[2]:'';
 $('chatProfileSchoolMode').onchange=syncSchoolProfileFields;syncSchoolProfileFields();
}
function schoolProfileValue(){
 if($('chatProfileSchoolMode').value!=='region')return $('chatProfileSchool').value;
 if(!$('chatProfilePrefecture').value||!$('chatProfileSchoolType').value)throw new Error('都道府県と学校の区分を選択してください。');
 return '学校名非公開：'+$('chatProfilePrefecture').value+'／'+$('chatProfileSchoolType').value;
}


const visitorViewCounts=new Map();
function paintVisitorViewCounts(){
 const cards=document.querySelectorAll('#list [data-link-id]');
 cards.forEach(card=>{
  let node=card.querySelector('.visitor-view-count');const count=visitorViewCounts.get(card.dataset.linkId);
  if(!Number.isFinite(count)){node?.remove();return;}
  if(!node){node=document.createElement('div');node.className='visitor-view-count';card.querySelector('.lc-card-media')?.append(node);}
  const label='閲覧数 '+count.toLocaleString('ja-JP')+'回';
  if(node.textContent!==label)node.textContent=label;
 });
 if(visitorToken&&view!=='history'&&view!=='recent'&&cards.length>1)reorderLinkCards($('list'),visibleLinks(),'linkId');
}
let viewCountsRequest=0,queuedCountToken='',viewCountsBusyToken='',viewCountsFetchedToken='',viewCountsFetchedAt=0,visitorLinkSortMode='popular';
async function refreshLinkViewCounts(force=false){
 const token=visitorToken;if(!token||visitorDowntimeDialog.open)return;
 if(viewCountsBusyToken===token){if(force)queuedCountToken=token;return;}
 if(!force&&viewCountsFetchedToken===token&&Date.now()-viewCountsFetchedAt<300000)return;
 const request=++viewCountsRequest;viewCountsBusyToken=token;
 try{
  const result=await call('getLinkViewCounts',token);
  if(token!==visitorToken||request!==viewCountsRequest)return;
  visitorLinkSortMode=['popular','least','newest','oldest','title'].includes(result?.sortMode)?result.sortMode:'popular';
  visitorViewCounts.clear();
  for(const item of result.links||[])if(Number.isFinite(item.count))visitorViewCounts.set(String(item.id),item.count);
  viewCountsFetchedToken=token;viewCountsFetchedAt=Date.now();paintVisitorViewCounts();if(typeof $==='function'&&$('lbCountStatus'))$('lbCountStatus').textContent='閲覧数更新 '+new Date(viewCountsFetchedAt).toLocaleTimeString('ja-JP',{timeZone:'Asia/Tokyo'});
 }catch(error){if(token===visitorToken){if(isVisitorAuthError(error))showVisitorLogin();else if(typeof $==='function'&&$('lbCountStatus'))$('lbCountStatus').textContent=viewCountsFetchedAt?'閲覧数：最終取得 '+new Date(viewCountsFetchedAt).toLocaleTimeString('ja-JP',{timeZone:'Asia/Tokyo'}):'閲覧数を取得できません';}}
 finally{
  if(request===viewCountsRequest){
   viewCountsBusyToken='';
   const again=queuedCountToken===token;
   queuedCountToken='';
   if(again&&visitorToken===token)void refreshLinkViewCounts(true);
  }
 }
}
const nicknameDialog=document.createElement('dialog');nicknameDialog.id='visitorNicknameDialog';nicknameDialog.className='chat-profile-dialog';nicknameDialog.innerHTML='<form><h2>ニックネームを設定</h2><p>このブラウザの利用者名として保存します。</p><label>ニックネーム<input id="visitorNicknameInput" maxlength="24" required autocomplete="nickname"></label><p id="visitorNicknameStatus" role="status"></p><button type="submit">保存</button><button type="button" id="visitorNicknameCancel">キャンセル</button></form>';document.body.append(nicknameDialog);
function paintVisitorNickname(){const name=visitorChatProfile?.nickname||'';$('visitorNicknameBadge').textContent=name?name+'としてログイン中':'ニックネーム設定';}
$('visitorNicknameBadge').onclick=()=>{if(!visitorToken)return;$('visitorNicknameInput').value=visitorChatProfile?.nickname||'';$('visitorNicknameStatus').textContent='';nicknameDialog.showModal();};
$('visitorNicknameCancel').onclick=()=>nicknameDialog.close();
nicknameDialog.querySelector('form').onsubmit=async event=>{
 event.preventDefault();const button=event.currentTarget.querySelector('[type="submit"]'),token=visitorToken;
 if(button.disabled||!token)return;button.disabled=true;$('visitorNicknameStatus').textContent='保存中…';
 try{const result=await call('setVisitorNickname',getNoticeBrowserId(),$('visitorNicknameInput').value,token);if(token!==visitorToken)return;visitorChatProfile={...visitorChatProfile,nickname:result.nickname};paintVisitorNickname();nicknameDialog.close();}
 catch(error){$('visitorNicknameStatus').textContent=error.message||'保存できませんでした。';}
 finally{button.disabled=false;}
};
// Card order changes move existing DOM nodes. Do not rescan the list for
// those moves; new cards still need their cached counts painted immediately.
function onVisitorCardChanges(records){
 const removed=new Set();
 for(const record of records)for(const node of record.removedNodes)removed.add(node);
 for(const record of records)for(const node of record.addedNodes){
  if(node.nodeType===1&&node.matches('.lc-link-card[data-link-id]')&&!removed.has(node)){
   paintVisitorViewCounts();return;
  }
 }
}
new MutationObserver(onVisitorCardChanges).observe($('list'),{childList:true});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&visitorToken)void refreshLinkViewCounts();});

let visitorProfileRequest=null;
function ensureVisitorChatProfile(edit=false,mandatory=false){
 const token=visitorToken;
 if(visitorProfileRequest?.token===token)return visitorProfileRequest.promise;
 const request={token};request.promise=ensureVisitorChatProfileImpl(edit,mandatory).finally(()=>{if(visitorProfileRequest===request)visitorProfileRequest=null;});
 visitorProfileRequest=request;return request.promise;
}
async function ensureVisitorChatProfileImpl(edit=false,mandatory=false){
 if(!visitorToken)return false;
 const token=visitorToken;
 try{
  if(!visitorChatProfile){const profile=await call('getVisitorChatProfile',getNoticeBrowserId(),token);if(token!==visitorToken)return false;visitorChatProfile=profile;}
  if(token!==visitorToken)return false;
  if(!edit&&!visitorChatProfile.schoolCorrectionRequired&&!visitorChatProfile.filterCorrectionRequired&&visitorChatProfile.school?.trim()&&visitorChatProfile.filter?.trim())return true;
  setSchoolProfileChoice(visitorChatProfile.school||'');
  $('chatProfileFilter').value=visitorChatProfile.filter||'';
  $('chatProfileStatus').textContent='';
  const correctionFields = [];
  if (visitorChatProfile.schoolCorrectionRequired) correctionFields.push('学校名');
  if (visitorChatProfile.filterCorrectionRequired) correctionFields.push('フィルターの種類');
  const correctionLabel = correctionFields.join('と');
  const description = $('chatProfileDescription');
  const requiresInput = !!correctionLabel || mandatory;
  description.classList.toggle('profile-correction-notice', requiresInput);
  description.textContent=correctionLabel
   ? '管理者から' + correctionLabel + 'の再入力が求められています。学校名の代わりに都道府県と区分も選べます。正しい' + correctionLabel + 'を入力し、「保存して続ける」を押してください。'
   : mandatory
   ? 'リンクを見るには、学校情報とフィルターの種類の登録が必要です。学校名の代わりに都道府県と区分も選べます。入力して「保存して続ける」を押してください。次回から入力は不要です。'
   : '学校名、または都道府県と学校の区分を選び、フィルターの種類を入力してください。次回から自動で読み込みます。';
  if (requiresInput) {
   const heading = document.createElement('strong');
   heading.textContent = correctionLabel ? correctionLabel + 'の再入力が必要です' : '利用者情報の入力が必要です';
   description.prepend(heading);
  }
  const dialog=$('chatProfileDialog');
  const cancel=$('cancelChatProfile');
  cancel.textContent=mandatory?'ログアウト':'キャンセル';
  $('saveChatProfile').disabled=false;cancel.disabled=false;
  dialog.showModal();
  return await new Promise(resolve=>{
   const form=$('chatProfileForm');
   const blockEscape=event=>{if(mandatory)event.preventDefault();};
   const submit=async event=>{
    event.preventDefault();
    const button=$('saveChatProfile');
    if(button.disabled)return;
    button.disabled=true;cancel.disabled=true;$('chatProfileStatus').textContent='保存中…';
    try{
     const result=await call('saveVisitorChatProfile',getNoticeBrowserId(),schoolProfileValue(),$('chatProfileFilter').value,token);
     if(token!==visitorToken)throw new Error('ログインし直してください。');
     if(!result?.school?.trim()||!result?.filter?.trim())throw new Error('学校名とフィルターの保存を確認できませんでした。');
     const previousFilter=visitorChatProfile?.filter;visitorChatProfile={...visitorChatProfile,...result};
     if(previousFilter!==visitorChatProfile.filter){
      invalidateLinkRead();
      links=[];window.LinkBaseChatLinks?.setLinks(links);categories=[];renderedSidebarLinks=null;render({preservePanels:true});
      // Mandatory login already fetches fresh links after the form closes.
      if(!mandatory)void refreshVisitorLinks();
     }
     cleanup();dialog.close();resolve(true);
    }catch(error){if(token===visitorToken)$('chatProfileStatus').textContent=error.message||'保存できませんでした。';}
    finally{if(token===visitorToken){button.disabled=false;cancel.disabled=false;}}
   };
   const closed=()=>{cleanup();resolve(false);};
   function cleanup(){
    form.removeEventListener('submit',submit);dialog.removeEventListener('close',closed);
    dialog.removeEventListener('cancel',blockEscape);cancel.removeEventListener('click',cancelClick);
   }
   function cancelClick(){dialog.close();}
   form.addEventListener('submit',submit);dialog.addEventListener('close',closed,{once:true});
   dialog.addEventListener('cancel',blockEscape);cancel.addEventListener('click',cancelClick);
  });
 }catch(error){if(token===visitorToken)alert('利用者情報を取得できませんでした：'+(error.message||'通信エラー'));return false;}
}
async function openChat(){
 window.closeLinkBaseVisitorPanels?.();
 const personalPanel = document.querySelector('#linksPanel .visitor-dm-main');
 if (personalPanel?.open) { personalPanel.classList.remove('open'); personalPanel.close(); }
 document.querySelector('#linksPanel .workspace').hidden = false;
const token=visitorToken;if(!token){$('loginError').textContent='先に利用者ログインをしてください。';return;}if(!await ensureVisitorChatProfile()||token!==visitorToken)return;markSideTabAsRead('openChat');document.querySelector('#linksPanel .workspace').hidden=true;viewerScrollToLatest=true;chatOverlay.classList.add('open');scrollViewerToLatest();viewerChatRealtime?.start();void refreshChat();}
$('editChatProfile').addEventListener('click',()=>{void ensureVisitorChatProfile(true)});
$('openChat').addEventListener('click',openChat);$('closeChat').addEventListener('click',()=>{chatOverlay.classList.remove('open');document.querySelector('#linksPanel .workspace').hidden=false;viewerChatRealtime?.stop();});
chatForm.addEventListener('submit',async e=>{
 e.preventDefault();
 const token=visitorToken,body=chatInput.value,message=body.trim();
 if(chatSend.disabled||!message||!token)return;
 chatSend.disabled=true;
 const target=viewerReply?.target;
 try{
  if(!await ensureVisitorChatProfile()||token!==visitorToken)return;
  const prefix='【学校名：'+visitorChatProfile.school+'／フィルター：'+visitorChatProfile.filter+'】\n';
  if(prefix.length+message.length>1000)throw new Error('学校名とフィルター情報を含めて1000文字以内にしてください。');
  await sendViewerChat(prefix+message,token);
  if(token!==visitorToken)return;
  if(viewerReply?.target===target)viewerReply?.clear();
  if(chatInput.value===body)chatInput.value='';
  await refreshChat();
 }catch(error){
  if(token!==visitorToken)return;
  if(isVisitorAuthError(error))showVisitorLogin('ログインの有効期限が切れました。もう一度サイトのパスワードを入力してください。');
  else{const notice=document.createElement('div');notice.className='chat-status';notice.textContent=error.message||'送信できませんでした。';chatMessages.appendChild(notice);}
 }finally{chatSend.disabled=false;if(token===visitorToken&&chatOverlay.classList.contains('open'))chatInput.focus();}
});

function showChatImageButton(container, messageId) {
  const preview = viewerChatPreviews.create(messageId, '共有されたスクリーンショット', async () => {
    const token = visitorToken;
    if (!token) return null;
    const result = await call('getChatScreenshot', messageId, token);
    return token === visitorToken ? result?.image : null;
  });
  container.append(document.createElement('br'), preview.button, preview.image);
}

const screenshotButton = $('chatScreenshot');
const screenshotInput = $('chatScreenshotFile');
const screenshotStatus = $('chatScreenshotStatus');
window.LinkBaseChatHtml.setupPublic({host:screenshotButton.parentElement,getToken:()=>visitorToken,send:payload=>call('sendChatHtmlDocument',payload,visitorToken),load:async id=>{const token=visitorToken;const result=await call('getChatHtmlDocument',id,token);return token===visitorToken?result:null;},refresh:()=>{viewerMessagesKey='';return refreshChat();}});
screenshotButton.onclick = () => screenshotInput.click();
screenshotInput.onchange = () => {
  const file = screenshotInput.files[0];
  screenshotInput.value = '';
  void sendChatImage(file);
};
chatInput.addEventListener('paste', event => {
  const file = pastedChatImage(event);
  if (!file) return;
  if (screenshotButton.disabled) {
    screenshotStatus.textContent = '画像を送信中です。';
    return;
  }
  if (window.confirm('この写真を共通チャットの全員に送信しますか？')) void sendChatImage(file);
});
async function sendChatImage(file) {
  if (!file || !visitorToken || screenshotButton.disabled) return;
  const token = visitorToken;
  screenshotButton.disabled = true;
  screenshotStatus.textContent = '送信中…';
  try {
    const image = await encodeChatScreenshot(file);
    if (visitorToken !== token) return;
    await call('sendChatScreenshot', image, token);
    if (visitorToken !== token) return;
    screenshotStatus.textContent = 'スクリーンショットを送信しました。';
    await refreshChat();
  } catch (error) {
    if (visitorToken === token) screenshotStatus.textContent = error.message || '画像を送信できませんでした。';
  } finally {
    screenshotButton.disabled = false;
  }
};


let searchFrame = 0;
$('search').addEventListener('input', () => {
 if (!searchFrame) searchFrame = requestAnimationFrame(() => { searchFrame = 0; render(); });
});

$('list').addEventListener('click',event=>{const folder=event.target.closest('[data-open-folder]');if(folder){$('search').value='';const blocked=folder.dataset.openFolder==='__blocked__';selectedCategory=blocked?'':folder.dataset.openFolder;view=blocked?'blocked':'all';render();return;}if(event.target.closest('[data-folder-back]')){$('search').value='';selectedCategory=selectedCategory==='__uncategorized__'?'':folderParent(selectedCategory);view='all';render();}});
document.querySelector('.sidebar').addEventListener('click',event=>{const btn=event.target.closest('[data-view]');if(!btn)return;$('search').value='';selectedCategory='';view=btn.dataset.view;render()});
$('list').addEventListener('click',async event=>{
 const button=event.target.closest('[data-visitor-favorite]');
 const token=visitorToken;
 if(!button||!token||!favoritesReady||button.disabled)return;
 const id=button.closest('[data-link-id]').dataset.linkId;
 const pending=pendingFavorites;
 if(pending.has(id))return;
 const favorite=!isVisitorFavorite(id);
 pending.add(id);
 button.disabled=true;
 try{
  const secret=await visitorIdentitySecret();
  if(token!==visitorToken)return;
  const result=await call('setVisitorFavorite',id,favorite,secret,token);
  if(token!==visitorToken)return;
  if(!result?.ok||result.favorite!==favorite)throw new Error('保存完了の応答がありません。');
  if(favorite)favoriteIds.add(id);else favoriteIds.delete(id);
  $('favoriteStatus').textContent='';
  pending.delete(id);
  const restoreFocus=document.activeElement===button;
  render({preservePanels:true});
  if(restoreFocus)($('list').querySelector('[data-link-id="'+CSS.escape(id)+'"] [data-visitor-favorite]')||document.querySelector('[data-view="favorites"]')).focus({preventScroll:true});
 }catch(error){
  if(token!==visitorToken)return;
  if(isVisitorAuthError(error))showVisitorLogin();
  else $('favoriteStatus').textContent='お気に入りを保存できませんでした：'+(error.message||'通信エラー');
 }finally{
  pending.delete(id);
  if(token===visitorToken){
   const current=$('list').querySelector('[data-link-id="'+CSS.escape(id)+'"] [data-visitor-favorite]');
   if(current)current.disabled=false;
  }
 }
});
function refreshOpenHistory(){
 if(!visitorToken||visitorReplyLocked||view!=='history')return;
 const focused=document.activeElement;
 const focusedId=focused?.closest('#list [data-link-id]')?.dataset.linkId;
 render({preservePanels:true});
 if(focusedId&&focused.matches('a.title')){
  $('list').querySelector('[data-link-id="'+CSS.escape(focusedId)+'"] a.title')?.focus({preventScroll:true});
 }
}
function rememberOpenedLink(event){
 if(!visitorToken||visitorReplyLocked||event.defaultPrevented||event.altKey)return;
 if(event.button!==(event.type==='auxclick'?1:0))return;
 const anchor=event.target.closest('a.title[data-open-mode="external"]');
 const id=anchor?.closest('[data-link-id]')?.dataset.linkId;
 if(!id||!/^https?:\/\//i.test(anchor.getAttribute('href')))return;
 const key=historyKeyPrefix()+id, openedAt=Date.now();
 try{
  localStorage.setItem(key,String(openedAt));
  unsavedVisits.delete(key);
 }catch(_){unsavedVisits.set(key,openedAt);}
 // Keep the anchor attached until the browser has performed its default action.
 if(view==='history')requestAnimationFrame(refreshOpenHistory);
}
$('list').addEventListener('click',rememberOpenedLink);
$('list').addEventListener('auxclick',rememberOpenedLink);
window.addEventListener('storage',event=>{
 if(visitorToken&&view==='history'&&(event.key===null||event.key.startsWith(historyKeyPrefix())))refreshOpenHistory();
});
const clickLogPending=new Set();
async function saveLinkVisit(id,browser,token,visitId){
 // GAS deduplicates retries by visit ID. Never replay a click under another login.
 for(let attempt=0;;attempt++){
  if(token!==visitorToken || browser!==getNoticeBrowserId())return;
  try{return await call('recordLinkClick',id,browser,token,visitId);}
  catch(error){
   if(attempt>=2 || !/ロックのタイムアウト|lock timeout|サーバーから応答がありません/i.test(error.message))throw error;
   await new Promise(resolve=>setTimeout(resolve,500*(2**attempt)+Math.random()*700));
  }
 }
}
const linkVisitDuration=window.createLinkVisitDuration({send:(method,...args)=>call(method,...args),getToken:()=>visitorToken,getBrowserId:()=>getNoticeBrowserId()});
$('list').addEventListener('click',event=>{
 const anchor=event.target.closest('a[href]');
 if(!anchor)return;
 const card=anchor.closest('[data-link-id]');
 if(!card)return;
 if(!visitorToken){showClickLogNotice('利用者ログイン情報がありません。ページを再読み込みしてログインし直してください。',true);return;}
 const link=links.find(item=>String(item.id)===card.dataset.linkId);
 if(!link){showClickLogNotice('クリックしたリンクのIDを一覧データから特定できませんでした。リンク一覧を再読み込みしてください。',true);return;}
 if(!/^https?:\/\//i.test(link.url))return;
 if(link.isNew&&!readNewLinkIds.has(String(link.id))){
  markNewLinkAsRead(link);
  const badge=card.querySelector('.new-label');
  if(badge)badge.remove();
  setTimeout(render,0);
 }
 const token=visitorToken,browser=getNoticeBrowserId(),key=token+'|'+link.id;
 if(clickLogPending.has(key))return;
 const visitId=crypto.randomUUID();
 clickLogPending.add(key);
 linkVisitDuration.begin(visitId);
 saveLinkVisit(link.id,browser,token,visitId)
  .then(result=>{
    if(token!==visitorToken){linkVisitDuration.failed(visitId);return;}
    if(!result?.ok)throw new Error('GASから保存完了の応答がありませんでした。');
    linkVisitDuration.registered(visitId,result);
    // The next scheduled snapshot includes this click without another full read.
  })
  .catch(error=>{
    if(token!==visitorToken){linkVisitDuration.failed(visitId);return;}
    const message=error&&error.message?error.message:String(error||'不明なエラー');
    linkVisitDuration.failed(visitId);
    console.error('[LINK BASE] click log failed', {linkId:link.id,title:link.title,error});
    if(isVisitorAuthError(error)){showClickLogNotice('利用者認証の期限切れです。ページを再読み込みしてログインし直してください。',true);}
    else showClickLogNotice('クリック履歴を保存できませんでした。時間をおいて再試行してください。',true);
  })
  .finally(()=>clickLogPending.delete(key));
});

const NOTICE_BROWSER_KEY='linkCoreNoticeBrowserIdV1';
let noticeBrowserId='',databaseVisitor=null;
function readNoticeStorage(key){
 try{return localStorage.getItem(key)}catch(_){return null}
}
function writeNoticeStorage(key,value){
 try{localStorage.setItem(key,value)}catch(_){}
}
function getNoticeBrowserId(){
 const valid=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{8,100}$/.test(value);
 if(valid(noticeBrowserId))return noticeBrowserId;
 const saved=readNoticeStorage(NOTICE_BROWSER_KEY);
 if(valid(saved))noticeBrowserId=saved;
 else{
  noticeBrowserId=globalThis.crypto?.randomUUID?.()||('browser-'+Date.now()+'-'+Math.random().toString(36).slice(2));
  writeNoticeStorage(NOTICE_BROWSER_KEY,noticeBrowserId);
 }
 return noticeBrowserId;
}
async function refreshVisitorCounter() {
  const token = visitorToken;
  if (!token) return;
  const button = $('visitorCounterRefresh');
  button.disabled = true;
  $('visitorCounterStatus').textContent = '集計中…';
  try {
    const stats = await call('getVisitorCounterStats', token);
    if (token !== visitorToken) return;
    if (!stats || !Number.isFinite(Number(stats.today)) || !Number.isFinite(Number(stats.total))) {
      throw new Error('来客数を取得できませんでした。');
    }
    $('visitorCounterToday').textContent = Number(stats.today).toLocaleString('ja-JP') + '人';
    const estimated = stats.estimatedUsers;
    $('visitorCounterTotal').textContent = Number.isSafeInteger(estimated)&&estimated>=0 ? estimated.toLocaleString('ja-JP') + '人' : '—';
    $('visitorCounterStatus').textContent = Number.isSafeInteger(estimated)&&estimated>=0 ? '' : '推定ユーザー数はGAS更新後に表示されます。';
  } catch (error) {
    if (token !== visitorToken) return;
    $('visitorCounterStatus').textContent = '来客数を取得できません（GASの更新が必要な可能性があります）。';
  } finally {
    button.disabled = false;
  }
}
$('visitorCounterRefresh').addEventListener('click', () => { void refreshVisitorCounter(); });
function applyVisitorLinks(data){
 if(data?.profileRequired)throw new Error('利用者情報の確認が必要です。もう一度ログインしてください。');
 if(data?.termsRequired)throw new Error('利用規約が更新されました。再読み込みしてご確認ください。');
 if(!data||!Array.isArray(data.links))throw new Error('リンク一覧を取得できませんでした。');
 setVisitorReplyGate(!!data.replyRequired,true);
 if(data.replyRequired)return;
 links=publicLinks(data.links);window.LinkBaseChatLinks?.setLinks(links);
 browserBlockedLinks.configure(getNoticeBrowserId(),visitorChatProfile?.filter||'',data.blockedLinkIds);
 renderedSidebarLinks=null;
 categories=Array.from(new Set(links.map(x=>x.category).filter(Boolean))).sort((a,b)=>a.localeCompare(b,'ja'));
}
// Classify locally; send only the two coarse labels disclosed on the login page.
function detectVisitorDeviceInfo(){
 const ua=String(navigator.userAgent||''), platform=String(navigator.platform||'');
 const touch=Number(navigator.maxTouchPoints)||0;
 let device='その他・不明',browser='その他・不明';
 if(/iPad/i.test(ua)||(/Mac/i.test(platform)&&touch>1))device='iPad';
 else if(/iPhone|iPod/i.test(ua))device='iPhone';
 else if(/Android/i.test(ua))device=/Mobile/i.test(ua)?'Androidスマートフォン':'Androidタブレット';
 else if(/CrOS/i.test(ua))device='Chromebook';
 else if(/Windows/i.test(ua))device='Windows PC';
 else if(/Macintosh|Mac OS X/i.test(ua))device='Mac';
 else if(/Linux/i.test(ua))device='Linux PC';
 if(/Edg(?:A|iOS)?\//i.test(ua))browser='Edge';
 else if(/SamsungBrowser\//i.test(ua))browser='Samsung Internet';
 else if(/OPR\/|OPiOS\/|Opera/i.test(ua))browser='Opera';
 else if(/Firefox\/|FxiOS\//i.test(ua))browser='Firefox';
 else if(/Chrome\/|CriOS\//i.test(ua))browser='Chrome';
 else if(/Safari\//i.test(ua)&&/Version\//i.test(ua))browser='Safari';
 return {device,browser};
}
// Record compatibility details after successful login and required profile registration.
async function syncVisitorDeviceInfo(token){
 if(!token||token!==visitorToken)return;
 const info=detectVisitorDeviceInfo();
 const saved=visitorChatProfile?.deviceInfo;
 if(saved?.device===info.device&&saved?.browser===info.browser)return;
 try{
  const result=await call('setVisitorDeviceInfo',info,token);
  if(token!==visitorToken||!result?.ok)return;
  visitorChatProfile={...visitorChatProfile,deviceInfo:result.deviceInfo||null};
 }catch(_){
  // Compatibility metadata is nonessential; never interrupt login or link loading.
 }
}

const VISITOR_TERMS_VERSION='1.0';
let visitorTermsReadyToken='',visitorTermsGate=null,visitorTermsAccepted=false;
const visitorTermsDialog=$('lbVisitorTerms');
function setupVisitorTermsView(required){
 $('lbVisitorTermsTitle').textContent=required?'利用規約が更新されました':'LINK BASE 利用規約';
 $('lbtsIntro').textContent=required?'LINK BASE を引き続きご利用いただくには、更新された利用規約をご確認のうえ、同意してください。':'利用規約と、利用者情報の取扱いについてご確認いただけます。';
 $('lbtsInstruction').hidden=!required;
 $('lbtsAccept').hidden=!required;$('lbtsDecline').hidden=!required;$('lbtsReadClose').hidden=required;
 $('lbtsAccept').disabled=false;$('lbtsDecline').disabled=false;$('lbtsReadClose').disabled=false;$('lbtsStatus').textContent='';
 if(!visitorTermsDialog.open)visitorTermsDialog.showModal();
 $('lbtsScroll').scrollTop=0;visitorTermsDialog.scrollTop=0;
 $('lbVisitorTermsTitle').focus({preventScroll:true});
}
for(const id of ['lbTermsReadSidebar'])$(id).addEventListener('click',event=>{event.preventDefault();if(!visitorTermsGate)setupVisitorTermsView(false);});
$('lbtsReadClose').addEventListener('click',()=>{if(!visitorTermsGate)visitorTermsDialog.close();});
visitorTermsDialog.addEventListener('cancel',event=>{if(visitorTermsGate)event.preventDefault();});
visitorTermsDialog.addEventListener('close',()=>{if(!visitorTermsDialog.open&&visitorTermsGate)visitorTermsGate.finish(false);});
function ensureVisitorTerms(status,token){
 visitorTermsAccepted=status?.version===VISITOR_TERMS_VERSION&&status.accepted===true;
 if(!status?.required)return Promise.resolve(true);
 if(status.version!==VISITOR_TERMS_VERSION)return Promise.reject(new Error('利用規約が更新されました。ページを再読み込みしてください。'));
 if(visitorTermsGate?.token===token)return visitorTermsGate.promise;
 let resolveGate;
 const promise=new Promise(resolve=>{resolveGate=resolve;});
 const gate={token,promise,finish(accepted){
  if(visitorTermsGate!==gate)return;
  visitorTermsGate=null;visitorTermsAccepted=accepted===true;
  if(visitorTermsDialog.open)visitorTermsDialog.close();
  resolveGate(accepted);
 }};
 visitorTermsGate=gate;setupVisitorTermsView(true);return promise;
}
$('lbtsDecline').addEventListener('click',()=>visitorTermsGate?.finish(false));
$('lbtsAccept').addEventListener('click',async()=>{
 const gate=visitorTermsGate;if(!gate||$('lbtsAccept').disabled)return;
 $('lbtsAccept').disabled=true;$('lbtsDecline').disabled=true;$('lbtsStatus').textContent='同意を保存中…';
 try{
  const result=await call('acceptVisitorTerms',VISITOR_TERMS_VERSION,gate.token);
  if(visitorTermsGate!==gate||gate.token!==visitorToken)return;
  if(!result?.accepted||result.version!==VISITOR_TERMS_VERSION)throw new Error('同意記録を確認できませんでした。');
  gate.finish(true);
 }catch(error){
  if(visitorTermsGate===gate){$('lbtsStatus').textContent=error.message||'保存できませんでした。もう一度お試しください。';$('lbtsAccept').disabled=false;$('lbtsDecline').disabled=false;}
 }
});

async function finishVisitorLogin(auth, expiresAt, parallelLinks=null) {
  visitorTermsReadyToken='';visitorTermsAccepted=false;
  if (expiresAt <= Date.now()) throw new Error('ログインの有効期限が切れました。');
  if(typeof auth.browserId==='string'&&/^[A-Za-z0-9_-]{8,100}$/.test(auth.browserId)){
   noticeBrowserId=auth.browserId;writeNoticeStorage(NOTICE_BROWSER_KEY,noticeBrowserId);
  }
  visitorToken=auth.token;
  invalidateLinkRead();
  visitorChatProfile=auth.profile && typeof auth.profile.school === 'string' && typeof auth.profile.filter === 'string' ? auth.profile : null;
  saveVisitorSession(auth.token, expiresAt);
  stopViewerExpiry();
  stopViewerExpiry = watchSessionExpiry(expiresAt, () => {
    showVisitorLogin(undefined,true);
  });
  const list = $('list');
  const loading = document.createElement('p');
  loading.setAttribute('role', 'status');
  loading.textContent = 'リンクを読み込み中…';
  window.closeLinkBaseVisitorPanels?.();
  document.querySelector('#linksPanel .workspace').hidden = false;
  links = [];window.LinkBaseChatLinks?.setLinks(links);
  categories = [];
  renderedSidebarLinks = null;
  list.replaceChildren(loading);
  $('linksPanel').inert = true;
  $('loginPanel').classList.add('hidden');
  $('linksPanel').classList.remove('hidden');
  try {
    // New GAS deployments send the authenticated token first. Retrieve the current
    // profile, terms and server-filtered links in the same subsequent request.
    // Older GAS responses already contain the profile/terms; retain that path.
    let initialData=null,termsStatus=auth.termsStatus;
    if(auth.initialPending===true){
      const validBootstrap=data=>data?.bootstrapVersion===1 && data.profile &&
        typeof data.profile.school==='string' && typeof data.profile.filter==='string' &&
        data.termsStatus && typeof data.termsStatus.required==='boolean';
      // The screen is already switched above. Reuse only the matched,
      // successfully authenticated parallel response; otherwise fall back.
      let bootstrap=auth.parallelLogin===true&&parallelLinks ? await parallelLinks : null;
      if(visitorToken!==auth.token)return;
      if(!validBootstrap(bootstrap))bootstrap=await call('getLinks',auth.token,{visitorBootstrap:true});
      if(visitorToken!==auth.token)return;
      if(!validBootstrap(bootstrap))
        throw new Error('利用者情報の応答を確認できません。再読み込みしてログインしてください。');
      visitorChatProfile=bootstrap.profile;
      termsStatus=bootstrap.termsStatus;
      // Never reuse links across an interactive terms/profile update.
      if(!termsStatus.required && !bootstrap.termsRequired && !bootstrap.profileRequired &&
          visitorChatProfile.school.trim() && visitorChatProfile.filter.trim() &&
          !visitorChatProfile.schoolCorrectionRequired && !visitorChatProfile.filterCorrectionRequired &&
          Array.isArray(bootstrap.links))initialData=bootstrap;
    }
    if(!await ensureVisitorTerms(termsStatus,auth.token)){
      if(visitorToken===auth.token){showVisitorLogin('利用規約に同意していないため利用できません。');void call('logoutCurrentSession',auth.token).catch(()=>{});}
      return;
    }
    if(visitorToken!==auth.token)return;
    if(!await ensureVisitorChatProfile(false,true)){
     if(visitorToken!==auth.token)return;
     const token=auth.token;
     if(token) await call('logoutCurrentSession',token).catch(()=>{});
     if(visitorToken!==auth.token)return;
     showVisitorLogin('学校名とフィルターを設定するとリンクを閲覧できます。');
     return;
    }
    if(visitorToken!==auth.token)return;
    if(!initialData)initialData=await call('getLinks',auth.token);
    if(visitorToken!==auth.token)return;
    if(initialData.termsRequired){
      if(!await ensureVisitorTerms(initialData.termsStatus,auth.token)){
       if(visitorToken===auth.token){showVisitorLogin('利用規約に同意していないため利用できません。');void call('logoutCurrentSession',auth.token).catch(()=>{});}return;
      }
      if(visitorToken!==auth.token)return;
      initialData=await call('getLinks',auth.token);
      if(visitorToken!==auth.token)return;
      if(initialData.termsRequired)throw new Error('規約への同意を確認できません。');
    }
    if(initialData.profileRequired)throw new Error('利用者情報の保存を確認できません。もう一度ログインしてください。');
    visitorViewCounts.clear();visitorLinkSortMode='popular';
    applyVisitorLinks(initialData);
    if(typeof backupVerifiedVisitor==='function')backupVerifiedVisitor(auth.browserId);
    writeNoticeStorage('linkBaseRegisteredBrowserV1',JSON.stringify({browserId:getNoticeBrowserId(),registered:true}));
    view='all';
    selectedCategory='';
    $('search').value='';
    $('loginPanel').classList.add('hidden');
    $('linksPanel').classList.remove('hidden');
    $('sitePassword').value='';
    $('loginError').textContent='';
    render();
    linkVisitDuration.resume();
    paintVisitorNickname();
    visitorTermsReadyToken=auth.token;
    visitorDeviceNotifications?.resume();
    // Let the permitted links paint before starting secondary network reads.
    const secondaryToken=auth.token;
    requestAnimationFrame(()=>setTimeout(()=>{
      if(visitorToken!==secondaryToken)return;
      void refreshVisitorOnline();
      void checkVisitorDmNotice();
      if(visitorTermsAccepted)void syncVisitorDeviceInfo(secondaryToken);
      void refreshLinkViewCounts();
      void refreshVisitorCounter();
      void loadVisitorFavorites(secondaryToken);
    },0));
  } finally {
    if (visitorToken === auth.token || !visitorToken) $('linksPanel').inert = false;
  }
}
// Begin password-independent preparation as soon as the login markup is ready.
// Keep a second, origin-local copy of the verified identity only.
// No password, session token, fingerprint or cross-site identifier.
const visitorSecretKey='linkCorePrivateChatSecretV1';
const visitorRegistrationKey='linkBaseRegisteredBrowserV1';
function storedVisitorPair(){
 if(databaseVisitor)return databaseVisitor;
 return {browserId:readNoticeStorage(NOTICE_BROWSER_KEY),secret:readNoticeStorage(visitorSecretKey)};
}
function validVisitorPair(pair){
 return typeof pair?.browserId==='string'&&/^[A-Za-z0-9_-]{8,100}$/.test(pair.browserId)
  &&typeof pair.secret==='string'&&/^[a-f0-9]{64}$/.test(pair.secret);
}
function visitorBackupStore(pair){
 return new Promise(resolve=>{
  let settled=false,db,tx,value;
  const finish=result=>{
   if(settled)return;
   settled=true;clearTimeout(timer);db?.close();resolve(result);
  };
  const timer=setTimeout(()=>{try{tx?.abort()}catch{}finish(undefined)},2500);
  try{
   const request=indexedDB.open('linkBaseVisitorRecoveryV1',1);
   request.onupgradeneeded=()=>request.result.createObjectStore('identity');
   request.onerror=request.onblocked=()=>finish(undefined);
   request.onsuccess=()=>{
    db=request.result;
    if(settled){db.close();return;}
    try{
     tx=db.transaction('identity',pair?'readwrite':'readonly');
     tx.oncomplete=()=>finish(value);
     tx.onabort=()=>finish(undefined);
     const store=tx.objectStore('identity');
     if(pair){
      const live=storedVisitorPair();
      if(live.browserId!==pair.browserId||live.secret!==pair.secret){tx.abort();return;}
      const save=()=>{
       store.put({browserId:pair.browserId,secret:pair.secret},'current');
       value=true;
      };
      if(databaseVisitor){
       const previous=store.get('current');
       previous.onsuccess=()=>{
        const old=previous.result;
        if(old&&(old.browserId!==pair.browserId||old.secret!==pair.secret)){tx.abort();return;}
        save();
       };
      }else save();
     }else{
      const read=store.get('current');
      read.onsuccess=()=>{value=read.result??null};
     }
    }catch{finish(undefined)}
   };
  }catch{finish(undefined)}
 });
}
function backupVerifiedVisitor(id){
 if(databaseVisitor&&databaseVisitor.browserId===id){
  void visitorBackupStore(databaseVisitor).then(ok=>{
   if(!ok&&visitorToken&&noticeBrowserId===id)alert('このブラウザでは利用者情報を保存できませんでした。サイトの保存設定を確認してください。');
  });
  return;
 }
 const pair=storedVisitorPair();
 if(validVisitorPair(pair)&&pair.browserId===id)void visitorBackupStore(pair);
}
async function recoverVisitorPair(){
 if(validVisitorPair(storedVisitorPair()))return;
 const backup=await visitorBackupStore();
 const current=storedVisitorPair();
 if(validVisitorPair(current))return;
 const marker=readNoticeStorage(visitorRegistrationKey);
 let registeredId;
 try{registeredId=JSON.parse(marker)?.browserId}catch{}
 if(!validVisitorPair(backup)){
  if(marker||current.secret||current.browserId||backup!=null)throw Error('以前の利用者情報を確認できません。');
  // Managed browsers can allow IndexedDB while denying localStorage writes.
  const probe='linkBaseProbe-'+Date.now()+'-'+Math.random();
  try{
   localStorage.setItem(probe,'1');
   if(localStorage.getItem(probe)!=='1')throw Error();
   localStorage.removeItem(probe);
  }catch{
   if(backup!==null)throw Error('利用者情報を保存できません。');
   const randomHex=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
   databaseVisitor={browserId:crypto.randomUUID?.()||randomHex(),secret:randomHex()};
   noticeBrowserId=databaseVisitor.browserId;
   return;
  }
  if(backup===undefined&&!window.confirm('バックアップを読み込めませんでした。新しい利用者として続けますか？ 以前の利用者として再試行するにはキャンセルしてください。'))throw Error('復元待ち');
  return;
 }
 if((current.browserId&&current.browserId!==backup.browserId)||(current.secret&&current.secret!==backup.secret)||
    (marker&&registeredId!==backup.browserId))throw Error('保存された利用者情報が一致しません。');
 // Never replace a different account, even if another tab logged in during the read.
 try{
  if(!current.secret)localStorage.setItem(visitorSecretKey,backup.secret);
  if(!current.browserId)localStorage.setItem(NOTICE_BROWSER_KEY,backup.browserId);
  if(!validVisitorPair(storedVisitorPair()))databaseVisitor=backup;
 }catch{databaseVisitor=backup;}
 noticeBrowserId=backup.browserId;
 return true;
}
let recoveredVisitor=false,visitorIdentityReady=false;
const visitorIdentityStartup=recoverVisitorPair().then(restored=>{
 recoveredVisitor=!!restored;
 visitorIdentityReady=true;
 void prepareVisitorLogin().catch(()=>{});
 return true;
},()=>{
 $('loginButton').disabled=true;
 $('loginError').textContent='利用者情報を安全に復元できませんでした。再読み込みしても続く場合は管理者に連絡してください。';
 const retry=$('loginRetry');
 retry.classList.remove('hidden');
 retry.addEventListener('click',event=>{event.preventDefault();event.stopImmediatePropagation();location.reload();},{capture:true});
 return false;
});
let visitorLoginPreparation;
function prepareVisitorLogin() {
 if (!visitorLoginPreparation) {
  const browserId = getNoticeBrowserId();
  const identity = visitorIdentitySecret();
  // The bridge already navigates eagerly; start observing readiness without blocking the page.
  void waitForBridge().catch(() => {});
  visitorLoginPreparation = identity.then(secret => {
    if (!secret) visitorLoginPreparation = null;
    return {browserId, secret};
  }, error => {
    visitorLoginPreparation = null;
    throw error;
  });
 }
 return visitorLoginPreparation;
}
void waitForBridge().catch(()=>{});
// Dispatch both RPCs without awaiting either one. The random attempt proof
// is not a session token; only the server can create and validate the token.
function startParallelVisitorLogin(password,prepared){
  let id='';
  try{id=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');}catch(_){}
  const options={deferInitial:true};
  if(id)options.loginAttempt=id;
  const auth=call('authenticateVisitor',password,prepared.browserId,prepared.secret,options);
  const links=id ? call('getLinks','',{parallelLogin:{id,browserId:prepared.browserId,browserSecret:prepared.secret,password}})
    .then(data=>data?.loginAttempt===id?data:null,()=>null) : null;
  return {auth,links};
}
async function loginWithIdentityFallback(password,prepared){
 const attempt=async identity=>{
  const started=Date.now();
  const pending=startParallelVisitorLogin(password,identity);
  const auth=await pending.auth;
  if(!auth?.token||auth.browserId&&auth.browserId!==identity.browserId)throw new Error('閲覧用トークンを確認できませんでした。');
  return {auth,started,links:pending.links};
 };
 try{return await attempt(prepared)}catch(error){
  if(!/ブラウザの識別情報が一致しません。管理者に復旧コードを伝えてください。復旧コード:\s*[0-9a-f]{32}(?![0-9a-f])/.test(String(error?.message||error))||isVisitorBanError(error))throw error;
  if((typeof recoveredVisitor!=='undefined'&&recoveredVisitor)||(typeof databaseVisitor!=='undefined'&&databaseVisitor))throw error;
  const replace=async()=>{
   const secretKey='linkCorePrivateChatSecretV1',registered='linkBaseRegisteredBrowserV1';
   const unchanged=()=>readNoticeStorage(NOTICE_BROWSER_KEY)===prepared.browserId&&readNoticeStorage(secretKey)===prepared.secret;
   if(!unchanged())throw new Error('別の画面で利用者情報が変わりました。再読み込みしてください。');
   $('loginError').textContent='識別情報が一致しないため、新しい利用者としてログインしています。以前のチャットやお気に入りは引き継がれません。';
   const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
   const next={browserId:random(),secret:random()};
   const result=await attempt(next);
   if(!unchanged())throw new Error('利用者情報が変わりました。再読み込みしてください。');
   const oldRegistration=readNoticeStorage(registered);
   try{
    localStorage.setItem(secretKey,next.secret);
    localStorage.setItem(NOTICE_BROWSER_KEY,next.browserId);
    localStorage.removeItem(registered);
    if(readNoticeStorage(secretKey)!==next.secret||readNoticeStorage(NOTICE_BROWSER_KEY)!==next.browserId)throw error;
   }catch(_){
    try{
     localStorage.setItem(secretKey,prepared.secret);
     localStorage.setItem(NOTICE_BROWSER_KEY,prepared.browserId);
     if(oldRegistration!==null)localStorage.setItem(registered,oldRegistration);
    }catch(_){}
    throw error;
   }
   clearVisitorSession();
   noticeBrowserId=next.browserId;
   visitorLoginPreparation=Promise.resolve(next);
   return result;
  };
  return globalThis.navigator?.locks?.request ? navigator.locks.request('link-base-visitor-replacement',replace) : replace();
 }
}
$('loginForm').addEventListener('submit',async event=>{
 event.preventDefault();
 const button=$('loginButton'), password=$('sitePassword');
 if(!visitorIdentityReady||button.disabled)return;
 if (password.value === 'MoriLinks') {
   location.assign('https://ea-deta.onrender.com/');
   return;
 }
 button.disabled=true;
 $('loginError').textContent='認証中…';
 $('loginRetry').classList.add('hidden');
 $('identityRecoveryCopy').classList.add('hidden');
 try{
  try{sessionStorage.removeItem('linkBaseSkipAdminSsoV1');}catch(_){}
  const prepared=await prepareVisitorLogin();
  const {auth,started,links:initialLinks}=await loginWithIdentityFallback(password.value,prepared);
  await finishVisitorLogin(auth,loginSessionDeadline(auth,started),initialLinks);
 }catch(error){
  if (isVisitorBanError(error)) { showVisitorBan(); return; }
  clearVisitorSession(); stopViewerExpiry();
  visitorToken='';
  $('linksPanel').classList.add('hidden');
  $('loginPanel').classList.remove('hidden');
  $('loginError').textContent=error.message||'ログインできませんでした。';
  const recoveryCode=/復旧コード:\s*([0-9a-f]{32})/.exec(error.message||'')?.[1]||'';
  $('identityRecoveryCopy').classList.toggle('hidden',!recoveryCode);
  $('identityRecoveryCopy').textContent='復旧コードをコピー';
  $('identityRecoveryCopy').onclick=async()=>{
    try{await navigator.clipboard.writeText(recoveryCode);$('identityRecoveryCopy').textContent='コピーしました';}
    catch(_){$('identityRecoveryCopy').textContent='エラー文中のコードを選択してコピーしてください';}
  };
  $('loginRetry').classList.toggle('hidden',!password.value||!!recoveryCode);
  password.focus();
 }finally{button.disabled=false;}
});
$('visitorBanAppealForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  const message = $('visitorBanAppealMessage');
  const status = $('visitorBanAppealStatus');
  if (button.disabled) return;
  button.disabled = true;
  status.textContent = '送信中…';
  try {
    const result = await call('submitBanAppeal', getNoticeBrowserId(), message.value);
    if (!result?.ok) throw new Error('送信を確認できませんでした。');
    form.reset();
    status.textContent = '異議申し立てを受け付けました。管理者が内容を確認できる状態になりました。';
  } catch (error) {
    status.textContent = String(error.message || '').startsWith('不正なリクエストです。')
      ? '現在、異議申し立てを受け付けられません。'
      : error.message || '送信できませんでした。';
  } finally {
    button.disabled = false;
  }
});
$('visitorBanRetry').addEventListener('click', () => location.reload());

/* Mount support UI only after server verification for this exact browser. */
let loginSupportSession=null,loginSupportHost=null,loginSupportBusy=false,loginSupportEpoch=0;
const loginSupportEligible=()=>!visitorToken&&!$('loginPanel').classList.contains('hidden')&&$('visitorBanPanel').hidden&&!visitorDowntimeDialog.open;
function clearLoginSupport(){
 if(!loginSupportSession&&!loginSupportHost)return;
 loginSupportEpoch++;loginSupportSession=null;loginSupportHost?.remove();loginSupportHost=null;loginSupportBusy=false;
}

function loginSupportProof(){
 const browser=getNoticeBrowserId(),secret=databaseVisitor?.secret||readNoticeStorage('linkCorePrivateChatSecretV1')||'';
 return /^[0-9a-f]{64}$/.test(secret)?{browser,secret}:null;
}
function paintLoginSupport(data){
 if(!loginSupportEligible()||data?.active!==true||typeof data.sessionId!=='string'||!(data.expiresAt>Date.now())){clearLoginSupport();return;}
 if(loginSupportSession&&loginSupportSession.sessionId!==data.sessionId)clearLoginSupport();
 loginSupportSession=data;
 if(!loginSupportHost){
  loginSupportHost=document.createElement('section');loginSupportHost.id='visitorLoginSupport';loginSupportHost.className='lb-login-support-visitor';
  loginSupportHost.innerHTML='<header><h2>管理者とのチャット</h2><p>あなたのブラウザ宛ての個別チャットです。サイトのパスワードは送信しないでください。</p></header><div class="lb-login-support-messages" role="log" aria-label="管理者とのチャット"></div><form class="lb-login-support-compose"><label for="visitorLoginSupportText">メッセージ</label><textarea id="visitorLoginSupportText" rows="2" maxlength="500" required placeholder="メッセージを入力"></textarea><button type="submit">送信</button></form><p class="lb-login-support-status" role="status" aria-live="polite"></p>';
  $('loginPanel').querySelector('.login-body').append(loginSupportHost);
  loginSupportHost.querySelector('form').addEventListener('submit',event=>{event.preventDefault();void exchangeLoginSupport('send');});
 }
 window.LinkBaseLoginSupport.render(loginSupportHost.querySelector('.lb-login-support-messages'),data.messages,'visitor');
}
async function exchangeLoginSupport(action){
 if(!loginSupportEligible()||!loginSupportSession||loginSupportSession.expiresAt<=Date.now()){clearLoginSupport();return;}
 if(loginSupportBusy||document.hidden)return;
 const proof=loginSupportProof(),sessionId=loginSupportSession.sessionId,target=loginSupportSession.targetBrowser||proof?.browser,host=loginSupportHost,epoch=loginSupportEpoch;
 if(!proof){clearLoginSupport();return;}
 const input=host.querySelector('textarea'),button=host.querySelector('button'),status=host.querySelector('.lb-login-support-status');
 const draft=input.value;
 if(action==='send'&&!draft.trim())return;
 const valid=()=>epoch===loginSupportEpoch&&loginSupportEligible()&&loginSupportHost===host&&loginSupportProof()?.browser===proof.browser&&loginSupportProof()?.secret===proof.secret;
 loginSupportBusy=true;if(action==='send')button.disabled=true;
 try{
  const result=await call('visitorLoginSupport',target,proof.secret,action,action==='send'?draft:'',sessionId);
  if(!valid())return;
  if(action==='send'&&result?.active&&input.value===draft)input.value='';
  paintLoginSupport(result?.active?{...result,targetBrowser:target}:result);if(loginSupportHost===host)status.textContent='';
 }catch(error){if(valid())status.textContent='通信を確認できませんでした。再試行してください。';}
 finally{if(epoch===loginSupportEpoch){loginSupportBusy=false;button.disabled=false;}}
}
const loginSupportObserver=new MutationObserver(()=>{if(!loginSupportEligible())clearLoginSupport();});
loginSupportObserver.observe($('loginPanel'),{attributes:true,attributeFilter:['class','hidden']});
setInterval(()=>{if(loginSupportSession){if(!loginSupportEligible()||loginSupportSession.expiresAt<=Date.now())clearLoginSupport();else if(!document.hidden)void exchangeLoginSupport('read');}},5000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&loginSupportEligible()){if(loginSupportSession)void exchangeLoginSupport('read');else void checkVisitorBanStatus();}});

let checkingVisitorBanStatus=false;
async function checkVisitorBanStatus() {
  if (!visitorIdentityReady || visitorToken || !$('visitorBanPanel').hidden || checkingVisitorBanStatus || visitorDowntimeDialog.open) return;
  checkingVisitorBanStatus=true;
  try {
    const proof=loginSupportEligible()&&!document.hidden?loginSupportProof():null;
    const status = proof?await call('checkViewerSession','',proof.browser,proof.secret):await call('checkViewerSession','',getNoticeBrowserId());
    if(visitorToken)return; // Login completed while this pre-login request was pending.
    if(!loginSupportSession&&!status?.banned&&!status?.downtime?.active&&!status?.downtime?.invalid&&proof&&loginSupportEligible()&&loginSupportProof()?.browser===proof.browser&&loginSupportProof()?.secret===proof.secret)paintLoginSupport(status?.loginSupport);
    if (status?.banned && !visitorToken) showVisitorBan();
    else if(status?.downtime?.invalid)handleVisitorDowntime(new Error('LINK_BASE_DOWNTIME_CONFIG_ERROR'));
    else if(status?.downtime?.active)handleVisitorDowntime(new Error('LINK_BASE_DOWNTIME:'+status.downtime.until));
  } catch (_) {
    // Older GAS deployments still detect bans on login.
  } finally {checkingVisitorBanStatus=false;}
}
setInterval(()=>{if(!visitorToken&&!document.hidden)void checkVisitorBanStatus();},30000);
async function restoreFromAdminSession(){
 try{if(sessionStorage.getItem('linkBaseSkipAdminSsoV1')==='1')return false;}catch(_){}
 let adminToken='';try{const deadline=Number(sessionStorage.getItem('linkCoreAdminExpiresAt'));if(deadline>Date.now())adminToken=sessionStorage.getItem('linkCoreAdminToken')||'';}catch(_){}
 $('loginButton').disabled=true;$('loginError').textContent='管理者ログインを確認中…';
 try{
  const prepared=await prepareVisitorLogin(),started=Date.now();
  const auth=adminToken?await call('authenticateVisitorFromAdmin',prepared.browserId,prepared.secret,adminToken):await window.LinkBaseAdminVisitorSession?.request(prepared.browserId,prepared.secret);
  if(!auth?.token)return false;
  await finishVisitorLogin(auth,loginSessionDeadline(auth,started));return !!visitorToken;
 }catch(error){if(isVisitorBanError(error)){showVisitorBan();return true;}if(visitorToken)showVisitorLogin('利用者画面を読み込めませんでした。');return false;}
 finally{$('loginButton').disabled=false;}
}
async function restoreVisitorSession() {
 const saved = readVisitorSession();
 if (saved && saved.browserId!==getNoticeBrowserId())clearVisitorSession();
 if (!saved || saved.browserId!==getNoticeBrowserId()) {
  if(await restoreFromAdminSession())return;
  $('loginButton').disabled=false;
  $('loginError').textContent='';
  void checkVisitorBanStatus();
  return;
 }
 $('loginButton').disabled=true;
 $('loginError').textContent='ログイン状態を確認中…';
 try {
  const sessionStatus=await call('checkViewerSession',saved.token);
  if (saved.expiresAt <= Date.now()) throw new Error('ログインの有効期限が切れました。');
  await finishVisitorLogin({token:saved.token,browserId:saved.browserId,termsStatus:sessionStatus?.termsStatus},saved.expiresAt);
 } catch(error) {
  stopViewerExpiry();
  visitorToken='';
  $('linksPanel').classList.add('hidden');
  $('loginPanel').classList.remove('hidden');
  if (isVisitorBanError(error)) { showVisitorBan(); return; }
  const invalid = saved.expiresAt <= Date.now() || isVisitorAuthError(error) ||
    /利用者ログインが必要|ログイン情報|ログインし直|再ログイン|ブラウザID/.test(error.message || '');
  if (invalid) clearVisitorSession();
  if(await restoreFromAdminSession())return;
  $('loginError').textContent=invalid
   ? 'ログインの有効期限が切れました。もう一度サイトのパスワードを入力してください。'
   : 'ログイン状態を復元できませんでした。再読み込みするか、ログインし直してください。';
 } finally { $('loginButton').disabled=false; }
}
// All login markup is above this script; do not wait for later page resources.
void visitorIdentityStartup.then(ready=>{
 if(!ready)return;
 window.setupLinkBaseSidebarPreferences?.('visitor',getNoticeBrowserId);
 return restoreVisitorSession();
});
  $('loginRetry').addEventListener('click',()=>$('loginForm').requestSubmit());

async function refreshVisitorLinks(){
 const button=$('refreshLinks'), token=visitorToken;
 if(!token||button.disabled||visitorReplyLocked)return;
 const revision=++linkReadRevision;
 const current=()=>token===visitorToken&&revision===linkReadRevision;
 button.disabled=true;
 $('loadStatus').textContent='リンク一覧を更新中…';
 try{
  const data=await call('getLinks',token);
  if(!current())return;
  if(data?.profileRequired){showVisitorLogin('利用者情報を確認するため、もう一度ログインしてください。');return;}
  if(data?.termsRequired){const saved=readVisitorSession();if(!saved){showVisitorLogin();return;}await finishVisitorLogin({token,browserId:saved.browserId,profile:visitorChatProfile,termsStatus:data.termsStatus},saved.expiresAt);return;}
  applyVisitorLinks(data);
  if(data.replyRequired){$('loadStatus').textContent='';return;}
  if(selectedCategory&&!links.some(link=>{
   const path=folderPath(link.category);
   return selectedCategory==='__uncategorized__'?!path:path===selectedCategory||path.startsWith(selectedCategory+'/');
  }))selectedCategory='';
  render({preservePanels:true});
  void refreshLinkViewCounts(true);
  $('loadStatus').textContent='リンク一覧を更新しました。';
  if(!favoritesReady)void loadVisitorFavorites(token);
 }catch(error){
  if(!current())return;
  if(isVisitorAuthError(error))showVisitorLogin();
  else $('loadStatus').textContent='リンクを読み込めませんでした。「リンクを更新」で再試行してください。';
 }finally{if(current())button.disabled=false;}
}
$('refreshLinks').addEventListener('click',refreshVisitorLinks);

document.addEventListener('DOMContentLoaded', () => {
  const dialog = $('linkReportDialog');
  const form = $('linkReportForm');
  const status = $('linkReportStatus');
  const send = $('sendLinkReport');

  $('openLinkReport').addEventListener('click', () => {
    if (!visitorToken) {
      showVisitorLogin('先に利用者ログインをしてください。');
      return;
    }
    status.textContent = '';
    dialog.showModal();
  });
  $('closeLinkReport').addEventListener('click', () => dialog.close());
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (send.disabled) return;
    if (!visitorToken) {
      dialog.close();
      showVisitorLogin('もう一度ログインしてください。');
      return;
    }
    send.disabled = true;
    status.textContent = '送信中…';
    try {
      const result = await call('submitLinkReport', $('linkReportUrl').value.trim(), getNoticeBrowserId(), visitorToken);
      if (!result?.ok) throw new Error('報告の保存を確認できませんでした。');
      status.textContent = '管理者に報告しました。';
      form.reset();
    } catch (error) {
      status.textContent = '送信失敗：' + (error.message || '通信エラー');
    } finally {
      send.disabled = false;
    }
  });
}, { once: true });
{const start=()=>window.setupLinkBaseBroadcasts({getToken:()=>visitorToken,issueSession:async()=>call('getChatRealtimeSession',visitorToken,await visitorIdentitySecret(),'')});if(window.LinkBaseStartup)window.LinkBaseStartup.run('broadcasts',start,[{src:document.querySelector('script[src*="visitor-main-panels.js"]')?.src||'./visitor-main-panels.js',available:()=>typeof window.mountLinkBaseVisitorPanel==='function'}, {src:document.querySelector('script[src*="broadcasts.js"]')?.src||'./broadcasts.js',available:()=>typeof window.setupLinkBaseBroadcasts==='function'}]);else{try{start();}catch(error){console.warn('[LINK BASE] broadcastsを初期化できませんでした。',error);}}}
window.setupRightSidebarUsage?.({getToken:()=>visitorToken,send:(records,token)=>call('recordRightSidebarUsage',records,token)});



window.setupLinkBaseViewHistory?.({root:$('linksPanel'),getSession:()=>visitorToken,
 getRoute:()=>{
   if(document.querySelector('#linksPanel .visitor-dm-main[open]'))return 'openPrivateChat';
   if(chatOverlay.classList.contains('open'))return 'openChat';
   return document.querySelector('#linksPanel [data-lb-history-route]:not([hidden])')?.dataset.lbHistoryRoute||'list';
 },
 read:()=>({view,category:selectedCategory,query:$('search').value,rightOpen:$('lbRightSiteToggle')?.getAttribute('aria-expanded')==='true'}),
 canLeave:route=>{
   if(visitorReplyLocked)return false;
   if(route==='openPrivateChat')return viewerDirectChat.canNavigate();
   if(route==='openChat'&&(chatSend.disabled||chatInput.value.trim()&&!confirm('入力中のメッセージを破棄しますか？')))return false;
   return true;
 },
 restore:async(route,s)=>{
   if(visitorReplyLocked)return;
   window.LinkBaseRightPaneNavigation?.setOpen(!!s.rightOpen);
   if(route==='openChat'){await openChat();return;}
   if(route==='openPrivateChat'){openVisitorPrivateChat();return;}
   if(route!=='list'){$(route)?.click();return;}
   document.querySelector('[data-view="'+(s.view||'all')+'"]')?.click();
   view=s.view||'all';selectedCategory=s.category||'';$('search').value=s.query||'';render();
 }
});

})();

/* Dismiss search focus when the user taps anywhere outside the search control (including iOS Safari). */
(function(){
 const search=document.getElementById('search');
 if(!search)return;
 function dismissOutside(event){
   const target=event.target;
   if(target===search || (target && target.closest && target.closest('.toolbar-search')))return;
   if(document.activeElement===search || search.matches(':focus')){
     search.blur();
     search.setAttribute('inputmode','none');
     requestAnimationFrame(()=>search.removeAttribute('inputmode'));
   }
 }
 document.addEventListener('pointerdown',dismissOutside,true);
 document.addEventListener('touchstart',dismissOutside,{capture:true,passive:true});
 document.addEventListener('click',dismissOutside,true);
 search.addEventListener('keydown',event=>{
   if(event.key==='Escape'){
     search.blur();
     search.value=search.value;
   }
 });




})();

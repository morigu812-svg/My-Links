(() => {
'use strict';
const GAS_URL = 'https://script.google.com/macros/s/AKfycbyAEr3eYV3r11aZnrnd9rr8xLJ3N5_JmmZ8hHtI2vt9dhlx2vC71ch8a0RwdZSYPr7YIQ/exec';
const $ = id => document.getElementById(id);
if (window.top !== window) { document.body.replaceChildren(); return; }
if (location.origin !== 'https://link-base2.onrender.com') {
  location.replace('https://link-base2.onrender.com/assets/staff/');
  return;
}
if (navigator.standalone) $('install').hidden=true;
const format = /^staff-[a-f0-9]{32}$/;
const mailbox = /^mbx-[a-f0-9]{64}$/;
const savedKey = 'lb.iphone.chat.identity';
const save = (key,value) => localStorage.setItem(key,value);
const random = bytes => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), n=>n.toString(16).padStart(2,'0')).join('');
try { $('identity').value = localStorage.getItem(savedKey)||''; } catch {}
function device(id) {
  const key = 'lb.iphone.chat.device.'+id;
  let secret = localStorage.getItem(key);
  if (!/^[a-f0-9]{64}$/.test(secret||'')) {
    secret=random(32);
    save(key,secret);
  }
  let browserId=localStorage.getItem(key+'.browser');
  if(!format.test(browserId||'')){
    browserId='staff-'+random(16);
    save(key+'.browser',browserId);
  }
  return {identityId:id,browserId,staffDevice:secret};
}

// Both transports are pinned to the Google frame created here, including its nested sandbox.
function bridge(access) {
  const frame=document.createElement('iframe');
  frame.hidden=true;
  frame.title='LINK BASE';
  const pending=new Map();
  let peer,origin,ready;
  const connected=new Promise(resolve=>{ ready=resolve; });
  window.addEventListener('message',event=>{
    const data=event.data;
    if (!data || !event.source) return;
    if (!peer && data.type===(access?'LB_ACCESS_READY':'DAILY_CORE_BRIDGE_READY')) {
      try {
        const u=new URL(event.origin);
        if(u.protocol!=='https:' || !(u.hostname==='script.google.com'||u.hostname.endsWith('.googleusercontent.com'))) return;
        let source=event.source;
        while(source && source!==window && source!==frame.contentWindow && source!==source.parent) source=source.parent;
        if(source!==frame.contentWindow) return;
      } catch { return; }
      peer=event.source;
      origin=event.origin;
      ready();
      return;
    }
    if(!peer||event.source!==peer||event.origin!==origin||data.type!==(access?'LB_ACCESS_REPLY':'DAILY_CORE_RESPONSE')) return;
    const slot=pending.get(data.id);
    if (!slot) return;
    if (data.error || (!access&&!data.ok)) slot.reject(Error(data.error||'通信できませんでした。'));
    else slot.resolve(data.result);
  });
  frame.src=GAS_URL+'?mode='+(access?'auditBrowser':'bridge');
  document.body.append(frame);
  return async (method,...args)=>{
    const id=crypto.randomUUID();
    let timer;
    try {
      const timeout=new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(Error('応答がありません。通信環境を確認して、もう一度お試しください。')),30000);
      });
      await Promise.race([connected,timeout]);
      const request=new Promise((resolve,reject)=>{
        pending.set(id,{resolve,reject});
        const data=access?{type:'LB_ACCESS_CALL',method,id,params:args[0],token:args[1]}:{type:'DAILY_CORE_REQUEST',method,id,args};
        peer.postMessage(data,origin);
      });
      return await Promise.race([request,timeout]);
    } finally {clearTimeout(timer);pending.delete(id);}
  };
}
const call=bridge(false);
let checkAccess, session=null, room=null, expiry, polling, generation=0;
function screen(id) {
  for(const key of ['welcome','permission','chat']) $(key).hidden=key!==id;
}
function clearChat(){
  clearTimeout(polling);
  room=null;
  $('picker').close();
  for(const key of ['list','log','title','sub','status']) $(key).replaceChildren();
  $('older').hidden=true;
  $('draft').value='';
  updateInput();
}
function logout(message=''){
  generation++;
  const old=session;
  session=null;
  clearTimeout(expiry);
  clearChat();
  $('password').value='';
  $('number').textContent=$('notice').textContent='';
  $('open').disabled=false;
  $('check').disabled=false;
  $('error').textContent=message;
  screen('welcome');
  if(old) void call('logoutCurrentSession',old.token).catch(()=>{});
}
function active(s) {
  if(!s||s!==session) return false;
  if(Date.now()>=s.deadline){logout('有効期限が切れました。再ログインしてください。');return false;}
  return true;
}
function fail(s,e) {
  if(!active(s)) return;
  if(/ログイン|期限|許可されていません|権限がありません/.test(e.message)) logout(e.message);
  else $(room?'status':'notice').textContent=e.message;
}
function permit(s,rights) {
  if(!active(s)) return;
  if(rights?.version!==1 || rights.needsLogin || !rights.number || rights.number!==s.number) {
    logout('端末を確認できませんでした。再ログインしてください。');
    return;
  }
  if(!rights.features?.includes('staff')){
    $('number').textContent=s.number;
    $('notice').textContent='';
    screen('permission');
    return;
  }
  screen('chat');
  select('', '管理者全体');
}
$('login').onsubmit=async e=>{
  e.preventDefault();
  if(session || $('open').disabled) return;
  const id=$('identity').value.trim().toLowerCase();
  const password=$('password').value;
  $('error').textContent='';
  if(!format.test(id)){ $('error').textContent='staff- から始まる連携コードを貼り付けてください。';return; }
  if(password.startsWith('K:')){ $('error').textContent='通常の管理者パスワードを入力してください。';return; }
  let context;
  try { context=device(id); }
  catch { $('error').textContent='この端末でサイトデータの保存を許可してください。';return; }
  const ticket=++generation, started=Date.now();
  $('password').value='';
  $('open').disabled=true;
  $('open').textContent='確認中…';
  try {
    const result=await call('authenticateAdmin',password,false,context);
    if(!result?.ok||!result.token||result.role==='audit') throw Error('管理者としてログインできませんでした。');
    if(ticket!==generation){ void call('logoutCurrentSession',result.token).catch(()=>{});return; }
    const duration=Math.min(1800,Number(result.expiresIn)||1800)*1000;
    session={id,token:result.token,number:result.staffAccess?.number,deadline:started+duration,drafts:new Map(),members:[]};
    try{ save(savedKey,id); }catch{}
    $('identity').value=id;
    expiry=setTimeout(()=>logout('有効期限が切れました。再ログインしてください。'),Math.max(0,session.deadline-Date.now()));
    permit(session,result.staffAccess);
  } catch(error) {
    if(ticket===generation) logout(error.message);
  } finally { $('open').disabled=false; $('open').textContent='チャットを開く'; }
};
$('check').onclick=async()=>{
  const s=session;
  if(!active(s)) return;
  $('check').disabled=true;
  $('notice').textContent='確認中…';
  try{
    checkAccess ||= bridge(true);
    const result=await checkAccess('staffOwnerDesk',{operation:'status'},s.token);
    if(!active(s)) return;
    permit(s,result);
    if(session===s&&!room) $('notice').textContent='まだ承認されていません。';
  }catch(e){fail(s,e);}
  finally{if(session===s) $('check').disabled=false;}
};
$('exit').onclick=$('cancel').onclick=()=>logout();
function node(tag,value,cls){
  const el=document.createElement(tag);
  if(value!=null) el.textContent=value;
  if(cls) el.className=cls;
  return el;
}
const scroll=$('scroll');
const dateFormat=new Intl.DateTimeFormat('ja-JP',{month:'long',day:'numeric',weekday:'short'});
const timeFormat=new Intl.DateTimeFormat('ja-JP',{hour:'2-digit',minute:'2-digit',hour12:false});
function paint(r,prepend=false){
  const items=[...r.rows.values()];
  const html=JSON.stringify(items);
  if(r.last===html) return;
  r.last=html;
  const follow=!$('log').childElementCount || scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<75;
  const fromEnd=scroll.scrollHeight-scroll.scrollTop;
  const body=document.createDocumentFragment();
  let lastDay='';
  for(const item of items){
    const date=new Date(item.createdAt),valid=Number.isFinite(+date);
    const day=valid?dateFormat.format(date):'';
    if(day!==lastDay)body.append(node('div',day,'day'));
    lastDay=day;
    const row=node('article',null,item.own?'mine':'');
    if(!item.own && !r.id)row.append(node('small',item.author||'管理者'));
    const bubble=node('p');
    if(item.reply) bubble.append(node('blockquote',(item.reply.author||'管理者')+'　'+item.reply.message));
    if(item.attachment) bubble.append(node('span','添付ファイル · '+item.attachment.name),node('br'));
    bubble.append(document.createTextNode(item.message||''));
    const seen=item.own && (r.id?item.peerRead:item.readCount>0)?'既読'+(r.id?'':' '+item.readCount)+'　':'';
    row.append(bubble,node('time',seen+(valid?timeFormat.format(date):'')));
    body.append(row);
  }
  if(!items.length)body.append(node('p','まだメッセージはありません','empty'));
  $('log').replaceChildren(body);
  if(prepend) scroll.scrollTop=scroll.scrollHeight-fromEnd;
  else if(follow) scroll.scrollTop=scroll.scrollHeight;
}
function schedule(){
  clearTimeout(polling);
  if(!document.hidden && room)polling=setTimeout(()=>refresh(),12000);
}
async function refresh(older=false){
  const s=session,r=room;
  if(!r||!active(s)||document.hidden)return;
  if(r.loading){r.again=true;return;}
  clearTimeout(polling);
  r.loading=true;
  $('refresh').disabled=$('older').disabled=true;
  if(!r.last)$('status').textContent='読み込み中…';
  try{
    const options={room:r.id,limit:50};
    if(older)options.beforeRow=r.cursor;
    const data=await call('getStaffChatMessages',s.token,s.id,options);
    if(!active(s)||r!==room)return;
    if(data.room!==r.id||!Array.isArray(data.messages))throw Error('トークを確認できませんでした。');
    if(!older){
      s.members=(data.members||[]).filter(m=>mailbox.test(m.mailboxId)&&m.mailboxId!==data.mailboxId);
      $('sub').textContent=(data.nickname||'管理者')+' として参加中';
    }
    const batch=data.messages.map(m=>[m.id,m]);
    if(older) {
      r.rows=new Map([...batch,...r.rows]);
      r.extended=true;
    }else{
      if(!r.extended || !data.nextCursor){r.rows.clear();r.extended=false;}
      for(const [id,item] of batch)r.rows.set(id,item);
    }
    if(older||!r.extended)r.cursor=data.nextCursor;
    $('older').hidden=!Number.isSafeInteger(r.cursor);
    $('status').textContent=r.warning||'';
    paint(r,older);
    const ids=data.messages.filter(m=>m.unread&&!m.own).map(m=>m.id);
    if(ids.length&&!document.hidden&&!$('picker').open){
      void call('markStaffChatRead',ids,s.id,s.token).catch(e=>{if(room===r)fail(s,e);});
    }
  }catch(e){if(room===r)fail(s,e);}
  finally{
    if(room===r){
      $('refresh').disabled=$('older').disabled=r.loading=false;
      if(r.again){r.again=false;void refresh();}
      else schedule();
    }
  }
}
function select(id,name){
  const s=session;
  if(!active(s)||s.sending)return;
  $('picker').close();
  if(room?.id===id)return;
  if(room)s.drafts.set(room.id,$('draft').value);
  clearChat();
  room={id,rows:new Map()};
  $('title').textContent=name;
  $('draft').value=s.drafts.get(id)||'';
  updateInput();
  void refresh();
}
$('rooms').onclick=()=>{
  if(!active(session)||session.sending)return;
  const list=$('list');
  list.replaceChildren();
  for(const m of [{mailboxId:'',name:'管理者全体'},...session.members]){
    const b=node('button',m.name);
    b.setAttribute('aria-current',String(m.mailboxId===room.id));
    if(m.mailboxId)b.append(node('small',m.mailboxId.slice(-6)));
    b.onclick=()=>select(m.mailboxId,m.name);
    list.append(b);
  }
  $('picker').showModal();
};
$('done').onclick=()=>$('picker').close();
$('refresh').onclick=()=>refresh();
$('older').onclick=()=>refresh(true);
function updateInput(){
  const input=$('draft');
  input.style.height='auto';
  input.style.height=(input.scrollHeight+2)+'px';
  $('send').disabled=!input.value.trim()||!!session?.sending;
  $('rooms').disabled=!!session?.sending;
}
$('draft').oninput=()=>{
  if(room?.warning){room.warning='';$('status').textContent='';}
  updateInput();
};
$('draft').onkeydown=e=>{
  if(e.key==='Enter'&&!e.isComposing&&(e.metaKey||e.ctrlKey)){e.preventDefault();$('compose').requestSubmit();}
};
$('compose').onsubmit=async e=>{
  e.preventDefault();
  const r=room,s=session,input=$('draft'),draft=input.value;
  if(!active(s)||!r||s.sending||!draft.trim())return;
  s.sending=true;
  updateInput();
  try{
    const response=await call('sendStaffChatMessage',draft.trim(),s.token,s.id,r.id);
    if(!active(s)||room!==r)return;
    if(!response?.ok) throw Error('送信を確認できませんでした。');
    if(input.value===draft)input.value='';
    r.warning='';
    scroll.scrollTop=scroll.scrollHeight;
    void refresh();
  }catch(error){
    if(room===r&&active(s)){
      r.warning=error.message+' 再送前に履歴を確認してください。';
      fail(s,Error(r.warning));
    }
  }finally{if(session===s){s.sending=false;updateInput();}}
};
function fit(){
  if(!window.visualViewport)return;
  const {height,offsetTop}=visualViewport;
  const bottom=scroll.scrollHeight-scroll.clientHeight-scroll.scrollTop<64;
  const main=document.querySelector('main');
  main.style.height=height+'px';
  main.style.top=offsetTop+'px';
  if(bottom)scroll.scrollTop=scroll.scrollHeight;
}
visualViewport?.addEventListener('resize',fit);
visualViewport?.addEventListener('scroll',fit);
fit();
window.addEventListener('pagehide',()=>logout());
document.addEventListener('visibilitychange',()=>{
  clearTimeout(polling);
  if(!document.hidden&&active(session)&&room)void refresh();
});
window.addEventListener('online',()=>refresh());
})();

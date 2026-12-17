/* Web Push subscriptions: opt-in, authenticated, scoped per device and chat.
   No polling-based OS notifications. Never store a login token or JWT here. */
(() => {
 'use strict';
 const prefix='linkBasePushV2:';
 const origin='https://bskmgytpfhmjhrclcohf.supabase.co';
 const endpoint='/functions/v1/link-base-chat-push';
 const all=['admin:staff','admin:personal','visitor:personal'];
 const channelsFor=role=>role==='admin'?['staff','personal']:['personal'];
 const storageKey=(role,channel)=>prefix+role+':'+channel;
 const read=key=>{try{return JSON.parse(localStorage.getItem(key)||'null')}catch(_){return null}};
 const write=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));return true}catch(_){return false}};
 const remove=key=>{try{localStorage.removeItem(key)}catch(_){}};
 const supported=()=>typeof Notification!=='undefined'&&!!navigator.serviceWorker;
 const revokeKey=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
 function bounded(p,ms,message){
  let timer;
  return Promise.race([Promise.resolve(p),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms)})]).finally(()=>clearTimeout(timer));
 }
 function decodeKey(key){
  if(typeof key!=='string'||!/^B[A-Za-z0-9_-]{86}$/.test(key))throw Error('公開鍵が不正です。');
  return Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')+'='),c=>c.charCodeAt(0));
 }
 async function request(body,session){
  if(session&&(!session.direct||session.url?.replace(/\/$/,'')!==origin||!session.token||!session.key))throw Error('チャットの認証を確認できません。');
  const headers={'Content-Type':'application/json'};
  if(session){headers.Authorization='Bearer '+session.token;headers.apikey=session.key;}
  // Prefer the existing same-origin relay; fall back to the configured HTTPS API
  // only for transport failures or an absent rewrite. Registration is idempotent.
  let last;
  for(const url of ['/chat-api'+endpoint,origin+endpoint]){
   let timer;
   try{
    // Older Web Push-capable Safari versions lack AbortSignal.timeout.
    let signal;
    if(typeof AbortSignal!=='undefined'&&typeof AbortSignal.timeout==='function')signal=AbortSignal.timeout(10000);
    else{const controller=new AbortController();signal=controller.signal;timer=setTimeout(()=>controller.abort(),10000);}
    const response=await fetch(url,{method:'POST',headers,body:JSON.stringify(body),cache:'no-store',keepalive:body.action==='revoke',signal});
    const type=response.headers.get('content-type')||'';
    if(!type.includes('application/json'))throw Error('通知APIの応答が不正です。');
    const result=await response.json();
    if(!response.ok){const error=Error('通知サーバーに接続できません（'+response.status+'）。');error.authoritative=url===origin+endpoint||![404,405,408,502,503,504].includes(response.status);throw error;}
    return result;
   }catch(error){last=error;if(error.authoritative)throw error;}finally{if(timer!==undefined)clearTimeout(timer);}
  }
  throw last||Error('通知サーバーに接続できません。');
 }
 const currentRecords=()=>all.map(name=>({key:prefix+name,record:read(prefix+name)})).filter(x=>x.record?.revokeKey);
 async function flushRevocations(){
  const pending=read(prefix+'revocations')||[];
  if(!Array.isArray(pending)||!pending.length)return;
  for(const key of [...new Set(pending)].slice(0,30)){
   try{const result=await request({action:'revoke',revokeKey:key});if(!result?.ok)continue;
    const latest=read(prefix+'revocations')||[];
    write(prefix+'revocations',latest.filter(k=>k!==key));
   }catch(_){}
  }
 }
 function queueRevoke(key){
  if(!/^[0-9a-f]{64}$/.test(key||''))return;
  const pending=read(prefix+'revocations')||[];
  write(prefix+'revocations',[...new Set([...pending,key])].slice(-100));
 }
 let instance;
 function create({role,getContext,issueSession,onOpen}){
  const channels=channelsFor(role),settings=document.getElementById('lbDeviceChatSettings');
  const dialog=document.getElementById('lbDeviceChatDialog'),status=document.getElementById('lbDeviceChatStatus');
  const inputs=new Map(channels.map(channel=>[channel,document.getElementById('lbDeviceChat-'+channel)]));
  const previews=new Map(channels.map(channel=>[channel,document.getElementById('lbDeviceChatPreview-'+channel)]));
  const busy=new Set(),enabling=new Set();
  let generation=0,prepared=null,preparing=null,renewing=false,message='';
  function context(){
   let c;try{c=getContext();}catch(_){return null;}
   return c?.token&&typeof c.identity==='string'&&/^[A-Za-z0-9_-]{8,100}$/.test(c.identity)?c:null;
  }
  const same=(c,epoch)=>generation===epoch&&context()?.token===c.token&&context()?.identity===c.identity;
  const record=channel=>read(storageKey(role,channel));
  function own(channel,c=context()){const r=record(channel);return c&&r?.identity===c.identity?r:null;}
  function paintSwitch(button,checked,label,disabled){
   if(!button)return;
   button.setAttribute('aria-checked',String(checked));
   button.disabled=disabled;
   const state=button.querySelector('.lb-device-switch-state');
   if(state)state.textContent=label;
  }
  function sync(text){
   if(text!==undefined)message=text;
   const c=context(),available=supported(),denied=available&&Notification.permission==='denied';
   for(const [channel,input] of inputs){
    if(!input)continue;
    const r=own(channel,c);
    const active=r?.state==='active'&&r.expiresAt>Date.now();
    const blocked=busy.size>0||renewing;
    paintSwitch(input,!!r||enabling.has(channel),enabling.has(channel)?'登録中…':active?'オン':r?'登録未完了':'オフ',blocked);
    const preview=previews.get(channel);
    paintSwitch(preview,r?.showPreview===true,r?.showPreview===true?'オン':'オフ',blocked||!c||!available||denied||!active);
   }
   const records=channels.map(channel=>own(channel,c)).filter(Boolean);
   const pending=records.some(r=>r.state!=='active'||r.expiresAt<=Date.now());
   status.textContent=!c?'ログインしてから設定してください。':
     !available?'このブラウザではプッシュ通知を利用できません。iPad・iPhoneはSafariの共有ボタンから「ホーム画面に追加」し、追加したLINK BASEを開いてください。':
     denied?'通知が端末の設定で拒否されています。端末の設定でLINK BASEの通知を許可してください。':
     message||(pending?'通知登録を確認できていません。接続後に再試行します。':
       !prepared?'通知の準備中です。オンにすると端末の許可確認を開始します。':'通知はページを開いている間も閉じている間も届きます。初期設定はオフです。');
  }
  const isPrepared=c=>!!c&&prepared?.token===c.token&&prepared.identity===c.identity;
  const sessionFor=c=>bounded(issueSession(c.token),15000,'チャットの認証に時間がかかっています。通信を確認し、再度お試しください。');
  async function prepare(c){
   if(isPrepared(c))return prepared;
   const epoch=generation;
   if(preparing?.token===c.token&&preparing.identity===c.identity&&preparing.epoch===epoch)return preparing.task;
   const task=(async()=>{
    const worker=navigator.serviceWorker;
    const workerError='通知機能の起動を確認できません。再読み込みしてお試しください。';
    let registration=await bounded(worker.getRegistration(),8000,workerError);
    if(!registration&&typeof worker.register==='function')registration=await bounded(worker.register('./sw.js'),15000,workerError);
    if(!registration?.active&&worker.ready)registration=await bounded(worker.ready,15000,workerError);
    if(!registration?.active||!registration.pushManager)throw Error(workerError);
    if(!same(c,epoch))throw Error('ログインが変更されました。');
    const session=await sessionFor(c);
    const data=await request({action:'key',role,channel:channels[0]},session);
    if(!same(c,epoch))throw Error('ログインが変更されました。');
    prepared={token:c.token,identity:c.identity,registration,key:decodeKey(data.publicKey)};
    return prepared;
   })();
   const pending={token:c.token,identity:c.identity,epoch,task};
   preparing=pending;
   try{return await task}finally{if(preparing===pending)preparing=null;}
  }
  function retryPreparation(c){
   const epoch=generation;
   if(!isPrepared(c)&&!busy.size)sync('通知の準備中です。オンにすると端末の許可確認を開始します。');
   return prepare(c).then(()=>{
    if(same(c,epoch)&&!busy.size)sync('');
   }).catch(error=>{
    if(same(c,epoch)&&!busy.size)sync((error?.message||'通知の準備に失敗しました。')+' オンのスイッチを押すと再試行できます。');
   });
  }
  async function unsubscribeIfUnused(){
   if(currentRecords().length||busy.size)return;
   try{
    const registration=await navigator.serviceWorker?.getRegistration();
    const subscription=await registration?.pushManager?.getSubscription();
    if(!currentRecords().length&&!busy.size&&subscription)await subscription.unsubscribe();
   }catch(_){}
  }
  async function revoke(channel,r=record(channel)){
   if(!r?.revokeKey)return true;
   // Remove local opt-in before the network call; never renew a revoked record.
   if(record(channel)?.revokeKey===r.revokeKey)remove(storageKey(role,channel));
   queueRevoke(r.revokeKey);
   let ok=false;
   try{const result=await request({action:'revoke',revokeKey:r.revokeKey});ok=!!result?.ok;
    if(ok)write(prefix+'revocations',(read(prefix+'revocations')||[]).filter(k=>k!==r.revokeKey));
   }catch(_){}
   try{
    const registration=await navigator.serviceWorker?.getRegistration();
    const tag='lb-chat-device-'+role+'-'+channel;
    for(const n of await registration?.getNotifications?.({tag})||[])n.close();
    // Do not unsubscribe a shared browser subscription while other types use it.
   }catch(_){}
   return ok;
  }
  async function register(channel,c,subscription,r,epoch){
   const session=await sessionFor(c);
   if(!same(c,epoch)||record(channel)?.revokeKey!==r.revokeKey){queueRevoke(r.revokeKey);await flushRevocations();return false;}
   const data=await request({action:'register',role,channel,subscription:subscription.toJSON(),revokeKey:r.revokeKey},session);
   if(!same(c,epoch)||record(channel)?.revokeKey!==r.revokeKey){
    queueRevoke(r.revokeKey);await flushRevocations();return false;
   }
   if(!data?.ok||!Number.isFinite(data.expiresAt)||data.expiresAt<=Date.now())throw Error('通知の登録を確認できません。');
   if(!write(storageKey(role,channel),{...r,state:'active',expiresAt:data.expiresAt,showPreview:data.showPreview===true}))throw Error('通知設定を保存できません。');
   return true;
  }
  async function change(channel,desired){
   const c=context();
   if(!c||busy.size||renewing){sync();return;}
   if(!desired){
    busy.add(channel);sync('通知を解除しています…');
    const ok=await revoke(channel);
    busy.delete(channel);
    if(!ok)await unsubscribeIfUnused();
    sync(ok?'通知をオフにしました。':'サーバー側の解除を確認できません。次回接続時に再試行します。');
    return;
   }
   if(!supported()||Notification.permission==='denied'){sync();return;}
   const epoch=generation;
   busy.add(channel);enabling.add(channel);
   let r;
   try{
    let subscribing;
    if(isPrepared(c)){
     // Safari requires a direct gesture when permission is still undecided.
     subscribing=prepared.registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:prepared.key});
    }else{
     // Do not discard the first tap while GAS or the worker is starting.
     // Ask for OS permission synchronously in this gesture, then finish the
     // subscription after permission is granted and the key is available.
     const permission=Notification.permission==='granted'?Promise.resolve('granted'):Notification.requestPermission();
     sync('端末の通知を許可してください…');
     if(await permission!=='granted')throw Error('端末の通知が許可されませんでした。');
     if(!same(c,epoch))return;
     sync('通知の準備中です…');
     const p=await prepare(c);
     if(!same(c,epoch))return;
     subscribing=p.registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:p.key});
    }
    sync('端末の通知を登録しています…');
    const subscription=await subscribing;
    if(!same(c,epoch))return;
    const old=record(channel);
    if(old&&old.identity!==c.identity){
     if(!await revoke(channel,old))throw Error('以前の通知登録を解除できません。');
     if(!same(c,epoch))return;
    }
    r={identity:c.identity,revokeKey:old?.identity===c.identity?old.revokeKey:revokeKey(),state:'pending',expiresAt:0};
    if(!write(storageKey(role,channel),r))throw Error('通知設定を保存できません。');
    if(await register(channel,c,subscription,r,epoch))message='プッシュ通知をオンにしました。';
   }catch(error){message=r?'登録未完了：'+(error?.message||'通知サーバーとの通信に失敗しました。')+' 接続後に再試行します。':(error?.message||'端末の通知を許可してください。');}
   finally{enabling.delete(channel);busy.delete(channel);if(!same(c,epoch)&&!currentRecords().length)await unsubscribeIfUnused();sync();}
  }
  async function changePreview(channel,desired){
   const c=context(),r=own(channel,c),epoch=generation;
   if(!c||r?.state!=='active'||r.expiresAt<=Date.now()||busy.size||renewing){sync();return;}
   busy.add(channel);sync('本文表示の設定を保存しています…');
   try{
    const session=await sessionFor(c);
    if(!same(c,epoch)||record(channel)?.revokeKey!==r.revokeKey)return;
    const data=await request({action:'preview',role,channel,revokeKey:r.revokeKey,showPreview:desired},session);
    if(!same(c,epoch)||record(channel)?.revokeKey!==r.revokeKey)return;
    if(!data?.ok||data.showPreview!==desired)throw Error('保存を確認できません。');
    if(!write(storageKey(role,channel),{...record(channel),showPreview:desired}))throw Error('端末に設定を保存できません。');
    message=desired?'通知にメッセージ内容を表示します。':'通知のメッセージ内容を非表示にしました。';
    if(!desired){
     const registration=await navigator.serviceWorker.getRegistration();
     for(const notice of await registration?.getNotifications?.({tag:'lb-chat-device-'+role+'-'+channel})||[])notice.close();
    }
   }catch(_){message='本文表示の変更を確認できません。以前の設定が残る場合があります。通信を確認して再度お試しください。';}
   finally{busy.delete(channel);sync();}
  }
  async function renew(force=false){
   if(renewing||busy.size||!supported())return;
   const c=context(),epoch=generation;
   if(!c)return;
   const candidates=channels.filter(channel=>record(channel));
   if(!candidates.length)return;
   renewing=true;if(dialog?.open)sync();
   try{
    for(const channel of candidates){
     if(!same(c,epoch))break;
     const r=record(channel);if(!r)continue;
     if(r.identity!==c.identity||Notification.permission!=='granted'){await revoke(channel,r);continue;}
     const remaining=r.expiresAt-Date.now();
     if(!force&&r.state==='active'&&remaining>(role==='admin'?5*60000:60*60000))continue;
     const registration=await bounded(navigator.serviceWorker.getRegistration(),8000,'通知機能の起動が遅れています。');
     const sub=await bounded(registration?.pushManager?.getSubscription(),8000,'端末の通知登録の確認が遅れています。');
     if(!sub){await revoke(channel,r);message='端末の購読が解除されています。通知をオンにし直してください。';continue;}
     try{await register(channel,c,sub,r,epoch);}catch(_){message='通知登録の更新を確認できません。';}
    }
   }catch(_){message='通知登録の更新を確認できません。';}
   finally{renewing=false;if(dialog?.open)sync();}
  }
  async function reset(){
   generation++;prepared=null;preparing=null;message='';
   if(dialog?.open)dialog.close();
   const results=await Promise.all(channels.map(channel=>revoke(channel)));
   if(results.some(ok=>!ok))await unsubscribeIfUnused();
  }
  function openSettings(){
   message='';sync();if(dialog&&!dialog.open)dialog.showModal();
   const c=context();
   if(c&&supported()&&Notification.permission!=='denied')void retryPreparation(c);
   void flushRevocations();void renew();
  }
  if(settings)settings.dataset.lbPushReady='1';
  settings?.addEventListener('click',openSettings);
  for(const [channel,input] of inputs)input?.addEventListener('click',()=>void change(channel,!own(channel)));
  for(const [channel,input] of previews)input?.addEventListener('click',()=>void changePreview(channel,own(channel)?.showPreview!==true));
  if(dialog?.open)openSettings();else sync();
  // Only opted-in devices renew, and no unread polling is added.
  const resume=()=>{if(!document.hidden){void flushRevocations();void renew();}};
  document.addEventListener('visibilitychange',resume);
  window.addEventListener('pageshow',resume);
  window.addEventListener('online',resume);
  window.addEventListener('storage',event=>{if((event.key===null||event.key.startsWith(prefix))&&dialog?.open)sync();});
  setInterval(resume,120000);
  navigator.serviceWorker?.addEventListener('message',event=>{
   const d=event.data;
   if(d?.kind==='lb-chat-device-open-v1'&&d.role===role&&channels.includes(d.channel)&&context())onOpen(d.channel);
  });
  instance={reset,resume,renew};return instance;
 }
 window.LinkBaseChatDeviceNotifications={create,reset:()=>instance?.reset(),resume:()=>instance?.resume()};
})();

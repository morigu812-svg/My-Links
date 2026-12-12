/* Opt-in device notifications from authorized unread snapshots.
   This does not subscribe to push or store authentication tokens on the device. */
(() => {
 'use strict';
 const prefix='linkBaseDeviceChatV1:';
 const catalog={
  admin:{staff:'管理者専用チャットに新着メッセージがあります。',personal:'利用者個人チャットに新着メッセージがあります。'},
  visitor:{personal:'管理者との個人チャットに新着メッセージがあります。'}
 };
 const get=k=>{try{return localStorage.getItem(k)}catch(_){return null}};
 const put=(k,v)=>{try{localStorage.setItem(k,v);return true}catch(_){return false}};
 const remove=k=>{try{localStorage.removeItem(k)}catch(_){}};
 const read=k=>{try{return JSON.parse(get(k)||'null')}catch(_){return null}};
 const supported=()=>typeof Notification!=='undefined'&&!!navigator.serviceWorker&&typeof navigator.serviceWorker.getRegistration==='function';
 let instance;
 function create({role,getContext,refresh,viewing,onOpen}){
  const channels=Object.keys(catalog[role]||{});
  const settings=document.getElementById('lbDeviceChatSettings');
  const dialog=document.getElementById('lbDeviceChatDialog');
  const status=document.getElementById('lbDeviceChatStatus');
  const states=new Map();
  const inputs=new Map(channels.map(channel=>[channel,document.getElementById('lbDeviceChat-'+channel)]));
  const tag=channel=>'lb-chat-device-'+role+'-'+channel;
  let generation=0;
  function context(){
   const value=getContext();
   return value&&typeof value.token==='string'&&value.token&&typeof value.identity==='string'&&
     /^[A-Za-z0-9_-]{8,100}$/.test(value.identity)?value:null;
  }
  function preference(channel,c=context()){
   if(!c||!channels.includes(channel))return null;
   const key=prefix+role+':'+c.identity+':'+channel;
   const version=get(key);
   return {key,version:typeof version==='string'&&version.startsWith('on:')?version:null};
  }
  function enabled(channel){
   return supported()&&Notification.permission==='granted'&&!!preference(channel)?.version;
  }
  function stillCurrent(channel,c,p,epoch){
   const current=context(),now=preference(channel,current);
   return generation===epoch&&current?.token===c.token&&current.identity===c.identity&&
    now?.version===p.version&&enabled(channel);
  }
  async function closeNotice(channel){
   try{
    const registration=await navigator.serviceWorker?.getRegistration();
    for(const notice of await registration?.getNotifications?.({tag:tag(channel)})||[])notice.close();
   }catch(_){}
  }
  function reset(){
   generation++;states.clear();
   if(dialog?.open)dialog.close();
   if(supported())for(const channel of channels)void closeNotice(channel);
  }
  function syncUI(message){
   if(!dialog||!status)return;
   const c=context(),available=supported(),denied=available&&Notification.permission==='denied';
   for(const [channel,input] of inputs){
    if(!input)continue;
    input.checked=enabled(channel);
    input.disabled=!c||!available||denied;
   }
   status.textContent=message||(!c?'ログインしてから設定してください。':
     !available?'このブラウザでは端末通知を利用できません。iPad・iPhoneではホーム画面に追加したWebアプリからお試しください。':
     denied?'端末またはブラウザの通知設定でLINK BASEの通知を許可してください。':
     '初期設定はオフです。オンにすると、新着を端末に通知します。');
  }
  async function change(channel,input){
   const c=context(),p=preference(channel,c);
   if(!p||!supported()){syncUI();return;}
   if(!input.checked){
    remove(p.key);remove(p.key+':snapshot');states.delete(channel);
    void closeNotice(channel);syncUI('通知をオフにしました。');return;
   }
   const epoch=generation;
   input.disabled=true;
   try{
    // Request permission directly in the user-generated change event.
    const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission();
    if(generation!==epoch||context()?.token!==c.token||context()?.identity!==c.identity){syncUI();return;}
    if(permission!=='granted'){syncUI('端末の通知が許可されていません。通知はオフのままです。');return;}
    const version='on:'+Date.now().toString(36)+':'+Math.random().toString(36).slice(2);
    if(!put(p.key,version)){syncUI('設定を保存できないため、通知をオンにできません。');return;}
    remove(p.key+':snapshot');states.delete(channel);
    syncUI('通知をオンにしました。既存の未読は通知せず、次の新着から通知します。');
    refresh(channel);
   }catch(_){syncUI('通知を有効にできませんでした。端末の設定を確認してください。');}
  }
  async function display(channel,c,p,epoch){
   try{
    const registration=await navigator.serviceWorker.getRegistration();
    if(!registration?.active||typeof registration.showNotification!=='function'||
       !stillCurrent(channel,c,p,epoch)||viewing(channel))return;
    await registration.showNotification('LINK BASE',{
     body:catalog[role][channel],icon:new URL('./apple-touch-icon.png',location.href).href,
     tag:tag(channel),data:{kind:'lb-chat-device-v1',role,channel}
    });
    // An opt-out or logout during an in-flight display must not leave a notice.
    if(!stillCurrent(channel,c,p,epoch))void closeNotice(channel);
   }catch(_){/* No effect on the existing chat or unread UI. */}
  }
  function observe(channel,token,snapshot){
   const c=context(),p=preference(channel,c);
   if(!p?.version||c.token!==token||!enabled(channel))return;
   const stamp=p.key+':'+p.version,epoch=generation;
   let previous=states.get(channel);
   if(previous?.stamp!==stamp||previous?.token!==token)previous=null;
   const shared=read(p.key+':snapshot'),same=shared?.version===p.version?shared:null;
   let fresh=false,next;
   if(channel==='staff'){
    const count=snapshot?.count;
    if(!Number.isSafeInteger(count)||count<0)return;
    fresh=!!previous&&count>previous.count&&(!same||count>same.count);
    next={stamp,token,count};
    // A new tab must not overwrite another tab's baseline on its first read.
    if(previous||!same)put(p.key+':snapshot',JSON.stringify({version:p.version,count}));
   }else{
    if(!Array.isArray(snapshot?.ids))return;
    const ids=snapshot.ids.filter(id=>typeof id==='string'&&id.length>0&&id.length<=100);
    const sharedIds=new Set(Array.isArray(same?.ids)?same.ids:[]);
    const known=new Set([...(previous?.ids||[]),...sharedIds]);
    fresh=!!previous&&ids.some(id=>!known.has(id));
    for(const id of ids){known.delete(id);known.add(id);}
    const seen=[...known].slice(-1500);
    next={stamp,token,ids:seen};
    put(p.key+':snapshot',JSON.stringify({version:p.version,ids:seen}));
   }
   states.set(channel,next);
   if(fresh&&!viewing(channel))void display(channel,c,p,epoch);
  }
  settings?.addEventListener('click',()=>{syncUI();if(!dialog?.open)dialog?.showModal();});
  for(const [channel,input] of inputs)input?.addEventListener('change',()=>void change(channel,input));
  document.addEventListener('visibilitychange',()=>{if(dialog?.open)syncUI();});
  window.addEventListener('storage',event=>{
   if(event.key!==null&&!event.key.startsWith(prefix))return;
   if(event.key?.endsWith(':snapshot'))return;
   if(dialog?.open)syncUI();
   for(const channel of channels)if(!enabled(channel))states.delete(channel);
  });
  navigator.serviceWorker?.addEventListener('message',event=>{
   const data=event.data;
   if(data?.kind==='lb-chat-device-open-v1'&&data.role===role&&channels.includes(data.channel)&&context())onOpen(data.channel);
  });
  instance={enabled,observe,reset};
  return instance;
 }
 window.LinkBaseChatDeviceNotifications={create,reset:()=>instance?.reset()};
})();

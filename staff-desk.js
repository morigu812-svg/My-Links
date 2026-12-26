(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const make = (tag,cls,text) => {
    const node=document.createElement(tag);
    if(cls)node.className=cls;
    if(text!=null)node.textContent=text;
    return node;
  };
  function device(){
    const key='lb.staff.device.v1';
    for(const which of ['localStorage','sessionStorage']){
      try{
        const storage=window[which];
        let secret=storage.getItem(key);
        if(!/^[a-f0-9]{64}$/.test(secret||'')){
          secret=Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
          storage.setItem(key,secret);
        }
        return secret;
      }catch{}
    }
    return '';
  }
  const controls={
    add:'#sideAdd,#addBtn',edit:'#list .edit,[data-rename-folder]',remove:'#list .del,.diagnosis-remove',
    trash:'#sideTrash,#undoToastRestore',official:'#officialAddForm,.official-remove,#officialPanel .official-section-title:has(+ #officialAddForm)',
    diagnosis:'#sideDiagnosis',visibility:'#linkViewsSettings',groups:'#sidePageGroups',
    staff:'#staffOpenEveryone,#staffNewTalk,#staffTalkList section,#staffOnlineCount,#staffNicknameBadge,#staffUnreadCount,#staffChatNotice',
    publicChat:'#sideChat,#visitorChatNotice',direct:'#sideVisitorPersonalChat,#visitorPersonalNotice,#openVisitorDirectAdmin,.lb-direct-action',
    support:'#sideLoginSupport,.lb-support-action',broadcast:'#broadcastManagementTab',directory:'#sideVisitorDirectory,.visitor-profile-shortcut',
    correction:'.lb-correction-action,.click-browser-edit',recovery:'#sideIdentityRecovery',
    ban:'#sideBanAppeals,.click-ban-button,.vp-ban-control,.lb-ban-action',warning:'#sideVisitorWarning',downtime:'#sideVisitorDowntime',
    reports:'#sideLinkReports',requests:'#sideImprovementRequests',dashboard:'#sideLogDashboard,.visitor-counter-strip',
    filters:'#sideSchoolAccess,#sideFilterAccess',clicks:'#sideClickLogs,.lb-click-action',logins:'#sideVisitorLogins',security:'#sideSecurityEvents',
    operations:'#sideLinkOperations',purge:'.click-log-delete-one,#deleteClickLogs,#deleteVisitorLoginLogs,.lb-log-remove',
    music:'#sidebarMusicFolder',memos:'#sideMemos',games:'#sideVirtualGame',visitor:'#visitorPageShortcut',logout:'#adminBulkLogoutSettings'
  };
  const groups={
    'directory warning downtime recovery':'#sidebarManagementFolder','reports ban requests':'#sidebarReportsFolder',
    'dashboard filters clicks logins security operations':'#sidebarLogsFolder','games music memos broadcast':'#sidebarOperationsFolder',
    'edit remove':'.lc-link-actions','staff direct':'#lbDeviceChatSettings'
  };
  function setup({owner=false,getToken,gas,mount,close}){
    const host=make(owner?'details':'section',owner?'audit-section lb-desk':'lb-desk');
    host.id=owner?'ownerStaffDesk':'myStaffDesk';
    const request=params=>window.linkBaseBrowserAccess(gas,'staffOwnerDesk',params,getToken());
    const notice=make('div','lb-desk-notice'),banner=make('p','', '管理者に名前を伝えることで、管理者は必要な権限を与えます。');
    const go=make('button','btn','最高管理者とのチャットを開く');
    go.type='button';notice.append(banner,go);
    const badge=make('span','lb-desk-count');
    const deviceId=make('small','lb-desk-meta');notice.append(deviceId);
    let rights=null,activeToken='',selected='',catalog={},last='',revision=0,epoch=0,busy=false,saving=false,loaded=false;
    const allowed=key=>!!rights?.includes(key);
    const rules=make('style');
    const summary=make('summary','', '管理者とのチャット・権限設定');
    const people=make('select');people.setAttribute('aria-label','管理者を選択');
    const refresh=make('button','btn','更新');refresh.type='button';
    const choose=make('div','lb-desk-choose');choose.append(people,refresh);
    const body=make('div','lb-desk-body');
    const status=make('p','lb-desk-status');status.setAttribute('role','status');
    const panel=make('div','lb-desk-panel');
    const meta=make('p','lb-desk-meta');
    const log=make('div','lb-desk-log');log.setAttribute('role','log');log.setAttribute('aria-label','会話');
    const form=make('form','lb-desk-form');
    const name=make('input');name.placeholder='あなたの名前（初回のみ）';name.maxLength=24;name.setAttribute('aria-label','あなたの名前');
    const message=make('textarea');message.rows=2;message.maxLength=1000;message.placeholder='メッセージを入力';message.required=true;message.setAttribute('aria-label','メッセージ');
    const send=make('button','btn primary','送信');send.type='submit';
    const grants=make('div','lb-desk-grants'),checks=make('div','lb-desk-checks');
    const save=make('button','btn primary','権限を保存'),reset=make('button','btn','初期設定に戻す');
    const actions=make('div','lb-desk-actions');actions.append(reset,save);
    grants.append(make('h3','','使える機能'),make('p','lb-desk-meta','リンク閲覧と最高管理者とのチャットは常に利用できます。'),checks,actions);
    if(owner){
      summary.append(badge);host.append(summary);body.append(make('p','lb-desk-meta','名前は本人の申告です。権限を付ける前に、相手の画面のIDと照合してください。'),choose);
      document.querySelector('.audit-filter-section').before(host);
    }else{
      document.head.append(rules);
      const back=make('button','btn','管理者専用チャットに戻る');back.type='button';
      back.onclick=()=>allowed('staff')?$('sideStaffChat').click():close();
      body.append(back,make('h2','','最高管理者とのチャット'));
      mount(host,'最高管理者とのチャット','sideStaffChat');
      const row=make('button','staff-talk-row');row.id='staffOwnerTalk';row.type='button';
      row.append(make('span','staff-talk-icon','最'),make('strong','','最高管理者とのチャット'),badge);
      $('staffTalkList').prepend(row);
      const sidebarBadge=make('span','lb-desk-count');sidebarBadge.id='ownerReplyBadge';$('sideStaffChat').append(sidebarBadge);
      document.querySelector('#finderWindow .workspace .section-heading').after(notice);
      go.onclick=row.onclick=open;
      form.append(name);
    }
    form.append(message,send);
    panel.append(meta,log,form);
    if(owner)panel.append(grants);
    body.append(status,panel);host.append(body);
    panel.hidden=true;
    function paint(state){
      if(owner)return;
      const previous=rights;
      rights=state?.features||[];
      const denied=Object.entries(controls).filter(([k])=>!allowed(k)).map(([,s])=>s);
      for(const [keys,s] of Object.entries(groups))if(!keys.split(' ').some(allowed))denied.push(s);
      rules.textContent=denied.length?'html body #finderWindow :is('+denied.join(',')+'),html body :is('+denied.join(',')+'){display:none!important}':'';
      notice.hidden=rights.length>0;
      if(previous&&state&&!previous.includes('dashboard')&&allowed('dashboard'))$('adminCounterRefresh').click();
      deviceId.textContent=state?.number?'ID '+state.number:'';
      go.hidden=!state||!!state.needsLogin;
      banner.textContent=!state?'権限の設定にはGASの更新が必要です。':state.needsLogin?'管理者画面からログアウトし、もう一度ログインしてください。':'管理者に名前を伝えることで、管理者は必要な権限を与えます。';
      for(const b of [badge,$('ownerReplyBadge')])b.textContent=state?.unread?'未読':'';
      if(allowed('ban'))$('sideBanAppeals').hidden=false;
      if(state&&previous&&previous.some(key=>!allowed(key)))location.reload();
    }
    const visible=()=>!document.hidden&&host.open&&getToken()===activeToken&&!!activeToken;
    function showMessages(data){
      if(!data.messages)return;
      const follow=!last||log.scrollHeight-log.scrollTop-log.clientHeight<50;
      log.replaceChildren();
      if(!data.messages.length)log.append(make('p','lb-desk-empty',owner?'まだメッセージはありません。':'名前と、使いたい機能を伝えてください。'));
      for(const item of data.messages){
        const line=make('div',item.own?'lb-desk-line mine':'lb-desk-line');
        const label=item.own?'自分':owner?data.name||'管理者':'最高管理者';
        line.append(make('small','',label+'　'+new Date(item.date).toLocaleString('ja-JP',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})),make('p','',item.body));
        log.append(line);
      }
      last=data.last;
      if(follow)log.scrollTop=log.scrollHeight;
    }
    function renderChecks(data){
      revision=data.revision;
      checks.replaceChildren();
      for(const [key,label] of Object.entries(catalog)){
        const wrap=make('label'),box=make('input');box.type='checkbox';box.value=key;box.checked=data.features.includes(key);
        wrap.append(box,make('span','',label));checks.append(wrap);
      }
    }
    function display(data){
      panel.hidden=false;
      if(owner&&!loaded)renderChecks(data);
      if(!owner){
        name.hidden=!!data.name;name.required=!name.hidden;
        paint(data);
      }
      meta.textContent=(data.name||'名前未登録')+' ・ ID '+data.number+' ・ '+(data.features.length?'追加権限 '+data.features.length+'件':'初期設定');
      loaded=true;
      showMessages(data);
    }
    let pendingSend=false;
    async function chat(operation='read'){
      if(busy&&operation==='send'&&!send.disabled){pendingSend=true;return;}
      if(busy||!visible()||(owner&&!selected))return;
      const mine=epoch,key=selected,token=activeToken;
      const params={operation,...(owner?{id:key}:{}),after:last};
      if(operation==='send'){
        if(!message.value.trim())return;
        Object.assign(params,{message:message.value.trim(),name:name.value.trim(),requestId:crypto.randomUUID()});
      }
      busy=true;send.disabled=operation==='send';
      try{
        const data=await request(params);
        if(mine!==epoch||token!==getToken()||selected!==key)return;
        if(operation==='send'){
          if(message.value.trim()===params.message)message.value='';
          status.textContent='送信しました。';
        }
        display(data);
      }catch(e){if(mine===epoch)status.textContent=e.message;}
      finally{if(mine===epoch){busy=false;send.disabled=false;if(pendingSend){pendingSend=false;void chat('send');}}}
    }
    function resetRoom(){
      epoch++;busy=false;pendingSend=false;loaded=false;last='';send.disabled=false;
      log.replaceChildren();checks.replaceChildren();panel.hidden=true;
      message.value='';name.value='';status.textContent='';
    }
    function open(){
      if(!getToken())return;
      host.showModal();
      body.firstChild.textContent=allowed('staff')?'管理者専用チャットに戻る':'リンク一覧に戻る';
      if(!activeToken){status.textContent='GASの更新後に管理者画面に再ログインしてください。';return;}
      status.textContent='';void chat();
    }
    async function list(){
      const token=getToken();
      if(!token||document.hidden)return;
      try{
        const {people:rows,catalog:all}=await request({operation:'list'});
        if(token!==getToken())return;
        catalog=all;activeToken=token;
        const count=rows.filter(r=>r.unread).length;
        badge.textContent=count?'未読 '+count+'人':'';
        const options=[new Option(rows.length?'管理者を選ぶ':'登録済みの管理者はいません','')];
        for(const row of rows)options.push(new Option((row.unread?'● ':'')+(row.name||'名前未登録')+' ／ '+row.id.slice(0,10)+(row.custom?'':' ・ 初期設定'),row.id));
        people.replaceChildren(...options);people.value=selected;
      }catch(e){status.textContent=e.message;}
    }
    people.onchange=()=>{resetRoom();selected=people.value;void chat();};
    refresh.onclick=async()=>{await list();if(selected)void chat();};
    form.onsubmit=e=>{e.preventDefault();void chat('send');};
    message.onkeydown=e=>{
      if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();if(!send.disabled)form.requestSubmit();}
    };
    async function saveRights(features){
      if(saving||!loaded||!selected||!visible())return;
      const key=selected,mine=epoch;
      const label=people.selectedOptions[0].textContent;
      if(!confirm(label+' の追加権限を'+(features.length?features.length+'件に変更':'すべて解除')+'しますか？'))return;
      saving=true;save.disabled=reset.disabled=people.disabled=true;
      try{
        const data=await request({operation:'save',id:key,features,revision});
        if(mine!==epoch||key!==selected||!getToken())return;
        renderChecks(data);status.textContent='権限を保存しました。';await list();void chat();
      }catch(e){status.textContent=e.message;}
      finally{saving=false;save.disabled=reset.disabled=people.disabled=false;}
    }
    save.onclick=()=>void saveRights([...checks.querySelectorAll(':checked')].map(n=>n.value));
    reset.onclick=()=>void saveRights([]);
    let checking=false,accessRevision=0;
    async function poll(){
      if(document.hidden||!getToken()||checking)return;
      if(owner){if(host.open)void chat();return;}
      if(!activeToken||getToken()!==activeToken)return;
      if(visible()){void chat();return;}
      checking=true;
      const token=activeToken,currentRevision=accessRevision;
      try{
        const state=await request({operation:'status'});
        if(currentRevision===accessRevision&&token===getToken()&&!visible())paint(state);
      }catch(e){if(token===getToken()&&e.message.includes('ログイン'))location.reload();}
      finally{checking=false;}
    }
    if(owner){host.ontoggle=()=>{if(host.open){void list();void chat();}};void list();}
    else paint({features:[],needsLogin:true});
    const fast=setInterval(()=>{if(visible())void poll();},6500);
    const slow=setInterval(()=>{if(owner)void list();else if(!visible())void poll();},30000);
    document.addEventListener('visibilitychange',poll);
    return {allowed,open,request,init(state){
      accessRevision++;
      if(!state||activeToken!==getToken())resetRoom();
      activeToken=state?.version===1&&!state.needsLogin?getToken():'';
      paint(state);
    },stop(){
      clearInterval(fast);clearInterval(slow);document.removeEventListener('visibilitychange',poll);
      resetRoom();host.remove();
    }};
  }
  window.LinkBaseStaffDesk={device,setup};
})();

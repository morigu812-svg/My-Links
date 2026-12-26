/* Announcements and surveys share the existing short-lived, server-issued login. */
window.setupLinkBaseBroadcasts = function ({admin=false,reviewer=false,mountPanel,getToken,issueSession,staffRequest}) {
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const button=(text,fn)=>{const b=el('button',text,'btn');b.type='button';b.onclick=fn;return b;};
 let session,sessionToken='',pending=getToken(),busy=false,items=[],last='',generation=0,dialogRevision=0,announcementRevision=0;
 let issuing=null;
 async function rpc(operation,payload={},endpoint='link_base_broadcast_api') {
  const token=getToken();if(!token)throw Error('ログインしてください。');
  const current=generation,valid=()=>token===getToken()&&current===generation;
  if(staffRequest){
    const data=await staffRequest({operation:'broadcast',action:operation,payload,endpoint});
    if(!valid())throw Error('ログインが変更されました。');
    return data;
  }
  let credentials=sessionToken===token?session:null;
  if(!credentials||credentials.expiresAt<Date.now()+15000){
   if(!issuing || issuing.token!==token || issuing.generation!==current){
    const request={token,generation:current,promise:issueSession()};
    issuing=request;
   }
   const request=issuing;
   try{credentials=await request.promise;}
   finally{if(issuing===request)issuing=null;}
   if(!valid())throw Error('ログインが変更されました。');session=credentials;sessionToken=token;}
  if(!valid())throw Error('ログインが変更されました。');
  if(!credentials?.enabled)throw Error('配信サービスに接続できません。');
  const paths=[(location.hostname.endsWith('github.io')?credentials.url:'/chat-api')+'/rest/v1/rpc/'+endpoint];
  let error;
  for(const path of paths){
   try{const response=await fetch(path,{method:'POST',headers:{apikey:credentials.key,Authorization:'Bearer '+credentials.token,'Content-Type':'application/json'},body:JSON.stringify({operation,payload}),signal:AbortSignal.timeout(15000)});if(response.status===401&&session===credentials)session=null;const data=await response.json();if(!response.ok){const e=Error(data.message||'通信に失敗しました');e.server=true;e.code=data.code;throw e;}if(!valid())throw Error('ログインが変更されました。');return data;}
   catch(e){error=e;if(e.server)break;/* Relay missing on GitHub Pages: try direct. */}
  }throw error;
 }
 const dialog=el(admin?'section':'dialog',undefined,'lb-broadcast-dialog');if(admin){dialog.id='broadcastManagementPanel';if(mountPanel)mountPanel(dialog,'お知らせ・アンケート','broadcastManagementTab');else{dialog.hidden=true;document.querySelector('.finder-content').append(dialog);Object.defineProperty(dialog,'open',{get:()=>!dialog.hidden});dialog.showModal=()=>{document.querySelector('.workspace').hidden=true;dialog.hidden=false;};dialog.close=()=>{dialog.hidden=true;document.querySelector('.workspace').hidden=false;};document.querySelectorAll('.sidebar [data-type]').forEach(b=>b.addEventListener('click',()=>dialog.close()));}}else document.body.append(dialog);
 const status=el('p','','lb-broadcast-status');status.setAttribute('role','status');
 const close=()=>{dialogRevision++;dialog.close();};
 function open(title){const revision=++dialogRevision;dialog.replaceChildren(button('閉じる',close),el('h2',title),status);status.textContent='';if(!dialog.open)dialog.showModal();return revision;}
 const currentDialog=revision=>dialog.open&&revision===dialogRevision;
 function fail(e){status.textContent=e.message||String(e);}
 const announcementPanel=!admin?el('section'):null;
 const announcementStatus=!admin?el('p','','lb-broadcast-status'):null;
 if(announcementPanel){announcementPanel.id='visitorAnnouncementsPanel';window.mountLinkBaseVisitorPanel(announcementPanel,'お知らせ一覧','visitorAnnouncementsTab');}
 const notices=el('div',undefined,'lb-survey-notifications');notices.setAttribute('aria-label','お知らせ・アンケート通知');notices.setAttribute('aria-live','polite');document.body.append(notices);
 // The stack starts immediately below the search field and ends at the viewport's right safe edge.
 const searchBox=!admin?document.querySelector('#linksPanel .toolbar-search'):null;
 function alignSurveyNotices(){
  if(!searchBox||typeof searchBox.getBoundingClientRect!=='function')return;
  const r=searchBox.getBoundingClientRect();if(r.width<=0||r.height<=0)return;
  notices.style.top=Math.round(r.bottom+6)+'px';
  // The right inset is controlled by CSS so the reload button never shifts the stack left.
 }
 if(searchBox&&typeof window.addEventListener==='function'){
  window.addEventListener('resize',alignSurveyNotices,{passive:true});
  window.visualViewport?.addEventListener('resize',alignSurveyNotices,{passive:true});
  if(typeof ResizeObserver==='function')new ResizeObserver(alignSurveyNotices).observe(searchBox);
 }
 function render(){
  notices.replaceChildren();
  if(!getToken())return;
  let latestNoticeShown=false;
  for(const item of items.filter(i=>i.active)){
   if(item.kind==='notice'){
    if(latestNoticeShown)continue;latestNoticeShown=true;
    const title=button(item.title,()=>showAnnouncements(item.id));title.classList.add('lb-notice-title-link');notices.append(title);
   }else if(!item.answered){notices.append(button('管理者からアンケートが届いています［'+item.title+'］',()=>answer(item)));}
  }
  alignSurveyNotices();
 }
 async function refresh(){
  if(busy)return;const token=getToken();if(!token){items=[];last='';session=null;render();if(dialog.open)dialog.close();if(announcementPanel?.open)announcementPanel.close();return;}
  const revision=generation;busy=true;lastCheck=Date.now();
  try{const data=await rpc('list');if(token!==getToken())return;const json=JSON.stringify(data);if(json!==last){items=data;last=json;if(!admin)render();}}
  catch(e){if(revision===generation&&admin&&dialog.open)fail(e);}
  finally{busy=false;if(revision!==generation&&getToken())void refresh();}
 }
 function answer(item){
  const revision=open(item.title);dialog.append(el('p',item.body));const form=el('form');
  item.questions.forEach((q,index)=>{const label=el('label',`${index+1}. ${q.title}`);let input;
   if(q.type==='choice'){input=el('select');const empty=el('option','選択してください');empty.value='';input.append(empty);q.options.forEach(o=>{const option=el('option',o);option.value=o;input.append(option);});}
   else{input=el('textarea');input.maxLength=2000;input.rows=3;}
   input.name='q'+index;input.required=true;label.append(input);form.append(label);
  });
  const send=el('button','回答を送信','btn primary');send.type='submit';form.append(send);dialog.append(form);
  form.onsubmit=async e=>{e.preventDefault();if(send.disabled)return;send.disabled=true;status.textContent='送信中…';try{await rpc('answer',{id:item.id,answers:item.questions.map((_,i)=>form.elements['q'+i].value.trim())});item.answered=true;render();if(currentDialog(revision)){open('回答ありがとうございました');dialog.append(el('p','回答を保存しました。'));}last='';void refresh();}catch(error){if(currentDialog(revision))fail(error);}finally{send.disabled=false;}};
 }
 async function showAnnouncements(focusId){
  if(!announcementPanel)return;
  const revision=++announcementRevision,current=()=>announcementPanel.open&&revision===announcementRevision;
  announcementPanel.replaceChildren();
  const heading=el('div',undefined,'lb-music-heading');heading.append(el('h2','お知らせ一覧'),button('リンク一覧に戻る',()=>announcementPanel.close()));
  announcementPanel.append(heading,announcementStatus);announcementStatus.textContent='読み込み中…';announcementPanel.showModal();
  try{const token=getToken(),data=await rpc('list');if(token!==getToken()||!current())return;items=data;last=JSON.stringify(data);render();announcementStatus.textContent='';
   const announcements=items.filter(i=>i.kind==='notice'&&i.active);let target;
   if(!announcements.length)announcementPanel.append(el('p','現在、お知らせはありません。'));
   for(const item of announcements){const card=el('article',undefined,'lb-broadcast-card lb-notice-list-card');card.tabIndex=-1;card.dataset.noticeId=item.id;card.append(el('h3',item.title),el('small',new Date(item.created_at).toLocaleString('ja-JP')),el('p',item.body));announcementPanel.append(card);if(item.id===focusId)target=card;}
   if(target)requestAnimationFrame(()=>{if(!current()||!target.isConnected)return;target.focus({preventScroll:true});target.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});});
  }catch(e){if(current())announcementStatus.textContent=e.message||'読み込めませんでした。';}
 }
 const noticePolicy=(operation,payload)=>rpc(operation,payload,'link_base_notice_publishing');

 async function composeNotice(){
  const revision=open('お知らせを作成');
  status.textContent='公開設定を確認中…';
  try{
   const policy=await noticePolicy('status');
   if(!currentDialog(revision))return;
   compose('notice',policy?.enabled===true);
   if(policy?.enabled!==true)status.textContent='現在、お知らせは承認制です。';
  }catch(error){
   if(!currentDialog(revision))return;
   if(error.code==='PGRST202'||error.code==='42883'){
    compose('notice');
    status.textContent='直接公開の初期設定が完了していません。今は承認の申請ができます。';
   }else fail(error);
  }
 }

 async function showNoticePolicy(){
  const revision=open('お知らせの公開設定');
  dialog.append(button('配信一覧に戻る',manage));
  status.textContent='読み込み中…';
  try{
   const [policy,history]=await Promise.all([noticePolicy('status'),noticePolicy('history')]);
   if(!currentDialog(revision))return;
   status.textContent=policy.enabled?'管理者全員がお知らせを直接公開できます。':'お知らせは承認制です。';
   const toggle=button(policy.enabled?'お知らせを承認制に戻す':'管理者全員にお知らせの直接公開を許可',async()=>{
    if(toggle.disabled)return;
    toggle.disabled=true;
    try{
     await noticePolicy(policy.enabled?'disable':'enable');
     if(currentDialog(revision))await showNoticePolicy();
    }catch(error){if(currentDialog(revision)){fail(error);toggle.disabled=false;}}
   });
   dialog.append(toggle,el('p','アンケートと申請済みのお知らせは個別に承認します。'),el('h3','公開・設定履歴（直近100件）'));
   if(!history.length)dialog.append(el('p','履歴はまだありません。'));
   for(const row of history){
    const description=row.action==='publish'?'お知らせを公開「'+row.title+'」':row.action==='enable'?'直接公開を許可':'承認制に変更';
    const entry=el('article',undefined,'lb-broadcast-card');
    entry.append(el('strong',description),el('p',row.actor+' · '+new Date(row.occurred_at).toLocaleString('ja-JP')),el('small','記録ID '+row.event_id+' · 操作者ID '+row.actor_id));
    dialog.append(entry);
   }
  }catch(error){
   if(!currentDialog(revision))return;
   if(error.code==='PGRST202'||error.code==='42883')status.textContent='直接公開の設定はまだ利用できません。現在は承認制です。';
   else fail(error);
  }
 }
 async function manage(){const revision=open(reviewer?'お知らせ・アンケートの承認':'お知らせ・アンケートの配信');status.textContent='読み込み中…';try{const data=await rpc('list');if(!currentDialog(revision))return;items=data;status.textContent='';}catch(e){if(currentDialog(revision))fail(e);return;}
  dialog.append(el('p','アンケートは承認後に配信されます。'));const tabs=el('div',undefined,'lb-broadcast-actions');tabs.append(button('お知らせを作成',composeNotice),button('アンケートを作成',()=>compose('survey')),button('更新',manage));if(reviewer)tabs.append(button('お知らせの公開設定・履歴',showNoticePolicy));dialog.append(tabs);
  for(const item of items){const card=el('article',undefined,'lb-broadcast-card');card.append(el('h3',item.title),el('small',(item.kind==='survey'?'アンケート':'お知らせ')+' · '+(item.approval_status==='pending'?'承認待ち':item.approval_status==='rejected'?'却下':item.active?'配信中':'終了')+' · '+new Date(item.created_at).toLocaleString('ja-JP')),el('p',item.body));
   if(item.kind==='survey'){item.questions.forEach((q,i)=>card.append(el('p',(i+1)+'. '+q.title+(q.type==='choice'?'（'+q.options.join(' / ')+'）':''))));} 
   if(item.kind==='survey')card.append(button('回答を見る（'+item.response_count+'件）',()=>results(item)));
   if(reviewer&&item.approval_status==='pending'){for(const [op,label] of [['approve','承認して配信'],['reject','却下']])card.append(button(label,async event=>{const b=event.currentTarget;if(b.disabled)return;b.disabled=true;try{await rpc(op,{id:item.id});last='';if(currentDialog(revision))await manage();}catch(e){if(currentDialog(revision))fail(e);}finally{b.disabled=false;}}));}
   if(reviewer&&item.active)card.append(button('配信を終了',async event=>{const b=event.currentTarget;if(b.disabled)return;b.disabled=true;try{await rpc('close',{id:item.id});last='';if(currentDialog(revision))await manage();}catch(e){if(currentDialog(revision))fail(e);}finally{b.disabled=false;}}));dialog.append(card);
  }
 }
 function compose(kind,directNotice=false){
  const revision=open(kind==='notice'?'お知らせを作成':'アンケートを作成');const form=el('form');
  const field=(caption,max,area=false)=>{const label=el('label',caption),input=el(area?'textarea':'input');input.maxLength=max;input.required=true;label.append(input);form.append(label);return input;};
  const title=field('題名',120),body=field(kind==='survey'?'説明':'お知らせ内容',10000,true);if(kind==='survey')body.required=false;
  const questions=[];const holder=el('div');form.append(holder);
  function add(){if(questions.length>=20)return;const row=el('fieldset');const legend=el('legend','質問 '+(questions.length+1));const question=el('input');question.placeholder='質問文';question.required=true;question.maxLength=300;
   const type=el('select');[['text','自由記述'],['choice','単一選択']].forEach(([v,t])=>{const o=el('option',t);o.value=v;type.append(o);});
   const options=el('textarea');options.placeholder='選択肢を1行に1つ入力（2〜10個）';options.hidden=true;type.onchange=()=>{options.hidden=type.value!=='choice';options.required=!options.hidden;};
   row.append(legend,question,type,options,button('この質問を削除',()=>{questions.splice(questions.indexOf(q),1);row.remove();}));const q={question,type,options};questions.push(q);holder.append(row);
  }
  if(kind==='survey'){add();form.append(button('質問を追加',add));}
  const requestId=directNotice?crypto.randomUUID():null;
  const send=el('button',directNotice?'お知らせを公開':'最高管理者に配信を申請','btn primary');send.type='submit';form.append(send);dialog.append(form);
  form.onsubmit=async e=>{e.preventDefault();if(send.disabled)return;try{const qs=questions.map(q=>({title:q.question.value.trim(),type:q.type.value,options:[...new Set(q.options.value.split('\n').map(s=>s.trim()).filter(Boolean))]}));if(kind==='survey'&&(!qs.length||qs.some(q=>q.type==='choice'&&(q.options.length<2||q.options.length>10))))throw Error('質問と選択肢を確認してください。');send.disabled=true;
   if(directNotice){
    status.textContent='公開中…';
    const result=await noticePolicy('publish',{id:requestId,title:title.value.trim(),body:body.value.trim()});
    if(result?.published!==true||result.id!==requestId)throw Error('公開結果を確認できませんでした。配信一覧を確認してください。');
   }else{
    status.textContent='申請中…';
    await rpc('publish',{kind,title:title.value.trim(),body:body.value.trim(),questions:qs});
   }
   last='';
   if(currentDialog(revision))await manage();
  }catch(e){if(currentDialog(revision))fail(e);}finally{send.disabled=false;}};
 }
 async function results(item){const revision=open(item.title+' · 回答');status.textContent='読み込み中…';try{const rows=await rpc('results',{id:item.id});if(!currentDialog(revision))return;status.textContent=rows.length+'件（最大2000件を表示）';
  item.questions.forEach((q,i)=>{if(q.type==='choice'){const box=el('article',undefined,'lb-broadcast-card');box.append(el('h3',q.title));q.options.forEach(o=>box.append(el('p',o+'：'+rows.filter(r=>r.answers[i]===o).length+'件')));dialog.append(box);}});
  rows.forEach(r=>{const card=el('article',undefined,'lb-broadcast-card');card.append(el('small',new Date(r.created_at).toLocaleString('ja-JP')));item.questions.forEach((q,i)=>card.append(el('h4',q.title),el('p',r.answers[i])));dialog.append(card);});
 }catch(e){if(currentDialog(revision))fail(e);}}
 if(!admin){const sidebar=document.querySelector('#linksPanel .sidebar');let b=document.getElementById('visitorAnnouncementsTab');if(b){b.onclick=()=>showAnnouncements();}else{b=button('お知らせ',()=>showAnnouncements());b.classList.add('side-item');b.id='visitorAnnouncementsTab';const anchor=sidebar?.querySelector('.sidebar-section');if(anchor)anchor.before(b);else sidebar?.append(b);}}
 if(admin){const sidebar=document.querySelector('#finderWindow .sidebar')||document.querySelector('.sidebar');const b=button('お知らせ・アンケート',manage);b.classList.add('side-item');b.id='broadcastManagementTab';b.setAttribute('data-lb-icon-tone','amber');b.setAttribute('aria-label','お知らせ・アンケート');b.innerHTML='<span class="lb-side-icon" aria-hidden="true"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="M3 9h4l12-5v16L7 15H3zM7 15l2 6h4l-2-5M22 9v6"/></svg></span><span class="lb-side-title">お知らせ・アンケート</span>';const management=document.querySelector('#sidebarOperationsFolder .sidebar-log-items');(management||sidebar)?.append(b);}
 const updateInterval=1800000;
 let lastCheck=0;
 // The timer starts at page load. Re-arm it after login so the first update is not skipped.
 let timer;
 function startTimer(){
  if(admin)return;
  if(timer!=null)clearInterval(timer);
  timer=setInterval(()=>{if(!document.hidden&&getToken())void refresh();},updateInterval);
 }
 startTimer();
 document.addEventListener('visibilitychange',()=>{if(!admin&&!document.hidden&&getToken()&&Date.now()-lastCheck>=updateInterval){startTimer();void refresh();}});
 // Login changes are observed without starting any unauthenticated network request.
 setInterval(()=>{const t=getToken();if(t!==pending){pending=t;generation++;dialogRevision++;announcementRevision++;items=[];last='';session=null;sessionToken='';render();if(dialog.open)dialog.close();if(announcementPanel?.open)announcementPanel.close();if(!admin){startTimer();void refresh();}}},1500);
 if(!admin)void refresh();
};



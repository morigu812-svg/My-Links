/* Announcements and surveys share the existing short-lived, server-issued login. */
window.setupLinkBaseBroadcasts = function ({admin=false,reviewer=false,mountPanel,getToken,getIdentity,issueSession}) {
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const button=(text,fn)=>{const b=el('button',text,'btn');b.type='button';b.onclick=fn;return b;};
 let session,sessionToken='',pending=getToken(),busy=false,items=[],last='',generation=0,dialogRevision=0,announcementRevision=0,formsEnabled=false,formsMissingUntil=0;
 async function rpc(operation,payload={},forms=false) {
  const token=getToken();if(!token)throw Error('ログインしてください。');
  const current=generation,valid=()=>token===getToken()&&current===generation;
  let credentials=sessionToken===token?session:null;
  if(!credentials||credentials.expiresAt<Date.now()+15000){credentials=await issueSession();if(!valid())throw Error('ログインが変更されました。');session=credentials;sessionToken=token;}
  if(!valid())throw Error('ログインが変更されました。');
  if(!credentials?.enabled)throw Error('配信サービスに接続できません。');
  const endpoint=forms==='noticePolicy'?'link_base_notice_publishing':forms===true?'link_base_forms_api':'link_base_broadcast_api';
  const paths=[(location.hostname.endsWith('github.io')?credentials.url:'/chat-api')+'/rest/v1/rpc/'+endpoint];
  let error;
  for(const path of paths){
   try{const response=await fetch(path,{method:'POST',headers:{apikey:credentials.key,Authorization:'Bearer '+credentials.token,'Content-Type':'application/json'},body:JSON.stringify({operation,payload}),signal:AbortSignal.timeout(15000)});const data=await response.json();if(!response.ok){const e=Error(data.message||'通信に失敗しました');e.server=true;e.code=data.code;e.http=response.status;throw e;}if(!valid())throw Error('ログインが変更されました。');return data;}
   catch(e){error=e;if(e.server)break;/* Relay missing on GitHub Pages: try direct. */}
  }throw error;
 }
 async function listAll(){
  // Older databases retain the original notice/survey behavior; only reads may fall back.
  if(window.LinkBaseSurveyForms&&Date.now()>=formsMissingUntil){
   try{const d=await rpc('list_all',{},true);if(d?.version===2&&Array.isArray(d.items)){formsEnabled=true;return d.items;}formsEnabled=false;}
   catch(e){formsEnabled=false;if(e.code==='PGRST202'||e.code==='42883'||e.http===404)formsMissingUntil=Date.now()+60000;}
  }
  return rpc('list');
 }
 const dialog=el(admin?'section':'dialog',undefined,'lb-broadcast-dialog');if(admin){dialog.id='broadcastManagementPanel';if(mountPanel)mountPanel(dialog,'お知らせ・アンケート','broadcastManagementTab');else{dialog.hidden=true;document.querySelector('.finder-content').append(dialog);Object.defineProperty(dialog,'open',{get:()=>!dialog.hidden});dialog.showModal=()=>{document.querySelector('.workspace').hidden=true;dialog.hidden=false;};dialog.close=()=>{dialog.hidden=true;document.querySelector('.workspace').hidden=false;};document.querySelectorAll('.sidebar [data-type]').forEach(b=>b.addEventListener('click',()=>dialog.close()));}}else document.body.append(dialog);
 const status=el('p','','lb-broadcast-status');status.setAttribute('role','status');
 const close=()=>{dialogRevision++;dialog.close();};
 function open(title){const revision=++dialogRevision;dialog.replaceChildren(button('閉じる',close),el('h2',title),status);status.textContent='';if(!dialog.open)dialog.showModal();return revision;}
 const currentDialog=revision=>dialog.open&&revision===dialogRevision;
 function fail(e){status.textContent=e.message||String(e);}
 function formContext(){return {root:dialog,open,isCurrent:currentDialog,status,rpc:(op,payload)=>rpc(op,payload,true),onChanged:async()=>{last='';await manage();},onBack:admin?manage:showSurveys,refresh:()=>{last='';void refresh();}};}
 const announcementPanel=!admin?el('section'):null;
 const announcementStatus=!admin?el('p','','lb-broadcast-status'):null;
 if(announcementPanel){announcementPanel.id='visitorAnnouncementsPanel';window.mountLinkBaseVisitorPanel(announcementPanel,'お知らせ一覧','visitorAnnouncementsTab');}
 const region=el('section',undefined,'lb-announcements');
 region.hidden=true;
 region.setAttribute('aria-label','新着の通知');
 region.setAttribute('aria-live','polite');
 function alertButton(kind,label,onClick){
  const action=button(undefined,onClick);
  action.className='lb-broadcast-alert lb-alert-'+kind;
  const count=el('strong','','lb-alert-count');
  action.append(el('span',label,'lb-alert-label'),count);
  action.hidden=true;
  region.append(action);
  return {action,count};
 }
 const pendingSurvey=item=>item.kind==='survey'&&item.active&&!item.answered&&(!item.form_v2||item.accepting);
 const surveyAlert=alertButton('survey','アンケート',()=>{
  const surveys=items.filter(pendingSurvey);
  if(surveys.length===1)answer(surveys[0]);
  else void showSurveys(true);
 });
 const noticeAlert=alertButton('notice','お知らせ',()=>showAnnouncements());
 const temporaryReads=new Set();
 const readPrefix=()=>'linkBaseNoticeReadV1:'+(getIdentity?.()||'')+':';
 function isNoticeRead(id){
  const key=readPrefix()+id;
  if(temporaryReads.has(key))return true;
  try{return !!getIdentity&&localStorage.getItem(key)==='1';}catch(_){return false;}
 }
 function rememberNotice(id){
  const key=readPrefix()+id;
  if(getIdentity){try{localStorage.setItem(key,'1');return;}catch(_){}}
  temporaryReads.add(key);
 }
 function updateAlert({action,count},number,label){
  action.hidden=number===0;
  const text=label+number+'件';
  if(count.textContent!==text)count.textContent=text;
 }
 function render(){
  if(admin)return;
  const active=getToken()?items:[];
  const surveys=active.filter(pendingSurvey).length;
  const unread=active.filter(i=>i.kind==='notice'&&i.active&&!isNoticeRead(i.id)).length;
  updateAlert(surveyAlert,surveys,'未回答');
  updateAlert(noticeAlert,unread,'未読');
  region.hidden=!surveys&&!unread;
 }
 if(!admin){
  document.getElementById('visitorFeedHeading')?.after(region);
  window.addEventListener?.('storage',event=>{
   if(getToken()&&getIdentity&&(!event.key||event.key.startsWith(readPrefix()))){
    render();
    for(const card of announcementPanel.querySelectorAll('details[data-notice-id]')){
     card.querySelector('.lb-notice-state').textContent=isNoticeRead(card.dataset.noticeId)?'既読':'未読';
    }
   }
  });
 }
 async function refresh(){
  if(busy)return;const token=getToken();if(!token){items=[];last='';session=null;render();if(dialog.open)dialog.close();if(announcementPanel?.open)announcementPanel.close();return;}
  busy=true;
  try{const data=await listAll();if(token!==getToken())return;const json=JSON.stringify(data);if(json!==last){items=data;last=json;if(!admin)render();}}
  catch(e){if(admin&&dialog.open)fail(e);}
  finally{busy=false;}
 }
 function answer(item){
  if(item.form_v2&&window.LinkBaseSurveyForms){void window.LinkBaseSurveyForms.answer(formContext(),item);return;}
  const revision=open(item.title);dialog.append(el('p',item.body));const form=el('form');
  item.questions.forEach((q,index)=>{const label=el('label',`${index+1}. ${q.title}`);let input;
   if(q.type==='choice'){input=el('select');const empty=el('option','選択してください');empty.value='';input.append(empty);q.options.forEach(o=>{const option=el('option',o);option.value=o;input.append(option);});}
   else{input=el('textarea');input.maxLength=2000;input.rows=3;}
   input.name='q'+index;input.required=true;label.append(input);form.append(label);
  });
  const send=el('button','回答を送信','btn primary');send.type='submit';form.append(send);dialog.append(form);
  form.onsubmit=async e=>{e.preventDefault();if(send.disabled)return;send.disabled=true;status.textContent='送信中…';try{await rpc('answer',{id:item.id,answers:item.questions.map((_,i)=>form.elements['q'+i].value.trim())});item.answered=true;render();if(currentDialog(revision)){open('回答ありがとうございました');dialog.append(el('p','回答を保存しました。'));}last='';void refresh();}catch(error){if(currentDialog(revision))fail(error);}finally{send.disabled=false;}};
 }
 async function showAnnouncements(){
  if(!announcementPanel)return;
  const revision=++announcementRevision,current=()=>announcementPanel.open&&revision===announcementRevision;
  announcementPanel.replaceChildren();
  const heading=el('div',undefined,'lb-music-heading');heading.append(el('h2','お知らせ一覧'),...(window.LinkBaseSurveyForms?[button('アンケート一覧',showSurveys)]:[]),button('リンク一覧に戻る',()=>announcementPanel.close()));
  announcementPanel.append(heading,announcementStatus);announcementStatus.textContent='読み込み中…';announcementPanel.showModal();
  try{const token=getToken(),data=await listAll();if(token!==getToken()||!current())return;items=data;last=JSON.stringify(data);render();announcementStatus.textContent='';
   const announcements=items.filter(i=>i.kind==='notice'&&i.active);
   if(!announcements.length)announcementPanel.append(el('p','現在、お知らせはありません。'));
   for(const item of announcements){
    const card=el('details',undefined,'lb-broadcast-card lb-notice-list-card');
    card.dataset.noticeId=item.id;
    const summary=el('summary');
    const state=el('small',isNoticeRead(item.id)?'既読':'未読','lb-notice-state');
    summary.append(el('strong',item.title),state);
    card.append(summary,el('small',new Date(item.created_at).toLocaleString('ja-JP')),el('p',item.body));
    card.ontoggle=()=>{
     if(!card.open||!current()||token!==getToken())return;
     rememberNotice(item.id);
     state.textContent='既読';
     render();
    };
    announcementPanel.append(card);
   }
  }catch(e){if(current())announcementStatus.textContent=e.message||'読み込めませんでした。';}
 }
 async function showSurveys(pendingOnly=false){
  const revision=open(pendingOnly===true?'未回答のアンケート':'アンケート一覧');status.textContent='読み込み中…';
  try{const data=await listAll();if(!currentDialog(revision))return;items=data;last=JSON.stringify(data);render();status.textContent='';
   const surveys=data.filter(pendingOnly===true?pendingSurvey:x=>x.kind==='survey');
   if(!surveys.length)dialog.append(el('p','現在、アンケートはありません。'));
   for(const item of surveys){
    const card=el('article',undefined,'lb-broadcast-card');card.append(el('h3',item.title),el('p',item.body||''),el('small',item.answered?'回答済み':'未回答'));
    if(item.form_v2||!item.answered)card.append(button(item.answered?'回答・採点結果を確認':item.accepting===false?'受付終了':'回答する',()=>answer(item)));
    dialog.append(card);
   }
  }catch(e){if(currentDialog(revision))fail(e);}
 }
 const noticePolicy=(operation,payload)=>rpc(operation,payload,'noticePolicy');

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
  if(!admin||!reviewer||!getToken())return;
  const revision=open('お知らせの公開設定');
  dialog.append(button('配信一覧に戻る',manage));
  status.textContent='読み込み中…';
  try{
   const [policy,history]=await Promise.all([noticePolicy('status'),noticePolicy('history')]);
   if(!currentDialog(revision))return;
   if(typeof policy?.enabled!=='boolean'||!Array.isArray(history))throw Error('公開設定の応答形式が不正です。');
   status.textContent=policy.enabled?'管理者全員がお知らせを直接公開できます。':'お知らせは承認制です。';
   const toggle=button(policy.enabled?'お知らせを承認制に戻す':'管理者全員にお知らせの直接公開を許可',async()=>{
    if(toggle.disabled||!admin||!reviewer||!currentDialog(revision))return;
    toggle.disabled=true;
    try{
     const result=await noticePolicy(policy.enabled?'disable':'enable');
    if(result?.enabled!==!policy.enabled)throw Error('設定の変更を確認できませんでした。');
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
 async function manage(){const revision=open(reviewer?'お知らせ・アンケートの承認':'お知らせ・アンケートの配信申請');status.textContent='読み込み中…';try{const data=await listAll();if(!currentDialog(revision))return;items=data;status.textContent='';}catch(e){if(currentDialog(revision))fail(e);return;}
  dialog.append(el('p',reviewer?'申請内容の承認とお知らせの公開設定を管理します。':'アンケートは最高管理者の承認後に配信されます。お知らせは現在の公開設定に従います。'));const tabs=el('div',undefined,'lb-broadcast-actions');tabs.append(button('お知らせを作成',composeNotice),button('アンケートを作成',()=>formsEnabled&&window.LinkBaseSurveyForms?window.LinkBaseSurveyForms.compose(formContext()):compose('survey')),button('更新',manage));if(window.LinkBaseSurveyForms&&!formsEnabled)tabs.append(el('small','フォーム拡張のSQLが未適用、または接続できないため従来形式を使用しています。'));if(reviewer)tabs.append(button('お知らせの公開設定・履歴',showNoticePolicy));dialog.append(tabs);
  for(const item of items){const card=el('article',undefined,'lb-broadcast-card');card.append(el('h3',item.title),el('small',(item.form_v2?'フォーム':item.kind==='survey'?'アンケート':'お知らせ')+' · '+(item.approval_status==='pending'?'承認待ち':item.approval_status==='rejected'?'却下':item.active?'配信中':'終了')+' · '+new Date(item.created_at).toLocaleString('ja-JP')),el('p',item.body));
   if(item.kind==='survey'&&!item.form_v2){item.questions.forEach((q,i)=>card.append(el('p',(i+1)+'. '+q.title+(q.type==='choice'?'（'+q.options.join(' / ')+'）':''))));} 
   if(item.form_v2&&window.LinkBaseSurveyForms)card.append(button('フォームの内容を確認',()=>window.LinkBaseSurveyForms.review(formContext(),item)));
   if(item.kind==='survey')card.append(button('回答を見る（'+item.response_count+'件）',()=>results(item)));
   if(reviewer&&item.approval_status==='pending'){for(const [op,label] of [['approve','承認して配信'],['reject','却下']])card.append(button(label,async event=>{const b=event.currentTarget;if(b.disabled)return;b.disabled=true;try{await rpc(op,{id:item.id},!!item.form_v2);last='';if(currentDialog(revision))await manage();}catch(e){if(currentDialog(revision))fail(e);}finally{b.disabled=false;}}));}
   if(reviewer&&item.form_v2&&!item.active&&item.approval_status==='approved')card.append(button('受付を再開',async event=>{const b=event.currentTarget;if(b.disabled)return;b.disabled=true;try{await rpc('reopen',{id:item.id},true);last='';if(currentDialog(revision))await manage();}catch(e){if(currentDialog(revision))fail(e);}finally{b.disabled=false;}}));
   if(reviewer&&item.active)card.append(button('配信を終了',async event=>{const b=event.currentTarget;if(b.disabled)return;b.disabled=true;try{await rpc('close',{id:item.id},!!item.form_v2);last='';if(currentDialog(revision))await manage();}catch(e){if(currentDialog(revision))fail(e);}finally{b.disabled=false;}}));dialog.append(card);
  }
 }
 function compose(kind,directNotice=false){
  directNotice=admin&&kind==='notice'&&directNotice===true;
  const owner=getToken();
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
  form.onsubmit=async e=>{e.preventDefault();if(send.disabled||!currentDialog(revision)||!owner||owner!==getToken())return;try{const qs=questions.map(q=>({title:q.question.value.trim(),type:q.type.value,options:[...new Set(q.options.value.split('\n').map(s=>s.trim()).filter(Boolean))]}));if(kind==='survey'&&(!qs.length||qs.some(q=>q.type==='choice'&&(q.options.length<2||q.options.length>10))))throw Error('質問と選択肢を確認してください。');send.disabled=true;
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
 async function results(item){if(item.form_v2&&window.LinkBaseSurveyForms){await window.LinkBaseSurveyForms.results(formContext(),item);return;}const revision=open(item.title+' · 回答');status.textContent='読み込み中…';try{const rows=await rpc('results',{id:item.id});if(!currentDialog(revision))return;status.textContent=rows.length+'件（最大2000件を表示）';
  item.questions.forEach((q,i)=>{if(q.type==='choice'){const box=el('article',undefined,'lb-broadcast-card');box.append(el('h3',q.title));q.options.forEach(o=>box.append(el('p',o+'：'+rows.filter(r=>r.answers[i]===o).length+'件')));dialog.append(box);}});
  rows.forEach(r=>{const card=el('article',undefined,'lb-broadcast-card');card.append(el('small',new Date(r.created_at).toLocaleString('ja-JP')));item.questions.forEach((q,i)=>card.append(el('h4',q.title),el('p',r.answers[i])));dialog.append(card);});
 }catch(e){if(currentDialog(revision))fail(e);}}
 if(!admin){const sidebar=document.querySelector('#linksPanel .sidebar');let b=document.getElementById('visitorAnnouncementsTab');if(b){b.onclick=()=>showAnnouncements();}else{b=button('お知らせ',()=>showAnnouncements());b.classList.add('side-item');b.id='visitorAnnouncementsTab';const anchor=sidebar?.querySelector('.sidebar-section');if(anchor)anchor.before(b);else sidebar?.append(b);}}
 if(admin){const sidebar=document.querySelector('#finderWindow .sidebar')||document.querySelector('.sidebar');const b=button('お知らせ・アンケート',manage);b.classList.add('side-item');b.id='broadcastManagementTab';const management=document.querySelector('#sidebarManagementFolder .sidebar-log-items');(management||sidebar)?.append(b);}
 setInterval(()=>{if(!document.hidden&&getToken())void refresh();},20000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh();});
 // Login changes are observed without starting any unauthenticated network request.
 setInterval(()=>{const t=getToken();if(t!==pending){pending=t;temporaryReads.clear();generation++;dialogRevision++;announcementRevision++;formsEnabled=false;formsMissingUntil=0;items=[];last='';session=null;sessionToken='';render();if(dialog.open)dialog.close();if(announcementPanel?.open)announcementPanel.close();void refresh();}},1500);
 void refresh();
};



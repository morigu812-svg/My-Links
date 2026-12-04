/* LINK BASE Forms v2. Rendering is DOM-only; the database independently validates every answer. */
(function(root){
'use strict';
const TYPES={short:'記述式（短文）',paragraph:'段落',choice:'ラジオボタン',checkbox:'チェックボックス',dropdown:'プルダウン',scale:'均等目盛',rating:'評価',grid:'選択式グリッド',checkboxgrid:'チェックボックスグリッド',date:'日付',time:'時刻',duration:'経過時間'};
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const copy=x=>JSON.parse(JSON.stringify(x));
const uid=()=>globalThis.crypto.randomUUID();
const lines=s=>[...new Set(String(s).split('\n').map(v=>v.trim()).filter(Boolean))];
const allQuestions=f=>f.sections.flatMap(s=>s.questions);
const empty=a=>a==null||a===''||Array.isArray(a)&&!a.length||typeof a==='object'&&!Array.isArray(a)&&!Object.keys(a).length;
const settings=()=>({multiple:false,edit:false,progress:true,shuffleQuestions:false,quiz:false,manualRelease:false,showScore:true,showCorrect:false,confirmation:'回答を保存しました。',theme:'#3478c6',startsAt:'',endsAt:''});
const newQuestion=()=>({id:uid(),title:'',description:'',type:'short',required:true,options:['選択肢 1','選択肢 2'],rows:['行 1','行 2'],columns:['列 1','列 2'],min:1,max:5,points:0,validation:{}});
const newSection=()=>({id:uid(),title:'',description:'',next:'next',questions:[newQuestion()]});
const newForm=()=>({title:'',body:'',settings:settings(),sections:[newSection()]});
const shuffled=a=>{const b=[...a];for(let i=b.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[b[i],b[j]]=[b[j],b[i]];}return b;};
function nextSection(form,index,answers){
 const s=form.sections[index];let dest=s.next||'next';
 for(const q of s.questions)if(q.branches&&typeof answers[q.id]==='string'&&own(q.branches,answers[q.id]))dest=q.branches[answers[q.id]];
 if(dest==='submit')return -1;
 if(dest==='next')return index+1<form.sections.length?index+1:-1;
 const target=form.sections.findIndex(x=>x.id===dest);
 if(target<=index)throw Error('分岐先を確認してください。');
 return target;
}
function answerValue(q,a){
 if(typeof a==='string')a=a.trim();
 if(empty(a)){if(q.required)throw Error(q.title+'：回答が必要です。');return null;}
 const fail=msg=>{throw Error(q.title+'：'+msg);};
 const r=q.validation||{},t=q.type;
 if(t==='checkbox'){
  if(!Array.isArray(a)||new Set(a).size!==a.length||a.some(v=>!q.options.includes(v)))fail('選択肢を確認してください。');
  if(a.length<(r.minSelect??0)||a.length>(r.maxSelect??30))fail('選択数を確認してください。');
  return [...a].sort();
 }
 if(t==='grid'||t==='checkboxgrid'){
  if(!a||typeof a!=='object'||Array.isArray(a)||Object.keys(a).some(k=>!q.rows.includes(k)))fail('行を確認してください。');
  const out=Object.create(null),used=new Set();
  for(const row of q.rows){
   const val=own(a,row)?a[row]:null;
   if(empty(val)){if(q.required)fail('各行に回答してください。');continue;}
   const list=t==='grid'?[val]:val;
   if(!Array.isArray(list)||new Set(list).size!==list.length||list.some(v=>!q.columns.includes(v)))fail('列を確認してください。');
   for(const v of list){if(q.uniqueColumns&&used.has(v))fail('各列は1回だけ選択できます。');used.add(v);}
   out[row]=t==='grid'?val:[...list].sort();
  }
  return out;
 }
 if(t==='scale'||t==='rating'){
  if(!Number.isInteger(a)||a<(q.min??1)||a>(q.max??5))fail('評価を確認してください。');return a;
 }
 if(typeof a!=='string'||a.length>(t==='paragraph'?5000:2000))fail('回答の形式・長さを確認してください。');
 if(['choice','dropdown'].includes(t)&&!q.options.includes(a))fail('選択肢を確認してください。');
 if(t==='short'&&/[\r\n]/.test(a))fail('1行で入力してください。');
 if(t==='date'){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(a))fail('日付を確認してください。');
  const d=new Date(a+'T00:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==a||a.startsWith('0000-'))fail('日付を確認してください。');
 }
 if(t==='time'&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(a))fail('時刻を確認してください。');
 if(t==='duration'&&!/^\d{1,3}:[0-5]\d:[0-5]\d$/.test(a))fail('時:分:秒で入力してください。');
 if(t==='short'||t==='paragraph'){
  if(a.length<(r.minLength??0)||a.length>(r.maxLength??5000))fail('文字数を確認してください。');
  if(r.contains&&!a.includes(r.contains))fail('指定された文字を含めてください。');
  if(r.format==='email'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a))fail('メールアドレスの形式を確認してください。');
  if(r.format==='url'&&!/^https?:\/\/\S+$/.test(a))fail('URL形式を確認してください。');
  if(r.format==='number'||r.minNumber!=null||r.maxNumber!=null){
   if(!/^[+-]?\d{1,20}(\.\d{1,12})?$/.test(a))fail('数値を入力してください。');
   if(r.minNumber!=null&&Number(a)<r.minNumber||r.maxNumber!=null&&Number(a)>r.maxNumber)fail('数値の範囲を確認してください。');
  }
 }
 return a;
}
function submission(f,answers){
 const out=Object.create(null);let i=0,visited=0;
 while(i>=0){if(++visited>f.sections.length)throw Error('分岐を確認してください。');
  for(const q of f.sections[i].questions)out[q.id]=answerValue(q,answers[q.id]);
  i=nextSection(f,i,out);
 }
 return out;
}
function validateDefinition(f){
 if(!f.title.trim()||f.title.length>120)throw Error('題名を確認してください。');
 if(f.sections.length<1||f.sections.length>20||allQuestions(f).length<1||allQuestions(f).length>100)throw Error('質問は1〜100問、セクションは1〜20個です。');
 if(f.settings.startsAt&&f.settings.endsAt&&Date.parse(f.settings.startsAt)>=Date.parse(f.settings.endsAt))throw Error('受付期間を確認してください。');
 const ids=new Set();
 f.sections.forEach((s,i)=>{
  const validDest=d=>!d||d==='next'||d==='submit'||f.sections.slice(i+1).some(x=>x.id===d);
  if(!validDest(s.next))throw Error('移動先を確認してください。');
  s.questions.forEach((q,j)=>{
   if(ids.has(q.id)||!q.title.trim()||q.title.length>300||!own(TYPES,q.type))throw Error('質問文を確認してください。');ids.add(q.id);
   const validList=(a,min,max)=>Array.isArray(a)&&a.length>=min&&a.length<=max&&new Set(a).size===a.length&&a.every(x=>x.trim()&&x.length<=200);
   if(['choice','checkbox','dropdown'].includes(q.type)&&!validList(q.options,2,30))throw Error(q.title+'：選択肢は2〜30個にしてください。');
   if(['grid','checkboxgrid'].includes(q.type)&&(!validList(q.rows,1,20)||!validList(q.columns,2,20)))throw Error(q.title+'：行と列を確認してください。');
   if(['scale','rating'].includes(q.type)&&(![0,1].includes(q.min)||!Number.isInteger(q.max)||q.max<2||q.max>10))throw Error(q.title+'：評価範囲を確認してください。');
   if(q.branches&&(!['choice','dropdown'].includes(q.type)||j!==s.questions.length-1||Object.entries(q.branches).some(([k,d])=>!q.options.includes(k)||!validDest(d))))throw Error(q.title+'：分岐はセクション最後の選択式質問に設定してください。');
   const r=q.validation||{};
   if((r.minLength??0)>(r.maxLength??5000)||(r.minSelect??0)>(r.maxSelect??30)||(r.minNumber??-Infinity)>(r.maxNumber??Infinity))throw Error(q.title+'：入力規則を確認してください。');
   if(q.correct!=null&&f.settings.quiz)answerValue({...q,required:true},q.correct);
  });
 });
 return true;
}
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=String(text);if(cls)n.className=cls;return n;};
const btn=(text,fn)=>{const b=node('button',text,'btn');b.type='button';b.onclick=fn;return b;};
const group=()=>node('div',null,'lb-form-actions');
function field(label,control){const wrap=node('label',null,'lb-form-field');wrap.append(node('span',label),control);return wrap;}
function input(value,on,type='text',max=300){const x=node('input');x.type=type;x.value=value??'';if(type==='text')x.maxLength=max;x.oninput=()=>on(x.value);return x;}
function area(value,on,max=2000){const x=node('textarea');x.value=value??'';x.maxLength=max;x.rows=3;x.oninput=()=>on(x.value);return x;}
function select(entries,value,on){const x=node('select');for(const [v,l] of entries){const o=node('option',l);o.value=v;x.append(o);}x.value=value??'';x.onchange=()=>on(x.value);return x;}
function toggle(label,checked,on){const x=node('input');x.type='checkbox';x.checked=!!checked;x.onchange=()=>on(x.checked);const l=node('label',null,'lb-form-toggle');l.append(x,node('span',label));return l;}
function number(label,val,on,min,max,step=1){const x=input(val,v=>on(v===''?undefined:Number(v)),'number');x.min=min;x.max=max;x.step=step;return field(label,x);}
function localDate(value){if(!value)return '';const d=new Date(value);if(!Number.isFinite(d.getTime()))return '';return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);}
function answerControl(q,value,on,opts={}){
 const wrap=node('div',null,'lb-form-answer-control'),t=q.type;
 if(t==='choice'||t==='checkbox'||t==='scale'||t==='rating'){
  const values=t==='scale'||t==='rating'?Array.from({length:q.max-q.min+1},(_,i)=>q.min+i):(opts.options||q.options);
  let current=copy(value??(t==='checkbox'?[]:null));const choices=[];
  for(const v of values){
   const x=node('input');x.type=t==='checkbox'?'checkbox':'radio';x.name=opts.name||q.id;x.value=String(v);x.checked=t==='checkbox'?current.includes(v):current===v;
   x.onchange=()=>{if(t==='checkbox'){current=choices.filter(c=>c.x.checked).map(c=>c.v);}else current=v;on(copy(current));};
   choices.push({x,v});const l=node('label',null,'lb-form-option');l.append(x,node('span',t==='rating'?'★ '+v:v));wrap.append(l);
  }
  if(!q.required&&t!=='checkbox')wrap.append(btn('選択を解除',()=>{choices.forEach(c=>c.x.checked=false);current=null;on(null);}));
 }else if(t==='dropdown')wrap.append(select([['','選択してください'],...(opts.options||q.options).map(o=>[o,o])],value||'',v=>on(v||null)));
 else if(t==='grid'||t==='checkboxgrid'){
  let current=Object.assign(Object.create(null),value||{});
  const table=node('table',null,'lb-form-grid'),head=node('tr');head.append(node('th',''));
  for(const c of q.columns){const h=node('th',c);h.scope='col';head.append(h);}const thead=node('thead');thead.append(head);table.append(thead);
  const tbody=node('tbody');for(const [i,r] of (opts.rows||q.rows).entries()){
   const tr=node('tr'),th=node('th',r);th.scope='row';tr.append(th);const checks=[];
   for(const c of q.columns){const td=node('td'),x=node('input');x.type=t==='grid'?'radio':'checkbox';x.name=(opts.name||q.id)+'-'+i;x.setAttribute('aria-label',r+'：'+c);x.checked=t==='grid'?current[r]===c:Array.isArray(current[r])&&current[r].includes(c);
    checks.push({x,c});x.onchange=()=>{current[r]=t==='grid'?c:checks.filter(c=>c.x.checked).map(c=>c.c);on(copy(current));};td.append(x);tr.append(td);}
   if(!q.required){const td=node('td');td.append(btn('解除',()=>{checks.forEach(c=>c.x.checked=false);delete current[r];on(copy(current));}));tr.append(td);}tbody.append(tr);
  }table.append(tbody);const sc=node('div',null,'lb-form-grid-scroll');sc.append(table);wrap.append(sc);
 }else{
  const x=t==='paragraph'?area(value||'',on,5000):input(value||'',on,t==='date'?'date':t==='time'?'time':'text',2000);
  if(t==='duration')x.placeholder='例：1:30:00';if(q.validation?.format==='email')x.inputMode='email';if(q.validation?.format==='number')x.inputMode='decimal';
  x.setAttribute('aria-label',q.title||'回答');wrap.append(x);
 }
 return wrap;
}
const move=(a,i,d)=>{const j=i+d;if(j<0||j>=a.length)return;[a[i],a[j]]=[a[j],a[i]];};
function compose(ctx,initial){
 let f=initial?copy(initial):newForm(),revision;
 const redraw=()=>{
  revision=ctx.open('フォームを作成');const box=node('div',null,'lb-form-editor');box.style.setProperty('--lb-form-accent',f.settings.theme);
  box.append(field('題名',input(f.title,v=>f.title=v,'text',120)),field('フォームの説明',area(f.body,v=>f.body=v,10000)));
  const config=node('details',null,'lb-form-settings');config.append(node('summary','フォームの設定'));
  const s=f.settings;
  for(const [k,l] of [['multiple','複数回の回答を許可'],['edit','送信済みの回答を編集可能にする'],['progress','進行状況バーを表示'],['shuffleQuestions','セクション内の質問をシャッフル'],['quiz','クイズにする'],['manualRelease','採点結果を手動で公開'],['showScore','点数を回答者に表示'],['showCorrect','正解とフィードバックを回答者に表示']])config.append(toggle(l,s[k],v=>{s[k]=v;if(k==='quiz')redraw();}));
  config.append(field('送信後のメッセージ',area(s.confirmation,v=>s.confirmation=v,1000)),field('テーマ色',input(s.theme,v=>{s.theme=v;box.style.setProperty('--lb-form-accent',v);},'color')),field('受付開始（空欄なら承認後すぐ）',input(localDate(s.startsAt),v=>s.startsAt=v?new Date(v).toISOString():'','datetime-local')),field('受付終了（任意）',input(localDate(s.endsAt),v=>s.endsAt=v?new Date(v).toISOString():'','datetime-local')));box.append(config);
  f.sections.forEach((section,i)=>{
   const card=node('section',null,'lb-form-section');const head=group();head.append(node('h3','セクション '+(i+1)),btn('↑',()=>{move(f.sections,i,-1);redraw();}),btn('↓',()=>{move(f.sections,i,1);redraw();}),btn('削除',()=>{if(f.sections.length>1){f.sections.splice(i,1);redraw();}}));card.append(head,field('セクション名',input(section.title,v=>section.title=v)),field('説明（任意）',area(section.description,v=>section.description=v)));
   const dests=[['next','次のセクション'],['submit','フォームを送信'],...f.sections.slice(i+1).map((v,j)=>[v.id,(i+j+2)+'. '+(v.title||'セクション')])];
   section.questions.forEach((q,j)=>{
    const row=node('fieldset',null,'lb-form-question');row.append(node('legend','質問 '+(j+1)));
    const actions=group();actions.append(btn('↑',()=>{move(section.questions,j,-1);redraw();}),btn('↓',()=>{move(section.questions,j,1);redraw();}),btn('複製',()=>{if(allQuestions(f).length<100){section.questions.splice(j+1,0,{...copy(q),id:uid(),branches:undefined});redraw();}}),btn('削除',()=>{section.questions.splice(j,1);redraw();}));
    row.append(actions,field('質問文',input(q.title,v=>q.title=v)),field('説明（任意）',area(q.description,v=>q.description=v)),field('質問形式',select(Object.entries(TYPES),q.type,v=>{q.type=v;delete q.correct;delete q.branches;q.validation={};redraw();})),toggle('必須',q.required,v=>q.required=v));
    if(['choice','checkbox','dropdown'].includes(q.type)){
     const opts=area(q.options.join('\n'),v=>q.options=lines(v),6500);
     opts.onchange=()=>{if(q.branches)for(const k of Object.keys(q.branches))if(!q.options.includes(k))delete q.branches[k];};
     row.append(field('選択肢（1行に1つ）',opts),toggle('選択肢の順序をシャッフル',q.shuffle,v=>q.shuffle=v),btn('選択肢を分岐・正解設定に反映',redraw));
     if(['choice','dropdown'].includes(q.type)&&(j===section.questions.length-1||q.branches)){
      if(j!==section.questions.length-1)row.append(node('p','分岐する質問はセクションの最後に移動するか、分岐を解除してください。'));
      row.append(toggle('回答によって移動先を変更',!!q.branches,v=>{if(v)q.branches=Object.create(null);else delete q.branches;redraw();}));
      if(q.branches)for(const o of q.options)row.append(field(o+' の移動先',select([['','セクションの既定'],...dests],own(q.branches,o)?q.branches[o]:'',v=>{q.branches=Object.assign(Object.create(null),q.branches);if(v)q.branches[o]=v;else delete q.branches[o];})));
     }
    }
    if(['grid','checkboxgrid'].includes(q.type)){
     for(const [key,label] of [['rows','行'],['columns','列']]){const a=area(q[key].join('\n'),v=>q[key]=lines(v),4200);row.append(field(label+'（1行に1つ）',a));}
     row.append(toggle('各列は1回だけ選択可能',q.uniqueColumns,v=>q.uniqueColumns=v),toggle('行順をシャッフル',q.shuffleRows,v=>q.shuffleRows=v),btn('行・列を正解設定に反映',redraw));
    }
    if(['scale','rating'].includes(q.type))row.append(field('最小値',select([['0','0'],['1','1']],String(q.min),v=>{q.min=Number(v);redraw();})),field('最大値',select(Array.from({length:9},(_,i)=>[String(i+2),String(i+2)]),String(q.max),v=>{q.max=Number(v);redraw();})),field('左のラベル（任意）',input(q.minLabel,v=>q.minLabel=v)),field('右のラベル（任意）',input(q.maxLabel,v=>q.maxLabel=v)));
    const r=q.validation||=(Object.create(null));
    if(['short','paragraph','checkbox'].includes(q.type)){
     const validation=node('details');validation.append(node('summary','回答の入力規則'));
     const set=(k,v)=>{if(v===undefined||v==='')delete r[k];else r[k]=v;};
     if(q.type==='checkbox')validation.append(number('最小選択数',r.minSelect,v=>set('minSelect',v),0,30),number('最大選択数',r.maxSelect,v=>set('maxSelect',v),0,30));
     else validation.append(field('形式',select([['','指定なし'],['email','メールアドレス'],['url','URL'],['number','数値']],r.format||'',v=>set('format',v))),number('最小文字数',r.minLength,v=>set('minLength',v),0,5000),number('最大文字数',r.maxLength,v=>set('maxLength',v),0,5000),field('含める文字',input(r.contains,v=>set('contains',v),'text',200)),number('最小数値',r.minNumber,v=>set('minNumber',v),-1e20,1e20,'any'),number('最大数値',r.maxNumber,v=>set('maxNumber',v),-1e20,1e20,'any'));
     row.append(validation);
    }
    if(s.quiz){
     const key=node('details',null,'lb-form-key');key.append(node('summary','正解と配点'),number('配点',q.points,v=>q.points=v??0,0,100),node('p','正解を設定しない場合は手動採点になります。'));
     key.append(answerControl({...q,required:false},q.correct,v=>{q.correct=empty(v)?null:v;},{name:'key-'+q.id}),btn('正解を解除（手動採点）',()=>{delete q.correct;redraw();}),field('フィードバック',area(q.feedback,v=>q.feedback=v,1000)));row.append(key);
    }
    card.append(row);
   });
   card.append(btn('質問を追加',()=>{if(allQuestions(f).length<100){section.questions.push(newQuestion());redraw();}}),field('セクション終了時',select(dests,section.next||'next',v=>section.next=v)));box.append(card);
  });
  const bottom=group();bottom.append(btn('セクションを追加',()=>{if(f.sections.length<20){f.sections.push(newSection());redraw();}}),btn('プレビュー',()=>{try{validateDefinition(f);runRespondent(ctx,copy(f),{preview:true,back:redraw});}catch(e){ctx.status.textContent=e.message;}}));
  const publish=btn('最高管理者に配信を申請',async()=>{if(publish.disabled)return;try{validateDefinition(f);publish.disabled=true;ctx.status.textContent='申請中…';const payload=copy(f);if(!payload.settings.quiz)for(const q of allQuestions(payload)){delete q.correct;delete q.feedback;q.points=0;}await ctx.rpc('publish',payload);if(ctx.isCurrent(revision))await ctx.onChanged();}catch(e){if(ctx.isCurrent(revision))ctx.status.textContent=e.message;}finally{publish.disabled=false;}});
  publish.classList.add('primary');bottom.append(publish,btn('一覧に戻る',ctx.onBack));box.append(bottom);ctx.root.append(box);
 };
 redraw();
}
function gradeView(container,g){
 if(!g)return;
 const box=node('section',null,'lb-form-section');box.append(node('h3','採点結果'));
 if(g.score!=null)box.append(node('p',g.score+' / '+g.total+' 点'));
 if(g.pending)box.append(node('p','未採点：'+g.pending+'問'));
 for(const [key,d] of Object.entries(g.details||{})){const p=node('p',[(d.title||''),d.points==null?'':d.points+' / '+d.max+'点',d.correct==null?'':'正解：'+display(d.correct),d.feedback].filter(Boolean).join(' · '));box.append(p);}
 container.append(box);
}
function runRespondent(ctx,f,{preview=false,back=ctx.onBack,editing=false,seed={}}={}){
 let index=0,history=[],answers=Object.assign(Object.create(null),copy(seed)),revision=ctx.open(f.title),saving=false;
 const requestId=uid();
 const questionOrders=new Map(),optionOrders=new Map(),rowOrders=new Map();
 const pane=node('div',null,'lb-form-respondent');pane.style.setProperty('--lb-form-accent',f.settings.theme||'#3478c6');ctx.root.append(pane);
 function render(){
  pane.replaceChildren();const section=f.sections[index];
  if(preview)pane.append(node('p','プレビュー（回答は保存されません）'));
  if(f.body)pane.append(node('p',f.body,'lb-form-description'));
  if(f.settings.progress){const progress=node('progress');progress.max=f.sections.length;progress.value=index+1;progress.setAttribute('aria-label','進行状況');pane.append(progress,node('small','セクション '+(index+1)+' / '+f.sections.length));}
  if(section.title)pane.append(node('h3',section.title));if(section.description)pane.append(node('p',section.description,'lb-form-description'));
  if(!questionOrders.has(index)){const arr=[...section.questions];const branch=arr.at(-1)?.branches?arr.pop():null;questionOrders.set(index,(f.settings.shuffleQuestions?shuffled(arr):arr).concat(branch?[branch]:[]));}
  for(const q of questionOrders.get(index)){
   const card=node('fieldset',null,'lb-form-question');card.append(node('legend',q.title+(q.required?' *':'')));if(q.description)card.append(node('p',q.description,'lb-form-description'));
   if(q.minLabel||q.maxLabel)card.append(node('p',[q.minLabel,q.maxLabel].filter(Boolean).join(' — ')));
   if(q.options&&!optionOrders.has(q.id))optionOrders.set(q.id,q.shuffle?shuffled(q.options):q.options);
   if(q.rows&&!rowOrders.has(q.id))rowOrders.set(q.id,q.shuffleRows?shuffled(q.rows):q.rows);
   card.append(answerControl(q,answers[q.id],v=>answers[q.id]=v,{options:optionOrders.get(q.id),rows:rowOrders.get(q.id)}));pane.append(card);
  }
  const actions=group(),next=btn('次へ / 送信',async()=>{
   if(saving)return;
   try{
    ctx.status.textContent='';
    for(const q of section.questions)answers[q.id]=answerValue(q,answers[q.id]);
    const dest=nextSection(f,index,answers);
    if(dest>=0){history.push(index);index=dest;render();return;}
    const payload=submission(f,answers);
    if(preview){ctx.status.textContent='プレビュー：入力内容を確認できました。';return;}
    saving=true;next.disabled=true;ctx.status.textContent='送信中…';
    const result=await ctx.rpc('answer',{id:f.id,answers:payload,requestId,responseId:editing?f.responseId:null});
    if(!ctx.isCurrent(revision))return;
    ctx.status.textContent='';pane.replaceChildren(node('h3','回答ありがとうございました'),node('p',f.settings.confirmation||'回答を保存しました。'));gradeView(pane,result.grade);
    if(f.settings.quiz&&!result.grade)pane.append(node('p','採点結果が公開されるまでお待ちください。'));
    if(f.settings.multiple)pane.append(btn('別の回答を送信',()=>runRespondent(ctx,f,{back})));
    pane.append(btn('一覧に戻る',back));ctx.refresh();
   }catch(e){if(ctx.isCurrent(revision))ctx.status.textContent=e.message;}finally{saving=false;next.disabled=false;}
  });
  if(history.length)actions.append(btn('戻る',()=>{if(!saving){index=history.pop();ctx.status.textContent='';render();}}));
  actions.append(next,btn(preview?'編集に戻る':'閉じる',()=>{if(!saving)back();}));pane.append(actions);
 }
 render();
}
async function answer(ctx,item){
 const revision=ctx.open(item.title);ctx.status.textContent='読み込み中…';
 try{
  const f=await ctx.rpc('get',{id:item.id});if(!ctx.isCurrent(revision))return;ctx.status.textContent='';
  if(f.answered){const p=node('div',null,'lb-form-respondent');p.append(node('p','回答済みです。'));gradeView(p,f.grade);
   if(f.accepting&&f.settings.edit)p.append(btn('回答を編集',()=>runRespondent(ctx,f,{editing:true,seed:f.answers})));
   if(f.accepting&&f.settings.multiple)p.append(btn('新しい回答を送信',()=>runRespondent(ctx,f)));
   p.append(btn('一覧に戻る',ctx.onBack));ctx.root.append(p);
  }else runRespondent(ctx,f);
 }catch(e){if(ctx.isCurrent(revision))ctx.status.textContent=e.message;}
}
async function review(ctx,item){
 const revision=ctx.open(item.title+' · フォームの内容');ctx.status.textContent='読み込み中…';
 try{const f=await ctx.rpc('get',{id:item.id});if(!ctx.isCurrent(revision))return;ctx.status.textContent='';
  const wrap=node('div',null,'lb-form-results');const st=f.settings;wrap.append(node('p',f.body||''),node('p',[
   st.multiple?'複数回回答':'1ブラウザにつき1回',st.edit?'回答編集可':'回答編集不可',st.quiz?'クイズ':'アンケート',
   st.startsAt?'開始：'+new Date(st.startsAt).toLocaleString('ja-JP'):'承認後すぐ受付',st.endsAt?'終了：'+new Date(st.endsAt).toLocaleString('ja-JP'):'終了日時なし'].join(' · ')));
  const dest=id=>id==='submit'?'送信':id==='next'||!id?'次のセクション':(f.sections.findIndex(s=>s.id===id)+1)+'番目のセクション';
  for(const [i,s] of f.sections.entries()){
   const card=node('article',null,'lb-form-section');card.append(node('h3',(i+1)+'. '+(s.title||'セクション')),node('p',s.description||''));
   for(const q of s.questions){
    card.append(node('h4',q.title+(q.required?'（必須）':'')),node('small',TYPES[q.type]||q.type));if(q.description)card.append(node('p',q.description));
    if(['choice','checkbox','dropdown'].includes(q.type))card.append(node('p','選択肢：'+q.options.join(' / ')));
    if(['grid','checkboxgrid'].includes(q.type))card.append(node('p','行：'+q.rows.join(' / ')+'\n列：'+q.columns.join(' / ')));
    if(['scale','rating'].includes(q.type))card.append(node('p',q.min+'〜'+q.max));
    if(Object.keys(q.validation||{}).length)card.append(node('p','入力規則：'+display(q.validation)));
    if(q.branches)for(const [v,id] of Object.entries(q.branches))card.append(node('p',v+' → '+dest(id)));
    if(st.quiz)card.append(node('p','配点：'+q.points+' · '+(q.correct==null?'手動採点':'正解：'+display(q.correct))),node('p',q.feedback||''));
   }
   card.append(node('small','終了時：'+dest(s.next)));wrap.append(card);
  }
  const actions=group();actions.append(btn('回答画面をプレビュー',()=>runRespondent(ctx,f,{preview:true,back:()=>review(ctx,item)})),btn('複製して編集',()=>{const x=copy(f);x.title=(x.title+' のコピー').slice(0,120);compose(ctx,x);}),btn('一覧に戻る',ctx.onBack));wrap.append(actions);ctx.root.append(wrap);
 }catch(e){if(ctx.isCurrent(revision))ctx.status.textContent=e.message;}
}
function display(v){if(v==null)return '—';if(Array.isArray(v))return v.join('、');if(typeof v==='object')return Object.entries(v).map(([k,a])=>k+'：'+display(a)).join('\n');return String(v);}
function csvCell(v){let s=String(v??'');if(/^[\s]*[=+\-@]/.test(s)||/^[\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
function csv(f,rows){const qs=allQuestions(f),head=['回答ID','回答日時','更新日時',...qs.map(q=>q.title),'点数','満点'];return '\uFEFF'+[head,...rows.map(r=>[r.id,r.created_at,r.updated_at,...qs.map(q=>display(r.answers[q.id])),r.grade?.score??'',r.grade?.total??''])].map(r=>r.map(csvCell).join(',')).join('\r\n');}
function download(f,rows){const blob=new Blob([csv(f,rows)],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=node('a');a.href=url;a.download='survey-'+f.id+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function summarize(q,rows){
 const counts=new Map(),add=v=>counts.set(v,(counts.get(v)||0)+1);
 for(const row of rows){const a=row.answers[q.id];if(empty(a))continue;if(Array.isArray(a))a.forEach(v=>add(String(v)));else if(typeof a==='object')for(const [r,val] of Object.entries(a)){for(const c of Array.isArray(val)?val:[val])add(r+' / '+c);}else add(String(a));}
 return [...counts].sort((a,b)=>b[1]-a[1]);
}
async function results(ctx,item){
 const revision=ctx.open(item.title+' · 回答');ctx.status.textContent='読み込み中…';let f,rows=[],total=0,loading=false,mode='summary',selected=0;
 const holder=node('div',null,'lb-form-results');ctx.root.append(holder);
 const load=async()=>{const last=rows.at(-1),d=await ctx.rpc('results',{id:item.id,beforeAt:last?.created_at||'',beforeId:last?.id||''});rows.push(...d.rows);total=d.total;return d.rows.length;};
 function render(){
  if(!ctx.isCurrent(revision))return;
  holder.replaceChildren();const bar=group();bar.append(btn('概要',()=>{mode='summary';render();}),btn('個別回答',()=>{mode='individual';render();}),btn('CSV（取得済み）',()=>download(f,rows)),btn('フォームを複製',()=>{const x=copy(f);x.title=(x.title+' のコピー').slice(0,120);compose(ctx,x);}),btn('一覧に戻る',ctx.onBack));holder.append(bar,node('p',rows.length+' / '+total+' 件を取得済み'));
  const more=btn('次の回答を取得',async()=>{if(loading)return;loading=true;more.disabled=true;try{await load();render();}catch(e){ctx.status.textContent=e.message;}finally{loading=false;more.disabled=false;}});if(rows.length<total)holder.append(more);
  const exp=btn('全回答CSV（最大5000件）',async()=>{if(loading)return;loading=true;exp.disabled=true;try{if(total>5000)throw Error('5000件を超えるため、ページごとに取得してください。');while(rows.length<total&&rows.length<5000){if(!await load())break;if(!ctx.isCurrent(revision))return;}if(rows.length!==total)throw Error('回答件数が変化しました。再度読み込んでください。');download(f,rows);render();}catch(e){if(ctx.isCurrent(revision))ctx.status.textContent=e.message;}finally{loading=false;exp.disabled=false;}});holder.append(exp);
  if(mode==='summary'){
   for(const q of allQuestions(f)){
    const card=node('article',null,'lb-form-section');card.append(node('h3',q.title));const answered=rows.filter(r=>!empty(r.answers[q.id])).length;card.append(node('small',answered+'件の回答（取得済み）'));
    if(['short','paragraph','date','time','duration'].includes(q.type)){for(const r of rows.filter(r=>!empty(r.answers[q.id])).slice(0,30))card.append(node('p',display(r.answers[q.id]),'lb-form-description'));}
    else for(const [label,count] of summarize(q,rows)){const line=node('div',null,'lb-form-chart-row'),meter=node('progress');meter.max=Math.max(1,answered);meter.value=count;line.append(node('span',label),meter,node('small',count+'件'));card.append(line);}holder.append(card);
   }
  }else if(rows.length){
   selected=Math.max(0,Math.min(selected,rows.length-1));const r=rows[selected],nav=group();nav.append(btn('前へ',()=>{selected--;render();}),node('span',(selected+1)+' / '+rows.length),btn('次へ',()=>{selected++;render();}));holder.append(nav,node('small',new Date(r.created_at).toLocaleString('ja-JP')));
   const grades=Object.create(null);
   for(const q of allQuestions(f)){
    if(!own(r.answers,q.id))continue;
    const card=node('article',null,'lb-form-section');card.append(node('h3',q.title),node('p',display(r.answers[q.id]),'lb-form-description'));
    if(f.settings.quiz&&q.points>0){const d=r.grade?.details?.[q.id],g={points:d?.points??0,feedback:d?.feedback??''};grades[q.id]=g;
     card.append(number('採点（最大 '+q.points+' 点）',g.points,v=>g.points=v??0,0,q.points,'any'),field('フィードバック',area(g.feedback,v=>g.feedback=v,1000)));
    }holder.append(card);
   }
   if(f.settings.quiz){
    let busy=false;const actions=group();
    for(const [label,release] of [['採点を保存',false],['採点を保存して結果を公開',true]]){
     const b=btn(label,async()=>{if(busy)return;busy=true;b.disabled=true;try{const g=await ctx.rpc('grade',{id:f.id,responseId:r.id,grades,release});if(!ctx.isCurrent(revision))return;r.grade=g;r.released=release;render();}catch(e){if(ctx.isCurrent(revision))ctx.status.textContent=e.message;}finally{busy=false;b.disabled=false;}});actions.append(b);
    }holder.append(actions);
   }
  }else holder.append(node('p','回答はまだありません。'));
 }
 try{f=await ctx.rpc('get',{id:item.id});if(!ctx.isCurrent(revision))return;await load();if(!ctx.isCurrent(revision))return;ctx.status.textContent='';render();}catch(e){if(ctx.isCurrent(revision))ctx.status.textContent=e.message;}
}
const api={compose,answer,results,review,nextSection,answerValue,submission,validateDefinition,csv,summarize,newForm};
root.LinkBaseSurveyForms=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);

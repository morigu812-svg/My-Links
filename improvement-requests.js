
(() => {
  const statuses=['受付','確認中','対応予定','保留','見送り','完了'];
  const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
  const keyName='lb.improvement.receipts.v1';
  function getKeys(){try{return JSON.parse(localStorage.getItem(keyName)||'[]').filter(x=>typeof x==='string').slice(-300);}catch(_){return [];}}
  function storeKey(key){const keys=getKeys();if(!keys.includes(key))keys.push(key);localStorage.setItem(keyName,JSON.stringify(keys.slice(-300)));}
  function field(form,label,name,max,multi=false,value=''){const l=el('label',label),i=el(multi?'textarea':'input');i.name=name;i.maxLength=max;i.value=value;if(multi)i.rows=3;l.append(i);form.append(l);return i;}
  function btn(label,handler){const b=el('button',label);b.type='button';b.className='btn';b.onclick=handler;return b;}
  window.setupLinkBaseImprovementRequests=({panel,call,reviewer=false,getToken})=>{
    if(!panel||panel.dataset.ready)return;panel.dataset.ready='true';panel.classList.add('improvement-requests');
    panel.append(el('h2',reviewer?'改善リクエストの回答':'改善リクエスト'),el('p',reviewer?'採否・担当・実施時期・確認結果を記録します。':'改善案の提出と回答確認ができます。パスワードや秘密情報は入力しないでください。受付情報はこのブラウザに保存されます。'));
    const message=el('p');message.setAttribute('role','status');const list=el('div');let busy=false,serial=0;
    function report(s){message.textContent=s;}
    async function load(){
      const token=getToken();if(!token)return;const n=++serial;report('読み込み中…');
      try{const data=await (reviewer?call('getImprovementRequests'):call('getMyImprovementRequests',getKeys()));if(n!==serial||token!==getToken())return;list.replaceChildren();if(!Array.isArray(data))throw Error('取得結果を確認できません。');
        for(const row of data){const card=el('article');card.className='improvement-card';card.append(el('h3',row.request.title),el('p','受付番号：'+row.id+' ／ '+row.review.status),el('p','対象：'+row.request.target),el('p',row.request.body));if(row.request.steps)card.append(el('p','再現手順：'+row.request.steps));
          if(reviewer){const form=el('form');const label=el('label','対応状況'),select=el('select');select.name='status';for(const s of statuses){const o=el('option',s);o.value=s;select.append(o);}select.value=row.review.status;label.append(select);form.append(label);
            for(const [k,t,m] of [['assignee','担当',100],['plan','対応内容',4000],['due','予定時期',100],['reason','保留・見送り理由',2000],['alternative','代替案',2000],['verification','動作確認・未確認事項',2000]])field(form,t,k,m,m>100,row.review[k]||'');
            const save=el('button','回答を保存');save.type='submit';save.className='btn';form.append(save);form.onsubmit=async e=>{e.preventDefault();if(save.disabled||token!==getToken())return;save.disabled=true;try{const values=Object.fromEntries(new FormData(form));await call('reviewImprovementRequest',{...values,id:row.id,expectedUpdatedAt:row.updatedAt});await load();report('回答を保存しました。');}catch(err){report(String(err.message||err));}finally{save.disabled=false;}};card.append(form);
          }else for(const [k,t] of [['assignee','担当'],['plan','対応内容'],['due','予定時期'],['reason','理由'],['alternative','代替案'],['verification','確認結果']])if(row.review[k])card.append(el('p',t+'：'+row.review[k]));
          list.append(card);
        }report(data.length?data.length+'件':'リクエストはありません。');
      }catch(err){if(n===serial&&token===getToken())report('取得できません：'+String(err.message||err));}
    }
    if(!reviewer){const form=el('form');let pendingKey='';field(form,'件名','title',100).required=true;field(form,'対象の画面・機能','target',100).required=true;field(form,'改善内容','body',4000,true).required=true;field(form,'再現手順・補足','steps',2000,true);const submit=el('button','改善案を送信');submit.type='submit';submit.className='btn';form.append(submit);form.onsubmit=async e=>{e.preventDefault();if(busy||!getToken())return;const token=getToken();busy=true;submit.disabled=true;try{if(!pendingKey){pendingKey=crypto.randomUUID();storeKey(pendingKey);}const result=await call('submitImprovementRequest',{...Object.fromEntries(new FormData(form)),key:pendingKey});if(token!==getToken())return;if(!result?.id)throw Error('受付結果を確認できません。');pendingKey='';form.reset();await load();report('受け付けました：'+result.id);}catch(err){report('送信できません：'+String(err.message||err));}finally{busy=false;submit.disabled=false;}};panel.append(form);}
    panel.append(btn('再読み込み',load),message,list);return load;
  };
})();

/* Contextual toolbar search. No network access and no change to authorization or stored records. */
(function(){
 'use strict';
 const rules=[
  ['.visitor-dm-main[open]','[data-rooms] > button,[data-messages] > .visitor-dm-message'],
  ['#staffChatOverlay.open','#staffTalkList .staff-talk-row,#staffChatMessages .staff-message'],
  ['#chatOverlay.open','#chatMessages .staff-message,#chatMessages .chat-message'],
  ['#visitorMusicPanel:not([hidden]),#adminMusicPanel:not([hidden]),#adminListeningPanel:not([hidden])','[data-track],tbody > tr'],
  ['#visitorAnnouncementsPanel:not([hidden]),#broadcastManagementPanel:not([hidden])','.lb-broadcast-card'],
  ['#officialPanel.active','.official-card-wrap'],
  ['#clickLogPanel:not([hidden])','#clickLogRows > tr,#otherHistoryRows > tr,#otherHistoryRows [data-visitor-search],.log-dashboard-rank'],
  ['#trashPanel:not([hidden])','#trashRows > tr'],
  ['#diagnosisPanel:not([hidden])','#diagnosisRows > tr'],
  ['.filter-access-panel','.fa-detail-table tbody > tr,.fa-school-row,.fa-rank'],
  ['.admin-settings-page:not([hidden])','tbody > tr,.link-view-row,.page-group-total,#downtimePeopleRows > button,.lb-broadcast-card']
 ];
 const normalize=value=>String(value??'').normalize('NFKC').toLocaleLowerCase().trim();
 function matches(value,query){return normalize(query).split(/\s+/).every(word=>normalize(value).includes(word));}
 function searchText(row){return [row.textContent,row.dataset?.visitorSearch,...Array.from(row.querySelectorAll('a[href]'),a=>a.getAttribute('href')),...Array.from(row.querySelectorAll('input:not([type=password]):not([type=hidden]):not([type=file]):not([type=checkbox]):not([type=radio]),select'),n=>n.value)].join(' ');}
 if(typeof module!=='undefined'&&module.exports)module.exports={matches,searchText};
 if(typeof document==='undefined')return;
 const input=document.getElementById('search'),root=document.querySelector('#finderWindow .finder-content,#linksPanel .finder-content');
 if(!input||!root)return;
 let scope=null,scopeKey='',rule=null,local=null,localValue='',frame=0,filtered=new Set();
 const shown=node=>{if(!node||!node.isConnected)return false;for(let n=node;n&&n!==root.parentElement;n=n.parentElement){if(n.hidden||getComputedStyle(n).display==='none'||getComputedStyle(n).visibility==='hidden')return false;}return true;};
 const restore=()=>{for(const node of filtered)node.removeAttribute('data-lb-toolbar-filtered');filtered.clear();};
 function locate(){for(const [selector,rows] of rules){const node=Array.from(root.querySelectorAll(selector)).find(shown);if(node)return{node,rows,key:node.getAttribute('aria-label')||selector};}return{node:root.querySelector('.workspace'),rows:null,key:'workspace'};}
 function update(){
  const next=locate();
  const changed=next.node!==scope||next.key!==scopeKey;
  if(changed){const previous=scope;restore();if(local&&local.isConnected&&local.value===localValue&&local.value){local.value='';local.dispatchEvent(new Event('input',{bubbles:true}));}local=null;localValue='';if(previous){input.value='';const clear=document.querySelector('.lc-search-clear');if(clear)clear.hidden=true;}scope=next.node;scopeKey=next.key;rule=next.rows;if(previous&&!rule)input.dispatchEvent(new Event('input',{bubbles:true}));}
  rule=next.rows;
  if(input.disabled)input.disabled=false;
  const title=rule?(scope.getAttribute('aria-label')||scope.querySelector('h2')?.textContent||'この画面'):'リンク';
  const placeholder=title.slice(0,30)+'を検索';if(input.placeholder!==placeholder)input.placeholder=placeholder;
  if(input.getAttribute('aria-label')!==placeholder)input.setAttribute('aria-label',placeholder);
  if(!rule)return;
  const query=input.value.trim();
  const own=Array.from(scope.querySelectorAll('input[type=search]')).find(n=>n!==input&&!n.disabled&&shown(n));
  if(own){
   restore();if(query||local===own){if(own.value!==query){own.value=query;own.dispatchEvent(new Event('input',{bubbles:true}));}local=own;localValue=query;}return;
  }
  if(!query){restore();return;}
  const rows=Array.from(scope.querySelectorAll(rule)).filter(n=>!n.parentElement?.closest('[data-lb-toolbar-filtered]')||filtered.has(n));
  const nextFiltered=new Set();
  if(query)for(const row of rows){if(!matches(searchText(row),query)){nextFiltered.add(row);if(!row.hasAttribute('data-lb-toolbar-filtered'))row.setAttribute('data-lb-toolbar-filtered','');}}
  for(const row of filtered)if(!nextFiltered.has(row))row.removeAttribute('data-lb-toolbar-filtered');
  filtered=nextFiltered;
 }
 function schedule(){if(document.hidden)return;if(!frame)frame=requestAnimationFrame(()=>{frame=0;update();});}
 input.addEventListener('input',event=>{
  const current=locate();
  if(!current.rows){if(scope!==current.node||scopeKey!==current.key){restore();scope=current.node;scopeKey=current.key;rule=null;local=null;localValue='';}return;}
  event.stopImmediatePropagation();if(scope!==current.node||scopeKey!==current.key){restore();scope=current.node;scopeKey=current.key;local=null;localValue='';}
  const clear=document.querySelector('.lc-search-clear');if(clear)clear.hidden=!input.value;
  update();
 },true);
 root.addEventListener('input',event=>{const current=locate();const target=event.target;if(current.rows&&target.matches?.('input[type=search]')&&current.node.contains(target)&&shown(target)){input.value=target.value;local=target;localValue=target.value;const clear=document.querySelector('.lc-search-clear');if(clear)clear.hidden=!input.value;schedule();}});
 // Text-only counters and the music clock cannot change the active panel. With no
 // search, avoid walking panels/rows for each tick. Structural changes still do.
 new MutationObserver(records=>{
  const query=input.value.trim();
  if(records.some(record=>{
   if(record.type==='attributes')return record.oldValue!==record.target.getAttribute(record.attributeName);
   if(record.type==='childList'&&[...record.addedNodes,...record.removedNodes].some(node=>node.nodeType===1))return true;
   return (query&&scope?.contains(record.target))||record.target.closest?.('h2');
  }))schedule();
 }).observe(root,{subtree:true,childList:true,characterData:true,attributes:true,attributeOldValue:true,attributeFilter:['hidden','open','class','style','aria-label']});
 new MutationObserver(schedule).observe(input,{attributes:true,attributeFilter:['disabled','placeholder']});
 document.addEventListener('click',schedule,true);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule();});
 update();
})();

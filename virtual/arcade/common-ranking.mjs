import {divisions,endpoint,listScores,pendingRecords,submitScore} from './gas-ranking.mjs?v=3';

const $=id=>document.getElementById(id);
const params=new URLSearchParams(location.search);
if(params.get('back')==='admin')$('back').href='index.html?back=admin';
for(const d of divisions)$('division').add(new Option(d.name,d.key));
if(divisions.some(d=>d.key===params.get('board')))$('division').value=params.get('board');
try{$('name').value=localStorage.getItem('lb-gas-ranking-name')||'';}catch{}
let generation=0;
const sending=new Set();
function format(value,d){
 const n=value.toLocaleString('ja-JP');
 return d.unit==='Lv.'?'Lv. '+n:n+d.unit;
}
function showRecords(d){
 const container=$('records');container.replaceChildren();
 let records;
 try{records=pendingRecords(d.key);}catch{container.textContent='このブラウザでは記録を保存できません。';return;}
 if(!records.length){container.textContent='この部門の送信待ちの記録はありません。';return;}
 for(const record of records){
  const row=document.createElement('div'),value=document.createElement('strong'),button=document.createElement('button');
  value.textContent=format(record.score,d);
  button.textContent=record.name?record.name+' で再送':'この記録を登録';
  button.disabled=!endpoint||sending.has(record.id);
  button.onclick=async()=>{
   sending.add(record.id);button.disabled=true;
   const name=$('name').value.trim();
   try{
    await submitScore(record,name);
    try{localStorage.setItem('lb-gas-ranking-name',record.name||name);}catch{}
    if($('division').value===d.key){$('notice').textContent='共通ランキングに登録しました。';await refresh();}
   }catch(error){if($('division').value===d.key)$('notice').textContent=error.message;}
   finally{sending.delete(record.id);if($('division').value===d.key)showRecords(d);}
  };
  row.append(value,button);container.append(row);
 }
}
async function refresh(){
 const epoch=++generation,d=divisions.find(d=>d.key===$('division').value);
 const table=$('scores');table.hidden=true;table.tBodies[0].replaceChildren();
 showRecords(d);$('standing').textContent='順位を読み込み中…';
 try{
  const rows=await listScores(d.key);
  if(epoch!==generation)return;
  for(const entry of rows){
   if(!Number.isSafeInteger(entry.score)||entry.score<0)continue;
   const row=table.tBodies[0].insertRow();
   for(const text of [entry.rank,entry.name,format(entry.score,d)])row.insertCell().textContent=text;
  }
  table.hidden=!table.tBodies[0].rows.length;
  $('standing').textContent=table.hidden?'まだ記録がありません。':'上位'+table.tBodies[0].rows.length+'件';
 }catch(error){if(epoch===generation)$('standing').textContent=error.message;}
}
$('division').onchange=()=>{const url=new URL(location.href);url.searchParams.set('board',$('division').value);history.replaceState(null,'',url);$('notice').textContent='';void refresh();};
$('refresh').onclick=refresh;
window.addEventListener('storage',()=>showRecords(divisions.find(d=>d.key===$('division').value)));
void refresh();

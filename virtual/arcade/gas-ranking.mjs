// Shared Apps Script web app for the mini-game rankings.
export const endpoint = 'https://script.google.com/macros/s/AKfycbwx48ihbWb_Wbfs1buT1BDRO1imHFqQxrhr3qHbwK-VN8DnA3sHdz_HSWm0a54Mhgq79Q/exec';

import {games} from './catalog.mjs';
const boards = new Set(['shogi','othello','chess']);
const prefix='lb-gas-ranking-record.v1:';
export const divisions = games.flatMap(game=>{
 const modes=boards.has(game.id)?[{id:'normal',name:'倒したCPUレベル'}]:game.modes;
 return modes.map(mode=>({
  key:modes.length===1?game.id:game.id+':'+mode.id,
  name:modes.length===1?game.name:game.name+' · '+mode.name,
  game:game.id, mode:mode.id, unit:boards.has(game.id)?'Lv.':game.unit
 }));
});

export function divisionFor(game,mode){
 return divisions.find(d=>d.game===game&&(boards.has(game)||d.mode===mode));
}

export function captureScore(run,points){
 if(!Number.isSafeInteger(points)||points<0)return;
 const division=divisionFor(run.game,run.mode);
 if(!division)return;
 if(boards.has(run.game)){
  if(points!==1||!/^level-([1-9]|1[0-9]|20)$/.test(run.mode))return;
  points=Number(run.mode.slice(6));
 }
 // Keep this browser's best unsent result per division in addition to any
 // in-flight submissions. Each run has its own key across simultaneous tabs.
 const records=pendingRecords(division.key).filter(record=>!record.name);
 if(records.some(record=>record.score>=points))return;
 const id=run.token;
 localStorage.setItem(prefix+id,JSON.stringify({id,board:division.key,score:points,at:Date.now()}));
 for(const previous of records){
  // A different tab might already be submitting this result.
  if(!JSON.parse(localStorage.getItem(prefix+previous.id))?.name)localStorage.removeItem(prefix+previous.id);
 }
 return true;
}

export function pendingRecords(board){
 const result=[];
 for(let i=0;i<localStorage.length;i++){
  const key=localStorage.key(i);
  if(!key?.startsWith(prefix))continue;
  try{
   const record=JSON.parse(localStorage.getItem(key));
   if(record?.board===board&&key===prefix+record.id&&Number.isSafeInteger(record.score)&&record.score>=0)result.push(record);
  }catch{}
 }
 return result.sort((a,b)=>b.score-a.score||a.at-b.at);
}

const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function readGas(params){
 if(!endpoint)return Promise.reject(Error('共通ランキングは公開準備中です。手動プレイの記録はこの端末に保存できます。'));
 // Only the site-configured GAS deployment can supply a JSONP response.
 const url=new URL(endpoint),script=document.createElement('script');
 const callback='lbGas'+crypto.randomUUID().replaceAll('-','');
 for(const [key,value] of Object.entries({...params,callback}))url.searchParams.set(key,value);
 return new Promise((resolve,reject)=>{
  const finish=(error,data)=>{
   clearTimeout(timer);delete window[callback];script.remove();
   if(error)reject(error);else resolve(data);
  };
  const timer=setTimeout(()=>finish(Error('ランキングからの応答がありません。')),12000);
  window[callback]=data=>finish(data?.ok&&data.board===params.board?null:Error(data?.message||'ランキングの応答を確認できません。'),data);
  script.onerror=()=>finish(Error('ランキングを読み込めません。通信状態を確認してね。'));
  script.src=url.href;document.head.append(script);
 });
}

export async function listScores(board){
 const result=await readGas({action:'list',board});
 if(!Array.isArray(result.entries))throw Error('順位表を読み取れませんでした。');
 return result.entries;
}

export async function submitScore(record,nickname){
 if(!endpoint)throw Error('共通ランキングは公開準備中です。');
 const key=prefix+record.id;
 const current=JSON.parse(localStorage.getItem(key));
 if(!current)throw Error('送信待ちの記録を更新してね。');
 const name=current.name||nickname.trim();
 if(!name||Array.from(name).length>24||/[\x00-\x1f\x7f-\x9f\u2028\u2029]/.test(name)||name.normalize('NFKC').replace(/[\p{Cc}\p{Cf}]/gu,'').trim().toLowerCase()==='bot')throw Error('公開する名前を1〜24文字で入力してね。「bot」は予約名です。');
 const {id,board,score}=current;
 localStorage.setItem(key,JSON.stringify({...current,name}));
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 try{
  await fetch(endpoint,{method:'POST',mode:'no-cors',credentials:'omit',signal:controller.signal,
   headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({action:'submit',id,board,score,name})});
 }finally{clearTimeout(timer);}
 for(const ms of [0,700,1800]){
  if(ms)await delay(ms);
  const receipt=await readGas({action:'receipt',board,id});
  if(receipt.id===id&&receipt.found&&receipt.entry?.name===name&&receipt.entry.score===score){
   localStorage.removeItem(key);return;
  }
 }
 throw Error('登録を確認できませんでした。同じ記録を再送できます。');
}

// Mini-game rankings use the same Apps Script web app as LINK BASE.
export const endpoint = 'https://script.google.com/macros/s/AKfycbyAEr3eYV3r11aZnrnd9rr8xLJ3N5_JmmZ8hHtI2vt9dhlx2vC71ch8a0RwdZSYPr7YIQ/exec';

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
  const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2,"0")).join("");
  function jsonp(params, timeoutMs=30000) {
    return new Promise((resolve,reject) => {
      const token = randomId(), cb = "miniRank_" + token;
      const frame = document.createElement("iframe");
      frame.setAttribute("sandbox","allow-scripts");
      frame.referrerPolicy = "no-referrer";
      frame.hidden = true;
      frame.tabIndex = -1;
      frame.setAttribute("aria-hidden","true");
      const url = new URL(endpoint);
      url.search = new URLSearchParams({...params,callback:cb,_:token});
      let done = false;
      const timer = setTimeout(() => finish(false),timeoutMs);
      function finish(ok,value) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        window.removeEventListener("message",receive);
        frame.remove();
        if (ok) resolve(value); else reject(new Error(value?.message || "ランキングに接続できませんでした。"));
      }
      function receive(event) {
        if (event.source !== frame.contentWindow || event.origin !== "null" || event.data?.token !== token) return;
        const value = event.data.value;
        if (value?.ok !== true || value.board !== params.board) {
          finish(false,value); return;
        }
        finish(true,value);
      }
      const value = JSON.stringify(url.href).replace(/</g,"\\u003c");
      const tokenLiteral=JSON.stringify(token);
      const csp="default-src 'none'; script-src 'unsafe-inline' https://script.google.com https://script.googleusercontent.com; base-uri 'none'; form-action 'none'";
      frame.srcdoc = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><script>
        self[${JSON.stringify(cb)}]=value=>parent.postMessage({token:${tokenLiteral},value},"*");
        const script=document.createElement("script");
        script.referrerPolicy="no-referrer";
        script.src=${value};
        script.onerror=()=>parent.postMessage({token:${tokenLiteral},value:null},"*");
        document.head.append(script);
        <\/script>`;
      window.addEventListener("message",receive);
      document.body.append(frame);
    });
  }
function readGas(params){
 if(!endpoint)return Promise.reject(Error('共通ランキングは公開準備中です。手動プレイの記録はこの端末に保存できます。'));
 return jsonp({...params,mode:'miniRanking'});
}

export async function listStandings(board,playerId){
 const result=await readGas({action:'list',board,playerId});
 if(!Array.isArray(result.entries))throw Error('順位表を読み取れませんでした。');
 return {entries:result.entries,self:result.self||null,personalRanking:result.personalRanking===true};
}

export function captureAutomaticScore(run,points,playerId){
 if(!Number.isSafeInteger(points)||points<0)return null;
 const division=divisionFor(run.game,run.mode);
 if(!division)return null;
 if(boards.has(run.game)){
  const level=/^level-([1-9]|1[0-9]|20)$/.exec(run.mode);
  if(!level||![0,1].includes(points))return null;
  points=points===1?Number(level[1]):0;
 }
 const record={id:run.token,board:division.key,score:points,playerId,at:Date.now()};
 localStorage.setItem(prefix+record.id,JSON.stringify(record));
 return record;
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
 if(!current){
  const receipt=await readGas({action:'receipt',board:record.board,id:record.id});
  if(receipt.id===record.id&&receipt.found&&receipt.entry?.score===record.score)return;
  throw Error('送信待ちの記録を更新してね。');
 }
 const name=current.name||nickname.trim();
 if(!name||Array.from(name).length>24||/[\x00-\x1f\x7f-\x9f\u2028\u2029]/.test(name)||name.normalize('NFKC').replace(/[\p{Cc}\p{Cf}]/gu,'').trim().toLowerCase()==='bot')throw Error('公開する名前を1〜24文字で入力してね。「bot」は予約名です。');
 const {id,board,score,playerId}=current;
 localStorage.setItem(key,JSON.stringify({...current,name}));
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
 let sendError=null;
 try{
  await fetch(endpoint,{method:'POST',mode:'no-cors',credentials:'omit',keepalive:true,signal:controller.signal,
   headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({action:'submit',id,board,score,name,playerId})});
 }catch(error){sendError=error;}
 finally{clearTimeout(timer);}
 let confirmationError=null;
 for(const ms of [0,1200,3000]){
  if(ms)await delay(ms);
  try{
   const receipt=await readGas({action:'receipt',board,id});
   if(receipt.id===id&&receipt.found&&receipt.entry?.name===name&&receipt.entry.score===score){
    localStorage.removeItem(key);return;
   }
  }catch(error){confirmationError=error;}
 }
 throw Error(confirmationError?.message||sendError?.message||'登録を確認できませんでした。同じ記録を再送できます。');
}

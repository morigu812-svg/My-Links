import {games} from './catalog.mjs';
import {enterGameFullscreen,leaveGameFullscreen} from './fullscreen.mjs';
import {identityStore,saveIdentity} from './rankings.mjs';
import {divisionFor,captureAutomaticScore,pendingRecords,listStandings,submitScore} from './gas-ranking.mjs?v=2';

export function setupMiniGameRanking(score,initialGame){
 const admin=new URLSearchParams(location.search).get('back')==='admin';
 const host=document.createElement('aside');
 host.id='lb-original-host';
 const shadow=host.attachShadow({mode:'open'});
 shadow.innerHTML=`<style>
 :host{all:initial;position:fixed;right:max(8px,env(safe-area-inset-right));top:max(8px,env(safe-area-inset-top));z-index:2147483000;width:224px;font:13px/1.5 system-ui,-apple-system,sans-serif;color:#eaf0f7;color-scheme:dark}
 *{box-sizing:border-box} [hidden]{display:none!important}
 .panel{background:#142130f5;border:1px solid #71869b55;border-radius:14px;padding:12px;box-shadow:0 4px 20px #0003;max-height:calc(100dvh - 24px);overflow:auto;overscroll-behavior:contain}
 a,button,input{font:inherit}a,button{color:inherit;border:1px solid #8ca2b744;background:#25374b;border-radius:8px;min-height:40px;padding:8px;touch-action:manipulation;text-decoration:none;cursor:pointer}
 a{display:block;text-align:center;margin-bottom:12px;font-weight:650}
 h2{font-size:14px;margin:0 0 4px}p{font-size:11px;color:#afc0d0;margin:6px 0;overflow-wrap:anywhere}
 table{border-collapse:collapse;width:100%;table-layout:fixed;font-size:12px;margin:8px 0}
 th,td{text-align:left;border-bottom:1px solid #92a6ba33;padding:7px 3px;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
 th:first-child{width:34px}th:last-child{width:70px}td:last-child,th:last-child{text-align:right}
 tr.own{background:#4d84b72b}tr.own td{border-top:1px solid #84b5df55}
 .tools{display:flex;gap:6px;flex-wrap:wrap}.tools button{flex:1;font-size:12px}
 label{display:grid;font-size:12px;gap:5px;margin:12px 0 7px}
 input{width:100%;min-height:40px;border-radius:7px;padding:8px;color:inherit;background:#0d1825;border:1px solid #71869b}
 details{margin-top:10px}summary{cursor:pointer;min-height:32px}
 :focus-visible{outline:2px solid #a6c8e8;outline-offset:2px}
 @media(max-width:999px){:host{width:154px;font-size:11px}.panel{padding:8px}table{font-size:10px}th:first-child{width:25px}th:last-child{width:48px}a{font-size:11px;line-height:1.4}.tools button{font-size:10px;padding:5px}}
 </style><section class="panel" aria-label="ミニゲームの順位">
 <a id="back">ミニゲーム集一覧に戻る</a>
 <h2 id="title"></h2><p id="mode"></p>
 <table aria-label="トップ3と自分の順位"><thead><tr><th>順位</th><th>名前</th><th>記録</th></tr></thead><tbody id="rows"></tbody></table>
 <p id="rankStatus" role="status">順位を読み込み中…</p>
 <p id="saveStatus" role="status"></p>
 <div class="tools"><button id="refresh" type="button">順位更新</button><button id="retry" type="button" hidden>記録を再送</button></div>
 <details><summary>その他の操作</summary><div class="tools"><button id="fullscreen" type="button">全画面</button><a id="common">共通ランキング</a><a id="transfer">データ移行</a></div></details>
 <details><summary>名前の設定</summary><form id="nameForm"><label>公開する名前<input id="name" maxlength="24" required autocomplete="nickname"></label><button type="submit">保存</button><p id="nameStatus" role="status"></p></form></details>
 </section>`;
 document.body.append(host);
 // Reserve room on wide screens. Compact screens retain the game canvas size.
 const layout=document.createElement('style');
 layout.textContent='@media(min-width:600px){html{box-sizing:border-box;padding-right:178px}body{max-width:100%!important;box-sizing:border-box}}@media(min-width:1000px){html{padding-right:248px}}';
 document.head.append(layout);
 for(const type of ['keydown','keyup','keypress','pointerdown','pointerup','pointermove','click','dblclick','touchstart','touchmove','touchend','mousedown','mouseup','wheel']){
  shadow.addEventListener(type,event=>event.stopPropagation());
 }
 const $=id=>shadow.getElementById(id);
 const back=new URL('./index.html',import.meta.url);
 if(admin)back.searchParams.set('back','admin');
 $('back').href=back.href;
 $('transfer').href=new URL('./migration.html',import.meta.url).href;
 $('fullscreen').onclick=async()=>{
  const expanded=document.fullscreenElement||document.webkitFullscreenElement||document.body.classList.contains('game-expanded');
  if(expanded)await leaveGameFullscreen();else await enterGameFullscreen(document.documentElement);
  $('fullscreen').textContent=expanded?'全画面':'元に戻す';
 };
 let game=initialGame,mode=initialGame.defaultMode,active=null,identity=null,rankRevision=0,rankingRequest=null,sending=false,retryTimer=null,retryDelay=5000;
 const pending=new Map();
 function updateHeading(){
  $('title').textContent=game.name+' ランキング';
  const division=divisionFor(game.id,mode);
  const common=new URL('./common-ranking.html',import.meta.url);
  if(division)common.searchParams.set('board',division.key);
  if(admin)common.searchParams.set('back','admin');
  $('common').href=common.href;
  $('mode').textContent=division?.name||'';
 }
 function format(value){
  const division=divisionFor(game.id,mode);
  return division?.unit==='Lv.'?'Lv. '+value.toLocaleString('ja-JP'):value.toLocaleString('ja-JP')+(division?.unit||'');
 }
 function addRow(rank,name,points,own=false){
  const row=document.createElement('tr');
  if(own)row.className='own';
  for(const value of [rank,name,points]){
   const cell=document.createElement('td');cell.textContent=String(value);row.append(cell);
  }
  $('rows').append(row);
 }
 async function refresh(){
  const division=divisionFor(game.id,mode);
  if(!division)return;
  if(rankingRequest?.board===division.key){rankingRequest.repeat=true;return;}
  const request={board:division.key,repeat:false};
  rankingRequest=request;
  const revision=++rankRevision;
  $('rows').replaceChildren();
  $('rankStatus').textContent='順位を読み込み中…';
  try{
   const player=await ready;
   const result=await listStandings(division.key,player?.id||'');
   if(revision!==rankRevision)return;
   $('rows').replaceChildren();
   for(const row of result.entries.slice(0,3)){
    const own=!!result.self&&row.rank===result.self.rank;
    addRow(row.rank,(own?'自分 · ':'')+row.name,format(row.score),own);
   }
   if(!result.entries.length)addRow('—','まだ記録がありません','—');
   if(result.self){
    if(!result.entries.slice(0,3).some(row=>row.rank===result.self.rank))
     addRow(result.self.rank,'自分 · '+result.self.name,format(result.self.score),true);
   }else addRow('—','自分',result.personalRanking?'未記録':'取得できません',true);
   $('rankStatus').textContent=result.personalRanking?'':'自分の順位を取得できませんでした。';
  }catch(error){
   if(revision===rankRevision)$('rankStatus').textContent=error.message||'順位を取得できませんでした。';
  }finally{
   if(rankingRequest===request){
    rankingRequest=null;
    if(request.repeat)void refresh();
   }
  }
 }
 function syncRetry(){ $('retry').hidden=pending.size===0; }
 const ready=identityStore().then(player=>{
  identity=player;
  try{identity.nickname=localStorage.getItem('lb-gas-ranking-name')||player.nickname;}catch{}
  $('name').value=identity.nickname;
  for(const item of games){
   for(const itemMode of item.modes){
    const division=divisionFor(item.id,itemMode.id);
    for(const record of pendingRecords(division.key)){
     if(record.playerId===identity.id)pending.set(record.id,record);
    }
   }
  }
  syncRetry();
  return identity;
 }).catch(error=>{
  $('saveStatus').textContent='ランキング用の情報を保存できません。'+(error.message||'');
  return null;
 });
 async function flush(){
  if(sending)return;
  sending=true;
  if(retryTimer!==null){clearTimeout(retryTimer);retryTimer=null;}
  try{
   await ready;
   if(!identity)return;
   for(const record of pending.values()){
    try{
     $('saveStatus').textContent='記録を送信中…';
     await submitScore(record,identity.nickname);
     pending.delete(record.id);
     $('saveStatus').textContent='サーバーに記録しました。';
     void refresh();
    }catch(error){
     $('saveStatus').textContent='記録は送信待ちです。'+error.message;
    }
   }
  }finally{
   sending=false;syncRetry();
   if(pending.size&&identity){
    retryTimer=setTimeout(()=>{retryTimer=null;void flush();},retryDelay);
    retryDelay=Math.min(retryDelay*2,60000);
   }else retryDelay=5000;
  }
 }
 async function record(run,points){
  const player=await ready;
  if(!player)return;
  try{
   const entry=captureAutomaticScore(run,points,player.id);
   if(!entry)return;
   pending.set(entry.id,entry);
   syncRetry();
   void flush();
  }catch(error){$('saveStatus').textContent='記録を保存できません。'+error.message;}
 }
 score.connect(event=>{
  const next=games.find(item=>item.id===event.game);
  if(!next)return;
  if(event.type==='select'){
   game=next;mode=next.defaultMode;active=null;updateHeading();void refresh();return;
  }
  if(event.type==='start'){
   if(!next.modes.some(item=>item.id===event.mode))return;
   const changed=game.id!==next.id||mode!==event.mode;
   game=next;mode=event.mode;
   active={token:event.token,game:game.id,mode,invalid:false,ended:false};
   updateHeading();
   if(changed)void refresh();
   return;
  }
  if(event.type==='progress'&&game.id==='2048'){
   if(active&&!active.invalid&&!active.ended)void record({token:event.token,game:game.id,mode},event.points);
   return;
  }
  if(!active||active.token!==event.token||active.game!==event.game)return;
  if(event.type==='invalid'){active.invalid=true;return;}
  if(event.type==='finish'&&!active.invalid&&!active.ended){
   active.ended=true;void record({...active},event.points);
  }
 });
 $('refresh').onclick=()=>void refresh();
 $('retry').onclick=()=>void flush();
 $('nameForm').onsubmit=async event=>{
  event.preventDefault();
  await ready;
  if(!identity)return;
  const nickname=$('name').value.trim();
  if(!nickname||Array.from(nickname).length>24||/[\x00-\x1f\x7f-\x9f\u2028\u2029]/.test(nickname)||nickname.normalize('NFKC').toLowerCase()==='bot'){
   $('nameStatus').textContent='名前を1〜24文字で入力してください。「bot」は予約名です。';return;
  }
  try{
   const next={...identity,nickname};await saveIdentity(next);
   localStorage.setItem('lb-gas-ranking-name',nickname);identity=next;
   $('nameStatus').textContent='保存しました。次の送信から反映します。';
  }catch(error){$('nameStatus').textContent='名前を保存できませんでした。';}
 };
 window.addEventListener('online',()=>void flush());
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){void flush();void refresh();}});
 window.addEventListener('storage',()=>void refresh());
 updateHeading();
 void refresh();
 void ready.then(()=>flush());
}

/* Shared controls in a shadow tree, isolated from the original game styles. */
import {rankingGames as games,formatRankingScore} from './world-ranking.mjs?v=1';
import {request,identityStore,saveIdentity} from './rankings.mjs';
import {enterGameFullscreen,leaveGameFullscreen} from './fullscreen.mjs';
const score=globalThis.ArcadeScore;
let current=games.find(g=>g.id===score?.game);
if(current){
 const admin=new URLSearchParams(location.search).get('back')==='admin';
 const host=document.createElement('div');host.id='lb-original-host';
 const shadow=host.attachShadow({mode:'open'});
 shadow.innerHTML=`<style>
 :host{all:initial;position:fixed;z-index:2147483000;right:max(8px,env(safe-area-inset-right));bottom:max(8px,env(safe-area-inset-bottom));font:14px/1.5 system-ui,-apple-system,sans-serif;color:#eaf4fb;--panel:#142435;--border:#4d647b;--control:#20364a;--muted:#bacddd;color-scheme:dark}
 :host([data-glass]){--panel:#142e4a;--border:#759abd;--control:#254763}
 :host([data-corner="1"]),:host([data-corner="2"]){left:max(8px,env(safe-area-inset-left));right:auto}
 :host([data-corner="2"]),:host([data-corner="3"]){top:max(8px,env(safe-area-inset-top));bottom:auto}
 *{box-sizing:border-box}button,a,input,select{font:inherit;color:inherit}
 button,a.action{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:40px;background:var(--control);border:1px solid var(--border);border-radius:9px;padding:7px 12px;cursor:pointer;text-decoration:none;touch-action:manipulation}
 button:disabled{opacity:.5;cursor:default}button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid #bfe0ff;outline-offset:2px}
 #launch{min-width:46px;min-height:40px;border-radius:12px;background:var(--panel);font-size:12px;font-weight:700;box-shadow:0 2px 8px #0004}
 dialog{color:inherit;background:var(--panel);border:1px solid var(--border);border-radius:16px;padding:18px;width:min(440px,calc(100% - 24px));max-width:100%;max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px);overflow:auto;overscroll-behavior:contain;margin:auto;color-scheme:dark}
 dialog::backdrop{background:#0009}h2,h3,p{margin:0}h2{font-size:19px;line-height:1.35}h3{font-size:15px;margin-top:18px}p,small{color:var(--muted)}.heading,.row,.actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.heading{justify-content:space-between;margin-bottom:12px}.actions{margin:12px 0}.actions>*{flex:1 1 42%}.heading button{min-height:36px}
 label{display:grid;gap:5px;margin:10px 0}input,select{background:#0d2031;border:1px solid var(--border);border-radius:8px;padding:10px;min-width:0;width:100%;font-size:16px;user-select:text}
 table{border-collapse:collapse;width:100%;font-size:13px;margin:8px 0}td,th{border-bottom:1px solid #6b89a34d;padding:8px 3px;text-align:left;overflow-wrap:anywhere}td:last-child,th:last-child{text-align:right}
 #rank-scroll{max-height:30vh;overflow:auto}#status,#rank-status{white-space:pre-wrap;font-size:12px;min-height:1.5em;margin:8px 0}
 [hidden]{display:none!important}@media(max-width:420px){dialog{padding:14px}.actions>*{flex-basis:100%}}
 </style><button id="launch" type="button" aria-label="LINK BASE GAMES メニュー" title="LINK BASE GAMES メニュー" aria-haspopup="dialog">LB ≡</button>
 <dialog id="menu" aria-labelledby="title"><div class="heading"><h2 id="title">LINK BASE GAMES</h2><button id="close" type="button">閉じる</button></div>
 <div class="actions"><a id="back" class="action">ゲーム一覧</a><button id="full" type="button">全画面</button><button id="reload" type="button">再読み込み</button><button id="move" type="button">メニュー位置変更</button><a id="transfer" class="action">データ移行</a></div>
 <p><small>ゲーム本来の設定・操作はゲーム内のメニューを使ってください。開いている間もゲームが進む場合があります。</small></p>
 <h3>ランキング</h3><p id="metric"></p><form id="name-form"><label>公開する名前<input id="name" maxlength="20" required autocomplete="off"></label><button type="submit">名前を保存</button></form>
 <label>モード・難易度<select id="mode"></select></label><div class="row"><button id="refresh" type="button">ランキングを更新</button><button id="retry" type="button" hidden>記録を再送</button></div>
 <p id="status" role="status"></p><p id="rank-status" role="status"></p><div id="rank-scroll"><table><thead><tr><th>順位</th><th>名前</th><th>記録</th></tr></thead><tbody id="rows"></tbody></table></div><small id="rank-policy">引き継ぎ・戻す操作を使ったプレイはランキング対象外です。</small>
 <div id="old-save" hidden><h3>旧版の途中データ</h3><p>以前の独自エンジン版の保存データは形式が異なります。データ移行からバックアップできます。</p></div></dialog>`;
 document.body.append(host);
 const $=id=>shadow.getElementById(id),menu=$('menu');
 for(const event of ['keydown','keyup','keypress','pointerdown','pointerup','pointermove','click','dblclick','touchstart','touchmove','touchend','mousedown','mouseup','wheel'])shadow.addEventListener(event,e=>e.stopPropagation());
 try{const stored=document.cookie.split(';').map(x=>x.trim()).find(x=>x.startsWith('linkBaseDisplayModeV2='));host.toggleAttribute('data-glass',stored!=='linkBaseDisplayModeV2=standard'&&!document.body.classList.contains('night-mode'));}catch{}
 let corner=0;try{corner=Number(localStorage.getItem('lb-original-menu-corner'))||0;}catch{}corner=((corner%4)+4)%4;host.dataset.corner=String(corner);
 $('back').href=new URL(admin?'../index.html':'../visitor.html',import.meta.url).href;
 $('transfer').href=new URL('./migration.html',import.meta.url).href;
 let identity=null,active=null,rankEpoch=0;const pending=new Map();
 const status=text=>{$('status').textContent=text;};
 function refreshOldSave(){try{$('old-save').hidden=!(['suika','pacman'].includes(current.id)&&localStorage.getItem('lb-native-'+current.id));}catch{$('old-save').hidden=true;}}
 function setGame(game,mode){
  current=game;$('title').textContent=game.name+' · LINK BASE';
  $('metric').textContent=game.metric||(game.unit==='勝'?'CPUレベル別の勝利数':game.unit==='m'?'最長飛距離':'最高得点');
  $('rank-policy').textContent=game.continuous?'保存済みの進捗を含む最高記録を、プレイ中と一時停止時に自動更新します。':game.id==='neon-race'?'新しく始めた本番1周のみ記録。練習・チュートリアル・保存レースの再開は対象外です。':'引き継ぎ・戻す操作を使ったプレイはランキング対象外です。';
  $('mode').replaceChildren(...game.modes.map(m=>{const o=document.createElement('option');o.value=m.id;o.textContent=m.name;return o;}));
  $('mode').value=game.modes.some(m=>m.id===mode)?mode:game.defaultMode;rankEpoch++;$('rows').replaceChildren();$('rank-status').textContent='';refreshOldSave();
 }
 const identityReady=identityStore().then(value=>{identity=value;$('name').value=value.nickname;return value;}).catch(()=>{$('name-form').hidden=true;status('ゲームは利用できますが、ランキング用のプレイヤー情報を保存できません。');return null;});
 async function ranks(){
  const id=++rankEpoch,game=current,mode=$('mode').value;$('rank-status').textContent='読み込み中…';
  try{const rows=await request('ranking',{game:game.id,mode});if(id!==rankEpoch)return;$('rows').replaceChildren();for(const row of rows){const tr=document.createElement('tr');for(const value of [row.rank,row.nickname,formatRankingScore(game,row.score)]){const td=document.createElement('td');td.textContent=String(value);tr.append(td);}$('rows').append(tr);}$('rank-status').textContent=rows.length?'上位50人':'まだ記録がありません。';}catch(e){if(id===rankEpoch)$('rank-status').textContent=e.message;}
 }
 async function submit(run){
  if(run.sending)return;run.sending=true;
  try{
   if(run.checkpoint&&!run.promise){
    const player=await identityReady;
    if(!player)throw Error('プレイヤー情報を保存できません');
    run.identity={...identity};
    // The existing RPC requires at least one second between begin and finish.
    // Start a fresh checkpoint only after actual game progress; never block gameplay.
    run.promise=request('begin',{pid:run.identity.id,secret:run.identity.secret,nickname:run.identity.nickname,game:run.game,mode:run.mode}).then(async r=>{await new Promise(resolve=>setTimeout(resolve,1250));return r.run;}).catch(error=>{run.promise=null;throw error;});
   }
   const id=await run.promise;if(!id||!run.identity){pending.delete(run.token);status('ランキングに接続できなかったため、この記録は保存されませんでした。');return;}await request('finish',{pid:run.identity.id,secret:run.identity.secret,run:id,points:run.points});pending.delete(run.token);status('ランキングに記録しました。');if(menu.open)void ranks();}
  catch(e){status('記録できませんでした：'+e.message);}
  finally{run.sending=false;$('retry').hidden=pending.size===0;}
 }
 function event(e){
  const game=games.find(g=>g.id===e.game);if(!game)return;
  if(e.type==='select'){setGame(game);if(menu.open)void ranks();return;}
  if(e.type==='checkpoint'){
   if(!game.continuous||!Number.isSafeInteger(e.points)||e.points<=0||e.points>1000000000)return;
   // A newer cumulative best supersedes an older failed checkpoint.
   for(const previous of pending.values())if(previous.checkpoint&&previous.game===e.game&&!previous.sending&&previous.points<=e.points)pending.delete(previous.token);
   const run={token:e.token,game:e.game,mode:e.mode,points:e.points,identity:null,checkpoint:true};
   pending.set(run.token,run);void submit(run);return;
  }
  if(e.type==='start'){
   if(!game.modes.some(m=>m.id===e.mode))return;
   if(current.id!==game.id)setGame(game,e.mode);else $('mode').value=e.mode;
   const run={token:e.token,game:e.game,ended:false,invalid:false,identity:null};active=run;
   run.promise=identityReady.then(()=>{
    if(run.invalid||!identity)return null;
    run.identity={...identity};
    return request('begin',{pid:run.identity.id,secret:run.identity.secret,nickname:run.identity.nickname,game:e.game,mode:e.mode}).then(r=>r.run);
   }).catch(error=>{if(active===run)status('ランキングに接続できません：'+error.message);return null;});
   status('新しく始めたプレイの終了時に記録します。');return;
  }
  if(!active||active.token!==e.token||active.game!==e.game)return;
  if(e.type==='invalid'){active.invalid=true;status('引き継ぎ・戻す操作を使ったため、このプレイはランキング対象外です。');}
  if(e.type==='finish'&&!active.invalid&&!active.ended&&Number.isSafeInteger(e.points)&&e.points>=0){active.ended=true;active.points=e.points;pending.set(active.token,active);void submit(active);}
 }
 setGame(current);score.connect(event);
 function close(){if(menu.open)menu.close();}
 function openMenu(){if(!menu.open){document.dispatchEvent(new Event('lb-ranking-open'));menu.showModal();refreshOldSave();void ranks();}}
 $('launch').onclick=openMenu;
 const rankButtons=[...document.querySelectorAll('[data-lb-ranking]')];
 if(rankButtons.length){$('launch').hidden=true;for(const b of rankButtons){b.disabled=false;b.addEventListener('click',openMenu);}}
 $('close').onclick=close;$('move').hidden=rankButtons.length>0;$('move').onclick=()=>{corner=(corner+1)%4;host.dataset.corner=String(corner);try{localStorage.setItem('lb-original-menu-corner',String(corner));}catch{}close();};
 $('reload').onclick=()=>{if(confirm('ゲームを再読み込みしますか？保存していない進行は失われる場合があります。'))location.reload();};
 function expanded(){return !!document.fullscreenElement||!!document.webkitFullscreenElement||document.body.classList.contains('game-expanded');}
 function syncFull(){$('full').textContent=expanded()?'元に戻す':'全画面';}
 $('full').onclick=async()=>{close();if(expanded())await leaveGameFullscreen();else{const result=await enterGameFullscreen(document.documentElement);if(result==='expanded')status('このブラウザではページ全体で表示します。ブラウザの全画面APIは利用できません。');}syncFull();};
 document.addEventListener('fullscreenchange',syncFull);document.addEventListener('webkitfullscreenchange',syncFull);
 $('mode').onchange=ranks;$('refresh').onclick=ranks;$('retry').onclick=async()=>{for(const r of pending.values())await submit(r);};
 $('name-form').onsubmit=async e=>{e.preventDefault();await identityReady;if(!identity)return;const nickname=$('name').value.trim();if(!nickname||nickname.length>20)return;const next={...identity,nickname};try{await saveIdentity(next);identity=next;status('次のプレイから名前を反映します。');}catch{status('名前を保存できませんでした。');}};
}

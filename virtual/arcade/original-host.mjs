/* Shared controls in a shadow tree, isolated from the original game styles. */
import {rankingGames as games,formatRankingScore} from './world-ranking.mjs?v=1';
import {request,identityStore,saveIdentity} from './rankings.mjs?v=2';
import {captureScore,divisionFor} from './gas-ranking.mjs';
import {enterGameFullscreen,leaveGameFullscreen} from './fullscreen.mjs';
import {setupMiniGameRanking} from './mini-game-ranking.mjs?v=3';
const score=globalThis.ArcadeScore;
let current=games.find(g=>g.id===score?.game);
if(current&&!document.getElementById('lb-game-back')){
 const isAdmin=new URLSearchParams(location.search).get('back')==='admin';
 const mini=location.pathname.includes('/arcade/games/');
 const destination=new URL(mini?'./index.html':isAdmin?'../index.html':'../visitor.html',import.meta.url);
 if(mini&&isAdmin)destination.searchParams.set('back','admin');
 const b=document.createElement('button');b.id='lb-game-back';b.type='button';b.textContent='← 戻る';b.setAttribute('aria-label','ゲーム一覧に戻る');
 b.style.cssText='position:fixed;top:max(8px,env(safe-area-inset-top));left:max(8px,env(safe-area-inset-left));z-index:2147482999;min-width:76px;min-height:44px;padding:6px 10px;border:1px solid #71869b;border-radius:10px;background:#172433ed;color:#edf4fa;font:650 13px/1.4 system-ui,-apple-system,sans-serif;touch-action:manipulation;cursor:pointer;';
 b.addEventListener('click',()=>{if(confirm('ゲーム一覧に戻りますか？保存されていない進行状況は失われる場合があります。'))location.assign(destination.href);});document.body.append(b);
}
if(current && divisionFor(current.id,current.defaultMode)){
 setupMiniGameRanking(score,current);
}
if(current && !divisionFor(current.id,current.defaultMode)){
 const admin=new URLSearchParams(location.search).get('back')==='admin';
 const host=document.createElement('div');host.id='lb-original-host';
 const shadow=host.attachShadow({mode:'open'});
 shadow.innerHTML=`<style>
 :host{all:initial;position:fixed;z-index:2147483000;right:max(8px,env(safe-area-inset-right));bottom:max(8px,env(safe-area-inset-bottom));font:14px/1.5 system-ui,-apple-system,sans-serif;color:#edf4fa;--panel:#172433;--border:#425466;--control:#233445;--muted:#b2c3d3;--accent:#a8cff6;--rank-card:#1c2c3d;--rank-gold:#f4d58c;--rank-silver:#dae5f3;--rank-bronze:#e8b696;color-scheme:dark}
 :host([data-glass]){--panel:#152b42;--border:#6686a766;--control:#223f5a;--muted:#c0d5e9;--accent:#c3e1ff;--rank-card:#24415e}
 :host([data-corner="1"]),:host([data-corner="2"]){left:max(8px,env(safe-area-inset-left));right:auto}
 :host([data-corner="2"]),:host([data-corner="3"]){top:max(8px,env(safe-area-inset-top));bottom:auto}
 *{box-sizing:border-box}button,a,input,select{font:inherit;color:inherit}
 button,a.action{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:0;min-height:44px;background:var(--control);border:1px solid var(--border);border-radius:9px;padding:7px 12px;cursor:pointer;text-decoration:none;text-align:center;line-height:1.4;overflow-wrap:anywhere;touch-action:manipulation}
 button:disabled{opacity:.5;cursor:default}button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible,summary:focus-visible,#rank-scroll:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
 #launch{min-width:46px;min-height:44px;border-radius:12px;background:var(--panel);font-size:12px;font-weight:650;box-shadow:0 2px 8px #0004}
 dialog{color:inherit;background:var(--panel);border:1px solid var(--border);border-radius:16px;padding:0;width:min(640px,calc(100% - 24px));max-width:100%;max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px);overflow:hidden;margin:auto;color-scheme:dark}
 dialog[open]{display:flex;flex-direction:column}
 dialog::backdrop{background:#050b16ad}
 :host([data-glass]) dialog{background:rgba(13,31,50,.93);border-radius:24px;border-color:#a9c9ef55;box-shadow:0 24px 80px #0005;-webkit-backdrop-filter:blur(24px) saturate(1.1);backdrop-filter:blur(24px) saturate(1.1)}
 :host([data-glass]) .heading{background:#a1c9f40b}
 @media(prefers-reduced-transparency:reduce){:host([data-glass]) dialog{background:#152b42;-webkit-backdrop-filter:none;backdrop-filter:none}}

 h2,h3,p{margin:0}h2{font-size:18px;line-height:1.35;overflow-wrap:anywhere;font-weight:700}h3{font-size:15px;margin:0 0 6px}p,small{color:var(--muted)}
 .heading{display:flex;align-items:center;gap:12px;justify-content:space-between;padding:14px 18px;border-bottom:1px solid var(--border);flex:0 0 auto}
 .heading>div{min-width:0}.heading small{font-size:10px;letter-spacing:.07em;font-weight:650}.heading button{flex:0 0 auto}
 .menu-scroll{overflow-y:auto;min-height:0;padding:16px 18px;overscroll-behavior:contain;touch-action:pan-y}
 .row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:0 0 12px}
 .game-tools{margin:0 0 18px;padding:0 0 12px;border-bottom:1px solid var(--border)}.game-tools>summary{min-height:36px;padding:6px 2px;cursor:pointer;color:var(--muted);font-size:13px}.game-tools .actions{margin:8px 0 0}
 .rank-heading{display:flex;align-items:center;gap:12px;margin:0 0 14px}
 .rank-heading .trophy{width:42px;height:42px;display:grid;place-items:center;border-radius:12px;background:#c5def016;border:1px solid var(--border);color:var(--accent);flex:none}
 .trophy svg{width:23px;height:23px}
 .rank-heading h3{font-size:20px;line-height:1.35;margin-bottom:3px;letter-spacing:-.02em}
 .rank-heading p{font-size:12px}
 .rank-heading>div:last-child{min-width:0}
 .rank-section-title{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:18px 0 8px}
 .rank-section-title h4{margin:0;font-size:13px;letter-spacing:.025em;font-weight:650}
 .rank-section-title span{font-size:12px;color:var(--muted)}
 #podium{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;min-width:0}
 .podium-card{min-width:0;position:relative;display:grid;align-content:start;gap:7px;padding:13px;border:1px solid var(--border);border-radius:14px;background:var(--rank-card);color:inherit;--medal:var(--muted)}
 .podium-card[data-rank="1"],tr[data-rank="1"]{--medal:var(--rank-gold)}
 .podium-card[data-rank="2"],tr[data-rank="2"]{--medal:var(--rank-silver)}
 .podium-card[data-rank="3"],tr[data-rank="3"]{--medal:var(--rank-bronze)}
 .podium-card[data-rank]{border-color:color-mix(in srgb,var(--medal) 35%,transparent)}
 .podium-card:first-child{grid-column:1/-1;grid-template-columns:46px minmax(0,1fr);align-items:center;gap:5px 13px;padding:16px}
 .podium-card:first-child[data-rank="1"]{background:#51432b5e;border-color:#f4d58c70}
 .podium-rank{display:flex;align-items:center;gap:7px;font-size:12px;color:var(--medal);font-weight:700;min-width:0;font-variant-numeric:tabular-nums}
 .podium-card:first-child .podium-rank{grid-column:1/-1}
 .medal-icon{width:30px;height:30px;display:grid;place-items:center;border-radius:50%;border:1px solid currentColor;background:#07172830;flex:none;color:var(--medal)}
 .medal-icon svg{width:18px;height:18px}
 .podium-card:first-child .medal-icon{width:44px;height:44px}
 .podium-card:first-child .medal-icon svg{width:25px;height:25px}
 .podium-name{display:block;font-weight:650;font-size:14px;line-height:1.45;overflow-wrap:anywhere;min-width:0;color:#edf4fa}
 .podium-score{display:block;font-weight:750;letter-spacing:-.025em;font-size:clamp(17px,3.2vw,22px);line-height:1.25;color:var(--medal);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
 .podium-card:first-child .podium-name{grid-column:2;grid-row:2;font-size:17px}
 .podium-card:first-child .podium-score{grid-column:2;grid-row:3;font-size:clamp(23px,5vw,30px)}
 .podium-card:first-child .medal-icon{grid-row:2/4;grid-column:1}
 .podium-card:not(:first-child) .medal-icon{display:none}
 .podium-card:not(:first-child) .podium-rank{min-height:20px}
 .podium-card:not(:first-child) .podium-score{margin-top:auto}
 .rank-number{display:inline-flex;align-items:center;justify-content:center;min-width:28px;min-height:28px;padding:2px 5px;border-radius:7px;background:#acc4e011;color:var(--medal,var(--muted));font-weight:650;font-variant-numeric:tabular-nums}
 tr[data-rank="1"] .rank-number,tr[data-rank="2"] .rank-number,tr[data-rank="3"] .rank-number{border:1px solid color-mix(in srgb,var(--medal) 40%,transparent)}
 td:last-child{font-weight:650}
 .podium-card[data-rank="1"]{border-color:#f4d58c70}
 .podium-card[data-rank="2"]{border-color:#dae5f360}
 .podium-card[data-rank="3"]{border-color:#e8b69665}
 #rank-status[data-state="loading"]{color:var(--accent)}
 #rank-status[data-state="error"]{color:#ffb7c2}
 #rank-empty{padding:20px 12px;text-align:center;border:1px dashed var(--border);border-radius:12px;color:var(--muted);font-size:13px}
 #rank-loading{display:grid;gap:8px;margin:12px 0}
 #rank-loading span{display:block;height:40px;border-radius:9px;background:#b7d5ef14;animation:rank-pulse 1.8s ease-in-out infinite alternate}
 @keyframes rank-pulse{from{opacity:.6}to{opacity:1}}
 @media(prefers-reduced-motion:reduce){#rank-loading span{animation:none}}
 @media(max-width:340px){#podium{grid-template-columns:minmax(0,1fr)}.podium-card:first-child{padding:12px}.podium-card:not(:first-child){grid-template-columns:auto minmax(0,1fr);align-items:center}.podium-card:not(:first-child) .podium-score{grid-column:2}.rank-heading h3{font-size:18px}}
 
 label{display:grid;gap:5px;margin:8px 0;font-size:12px;color:var(--muted)}
 input,select{background:#0e1d2b;border:1px solid var(--border);border-radius:8px;padding:10px;min-width:0;width:100%;min-height:44px;font-size:16px;user-select:text;-webkit-user-select:text;color:inherit}
 #name-form{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:8px;margin:0 0 12px}#name-form label{margin:0}
 .mode-row{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:8px;margin:0 0 8px}.mode-row label{margin:0}
 table{border-collapse:separate;border-spacing:0;width:100%;font-size:13px;table-layout:fixed;color:inherit}
 td,th{color:inherit;border-bottom:1px solid #6b89a334;padding:10px 8px;text-align:left;overflow-wrap:anywhere;vertical-align:top}
 th{position:sticky;top:0;background:var(--panel);font-size:12px;color:var(--muted);z-index:1}td:first-child,th:first-child{width:16%;text-align:center;font-variant-numeric:tabular-nums}td:last-child,th:last-child{width:39%;text-align:right;font-variant-numeric:tabular-nums}
 tbody tr:last-child td{border-bottom:0}
 #rank-scroll{border:1px solid var(--border);border-radius:10px;max-height:min(32dvh,300px);overflow:auto;overscroll-behavior:contain}
 #status,#rank-status{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;margin:8px 0}
 #status:empty,#rank-status:empty{display:none}#rank-policy{display:block;margin-top:12px;line-height:1.6;font-size:12px}
 #old-save{margin-top:14px;padding-top:12px;border-top:1px solid var(--border)}#old-save p,.game-note{font-size:12px;line-height:1.6}
 [hidden]{display:none!important}
 @media(max-width:420px){.heading{padding:10px 12px}.menu-scroll{padding:12px}.mode-row{grid-template-columns:minmax(0,1fr) auto}button,a.action{padding-inline:9px}td,th{padding:8px 4px}#rank-scroll{max-height:none;overflow:visible}th{position:static}}
 @media(max-width:340px){#name-form,.mode-row{grid-template-columns:minmax(0,1fr)}.heading h2{font-size:16px}}
 @media(max-height:500px){#rank-scroll{max-height:none;overflow:visible}th{position:static}}
 </style><button id="launch" type="button" aria-label="LINK BASE GAMES メニュー" title="LINK BASE GAMES メニュー" aria-haspopup="dialog">LB ≡</button>
 <dialog id="menu" aria-labelledby="title"><header class="heading"><div><small>LINK BASE GAMES</small><h2 id="title">ランキング</h2></div><button id="close" type="button">閉じる</button></header>
 <div class="menu-scroll">
 <nav class="actions" aria-label="ゲーム操作"><a id="back" class="action">ゲーム一覧</a><a id="common-ranks" class="action" target="_blank" rel="noopener">共通ランキング</a><button id="full" type="button">全画面</button></nav>
 <details class="game-tools"><summary>その他のゲーム操作</summary><div class="actions"><button id="reload" type="button">再読み込み</button><button id="move" type="button">メニュー位置変更</button><a id="transfer" class="action">データ移行</a></div><p class="game-note">ゲーム本来の設定・操作はゲーム内のメニューを使ってください。ランキングを開いている間はゲーム操作が停止します。</p></details>
 <section aria-labelledby="rank-heading"><div class="rank-heading"><span class="trophy" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round"><path d="M7 3h10v7a5 5 0 0 1-10 0V3Zm0 2H3v3a4 4 0 0 0 4 4m10-7h4v3a4 4 0 0 1-4 4m-5 3v5m-4 1h8"/></svg></span><div><h3 id="rank-heading">ランキング</h3><p id="metric"></p></div></div>
 <form id="name-form"><label>公開する名前<input id="name" maxlength="20" required autocomplete="off"></label><button type="submit">名前を保存</button></form>
 <div class="mode-row"><label>モード・難易度<select id="mode"></select></label><button id="refresh" type="button">更新</button></div>
 <button id="retry" type="button" hidden>記録を再送</button><p id="status" role="status"></p><p id="rank-status" role="status"></p>
 <div id="rank-content" aria-busy="false">
 <div id="rank-loading" aria-hidden="true" hidden><span></span><span></span><span></span></div>
 <div id="rank-empty" hidden>まだランキング記録がありません。最初の記録を目指そう！</div>
 <div id="rank-results" hidden><div class="rank-section-title"><h4>上位3件</h4><span>TOP 3</span></div><div id="podium" aria-label="上位3件"></div><div class="rank-section-title"><h4>全順位</h4><span id="rank-count"></span></div>
 <div id="rank-scroll" tabindex="0" role="region" aria-label="ランキング一覧"><table><thead><tr><th scope="col">順位</th><th scope="col">名前</th><th scope="col">記録</th></tr></thead><tbody id="rows"></tbody></table></div></div></div><small id="rank-policy">手動の新規プレイが対象です。AI・観戦・引き継ぎ・戻す操作の記録は対象外です。</small></section>
 <div id="old-save" hidden><h3>旧版の途中データ</h3><p>以前の独自エンジン版の保存データは形式が異なります。データ移行からバックアップできます。</p></div></div></dialog>`;
 document.body.append(host);
 const $=id=>shadow.getElementById(id),menu=$('menu');
 for(const event of ['keydown','keyup','keypress','pointerdown','pointerup','pointermove','click','dblclick','touchstart','touchmove','touchend','mousedown','mouseup','wheel'])shadow.addEventListener(event,e=>e.stopPropagation());
 try{const stored=document.cookie.split(';').map(x=>x.trim()).find(x=>x.startsWith('linkBaseDisplayModeV2='));host.toggleAttribute('data-glass',stored!=='linkBaseDisplayModeV2=standard'&&!document.body.classList.contains('night-mode'));}catch{}
 let corner=0;try{corner=Number(localStorage.getItem('lb-original-menu-corner'))||0;}catch{}corner=((corner%4)+4)%4;host.dataset.corner=String(corner);
 $('back').href=new URL(admin?'../index.html':'../visitor.html',import.meta.url).href;
 $('transfer').href=new URL('./migration.html',import.meta.url).href;
 let identity=null,active=null,rankEpoch=0,shownRanking=null;const pending=new Map();
 const status=text=>{$('status').textContent=text;};
 function refreshOldSave(){try{$('old-save').hidden=!(['suika','pacman'].includes(current.id)&&localStorage.getItem('lb-native-'+current.id));}catch{$('old-save').hidden=true;}}
 function commonLink(game,mode){
  const d=divisionFor(game.id,mode||game.defaultMode);
  const link=$('common-ranks');link.hidden=!d;
  if(!d)return;
  const url=new URL('./common-ranking.html',import.meta.url);
  url.searchParams.set('board',d.key);
  if(admin)url.searchParams.set('back','admin');
  link.href=url.href;
 }
 function setGame(game,mode){
  commonLink(game,mode);
  const miniGame=!!divisionFor(game.id,game.defaultMode);
  $('rank-heading').textContent=miniGame?'以前の Link Base ランキング':'ランキング';
  $('name-form').hidden=miniGame;
  current=game;$('title').textContent=game.name;
  $('metric').textContent=game.metric||(game.unit==='勝'?'CPUレベル別の勝利数':game.unit==='m'?'最長飛距離':'最高得点');
  $('rank-policy').textContent=game.continuous?'保存済みの進捗を含む最高記録を、プレイ中と一時停止時に自動更新します。':game.id==='neon-race'?'新しく始めた本番1周のみ記録。練習・チュートリアル・保存レースの再開は対象外です。':'手動の新規プレイが対象です。AI・観戦・引き継ぎ・戻す操作の記録は対象外です。';
  $('mode').replaceChildren(...game.modes.map(m=>{const o=document.createElement('option');o.value=m.id;o.textContent=m.name;return o;}));
  $('mode').value=game.modes.some(m=>m.id===mode)?mode:game.defaultMode;rankEpoch++;clearRanking();$('rank-status').textContent='';$('rank-status').removeAttribute('data-state');refreshOldSave();
 }
 const identityReady=divisionFor(current.id,current.defaultMode)?Promise.resolve(null):identityStore().then(value=>{identity=value;$('name').value=value.nickname;return value;}).catch(()=>{$('name-form').hidden=true;status('ゲームは利用できますが、ランキング用のプレイヤー情報を保存できません。');return null;});
 function clearRanking(){
  shownRanking=null;
  $('rows').replaceChildren();$('podium').replaceChildren();
  $('rank-results').hidden=true;$('rank-empty').hidden=true;$('rank-loading').hidden=true;$('rank-count').textContent='';
  $('rank-content').setAttribute('aria-busy','false');
 }
 function makeMedal(){
  const medal=document.createElement('span');medal.className='medal-icon';medal.setAttribute('aria-hidden','true');
  // Static, local icon. Never interpolate ranking names into markup.
  medal.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m8 3 4 6 4-6m-10 0h4m4 0h4"/><circle cx="12" cy="14" r="6"/><path d="m12 11 1 2 2 .3-1.5 1.4.4 2-1.9-1-1.9 1 .4-2L9 13.3l2-.3Z"/></svg>';
  return medal;
 }
 function renderRanks(game,rows){
  const podium=document.createDocumentFragment(),body=document.createDocumentFragment();
  rows.forEach((row,index)=>{
   const rank=Number(row.rank),medalRank=Number.isSafeInteger(rank)&&rank>=1&&rank<=3?String(rank):null;
   const name=String(row.nickname??''),value=formatRankingScore(game,row.score);
   const tr=document.createElement('tr');if(medalRank)tr.dataset.rank=medalRank;
   const rankCell=document.createElement('td'),number=document.createElement('span');number.className='rank-number';number.textContent=String(row.rank);rankCell.append(number);tr.append(rankCell);
   for(const content of [name,value]){const td=document.createElement('td');td.textContent=content;tr.append(td);}body.append(tr);
   if(index<3){
    const card=document.createElement('article');card.className='podium-card';if(medalRank)card.dataset.rank=medalRank;
    const label=document.createElement('span');label.className='podium-rank';label.textContent=String(row.rank)+'位';
    const title=document.createElement('strong');title.className='podium-name';title.textContent=name;
    const points=document.createElement('strong');points.className='podium-score';points.textContent=value;
    card.append(label,makeMedal(),title,points);podium.append(card);
   }
  });
  $('rows').replaceChildren(body);$('podium').replaceChildren(podium);
  $('rank-results').hidden=rows.length===0;$('rank-empty').hidden=rows.length!==0;
  $('rank-count').textContent=rows.length+'件';
 }
 async function ranks(){
  const id=++rankEpoch,game=current,mode=$('mode').value,key=game.id+':'+mode;
  if(shownRanking!==key)clearRanking();
  const indicator=$('rank-status');indicator.textContent='読み込み中…';indicator.dataset.state='loading';
  $('rank-content').setAttribute('aria-busy','true');$('rank-loading').hidden=shownRanking===key;
  try{
   const rows=await request('ranking',{game:game.id,mode:game.id==='suika'?'normal':mode});if(id!==rankEpoch)return;
   if(!Array.isArray(rows))throw Error('ランキングの形式を確認できません。');
   renderRanks(game,rows);shownRanking=key;indicator.textContent=rows.length?'上位'+rows.length+'件を表示中':'';
   indicator.removeAttribute('data-state');
  }catch(e){
   if(id!==rankEpoch)return;indicator.textContent=e.message||'ランキングに接続できません。';indicator.dataset.state='error';
  }finally{
   if(id===rankEpoch){$('rank-loading').hidden=true;$('rank-content').setAttribute('aria-busy','false');}
  }
 }
 function beginRankRun(run){
  if(run.promise)return run.promise;
  // Never turn an imported or undone run into a ranked one.
  if(run.invalid)return Promise.resolve(null);
  run.promise=identityReady.then(async player=>{
   if(run.invalid||!player)throw Error('プレイヤー情報を保存できません');
   run.identity={...identity};
   const result=await request('begin',{pid:run.identity.id,secret:run.identity.secret,nickname:run.identity.nickname,game:run.game,mode:run.mode});
   if(typeof result?.run!=='string'||!result.run)throw Error('プレイ記録を確認できません');
   run.readyAt=Date.now()+1250;
   return result.run;
  }).catch(error=>{
   run.promise=null;
   if(active===run&&!run.invalid)status('ランキングに接続できません：'+error.message);
   throw error;
  });
  // A run may finish much later; handle the early rejection without losing the
  // promise or blocking gameplay. Submission can retry a failed begin.
  run.promise.catch(()=>{});
  return run.promise;
 }
 async function submit(run){
  if(run.sending||run.invalid)return;run.sending=true;
  try{
   const id=await beginRankRun(run);
   if(!id||!run.identity||run.invalid)throw Error('プレイ記録を確認できません');
   // The server requires a minimum interval between begin and finish. This
   // matters when a short game ends while the initial network request is slow.
   const delay=Math.max(0,run.readyAt-Date.now());
   if(delay)await new Promise(resolve=>setTimeout(resolve,delay));
   if(run.invalid)return;
   const result=await request('finish',{pid:run.identity.id,secret:run.identity.secret,run:id,points:run.points});
   if(result?.saved!==true)throw Error('記録の保存を確認できません');
   pending.delete(run.token);status('ランキングに記録しました。');if(menu.open)void ranks();
  }catch(e){status('記録できませんでした：'+e.message);}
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
   if(current.id!==game.id){setGame(game,e.mode);if(menu.open)void ranks();}
   else if($('mode').value!==e.mode){$('mode').value=e.mode;rankEpoch++;clearRanking();$('rank-status').textContent='';$('rank-status').removeAttribute('data-state');if(menu.open)void ranks();}
   commonLink(game,e.mode);
   const run={token:e.token,game:e.game,mode:e.mode,ended:false,invalid:false,identity:null};active=run;
   if(divisionFor(game.id,e.mode)){
    status('手動プレイの記録は共通ランキングから登録できます。');return;
   }
   void beginRankRun(run).catch(()=>{});
   status('新しく始めたプレイの終了時に記録します。');return;
  }
  if(!active||active.token!==e.token||active.game!==e.game)return;
  if(e.type==='invalid'){active.invalid=true;status('このプレイはランキングの対象外です。');}
  if(e.type==='finish'&&!active.invalid&&!active.ended&&Number.isSafeInteger(e.points)&&e.points>=0){active.ended=true;active.points=e.points;
   if(divisionFor(game.id,active.mode)){
    try{
     if(captureScore(active,e.points))status('共通ランキングから今回の記録を登録できます。');
    }catch{status('この端末に共通ランキング用の記録を保存できませんでした。');}
    return;
   }
   pending.set(active.token,active);void submit(active);}
 }
 setGame(current);score.connect(event);
 function close(){if(menu.open)menu.close();}
 menu.addEventListener('close',()=>document.dispatchEvent(new Event('lb-ranking-close')));
 function openMenu(){if(!menu.open){menu.showModal();document.dispatchEvent(new Event('lb-ranking-open'));refreshOldSave();void ranks();}}
 $('launch').onclick=openMenu;
 const rankButtons=[...document.querySelectorAll('[data-lb-ranking]')];
 if(rankButtons.length){$('launch').hidden=true;for(const b of rankButtons){b.disabled=false;b.addEventListener('click',openMenu);}}
 $('close').onclick=close;$('move').hidden=rankButtons.length>0;$('move').onclick=()=>{corner=(corner+1)%4;host.dataset.corner=String(corner);try{localStorage.setItem('lb-original-menu-corner',String(corner));}catch{}close();};
 $('reload').onclick=()=>{if(confirm('ゲームを再読み込みしますか？保存していない進行は失われる場合があります。'))location.reload();};
 function expanded(){return !!document.fullscreenElement||!!document.webkitFullscreenElement||document.body.classList.contains('game-expanded');}
 function syncFull(){$('full').textContent=expanded()?'元に戻す':'全画面';}
 $('full').onclick=async()=>{close();if(expanded())await leaveGameFullscreen();else{const result=await enterGameFullscreen(document.documentElement);if(result==='expanded')status('このブラウザではページ全体で表示します。ブラウザの全画面APIは利用できません。');}syncFull();};
 document.addEventListener('fullscreenchange',syncFull);document.addEventListener('webkitfullscreenchange',syncFull);
 $('mode').onchange=()=>{commonLink(current,$('mode').value);void ranks();};$('refresh').onclick=ranks;$('retry').onclick=async()=>{for(const r of pending.values())await submit(r);};
 $('name-form').onsubmit=async e=>{e.preventDefault();await identityReady;if(!identity)return;const nickname=$('name').value.trim();if(!nickname||nickname.length>20)return;const next={...identity,nickname};try{await saveIdentity(next);identity=next;status('次のプレイから名前を反映します。');}catch{status('名前を保存できませんでした。');}};
}

import {games} from './catalog.mjs';
import {request,identityStore,saveIdentity} from './rankings.mjs';
const $=id=>document.getElementById(id),node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
let current=null,frame=null,identity=null,epoch=0,rankingEpoch=0,lastRun=null;const pendingResults=new Map();
const back=new URLSearchParams(location.search).get('back')==='admin'?'../index.html':'../visitor.html';$('hubBack').href=back;
for(const game of games){const a=node('a');a.className='card';a.href='?game='+encodeURIComponent(game.id)+(back.includes('index')?'&back=admin':'');const img=node('img');img.src=game.thumbnail;img.alt='';img.width=640;img.height=360;img.loading='lazy';const info=node('div');info.append(node('small',game.category==='puzzle'?'パズル・ボード':'アクション'),node('h2',game.name),node('p',game.description),node('span','プレイ・ランキング'));a.append(img,info);$('games').append(a);}
async function ranking(){if(!current)return;const game=current,mode=$('rankMode').value,id=++rankingEpoch;$('rankStatus').textContent='ランキングを読み込み中…';try{const rows=await request('ranking',{game:game.id,mode});if(id!==rankingEpoch)return;$('rankRows').replaceChildren();for(const row of rows){const tr=node('tr');tr.append(node('td',row.rank),node('td',row.nickname),node('td',Number(row.score).toLocaleString('ja-JP')+game.unit));$('rankRows').append(tr);}$('rankStatus').textContent=rows.length?'上位50人を表示':'まだ記録がありません。最初の記録を残そう！';}catch(e){if(id===rankingEpoch)$('rankStatus').textContent=e.message;}}
function route(){const params=new URLSearchParams(location.search);const game=games.find(g=>g.id===(params.get('game')||location.hash.slice(1)));epoch++;lastRun=null;frame?.remove();frame=null;current=game||null;$('lobby').hidden=!!game;$('player').hidden=!game;if(!game)return;document.title=game.name+' | LINK BASE GAMES';$('gameTitle').textContent=game.name;$('rankMode').replaceChildren(...game.modes.map(m=>{const option=node('option',m.name);option.value=m.id;return option;}));$('rankMode').value=game.defaultMode;$('metric').textContent=game.unit==='勝'?'CPU戦の勝利数（レベル別）':game.unit==='m'?'最長飛距離':'ハイスコア';frame=node('iframe');frame.title=game.name;frame.src=game.src;frame.allow='fullscreen; autoplay';frame.setAttribute('allowfullscreen','');$('stage').append(frame);frame.onload=()=>frame?.contentWindow.focus();$('saveStatus').textContent='新しく始めたプレイの終了時に記録します。';void ranking();}
$('rankMode').onchange=ranking;$('refreshRanks').onclick=ranking;
$('reload').onclick=()=>{if(!frame||!confirm('ゲームを再起動しますか？未保存の進行は失われます。'))return;route();};
$('fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if($('playArea').requestFullscreen)await $('playArea').requestFullscreen();else $('saveStatus').textContent='このブラウザは全画面表示に対応していません。';}catch(_){$('saveStatus').textContent='全画面表示に切り替えられませんでした。';}};
$('nameForm').onsubmit=async e=>{e.preventDefault();if(!identity)return;const value=$('nickname').value.trim();if(!value||value.length>20){$('saveStatus').textContent='名前は1〜20文字にしてください。';return;}const next={...identity,nickname:value};try{await saveIdentity(next);identity=next;$('saveStatus').textContent='次のプレイからこの名前で記録します。';}catch(_){$('saveStatus').textContent='名前を保存できませんでした。';}};
async function submit(result){const ownEpoch=epoch;try{const run=await result.run;if(!run)return;await request('finish',{pid:identity.id,secret:identity.secret,run,points:result.points});pendingResults.delete(result.token);if(ownEpoch===epoch){$('saveStatus').textContent='ランキングに記録しました。';$('retryScore').hidden=pendingResults.size===0;void ranking();}}catch(e){if(ownEpoch===epoch){$('saveStatus').textContent='記録できませんでした：'+e.message;$('retryScore').hidden=false;}}}
$('retryScore').onclick=async()=>{if(!pendingResults.size)return;$('retryScore').disabled=true;try{for(const r of pendingResults.values())await submit(r);}finally{$('retryScore').disabled=false;}};
addEventListener('message',e=>{
 const d=e.data;if(e.origin!==location.origin||e.source!==frame?.contentWindow||!current||d?.type!=='link-base-arcade-score'||d.game!==current.id||typeof d.token!=='string'||!/^[-0-9a-f]{36}$/i.test(d.token))return;
 if(d.action==='start'){
  if(!current.modes.some(m=>m.id===d.mode))return;const ownEpoch=epoch;
  const run={token:d.token,points:0,ended:false,run:identity?request('begin',{pid:identity.id,secret:identity.secret,nickname:identity.nickname,game:current.id,mode:d.mode}).then(data=>data.run).catch(e=>{if(ownEpoch===epoch)$('saveStatus').textContent='このプレイは記録できません：'+e.message;return null;}):Promise.resolve(null)};
  lastRun=run;$('rankMode').value=d.mode;void ranking();$('saveStatus').textContent=identity?'記録対象のプレイです。':'ブラウザにプレイヤー情報を保存できないため、ランキングは利用できません。';
 }else if(lastRun?.token===d.token){
  if(d.action==='invalid'){lastRun.ended=true;$('saveStatus').textContent='引き継ぎ・戻す操作を使ったプレイはランキング対象外です。';}
  if(d.action==='finish'&&!lastRun.ended&&Number.isSafeInteger(d.points)&&d.points>=0){lastRun.ended=true;if(!identity)return;lastRun.points=d.points;pendingResults.set(d.token,lastRun);void submit(lastRun);}
 }
});
try{identity=await identityStore();$('nickname').value=identity.nickname;}catch(_){$('nameForm').hidden=true;}
route();addEventListener('hashchange',route);


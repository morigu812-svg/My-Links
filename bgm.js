/* Native media playback shared by visitor and administrator players. */
let linkBaseMusicMediaOwner=null;
function createLinkBaseMusicAudio(){
 const native=new Audio(),listeners=new Map();let src='',serial=0,desiredPlaying=false;
 function publishMetadata(){
  if(native.paused)return;
  native.title='GarageBandプロジェクト';
  try{
   if(typeof navigator==='undefined'||!navigator.mediaSession||typeof MediaMetadata!=='function')return;
   navigator.mediaSession.metadata=new MediaMetadata({title:'GarageBandプロジェクト',artist:'',album:'',artwork:[{src:new URL('./audio/bgm/now-playing-square.jpg',location.href).href,sizes:'128x128',type:'image/jpeg'}]});
   linkBaseMusicMediaOwner=api;navigator.mediaSession.playbackState='playing';
  }catch{}
 }
 function clearMetadata(){
  if(linkBaseMusicMediaOwner!==api)return;
  try{if(typeof navigator!=='undefined'&&navigator.mediaSession){navigator.mediaSession.metadata=null;navigator.mediaSession.playbackState='none';}}catch{}
  linkBaseMusicMediaOwner=null;
 }
 const emit=type=>{for(const fn of listeners.get(type)||[])fn({type,target:api});};
 for(const type of ['timeupdate','loadedmetadata','ended','pause','error'])native.addEventListener(type,()=>{
  if(type==='pause'&&linkBaseMusicMediaOwner===api){try{navigator.mediaSession.playbackState='paused';}catch{}}
  if(type==='ended'||type==='error')clearMetadata();
  emit(type);
 });
 native.addEventListener('playing',()=>{if(desiredPlaying)publishMetadata();else native.pause();});native.addEventListener('emptied',clearMetadata);
 const api={
  get src(){return src;},set src(value){serial++;desiredPlaying=false;src=String(value);native.src=src;},
  get duration(){return native.duration;},
  get currentTime(){return Number(native.currentTime)||0;},
  set currentTime(value){native.currentTime=Math.max(0,Number(value)||0);},
  get volume(){return native.volume;},set volume(value){native.volume=Math.max(0,Math.min(1,Number(value)||0));},
  get loop(){return native.loop;},set loop(value){native.loop=!!value;},
  get preload(){return native.preload;},set preload(value){native.preload=value;},
  get paused(){return native.paused;},
  addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);},
  removeAttribute(name){if(name==='src'){serial++;desiredPlaying=false;clearMetadata();src='';}native.removeAttribute(name);},
  load(){native.load();},
  pause(){serial++;desiredPlaying=false;native.pause();},
  async play(){
   try{if(typeof navigator!=='undefined'&&navigator.audioSession)navigator.audioSession.type='auto';}catch{}
   native.title='GarageBandプロジェクト';if(src&&native.src!==src)native.src=src;
   const own=++serial;desiredPlaying=true;
   try{await native.play();}catch(error){if(own===serial)desiredPlaying=false;throw error;}
   if(own===serial&&desiredPlaying)publishMetadata();else if(!desiredPlaying)native.pause();
  },
  dispose(){serial++;desiredPlaying=false;native.pause();clearMetadata();src='';native.removeAttribute('src');native.load();listeners.clear();}
 };
 return api;
}

function sortLinkBaseMusicTracks(tracks){
 return [...tracks].sort((a,b)=>(Number(a.sort_order)||Number(a.slot)||10001)-(Number(b.sort_order)||Number(b.slot)||10001)||(Number(a.slot)||10001)-(Number(b.slot)||10001));
}

/* Aggregate playback statistics; recording errors never interrupt audio. */
function createLinkBaseMusicStats({rpc,admin=false,host,onCounts=()=>{}}) {
 let totals=new Map(),epoch=0,loading=false,clearAnalytics=()=>{};
 const number=value=>Math.max(0,Number(value)||0).toLocaleString('ja-JP');
 async function refresh(){const own=epoch;if(loading)return;loading=true;try{const data=await rpc('counts');if(own!==epoch)return;if(Array.isArray(data)){totals=new Map(data.map(row=>[row.path,Number(row.total)||0]));onCounts();}}catch{}finally{if(own===epoch)loading=false;}}
 async function record(path,playId){const own=epoch;try{const data=await rpc('record',{path,playId});if(own!==epoch)return;if(data.path===path&&Number.isFinite(Number(data.total))){totals.set(path,Number(data.total));onCounts();}}catch{/* Offline/auth failures must not interrupt playback. */}}
 function reset(){epoch++;loading=false;totals.clear();clearAnalytics();onCounts();}
 const text=path=>totals.has(path)?number(totals.get(path))+'回再生':'再生回数：—';
 if(admin&&host){
  const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
  const section=el('details'),summary=el('summary','再生回数・分析');section.className='lb-music-analytics';section.append(summary);
  const tools=el('div'),period=el('select'),update=el('button','分析を更新'),body=el('div'),status=el('p','利用者による再生を集計します。管理者の試聴は含みません。');tools.className='lb-analytics-tools';update.type='button';period.setAttribute('aria-label','再生分析の期間');for(const days of [7,30,90]){const o=el('option','過去'+days+'日');o.value=String(days);period.append(o);}period.value='30';tools.append(period,update);section.append(tools,status,body);host.append(section);
  let serial=0;clearAnalytics=()=>{serial++;body.replaceChildren();section.open=false;update.disabled=false;};
  async function analyze(){const own=epoch,id=++serial;update.disabled=true;status.textContent='集計中…';try{const data=await rpc('analytics',{days:Number(period.value)});if(own!==epoch||id!==serial)return;body.replaceChildren();const total=data.tracks.reduce((n,t)=>n+Number(t.total),0),today=data.tracks.reduce((n,t)=>n+Number(t.today),0),range=data.tracks.reduce((n,t)=>n+Number(t.period),0);const metrics=el('p','累計 '+number(total)+'回 ／ 今日 '+number(today)+'回 ／ 選択期間 '+number(range)+'回');metrics.className='lb-analytics-metrics';body.append(metrics);
   const table=el('table'),thead=el('thead'),head=el('tr');for(const title of ['曲名','公開状態','累計','今日','期間内','最終再生'])head.append(el('th',title));thead.append(head);table.append(thead);const tbody=el('tbody');for(const track of data.tracks){const row=el('tr');for(const value of [track.title,track.published?'公開中':'非公開',number(track.total),number(track.today),number(track.period),track.last_played?new Date(track.last_played).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'}):'未再生'])row.append(el('td',value));tbody.append(row);}table.append(tbody);const wrap=el('div');wrap.className='lb-analytics-table';wrap.append(table);body.append(wrap,el('h3','日別の再生回数'));
   const daily=el('div'),peak=Math.max(1,...data.daily.map(d=>Number(d.plays)));daily.className='lb-analytics-daily';for(const day of data.daily){const row=el('div'),label=el('span',day.day),bar=el('progress'),count=el('span',number(day.plays)+'回');bar.max=peak;bar.value=Number(day.plays);bar.setAttribute('aria-label',day.day+' の再生回数');row.append(label,bar,count);daily.append(row);}body.append(daily);status.textContent='日本時間で集計。期間内の再生回数が多い順です。記録開始以降のデータを表示しています。';
  }catch(error){if(own===epoch&&id===serial)status.textContent='集計できませんでした：'+error.message;}finally{if(id===serial)update.disabled=false;}}
  update.onclick=()=>void analyze();period.onchange=()=>void analyze();section.ontoggle=()=>{if(section.open)void analyze();};
 }
 return {refresh,record,reset,text};
}

/* Visitor music player. No autoplay; playlists stay in this browser's IndexedDB. */
function setupLinkBaseVisitorMusic({getToken,getIdentity,issueSession,host=null}) {
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const button=(text,action)=>{const n=el('button',text,'btn');n.type='button';n.onclick=action;return n;};
 const panel=host||el('section',undefined,'lb-music-library');if(host)panel.classList.add('lb-music-library');else{panel.id='visitorMusicPanel';window.mountLinkBaseVisitorPanel(panel,'曲','visitorMusicTab');}
 const audio=createLinkBaseMusicAudio();audio.preload='none';audio.volume=.25;audio.loop=false;
 let occurrence=null;
 let tracks=[],queue=[],index=-1,playing=false,repeat='off',shuffle=false,view='songs',query='',activeList='',lists=[],session=null,sessionToken='',tokenNow=getToken(),generation=0,request=0,alive=true,loading=false,loaded=false,db=null;
 let customOrder=[], orderEditor, editingKey;
 const head=el('div',undefined,'lb-music-heading'),title=el('h2',host?'曲 / 聴く':'曲'),total=el('span','','lb-music-count');
 head.append(title,total,button('一覧を更新',()=>void refresh()),button('リンク一覧に戻る',()=>panel.close()));
 const now=el('div',undefined,'lb-player-now'),nowLabel=el('small','BGMはオフです'),nowTitle=el('strong','曲を選んでください');now.append(nowLabel,nowTitle);
 const play=button('再生',()=>void toggle()),prev=button('前の曲',()=>void step(-1)),next=button('次の曲',()=>void step(1)),repeatButton=button('リピート：オフ',cycleRepeat),shuffleButton=button('シャッフル：オフ',toggleShuffle);
 const controls=el('div',undefined,'lb-player-controls');controls.append(prev,play,next,shuffleButton,repeatButton);
 const seek=el('input'),clock=el('output','0:00 / 0:00'),volume=el('input'),volumeLabel=el('label','音量'),volumeValue=el('output','25%');
 seek.type='range';seek.min='0';seek.max='1000';seek.value='0';seek.disabled=true;seek.setAttribute('aria-label','再生位置');
 seek.oninput=()=>{if(Number.isFinite(audio.duration)&&audio.duration>0)audio.currentTime=Number(seek.value)/1000*audio.duration;};
 volume.type='range';volume.min='0';volume.max='100';volume.value='25';volume.setAttribute('aria-label','音量');volume.oninput=()=>{audio.volume=Number(volume.value)/100;volumeValue.textContent=volume.value+'%';};volumeLabel.append(volume,volumeValue);
 const progress=el('div',undefined,'lb-player-progress');progress.append(seek,clock,volumeLabel);
 const player=el('section',undefined,'lb-player');player.setAttribute('aria-label','音楽プレーヤー');player.append(now,controls,progress);
 const status=el('p','再生ボタンを押すまで音は流れません。','lb-music-status');status.setAttribute('role','status');
 const search=el('input');search.type='search';search.placeholder='曲名を検索';search.setAttribute('aria-label','曲名を検索');search.oninput=()=>{query=search.value;render();};
 const tabs=el('div',undefined,'lb-music-tabs'),tabButtons=new Map();for(const [key,name]of [['songs','すべての曲'],['requested','リクエストがあった曲'],['playlists','プレイリスト'],['queue','キュー']]){const b=button(name,()=>{view=key;render();});tabs.append(b);tabButtons.set(key,b);}
 const editOrder=button('曲順をカスタマイズ',openOrderEditor);
 editOrder.setAttribute('aria-haspopup','dialog');
 const content=el('div',undefined,'lb-music-content');panel.append(head,player,status,search,tabs,editOrder,content);
 const entry=document.getElementById(host?'sideAdminListen':'visitorMusicTab');if(entry)entry.onclick=()=>{syncLogin();panel.showModal();updateTime();void refresh();};
 function pathUrl(path){if(typeof path!=='string'||path.length>500||!/^.+\.mp3$/i.test(path)||/(^\/|(^|\/)\.\.(\/|$)|[\\?#:]|[\u0000-\u001f])/.test(path))throw Error('曲のパスが不正です。');return new URL(path.split('/').map(encodeURIComponent).join('/'),new URL('./',location.href)).href;}
 const stats=createLinkBaseMusicStats({rpc:(op,payload={})=>musicRpc(op,payload,true),onCounts:()=>{for(const row of content.querySelectorAll('[data-track]')){const count=row.querySelector('.lb-track-plays');if(count)count.textContent=stats.text(row.dataset.track);}}});
 function find(path){return tracks.find(t=>t.path===path);}
 function orderKey(){
  const identity=getToken() && getIdentity?.();
  return identity ? 'linkBaseMusicOrderV1:'+(host?'admin:':'visitor:')+identity : null;
 }
 function readOrder(){
  const key=orderKey();
  customOrder=[];
  if(!key)return;
  try{
   const value=JSON.parse(localStorage.getItem(key));
   if(Array.isArray(value))customOrder=value.filter(path=>typeof path==='string');
  }catch{/* Use the catalog order if storage is unavailable. */}
 }
 function orderedTracks(){
  if(!customOrder.length)return tracks;
  const positions=new Map(customOrder.map((path,i)=>[path,i]));
  return [...tracks].sort((a,b)=>(positions.get(a.path)??positions.size)-(positions.get(b.path)??positions.size));
 }
 function orderItems(items){return items.map(track=>({id:track.path,label:track.title}));}
 function openOrderEditor(){
  editingKey=orderKey();
  if(!editingKey){message('曲順を保存するにはログインしてください。');return;}
  if(!orderEditor)orderEditor=window.createLinkBaseOrderDialog({
   id:'musicOrderTitle',title:'曲順をカスタマイズ',
   hint:'取っ手をドラッグするか、上下ボタンで曲を移動できます。曲順はこのブラウザに保存されます。',
   getDefaults:()=>orderItems(tracks),
   onSave(items){
    if(editingKey!==orderKey()){orderEditor.close();return;}
    const paths=items.map(item=>item.id);
    const isDefault=paths.length===tracks.length && paths.every((path,i)=>path===tracks[i].path);
    try{
     if(isDefault)localStorage.removeItem(editingKey);
     else localStorage.setItem(editingKey,JSON.stringify(paths));
    }catch{throw Error('曲順を保存できませんでした。ブラウザの保存設定を確認してください。');}
    customOrder=isDefault?[]:paths;
    render();
   }
  });
  orderEditor.open(orderItems(orderedTracks()));
 }
 window.addEventListener('storage',event=>{
  if(event.key===null||event.key===orderKey()){readOrder();render();}
 });
 function current(){return find(queue[index]);}
 function message(text){status.textContent=text;}
 const pauseOther=event=>{if(event.detail!==audio)pause();};window.addEventListener('linkbase-music-start',pauseOther);
 function pause(text){request++;audio.pause();playing=false;if(text)message(text);sync();}
 async function start(){const track=current(),token=getToken(),own=generation,id=++request;if(!track||!token)return;try{const url=pathUrl(track.path);if(audio.src!==url){audio.src=url;}window.dispatchEvent?.(new CustomEvent('linkbase-music-start',{detail:audio}));await audio.play();if(id!==request)return;if(!alive||token!==getToken()||own!==generation){audio.pause();return;}playing=true;if(!occurrence||occurrence.path!==track.path)occurrence={path:track.path,id:crypto.randomUUID(),counted:false};if(!occurrence.counted){occurrence.counted=true;void stats.record(track.path,occurrence.id);}message(track.title+' を再生中');sync();}catch(error){if(id!==request)return;pause(error.name==='NotAllowedError'?'再生ボタンを押して開始してください。':'この曲を再生できませんでした。');}}
 function choose(paths,position){pause();occurrence=null;queue=paths.filter(p=>find(p));index=Math.min(position,queue.length-1);if(shuffle)shuffleRest();render();void start();}
 async function toggle(){if(playing){pause('一時停止しました。');return;}if(!current()){occurrence=null;queue=orderedTracks().map(t=>t.path);index=queue.length?0:-1;if(shuffle)shuffleRest();}await start();}
 async function step(direction,ended=false){if(!queue.length)return;if(ended&&repeat==='one'){occurrence=null;audio.currentTime=0;await start();return;}let target=index+direction;if(target<0){if(audio.currentTime>3){audio.currentTime=0;return;}target=repeat==='all'?queue.length-1:0;}if(target>=queue.length){if(repeat==='all')target=0;else{pause('キューの最後まで再生しました。');occurrence=null;audio.currentTime=0;return;}}pause();occurrence=null;index=target;audio.currentTime=0;sync();if(view==='queue')render();await start();}
 function cycleRepeat(){repeat=repeat==='off'?'all':repeat==='all'?'one':'off';repeatButton.textContent='リピート：'+({off:'オフ',all:'全曲',one:'1曲'}[repeat]);repeatButton.setAttribute('aria-pressed',String(repeat!=='off'));}
 function shuffleRest(){for(let i=queue.length-1;i>index+1;i--){const j=index+1+Math.floor(Math.random()*(i-index));[queue[i],queue[j]]=[queue[j],queue[i]];}}
 function toggleShuffle(){shuffle=!shuffle;if(shuffle)shuffleRest();shuffleButton.textContent='シャッフル：'+(shuffle?'オン':'オフ');shuffleButton.setAttribute('aria-pressed',String(shuffle));if(view==='queue')render();}
 function enqueue(path,first=false){if(queue.length>=200){message('キューは200曲までです。');return;}if(!find(path))return;if(first)queue.splice(Math.max(0,index+1),0,path);else queue.push(path);if(index<0)index=0;message(find(path).title+(first?' を次に再生します。':' をキューに追加しました。'));sync();if(view==='queue')render();}
 function removeQueue(position){const wasCurrent=position===index;if(wasCurrent){occurrence=null;pause('キューから削除しました。');}queue.splice(position,1);if(position<index)index--;else if(index>=queue.length)index=queue.length-1;if(wasCurrent){audio.removeAttribute('src');audio.load();}render();sync();}
 function moveQueue(position,delta){const target=position+delta;if(target<0||target>=queue.length)return;[queue[position],queue[target]]=[queue[target],queue[position]];if(index===position)index=target;else if(index===target)index=position;render();}
 function sync(){const t=current();nowTitle.textContent=t?.title||'曲を選んでください';nowLabel.textContent=playing?'再生中':'BGMはオフ／一時停止中';play.textContent=playing?'一時停止':'再生';play.disabled=!tracks.length;prev.disabled=next.disabled=!queue.length;total.textContent=loaded?'公開中 '+tracks.length+'曲':'読み込み中';for(const row of content.querySelectorAll('[data-track]')){const active=playing&&row.dataset.track===queue[index]&&(row.dataset.queueIndex===undefined||Number(row.dataset.queueIndex)===index);row.classList.toggle('is-playing',active);const b=row.querySelector('[data-play]');if(b){b.textContent=active?'一時停止':'再生';b.setAttribute('aria-pressed',String(active));}}}
 const normalized=text=>String(text).normalize('NFKC').toLocaleLowerCase('ja');
 function matching(track){return !query||normalized(track.title).includes(normalized(query.trim()));}
 function trackRow(track,position,paths,queuePosition=null){const row=el('div',undefined,'lb-library-track');row.dataset.track=track.path;if(queuePosition!==null)row.dataset.queueIndex=String(queuePosition);const name=el('strong',track.title),number=el('span',String(position+1).padStart(2,'0'),'lb-track-number'),action=button('再生',()=>{if(queue[index]===track.path&&(queuePosition===null||queuePosition===index)){if(playing)pause('一時停止しました。');else void start();return;}if(queuePosition!==null){pause();occurrence=null;index=queuePosition;audio.currentTime=0;void start();sync();}else choose(paths,position);});name.append(el('small',stats.text(track.path),'lb-track-plays'));if(track.requested)name.append(el('small','リクエスト曲','lb-track-requested'));action.dataset.play='true';action.setAttribute('aria-label',track.title+' を再生');const menu=el('details',undefined,'lb-track-menu'),summary=el('summary','…');summary.setAttribute('aria-label',track.title+' のその他の操作');summary.title='その他の操作';menu.append(summary);
 if(queuePosition===null){menu.append(button('次に再生',()=>{enqueue(track.path,true);menu.open=false;}),button('キューに追加',()=>{enqueue(track.path);menu.open=false;}));}else{const up=button('上へ',()=>moveQueue(queuePosition,-1)),down=button('下へ',()=>moveQueue(queuePosition,1));up.disabled=queuePosition===0;down.disabled=queuePosition===queue.length-1;menu.append(up,down,button('キューから削除',()=>removeQueue(queuePosition)));}
 const addLabel=el('label','プレイリストに追加'),destination=el('select');destination.setAttribute('aria-label',track.title+' の追加先プレイリスト');destination.append(el('option','追加先を選択'));for(const list of lists){const option=el('option',list.name);option.value=list.id;destination.append(option);}destination.onchange=()=>{const list=lists.find(l=>l.id===destination.value);if(list){if(!list.paths.includes(track.path)){list.paths.push(track.path);saveLists();}message(list.name+' に追加しました。');}destination.selectedIndex=0;menu.open=false;};destination.disabled=!lists.length;addLabel.append(destination);menu.append(addLabel);
 if(view==='playlists'&&activeList){menu.append(button('プレイリストから外す',()=>{const list=lists.find(l=>l.id===activeList);if(list){list.paths=list.paths.filter(p=>p!==track.path);saveLists();render();}}));}row.append(number,name,action,menu);return row;}
 function render(){editOrder.hidden=view!=='songs';editOrder.disabled=tracks.length<2;for(const [key,b]of tabButtons)b.setAttribute('aria-pressed',String(view===key));content.replaceChildren();if(view==='playlists')renderLists();else if(view==='queue'){const bar=el('div',undefined,'lb-library-toolbar');bar.append(el('h3','再生キュー（'+queue.length+'曲）'),button('キューを空にする',()=>{pause('キューを空にしました。');occurrence=null;queue=[];index=-1;audio.removeAttribute('src');audio.load();render();}));content.append(bar);queue.forEach((path,i)=>{const track=find(path);if(track&&matching(track))content.append(trackRow(track,i,queue,i));});if(!queue.length)content.append(el('p','曲の「…」からキューに追加できます。'));}else{const shown=orderedTracks().filter(t=>matching(t)&&(view!=='requested'||t.requested));const paths=shown.map(t=>t.path);for(const [i,track]of shown.entries())content.append(trackRow(track,i,paths));if(!shown.length)content.append(el('p',loaded?(tracks.length?(view==='requested'?'該当するリクエスト曲はありません。':'一致する曲がありません。'):'現在、公開されている曲はありません。'):'曲を読み込んでいます…'));}sync();}
 function renderLists(){const form=el('form',undefined,'lb-library-toolbar'),name=el('input'),create=el('button','作成','btn');create.type='submit';name.placeholder='新しいプレイリスト名';name.maxLength=80;name.required=true;name.setAttribute('aria-label','新しいプレイリスト名');form.append(name,create);form.onsubmit=e=>{e.preventDefault();if(!name.value.trim())return;if(lists.length>=50){message('プレイリストは50個までです。');return;}const list={id:crypto.randomUUID(),name:name.value.trim(),paths:[]};lists.push(list);activeList=list.id;saveLists();render();};content.append(form,el('small','プレイリストはこのブラウザに保存されます。'));
 const chooser=el('select');chooser.setAttribute('aria-label','プレイリストを選択');for(const list of lists){const o=el('option',list.name+'（'+list.paths.filter(p=>find(p)).length+'曲）');o.value=list.id;chooser.append(o);}if(!lists.some(l=>l.id===activeList))activeList=lists[0]?.id||'';chooser.value=activeList;chooser.onchange=()=>{activeList=chooser.value;render();};if(!lists.length){content.append(el('p','プレイリストを作成し、曲の「…」から追加してください。'));return;}content.append(chooser);
 const list=lists.find(l=>l.id===activeList),bar=el('div',undefined,'lb-library-toolbar'),rename=el('input');rename.value=list.name;rename.maxLength=80;rename.setAttribute('aria-label','プレイリスト名');const available=list.paths.filter(p=>find(p));const startList=button('すべて再生',()=>choose(available,0));startList.disabled=!available.length;bar.append(startList,button('キューに追加',()=>{for(const path of available)enqueue(path);}),rename,button('名前を保存',()=>{if(rename.value.trim()){list.name=rename.value.trim();saveLists();render();}}));
 const deletion=el('details'),summary=el('summary','プレイリストを削除');deletion.append(summary,el('p','「'+list.name+'」を削除しますか？曲のファイルは削除されません。'),button('削除する',()=>{lists=lists.filter(l=>l.id!==activeList);activeList='';saveLists();render();}));content.append(bar,deletion);available.forEach((path,i)=>{const track=find(path);if(matching(track))content.append(trackRow(track,i,available));});if(!available.length)content.append(el('p','再生できる曲がありません。非公開になった曲は表示されません。'));}
 function time(value){if(!Number.isFinite(value)||value<0)return '0:00';return Math.floor(value/60)+':'+String(Math.floor(value%60)).padStart(2,'0');}
 function updateTime(){
  if(document.hidden||!panel.open)return;
  const duration=audio.duration,disabled=!Number.isFinite(duration)||duration<=0;
  const value=disabled?'0':String(Math.round(audio.currentTime/duration*1000));
  const label=time(audio.currentTime)+' / '+time(duration);
  if(seek.disabled!==disabled)seek.disabled=disabled;
  if(seek.value!==value)seek.value=value;
  if(clock.textContent!==label)clock.textContent=label;
 }
 const onVisibilityChange=()=>{if(!document.hidden)updateTime();};
 document.addEventListener('visibilitychange',onVisibilityChange);
 audio.addEventListener('timeupdate',updateTime);audio.addEventListener('loadedmetadata',updateTime);audio.addEventListener('ended',()=>{playing=false;void step(1,true);});audio.addEventListener('error',()=>pause('このMP3を再生できませんでした。'));audio.addEventListener('pause',()=>{if(playing){playing=false;sync();}});
 async function musicRpc(operation,payload={},analytics=false){const token=getToken();if(!token)throw Error('ログインしてください。');const own=generation,valid=()=>token===getToken()&&own===generation;let credentials=sessionToken===token?session:null;if(!credentials||Number(credentials.expiresAt)<Date.now()+15000){credentials=await issueSession();if(!valid())throw Error('ログインが変更されました。');session=credentials;sessionToken=token;}if(!valid())throw Error('ログインが変更されました。');if(!credentials?.enabled)throw Error('曲の設定に接続できません。');const url=location.hostname.endsWith('github.io')?credentials.url+'/rest/v1/rpc/link_base_bgm_api':'/chat-api/rest/v1/rpc/link_base_bgm_api';const response=await fetch(analytics?url.replace('link_base_bgm_api','link_base_bgm_plays_api'):url,{method:'POST',headers:{apikey:credentials.key,Authorization:'Bearer '+credentials.token,'Content-Type':'application/json'},body:JSON.stringify({operation,payload}),signal:AbortSignal.timeout(15000)});const data=await response.json();if(!response.ok)throw Error(data.message||'曲一覧を取得できませんでした。');if(!valid())throw Error('ログインが変更されました。');return data;}
 async function catalog(){const data=await musicRpc('list');if(!Array.isArray(data))throw Error('曲一覧の形式が不正です。');return sortLinkBaseMusicTracks(data.filter(t=>{try{pathUrl(t.path);return t.published&&typeof t.title==='string';}catch{return false;}})).slice(0,100);}
 async function refresh(){if(!getToken())return;if(loading)return;loading=true;const own=generation;try{const data=await catalog();if(own!==generation||!alive)return;void stats.refresh();if(loaded&&JSON.stringify(tracks)===JSON.stringify(data)){sync();return;}orderEditor?.close();const old=queue[index];tracks=data;loaded=true;const before=queue.slice(0,index).filter(p=>find(p)).length;queue=queue.filter(p=>find(p));if(old&&!find(old)){pause('再生中の曲の公開が終了しました。');index=-1;audio.removeAttribute('src');audio.load();}else index=old?before:-1;render();}catch(error){if(own===generation)message(error.message);}finally{if(own===generation)loading=false;}}
 async function openStore(){try{db=await new Promise((resolve,reject)=>{const r=indexedDB.open('link-base-music-library',1);r.onupgradeneeded=()=>r.result.createObjectStore('settings');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('保存先が使用中です。'));});const saved=await new Promise((resolve,reject)=>{const r=db.transaction('settings').objectStore('settings').get('playlists');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});if(Array.isArray(saved)&&!lists.length)lists=saved.slice(0,50).filter(l=>typeof l.id==='string'&&typeof l.name==='string'&&Array.isArray(l.paths)).map(l=>({id:l.id,name:l.name.slice(0,80),paths:[...new Set(l.paths.filter(p=>typeof p==='string'))].slice(0,200)}));render();}catch{message('プレイリストを保存できません。この画面を開いている間は使えます。');}}
 function saveLists(){if(!db){message('このブラウザでは保存できません。プレイリストは今回のみ有効です。');return;}try{const tx=db.transaction('settings','readwrite');tx.objectStore('settings').put(lists,'playlists');tx.onerror=()=>message('プレイリストを保存できませんでした。');}catch{message('プレイリストを保存できませんでした。');}}
 function reset(){orderEditor?.close();readOrder();generation++;occurrence=null;stats.reset();loading=false;pause('BGMはオフです。');tracks=[];queue=[];index=-1;loaded=false;session=null;sessionToken='';audio.removeAttribute('src');audio.load();render();if(panel.open)panel.close();}
 function syncLogin(){const token=getToken();if(token!==tokenNow){tokenNow=token;reset();if(token&&!host)void refresh();}}
 const authTimer=setInterval(syncLogin,1000),refreshTimer=setInterval(()=>{if(getToken()&&!document.hidden&&(panel.open||playing))void refresh();},30000);
 bindLinkBaseMusicPageLifecycle(()=>pause(),()=>{alive=false;document.removeEventListener('visibilitychange',onVisibilityChange);pause();audio.dispose();window.removeEventListener?.('linkbase-music-start',pauseOther);clearInterval(authTimer);clearInterval(refreshTimer);db?.close();},()=>{syncLogin();if(getToken()&&(!host||panel.open))void refresh();});readOrder();render();void openStore();if(getToken()&&!host)void refresh();
}

/* Preserve players across the browser's back-forward cache; dispose only on a real page unload. */
function bindLinkBaseMusicPageLifecycle(pause,dispose,restore){
 window.addEventListener('pagehide',event=>{if(event.persisted)pause();else dispose();});
 window.addEventListener('pageshow',event=>{if(event.persisted)restore();});
}

/* One player per page. Playback is always off until the user presses Play. */
window.setupLinkBaseMusic=function({admin=false,getToken,getIdentity,issueSession,uploadMp3}){
 if(!admin)return setupLinkBaseVisitorMusic({getToken,getIdentity,issueSession});
 const make=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;},btn=(text,fn)=>{const node=make('button',text,'btn');node.type='button';node.onclick=fn;return node;};
 const audio=createLinkBaseMusicAudio();audio.preload='none';audio.loop=true;audio.volume=.25;
 let orderDirty=false,orderSaving=false,orderBase=[];let catalogLoaded=false,savingCount=0,visibleCount=20;const pendingSaves=new Set();let playRequest=0;const drafts=new Map();let filesCache=null,filesCachedAt=0;let tracks=[],selected='',playing=false,currentToken='',session=null,sessionToken='',refreshing=false,seq=0,alive=true;
 const panel=admin?document.getElementById('adminMusicPanel'):make('section');
 if(!panel)return;
 const listeningPanel=document.getElementById('adminListeningPanel');if(listeningPanel)setupLinkBaseVisitorMusic({getToken,getIdentity,issueSession,host:listeningPanel});
 const sidebar=document.querySelector('#linksPanel .sidebar');if(!admin){panel.id='visitorMusicPanel';window.mountLinkBaseVisitorPanel(panel,'曲','visitorMusicTab');let entry=document.getElementById('visitorMusicTab');if(entry){entry.onclick=()=>{panel.showModal();void refresh();};}else{entry=btn('曲',()=>{panel.showModal();void refresh();});entry.id='visitorMusicTab';entry.classList.add('side-item');const anchor=sidebar?.querySelector('.sidebar-section');if(anchor)anchor.before(entry);else sidebar?.append(entry);}}
 panel.replaceChildren();const heading=make('div',undefined,'lb-music-heading');heading.append(make('h2','曲 / 管理'));if(!admin)heading.append(btn('リンク一覧に戻る',()=>panel.close()));const count=make('span','','lb-music-count');if(!admin)heading.append(count);panel.append(heading,make('p',admin?'MP3を100曲まで登録できます。曲名を保存し、「この曲を公開」で利用者へ公開できます。':'公開中の曲を一覧から再生できます。BGMは最初オフです。'));
 const player=make('div',undefined,'lb-music-player'),label=make('label','再生するBGM'),select=make('select'),play=btn('再生',toggle),volLabel=make('label','音量'),volume=make('input'),status=make('p',undefined,'lb-music-status'),rows=make('div',undefined,'lb-music-rows');select.setAttribute('aria-label','再生するBGM');select.disabled=true;label.append(select);volume.type='range';volume.min='0';volume.max='100';volume.value='25';volume.setAttribute('aria-label','BGMの音量');volLabel.append(volume);play.disabled=true;status.setAttribute('role','status');const current=make('div',undefined,'lb-music-current'),currentHint=make('small','選択中の曲'),currentName=make('strong','曲を選んでください');current.append(currentHint,currentName);const volumeValue=make('output','25%');volLabel.append(volumeValue);player.append(admin?label:current,play,volLabel);const refreshButton=btn('曲一覧を更新',()=>{if(drafts.size||savingCount){status.textContent='編集中の曲名を保存してから更新してください。';return;}filesCache=null;void refresh();});heading.append(refreshButton);if(!admin){rows.setAttribute('role','list');rows.setAttribute('aria-label','公開中の曲');}panel.append(player,status,rows);status.textContent='BGMはオフです。再生ボタンで開始します。';
 if(admin&&typeof uploadMp3==='function'){
  const box=make('section',undefined,'lb-music-order-tools'),input=make('input'),message=make('p','動画・音声を選ぶとMP3に変換してGitHubへ保存します。'),progress=make('progress'),choose=btn('＋ 曲を追加',()=>input.click());
  input.type='file';input.accept='video/*,audio/*,.mp4,.mov,.webm,.m4a,.mp3,.wav,.aac';input.multiple=true;input.hidden=true;progress.max=100;progress.hidden=true;message.setAttribute('role','status');
  box.append(choose,input,progress,message,make('small','GitHubは公開リポジトリです。非公開設定はサイトの曲一覧にのみ適用されます。自作・配信許可のある音源だけを追加してください。入力1 GiB（1024 MiB）、変換後MP3 24 MiBまで。'));
  player.before(box);
  let uploading=false;
  input.onchange=async()=>{
   const batch=Array.from(input.files||[]);input.value='';if(!batch.length||uploading)return;
   const token=getToken(),own=seq;if(!token||!catalogLoaded||refreshing||savingCount||orderDirty||orderSaving||drafts.size){message.textContent='曲一覧の読み込み・編集中の保存が終わってから追加してください。';return;}
   uploading=true;choose.disabled=true;progress.hidden=false;savingCount++;const errors=[];let completed=0;
   const assertSession=()=>{if(!alive||token!==getToken()||own!==seq)throw Error('ログインが変更されました。');};
   try{
    const converter=await import('./bgm-upload.mjs?v=2');
    for(const [i,file] of batch.entries()){
     assertSession();
     if(tracks.length>=100){errors.push('曲の上限100曲に達しました。');break;}
     const prefix='('+ (i+1)+'/'+batch.length+') '+file.name+'：';
     let uploaded=null;
     try{
      progress.removeAttribute('value');message.textContent=prefix+'変換準備中…';
      const base64=await converter.convertMusicFile(file,(stage,percent)=>{message.textContent=prefix+stage;if(Number.isFinite(percent))progress.value=percent;else progress.removeAttribute('value');});
      assertSession();message.textContent=prefix+'GitHubにアップロード中…';progress.removeAttribute('value');
      uploaded=await uploadMp3(base64,token);assertSession();
      if(!/^audio\/bgm\/upload-[a-f0-9]{64}\.mp3$/.test(uploaded?.path||''))throw Error('GitHubの保存結果が不正です。');
      filesCache=null;
      const existing=(await rpc('list')).find(t=>t.path===uploaded.path);assertSession();
      const title=file.name.replace(/\.[^.]+$/,'').trim().slice(0,80)||'新しい曲';
      const saved=existing||await rpc('save',{path:uploaded.path,title,published:false,requested:false});assertSession();
      tracks=sortLinkBaseMusicTracks([...tracks.filter(t=>t.path!==saved.path),saved]);paint();completed++;
      message.textContent=prefix+'追加完了（サイト反映待ち）';progress.value=100;
     }catch(error){errors.push(file.name+'：'+(uploaded?'GitHub保存済み。曲一覧を更新して登録を確認してください。 ':'')+(error.message||'追加失敗'));if(token!==getToken()||own!==seq)break;}
    }
   }catch(error){errors.push(error.message||'追加失敗');}
   finally{uploading=false;choose.disabled=false;progress.hidden=true;savingCount=Math.max(0,savingCount-1);if(own===seq&&token===getToken()){message.textContent=completed+'曲追加。'+(completed?'再デプロイ完了後に試聴・公開できます。 ':'')+errors.join(' / ');paint();void refresh();}}
  };
 }
 const tools=make('div',undefined,'lb-admin-music-tools'),search=make('input'),filter=make('select'),order=make('select'),summary=make('p','','lb-admin-music-summary'),resultCount=make('p','','lb-admin-music-result'),more=btn('さらに20曲を表示',()=>{visibleCount+=20;renderRows();});
 search.type='search';search.placeholder='曲名・ファイル名で検索';search.setAttribute('aria-label','管理者の曲を検索');filter.setAttribute('aria-label','曲の公開状態で絞り込み');order.setAttribute('aria-label','曲の並び順');
 for(const [value,title]of [['all','すべて'],['public','公開中'],['private','非公開'],['requested','リクエスト曲'],['unregistered','未保存']]){const option=make('option',title);option.value=value;filter.append(option);}filter.value='all';
 for(const [value,title]of [['registered','利用者への表示順'],['title','曲名順'],['updated','更新が新しい順']]){const option=make('option',title);option.value=value;order.append(option);}order.value='registered';
 const changed=()=>{visibleCount=20;renderRows();};search.oninput=changed;filter.onchange=changed;order.onchange=changed;document.getElementById('sideAdminMusic')?.addEventListener('click',()=>void refresh());tools.append(search,filter,order,btn('条件をクリア',()=>{search.value='';filter.value='all';order.value='registered';changed();}));rows.before(summary,tools,resultCount);rows.after(more);
 const orderTools=make('div',undefined,'lb-music-order-tools'),orderHint=make('p','登録済みの曲を「上へ」「下へ」で移動し、表示順を保存してください。'),saveOrder=btn('表示順を保存',()=>void persistOrder()),cancelOrder=btn('並べ替えを取り消す',cancelReorder);
 orderTools.append(orderHint,saveOrder,cancelOrder);tools.after(orderTools);
 function syncOrder(){saveOrder.disabled=!orderDirty||orderSaving||savingCount>0;cancelOrder.disabled=!orderDirty||orderSaving;orderHint.textContent=orderSaving?'表示順を保存中…':orderDirty?'未保存の表示順です。「表示順を保存」で利用者画面に反映します。':'登録済みの曲を「上へ」「下へ」で移動し、表示順を保存してください。';}
 function moveTrack(path,delta){
  if(orderSaving||savingCount||refreshing||drafts.size)return;
  if(order.value!=='registered'||search.value.trim()||filter.value!=='all'){status.textContent='条件をクリアして「利用者への表示順」で並べ替えてください。';return;}
  const registered=tracks.filter(t=>t.slot!=null),from=registered.findIndex(t=>t.path===path),to=from+delta;
  if(from<0||to<0||to>=registered.length)return;
  if(!orderDirty)orderBase=registered.map(t=>t.path);
  [registered[from],registered[to]]=[registered[to],registered[from]];
  tracks=[...registered,...tracks.filter(t=>t.slot==null)];orderDirty=true;paint();
 }
 function cancelReorder(){if(orderSaving)return;const positions=new Map(orderBase.map((p,i)=>[p,i]));tracks.sort((a,b)=>(positions.get(a.path)??10001)-(positions.get(b.path)??10001));orderDirty=false;orderBase=[];paint();}
 async function persistOrder(){
  if(!orderDirty||orderSaving||savingCount||refreshing)return;
  if(drafts.size){status.textContent='曲名の編集を保存してから並べ替えてください。';return;}
  const token=getToken(),own=seq,paths=tracks.filter(t=>t.slot!=null).map(t=>t.path);orderSaving=true;renderRows();
  try{
   const saved=await rpc('reorder',{paths,base_paths:orderBase});
   if(token!==getToken()||own!==seq)return;
   if(!Array.isArray(saved))throw Error('保存結果を確認できませんでした。');
   const known=new Set(saved.map(t=>t.path));tracks=[...sortLinkBaseMusicTracks(saved),...tracks.filter(t=>!known.has(t.path))];orderDirty=false;orderBase=[];status.textContent='表示順を保存しました。利用者の曲一覧に反映されます。';
  }catch(error){if(own===seq)status.textContent='表示順を保存できませんでした：'+error.message;}
  finally{if(own===seq){orderSaving=false;paint();}}
 }
 const adminStats=createLinkBaseMusicStats({rpc:(op,payload={})=>rpc(op,payload,true),admin:true,host:panel});
 const stopOther=event=>{if(event.detail!==audio)stop();};window.addEventListener('linkbase-music-start',stopOther);
 function stop(message){playRequest++;playing=false;audio.pause();play.textContent='再生';if(message)status.textContent=message;syncPlayback();}
 function urlFor(path){if(typeof path!=='string'||path.length>500||!/^.+\.mp3$/i.test(path)||/(^\/|(^|\/)\.\.(\/|$)|[\\?#:]|[\u0000-\u001f])/.test(path))throw Error('曲のパスが不正です。');return new URL(path.split('/').map(encodeURIComponent).join('/'),new URL('./',location.href)).href;}
 async function rpc(operation,payload={},analytics=false){const token=getToken();if(!token)throw Error('ログインしてください。');const own=seq,valid=()=>token===getToken()&&own===seq;let credentials=sessionToken===token?session:null;if(!credentials||Number(credentials.expiresAt)<Date.now()+15000){credentials=await issueSession();if(!valid())throw Error('ログインが変更されました。');session=credentials;sessionToken=token;}if(!valid())throw Error('ログインが変更されました。');if(!credentials?.enabled)throw Error('曲の設定に接続できません。');const path=location.hostname.endsWith('github.io')?credentials.url+'/rest/v1/rpc/link_base_bgm_api':'/chat-api/rest/v1/rpc/link_base_bgm_api';const response=await fetch(analytics?path.replace('link_base_bgm_api','link_base_bgm_plays_api'):path,{method:'POST',headers:{apikey:credentials.key,Authorization:'Bearer '+credentials.token,'Content-Type':'application/json'},body:JSON.stringify({operation,payload}),signal:AbortSignal.timeout(15000)});const data=await response.json();if(!response.ok)throw Error(data.message||'曲の設定に失敗しました。');if(!valid())throw Error('ログインが変更されました。');return data;}
 async function discover(){if(filesCache&&Date.now()-filesCachedAt<300000)return filesCache;const ref=document.querySelector('meta[name="bgm-github-ref"]')?.content||'main';const [manifest,tree]=await Promise.allSettled([fetch('./audio/bgm/playlist.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error();return r.json();}),fetch('https://api.github.com/repos/morigu812-svg/My-Links/git/trees/'+encodeURIComponent(ref)+'?recursive=1').then(r=>{if(!r.ok)throw Error();return r.json();})]);const names=new Map(),fallback=[];if(manifest.status==='fulfilled'&&Array.isArray(manifest.value)){for(const item of manifest.value.slice(0,100)){try{const file=new URL(item.src,new URL('./audio/bgm/',location.href)),base=new URL('./',location.href);if(file.origin!==base.origin||!file.pathname.startsWith(base.pathname))continue;const path=decodeURIComponent(file.pathname.slice(base.pathname.length));urlFor(path);names.set(path,String(item.title||'BGM').slice(0,80));fallback.push({path,title:String(item.title||'BGM').slice(0,80),published:false});}catch{}}}const found=tree.status==='fulfilled'&&Array.isArray(tree.value.tree)?tree.value.tree.filter(t=>t.type==='blob'&&/\.mp3$/i.test(t.path)).sort((a,b)=>Number(b.path.startsWith('audio/bgm/'))-Number(a.path.startsWith('audio/bgm/'))||a.path.localeCompare(b.path)):[];filesCachedAt=Date.now();return filesCache=found.length?found.slice(0,100).map(t=>({path:t.path,title:(names.get(t.path)||t.path.split('/').at(-1).replace(/\.mp3$/i,'')).slice(0,80),published:false})):fallback;}
 function paint(){
  const previous=selected;
  select.replaceChildren();
  for(const track of tracks){const option=make('option',track.title);option.value=track.path;select.append(option);}
  if(!tracks.some(t=>t.path===selected))selected=tracks[0]?.path||'';
  select.value=selected;select.disabled=!tracks.length;play.disabled=!tracks.length;
  if(previous&&previous!==selected)stop('選択中の曲は一覧から外れました。BGMはオフです。');
  summary.textContent='登録 '+tracks.filter(t=>t.slot!=null).length+'/100曲 ・ 公開 '+tracks.filter(t=>t.published).length+'曲 ・ リクエスト '+tracks.filter(t=>t.requested).length+'曲';
  renderRows();
 }
 function renderRows(){
  syncOrder();
  const term=search.value.normalize('NFKC').toLocaleLowerCase('ja').trim();
  let filtered=tracks.filter(t=>(!term||String(drafts.get(t.path)??t.title).normalize('NFKC').toLocaleLowerCase('ja').includes(term)||t.path.toLocaleLowerCase('ja').includes(term))&&(filter.value==='all'||filter.value==='public'&&t.published||filter.value==='private'&&!t.published||filter.value==='requested'&&t.requested||filter.value==='unregistered'&&t.slot==null));
  if(order.value==='title')filtered=[...filtered].sort((a,b)=>a.title.localeCompare(b.title,'ja'));
  if(order.value==='updated')filtered=[...filtered].sort((a,b)=>String(b.updated_at||'').localeCompare(String(a.updated_at||'')));
  rows.replaceChildren();
  const visible=filtered.slice(0,visibleCount);
  resultCount.textContent=visible.length+' / '+filtered.length+'曲を表示（全'+tracks.length+'曲）';
  more.hidden=visible.length>=filtered.length;
  for(const track of visible){
   const row=make('section',undefined,'lb-music-row'),name=make('input'),file=make('small',track.path),state=make('span',(track.published?'公開中':'非公開')+(track.requested?' ・ リクエスト':'')+(track.slot==null?' ・ 未保存':''),'lb-music-state');
   row.dataset.track=track.path;
   name.value=drafts.get(track.path)??track.title;
   name.oninput=()=>{drafts.set(track.path,name.value);save.textContent='名前を保存*';};
   name.maxLength=80;name.setAttribute('aria-label',track.title+' の曲名');file.title=track.path;
   const save=btn('名前を保存',()=>persist(track,name,track.published,!!track.requested,save,publish,requestButton)),publish=btn(track.published?'公開を停止':'この曲を公開',()=>persist(track,name,!track.published,!!track.requested,save,publish,requestButton)),requestButton=btn(track.requested?'リクエスト曲から外す':'リクエスト曲にする',()=>persist(track,name,track.published,!track.requested,save,publish,requestButton));
   if(drafts.has(track.path))save.textContent='名前を保存*';
   requestButton.setAttribute('aria-pressed',String(!!track.requested));
   const preview=btn('試聴',()=>{if(playing&&selected===track.path){stop('BGMはオフです。');return;}stop();selected=track.path;select.value=selected;void toggle();});preview.classList.add('lb-admin-preview');preview.dataset.path=track.path;preview.setAttribute('aria-label',track.title+' を試聴');
   if(pendingSaves.has(track.path)){name.disabled=true;save.disabled=publish.disabled=requestButton.disabled=true;}row.append(name,state,file,save,publish,requestButton,preview);
   const registered=tracks.filter(t=>t.slot!=null),position=registered.findIndex(t=>t.path===track.path),moves=make('div',undefined,'lb-music-order-controls'),rank=make('span',position<0?'保存すると並べ替えできます':'表示順 '+(position+1)),up=btn('↑ 上へ',()=>moveTrack(track.path,-1)),down=btn('↓ 下へ',()=>moveTrack(track.path,1));
   up.setAttribute('aria-label',track.title+' を上へ移動');down.setAttribute('aria-label',track.title+' を下へ移動');
   const locked=orderSaving||savingCount>0||drafts.size>0||order.value!=='registered'||!!search.value.trim()||filter.value!=='all';
   up.disabled=locked||position<=0;down.disabled=locked||position<0||position>=registered.length-1;
   if(orderSaving||orderDirty){name.disabled=true;save.disabled=publish.disabled=requestButton.disabled=true;}
   moves.append(rank,up,down);row.append(moves);rows.append(row);
  }
  if(!filtered.length)rows.append(make('p',tracks.length?'条件に一致する曲はありません。':'MP3がありません。audio/bgm/ に追加してください。'));
  syncPlayback();
 }
 function syncPlayback(){for(const button of rows.querySelectorAll('.lb-admin-preview')){const active=playing&&selected===button.dataset.path;button.textContent=active?'停止':'試聴';button.setAttribute('aria-pressed',String(active));}if(admin)return;const active=tracks.find(t=>t.path===selected);currentName.textContent=active?.title||'曲を選んでください';currentHint.textContent=playing?'再生中':'BGMはオフです';for(const row of rows.querySelectorAll('.lb-music-track')){const isPlaying=playing&&row.dataset.path===selected;row.classList.toggle('is-playing',isPlaying);const action=row.querySelector('button'),track=tracks.find(t=>t.path===row.dataset.path);action.textContent=isPlaying?'停止':'再生';action.setAttribute('aria-label',(track?.title||'曲')+(isPlaying?' を停止':' を再生'));action.setAttribute('aria-pressed',String(isPlaying));row.querySelector('.lb-music-track-state').textContent=isPlaying?'再生中':'停止中';}play.textContent=playing?'停止':'再生';}
 async function persist(track,name,published,requested,...buttons){if(orderSaving||orderDirty){status.textContent='表示順を保存するか、並べ替えを取り消してから曲を保存してください。';return;}if(pendingSaves.has(track.path))return;const token=getToken(),own=seq,title=name.value.trim();if(!title||title.length>80){status.textContent='曲名を1〜80文字で入力してください。';return;}savingCount++;pendingSaves.add(track.path);name.disabled=true;buttons.forEach(b=>b.disabled=true);status.textContent='保存中…';try{if(published&&!track.published&&/^audio\/bgm\/upload-/.test(track.path)){const ready=await fetch(urlFor(track.path),{method:'HEAD',cache:'no-store'});if(!ready.ok||!/^audio\/|^application\/octet-stream/i.test(ready.headers.get('content-type')||''))throw Error('サイト反映待ちです。時間をおいて再度公開してください。');}if(token!==getToken()||own!==seq)return;const saved=await rpc('save',{path:track.path,title,published,requested});if(token!==getToken()||own!==seq)return;Object.assign(track,saved);drafts.delete(track.path);status.textContent=published?'保存しました。利用者の「曲」から再生できます。':'保存しました。この曲は利用者には公開していません。';}catch(e){if(own===seq)status.textContent=e.message;}finally{savingCount--;pendingSaves.delete(track.path);name.disabled=false;buttons.forEach(b=>b.disabled=false);if(token===getToken()&&own===seq)paint();}}
 async function refresh(){const token=getToken();if(!token){reset();return;}if(refreshing||savingCount||drafts.size||orderDirty||orderSaving)return;refreshing=true;const own=seq;try{const [saved,files]=await Promise.all([rpc('list'),admin?discover():Promise.resolve([])]);if(token!==getToken()||own!==seq)return;const merged=new Map(saved.map(t=>[t.path,t]));for(const file of files)if(!merged.has(file.path)&&merged.size<100)merged.set(file.path,file);const nextTracks=[...merged.values()].filter(t=>{try{urlFor(t.path);return admin||t.published;}catch{return false;}}).slice(0,100);if(!catalogLoaded||JSON.stringify(nextTracks)!==JSON.stringify(tracks)){catalogLoaded=true;tracks=sortLinkBaseMusicTracks(nextTracks);paint();}}catch(e){if(own===seq)status.textContent=e.message;}finally{if(own===seq)refreshing=false;}}
 async function toggle(){if(playing){stop('BGMはオフです。');return;}const track=tracks.find(t=>t.path===selected),token=getToken(),own=seq,request=++playRequest;if(!track||!token)return;try{if(audio.datasetPath!==track.path){audio.src=urlFor(track.path);audio.datasetPath=track.path;}window.dispatchEvent?.(new CustomEvent('linkbase-music-start',{detail:audio}));await audio.play();if(request!==playRequest)return;if(!alive||token!==getToken()||own!==seq){audio.pause();return;}playing=true;play.textContent='停止';status.textContent=track.title+' を再生中';syncPlayback();}catch(e){if(request!==playRequest)return;stop(e.name==='NotAllowedError'?'再生ボタンをもう一度押してください。':'MP3を再生できません。GitHubのファイルを確認してください。');}}
 select.onchange=()=>{const wasPlaying=playing;stop();selected=select.value;if(wasPlaying)void toggle();else status.textContent='BGMはオフです。「再生」で開始します。';};volume.oninput=()=>{audio.volume=Number(volume.value)/100;volumeValue.textContent=volume.value+'%';};audio.addEventListener('error',()=>stop('このMP3を再生できませんでした。ファイルを確認してください。'));
 audio.addEventListener('pause',()=>{
  if(!playing)return;
  playRequest++;
  playing=false;
  play.textContent='再生';
  status.textContent='一時停止しました。';
  syncPlayback();
 });
 function reset(){seq++;orderDirty=false;orderSaving=false;orderBase=[];adminStats.reset();refreshing=false;drafts.clear();catalogLoaded=false;search.value='';filter.value='all';order.value='registered';visibleCount=20;stop('BGMはオフです。再生ボタンで開始します。');tracks=[];selected='';session=null;sessionToken='';audio.removeAttribute('src');audio.load();audio.datasetPath='';paint();if(!admin&&panel.open)panel.close();}
 function syncLogin(){const token=getToken();if(token!==currentToken){currentToken=token;reset();if(token)void refresh();}}
 const authTimer=setInterval(syncLogin,1000);const refreshTimer=setInterval(()=>{if(getToken()&&!document.hidden&&(!panel.getClientRects||panel.getClientRects().length))void refresh();},30000);bindLinkBaseMusicPageLifecycle(()=>stop(),()=>{alive=false;stop();audio.dispose();window.removeEventListener?.('linkbase-music-start',stopOther);clearInterval(authTimer);clearInterval(refreshTimer);},()=>{syncLogin();if(getToken())void refresh();});if(admin){const details=make('details');details.append(make('summary','曲の追加方法'),make('p','GitHubの audio/bgm/ にMP3を100曲まで追加できます。ファイル名は自由です。曲名と公開状態は、この画面で保存できます。'));panel.append(details);}currentToken=getToken();if(currentToken)void refresh();
};

// Optional tools for the LINK BASE player. No remote HTML or persistent account state.
const root='https://www.youtube.com';
const videoId=id=>typeof id==='string'&&/^[\w-]{11}$/.test(id);
const channelId=id=>typeof id==='string'&&/^UC[\w-]{22}$/.test(id);
const listId=id=>typeof id==='string'&&/^[\w-]{2,128}$/.test(id);
const channelLink=id=>channelId(id)?root+'/channel/'+id+'/videos':'';
const clean=v=>typeof v==='string'?v.trim().slice(0,350):'';
function videoInfo(v){
  const id=v?.videoId||v?.id;
  if(!videoId(id))return null;
  const path=clean(v.channelUrl);
  return {id,title:clean(v.title)||id,author:clean(v.author?.name||v.author||v.channelName),
    channelUrl:/^https:\/\/www\.youtube\.com\/(?:channel\/UC[\w-]{22}|@[^/?#\\]+)\/videos$/.test(path)?path:channelLink(v.channelId||v.authorId),
    short:!!(v.short||v.type==='short'||v.contentType==='shorts'),duration:clean(v.duration),meta:clean(v.shortCount||v.meta||v.viewCountText||v.views)};
}
const videos=arr=>Array.isArray(arr)?arr.map(videoInfo).filter(Boolean):[];
function el(tag,text,cls){
  const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;
}
function btn(name,run){
  const b=el('button',name);b.type='button';b.onclick=run;return b;
}
function line(...nodes){const r=el('div',null,'ytx-row');r.append(...nodes);return r}
function choice(name,entries,value,onchange){
  const s=el('select');s.setAttribute('aria-label',name);
  for(const [v,t] of entries)s.add(new Option(t,v));
  s.value=value;s.onchange=()=>onchange(s.value);return s;
}
function download(blob,name){
  const href=URL.createObjectURL(blob),a=el('a');a.href=href;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(href),60000);
}
function count(v){
  const match=String(v.meta||'').replace(/,/g,'').match(/([\d.]+)\s*(億|万|千|[KMB])?\s*(?:回|views?|•|$)/i);
  return match?Number(match[1])*({億:1e8,万:1e4,千:1e3,K:1e3,M:1e6,B:1e9}[match[2]?.toUpperCase()]||1):0;
}
function seconds(v){return /^\d+(:\d+){1,2}$/.test(v.duration)?v.duration.split(':').reduce((t,n)=>60*t+Number(n),0):0}
const channelOK=href=>typeof href==='string'&&/^https:\/\/www\.youtube\.com\/(?:channel\/UC[\w-]{22}|(?:user|c)\/[^/?#\\]+|@[^/?#\\]+)\/videos$/.test(href);
const storeKey='lb.youtube.v1.';
function library(state,privateMode){
  if(state.lists)return state;
  Object.assign(state,{lists:new Map(),channels:new Map(),history:new Map(),searches:[],saved:new Map()});
  state.save=key=>{
    if(privateMode)return;
    try{localStorage.setItem(storeKey+key,JSON.stringify([...state[key]]));state.unsaved=false}
    catch{state.unsaved=true}
  };
  state.restore=key=>{
    if(privateMode)return;
    try{
      const data=JSON.parse(localStorage.getItem(storeKey+key)||'[]');
      if(!Array.isArray(data))return;
      state[key].clear();
      for(const pair of data){
        if(!Array.isArray(pair))continue;
        const [k,v]=pair;
        if(key==='channels'){
          if(channelOK(k)&&clean(v))state.channels.set(k,clean(v));
        }else if(videoId(k)&&v?.id===k&&Number.isFinite(v.at)){
          const info=videoInfo(v);
          if(info)state.history.set(k,{...info,at:v.at,position:+v.position||0,length:+v.length||0,watched:+v.watched||0});
        }
      }
    }catch{}
  };
  state.restore('channels');state.restore('history');
  state.clearHistory=()=>{
    state.seenShorts?.clear();
    if(!privateMode)try{localStorage.removeItem(storeKey+'shorts')}catch{}
    state.history.clear();state.searches.length=0;state.save('history')};
  return state;
}
function stamp(value){
  const n=Math.max(0,Math.floor(value||0));
  return (n>=3600?Math.floor(n/3600)+':':'')+String(Math.floor(n/60)%60).padStart(n>=3600?2:1,'0')+':'+String(n%60).padStart(2,'0');
}
const css=`
#browseReader .lb-yt-options{flex-wrap:wrap;justify-content:flex-start;gap:8px}
#browseReader .lb-yt-options>a:first-child{padding:0;background:none;min-width:0;overflow-wrap:anywhere}
#browseReader .lb-yt-options>a:last-child{margin-left:auto;font-size:12px;background:none;padding:4px}
html body #browsePanel #browseReader .lb-yt-options .ytx-subscribe[aria-pressed=false],html body #browsePanel #browseReader .ytx .ytx-subscribe[aria-pressed=false]{background:var(--yt-fg)!important;color:var(--yt-bg)!important;border-radius:24px}
#browseReader .lb-media-source{border-block:1px solid var(--yt-line);padding:10px 0;gap:8px}
#browseReader .lb-media-source [hidden]{display:none!important}
#browseReader .lb-media-source>span{flex:1;min-width:78px}
#browseReader .ytx-step{display:flex;gap:4px;margin-left:auto}
#browseReader .lb-quality-options{order:5;background:var(--yt-bg);padding:8px 0}
html body #browsePanel #browseReader .lb-quality-options button[data-quality]{height:auto;white-space:normal;padding:10px 12px;flex:auto;border-radius:12px}
html body #browsePanel #browseReader .lb-quality-options button[aria-pressed=true]{box-shadow:inset 0 0 0 2px var(--yt-fg)}
#browseReader .lb-device-actions{flex-basis:100%;border-top:1px solid var(--yt-line);padding-top:8px;margin-top:4px}
#browseReader .ytx-primary,#browseReader .ytx-more[open]>div{display:flex;flex-wrap:wrap;gap:6px}
#browseReader .ytx-primary{flex:1;min-width:0}
#browseReader .ytx-more summary{list-style:none;cursor:pointer;background:var(--yt-chip);padding:8px 12px;border-radius:20px;font:600 13px/1.4 system-ui}
#browseReader .ytx-more summary::-webkit-details-marker{display:none}
#browseReader .ytx-more summary:after{content:' ▾'}
#browseReader .ytx-more[open]{flex-basis:100%}
#browseReader .ytx-more[open] summary{width:fit-content}
#browseReader .ytx-more[open] summary:after{content:' ▴'}
#browseReader .ytx-more[open]>div{padding:10px 0}
#browseReader .ytx-box h3{font-size:13px;color:var(--yt-muted);margin:16px 0 4px}
@media(max-width:500px){html body #browsePanel #browseReader .ytx .ytx-primary button,#browseReader .ytx-more summary{padding:8px;font-size:12px}}

#browseReader .ytx-library{max-width:1180px;width:100%;box-sizing:border-box;margin:10px auto 48px}
#browseReader .ytx-library h1{font:750 27px/1.3 system-ui;margin:0 auto 0 0}
#browseReader .ytx-library h2{font:700 20px/1.3 system-ui;margin:24px 0 14px}
#browseReader .ytx-library .ytx-row>a{font-weight:700;font-size:17px;margin-right:auto;display:flex;align-items:center;gap:10px}
#browseReader .ytx-library b{background:#455a83;color:white;width:38px;height:38px;display:grid;place-items:center;border-radius:50%}
#browseReader .ytx-entry{display:flex;gap:4px;margin-bottom:18px;align-items:flex-start;min-width:0}
#browseReader .ytx-entry>a{display:flex;gap:14px;flex:1;min-width:0;color:inherit;text-decoration:none}
#browseReader .ytx-entry strong{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font:650 16px/1.42 system-ui}
#browseReader .ytx-entry small{display:block;color:var(--yt-muted);margin-top:5px}
#browseReader .ytx-shot{position:relative;width:min(38%,260px);flex:none;aspect-ratio:16/9;align-self:flex-start;border-radius:12px;background:var(--yt-chip);overflow:hidden}
#browseReader .ytx-library .ytx-shot img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
#browseReader .ytx-shot span{position:absolute;bottom:6px;right:5px;background:#000c;color:white;padding:1px 5px;border-radius:5px;font:600 12px/1.5 system-ui}
#browseReader .ytx-shot i{position:absolute;bottom:0;left:0;height:4px;background:#f03}
#browseReader .ytx-uploads{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(215px,100%),1fr));gap:14px;margin:16px 0 24px}
#browseReader .ytx-uploads .ytx-entry>a{flex-direction:column;gap:9px}
#browseReader .ytx-uploads .ytx-shot{width:100%}
@media(max-width:600px){#browseReader .ytx-entry strong{font-size:14px}#browseReader .ytx-entry>a{gap:8px}#browseReader .ytx-entry small{font-size:11px}}

#browseReader .ytx{color:var(--yt-fg);margin:10px 0 14px;font:14px/1.55 system-ui;overflow-wrap:anywhere}
#browseReader .ytx-row{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin:7px 0}
html body #browsePanel #browseReader .ytx :is(button,select,input){box-sizing:border-box;min-width:0;width:auto;height:auto;max-width:100%;margin:0;border:0;border-radius:16px;padding:8px 13px;background:var(--yt-chip)!important;color:var(--yt-fg)!important;box-shadow:none;font:600 13px/1.4 system-ui;cursor:pointer}
html body #browsePanel #browseReader .ytx input{flex:1;min-width:min(135px,100%);font-size:16px;cursor:text}
html body #browsePanel #browseReader .ytx button:is(:hover,[aria-pressed=true]){background:var(--yt-fg)!important;color:var(--yt-bg)!important}
#browseReader .ytx-box{padding:12px;border:1px solid var(--yt-line);border-radius:15px;max-height:60dvh;overflow:auto;overscroll-behavior:contain}
#browseReader .ytx-box:empty,#browseReader .ytx [hidden]{display:none!important}
#browseReader .ytx-box>div+div{border-top:1px solid var(--yt-line);padding-top:9px}
#browseReader .ytx-box small{color:var(--yt-muted);display:block}
html body #browsePanel #browseReader .ytx button.ytx-title{flex:1 0 55%;background:transparent!important;color:var(--yt-fg)!important;text-align:left;padding:5px}
#browseReader .ytx img{width:64px;height:40px;object-fit:cover;border-radius:6px}
#browseReader .ytx-text{white-space:pre-wrap;user-select:text}
#browseReader .ytx audio{width:100%}
#browseReader .ytx-glass :is(.lb-yt-bar,.lb-yt-chips,.ytx-box){background:color-mix(in srgb,var(--yt-bg) 78%,transparent);backdrop-filter:blur(20px) saturate(155%);-webkit-backdrop-filter:blur(20px) saturate(155%);box-shadow:0 4px 16px #5471a012}
#browseReader .ytx-light .lb-yt-player{box-shadow:0 0 32px 6px var(--ytx-glow,#637ac966)}
`;
export function mount({view,body,form,url,route,signal,extra}){
  const {tab,privateMode,go,request}=extra,lib=library(extra.library,privateMode);
  view.classList.toggle('ytx-glass',!!tab.glass);
  const style=el('style',css);view.append(style);
  const tools=el('section',null,'ytx'),bar=line(),box=el('div',null,'ytx-box'),notice=el('small');
  notice.setAttribute('aria-live','polite');tools.append(bar,notice,box);
  const input=form.querySelector('input'),term=url.searchParams.get('search_query')?.trim();
  if(!privateMode&&term){
    lib.searches=[term,...lib.searches.filter(v=>v!==term)].slice(0,60);
  }
  if(!privateMode&&lib.searches.length){
    const hints=el('datalist');hints.id='ytx-history';
    for(const q of lib.searches)hints.append(new Option(q,q));
    input.setAttribute('list',hints.id);tools.append(hints);
  }
  let page=0,current,player,items=[],filter='all',remoteInfo;
  const say=message=>{if(!signal.aborted)notice.textContent=message};
  function save(key){
    lib.save(key);
    if(lib.unsaved)say('ブラウザの保存領域を確認してください。変更を保存できませんでした。');
  }
  if(!privateMode)window.addEventListener('storage',event=>{
    if(event.key===storeKey+'channels')lib.restore('channels');
    if(event.key===storeKey+'history')lib.restore('history');
  },{signal});
  let disposeBox;
  function close(){
    disposeBox?.();disposeBox=null;page++;box.replaceChildren();say('');
  }
  extra.close=close;
  signal.addEventListener('abort',close,{once:true});
  function show(title){
    extra.hideQuality?.();close();const head=el('strong',title);head.style.flex='1';
    box.append(line(head,btn('閉じる',close)));box.scrollTop=0;
  }
  function query(q){input.value=q;form.requestSubmit()}
  function play(v,queue,auto=false,at=0){
    if(!v||signal.aborted)return;
    if(queue)tab.queue=videos(queue);
    tab.pending={...v,play:auto};
    const target=new URL(root+(v.short?'/shorts/':'/watch?v=')+v.id);
    if(at>0)target.searchParams.set('t',Math.floor(at));
    go(target);
  }
  function sequence(){
    const queue=tab.queue?.some(x=>x.id===current?.id)?tab.queue:items;
    return queue.filter(v=>!tab.maxMinutes||!seconds(v)||seconds(v)<=tab.maxMinutes*60||v.id===current?.id);
  }
  function move(step,automatic=false){
    const list=sequence(),n=list.findIndex(x=>x.id===current?.id);
    const next=list[n+step];
    if(!next)return say(step>0?'最後の動画です。':'最初の動画です。');
    play(next,list,automatic);
  }
  function all(list){
    if(!list.length)return;
    box.append(btn('すべて再生',()=>{tab.continuous=true;play(list[0],list,true)}));
  }
  function rows(list,actions=()=>[]){
    if(!list.length){box.append(el('small','動画はありません。'));return}
    all(list);
    for(const v of list){
      const title=btn(v.title,()=>play(v,list));title.className='ytx-title';
      title.append(el('small',[v.author,v.duration,v.meta].filter(Boolean).join(' ・ ')));
      const img=el('img');img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';img.src='https://i.ytimg.com/vi/'+v.id+'/default.jpg';
      box.append(line(img,title,btn('＋ 保存',()=>saveTo(v)),...actions(v)));
    }
  }
  function saveTo(v){
    show('再生リストに追加');
    for(const [name,list] of lib.lists)box.append(btn(name,()=>{
      if(!list.some(x=>x.id===v.id))list.push(v);
      playlist(name);
    }));
    createList(v);
  }
  function createList(v){
    const name=el('input');name.placeholder='新しい再生リスト名';name.maxLength=80;
    const create=()=>{
      const k=name.value.trim();
      if(!k||lib.lists.has(k))return say('重複しない名前を入力してください。');
      lib.lists.set(k,v?[v]:[]);playlist(k);
    };
    name.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)create()};
    box.append(line(name,btn(v?'作成して追加':'作成',create)));
  }
  function playlist(k){
    show(k);const list=lib.lists.get(k);
    box.append(line(btn('一覧へ',lists),btn('リストを削除',()=>{if(confirm('「'+k+'」を削除しますか？')){lib.lists.delete(k);lists()}})));
    rows(list,v=>[btn('外す',()=>{list.splice(list.indexOf(v),1);playlist(k)})]);
  }
  function lists(){
    show('再生リスト');createList();
    for(const [k,list] of lib.lists)box.append(line(btn(k+' ・ '+list.length+'本',()=>playlist(k))));
  }
  function subscribe(href,name){
    const b=btn('',()=>{
      if(lib.channels.has(href))lib.channels.delete(href);else lib.channels.set(href,name);
      save('channels');update();
    });
    function update(){const on=lib.channels.has(href);b.textContent=on?'登録済み':'チャンネル登録';b.setAttribute('aria-pressed',String(on))}
    update();return b;
  }
  function channels(){
    show('登録チャンネル');
    if(!lib.channels.size)box.append(el('small','動画またはチャンネルの「チャンネル登録」で追加できます。'));
    for(const [href,name] of lib.channels)box.append(line(btn(name,()=>go(new URL(href))),btn('登録解除',()=>{lib.channels.delete(href);save('channels');channels();refresh()})));
  }
  function history(){
    show('視聴履歴');
    box.append(btn('履歴をクリア',()=>{lib.clearHistory();history()}));
    rows([...lib.history.values()].reverse(),v=>[btn('削除',()=>{lib.history.delete(v.id);save('history');history()})]);
  }
  function searches(){
    show('検索履歴');box.append(btn('検索履歴を消去',()=>{lib.searches.length=0;tools.querySelector('datalist')?.remove();searches()}));
    for(const q of lib.searches)box.append(line(btn(q,()=>query(q))));
  }
  function transfer(){
    show('ライブラリの移行');
    box.append(el('small','登録チャンネルと再生リストだけを移行します。履歴、動画ファイル、ログイン情報は含まれません。'));
    const save=btn('JSONに書き出す',()=>{
      const data={version:1,channels:[...lib.channels],lists:[...lib.lists]};
      download(new Blob([JSON.stringify(data)],{type:'application/json'}),'link-base-videos.json');
    });
    const file=el('input');file.type='file';file.accept='.json,application/json';
    file.onchange=async()=>{
      if(!file.files.length)return;
      try{
        const data=JSON.parse(await file.files[0].text());
        if(signal.aborted)return;
        if(data.version!==1||!Array.isArray(data.channels)||!Array.isArray(data.lists))throw Error();
        let n=0;
        for(const pair of data.channels){
          if(!Array.isArray(pair))continue;
          const [href,name]=pair;
          if(!clean(name)||lib.channels.has(href)||typeof href!=='string'||!/^https:\/\/www\.youtube\.com\/(?:channel\/UC[\w-]{22}|@[^/?#\\]+)\/videos$/.test(href))continue;
          lib.channels.set(href,clean(name));n++;
        }
        for(const pair of data.lists){
          if(!Array.isArray(pair)||!clean(pair[0])||!Array.isArray(pair[1]))continue;
          const name=clean(pair[0]).slice(0,80),list=lib.lists.get(name)||[];
          const ids=new Set(list.map(v=>v.id));
          for(const v of videos(pair[1]))if(!ids.has(v.id)){ids.add(v.id);list.push(v);n++}
          lib.lists.set(name,list);
        }
        save('channels');say(n+' 件を追加しました。');refresh();
      }catch{say('ライブラリのJSONを確認してください。')}
    };
    box.append(line(save),el('strong','重複しない項目だけ読み込む'),line(file));
  }
  function libraryMenu(){
    show('ライブラリ');
    box.append(el('small',privateMode?'このタブ専用です。履歴は記録しません。':'登録チャンネルと視聴履歴はこのブラウザに保存されます。再生リストと端末の動画は再読み込みで消えます。'));
    box.append(el('h3','マイページ'),line(btn('登録チャンネル',channels),btn('再生リスト',lists),btn('端末の動画',saved)));
    if(!privateMode)box.append(line(btn('視聴履歴',history),btn('検索履歴',searches)));
    box.append(el('h3','動画を探す'),line(btn('検索候補',suggest),btn('ショートをキーワードで検索',()=>shortSearch())));
    box.append(line(btn('急上昇を検索',()=>query('急上昇')),btn('ゲームを検索',()=>query('ゲーム')),btn('ショートを探す',()=>query('#shorts'))));
    box.append(el('h3','管理・表示'),line(toggle('リキッドグラス','glass',()=>view.classList.toggle('ytx-glass',!!tab.glass))));
    if(!privateMode)box.append(btn('ライブラリの移行',transfer));
    if(items.length)box.append(btn('このページの動画',()=>{show('動画一覧');rows(items)}));
  }
  function suggest(){
    const q=input.value.trim();
    show('検索候補');
    if(!q)return box.append(el('small','検索欄にキーワードを入力してください。'));
    load('/suggest/?keyword='+encodeURIComponent(q),data=>{
      for(const word of Array.isArray(data)?data:[])if(clean(word))box.append(line(btn(word,()=>query(word))));
    });
  }
  function shortSearch(){
    show('ショートをキーワードで検索');
    const word=el('input');word.placeholder='キーワード';
    box.append(line(word,btn('検索',()=>query([word.value.trim(),'#shorts'].join(' ').trim()))));
  }
  function moreSearch(){
    show('追加検索 ・ '+term);
    const seen=new Set(items.map(v=>v.id)),seenTokens=new Set();
    function append(token){
      const params=new URLSearchParams(token?{token}:{q:term});
      load('/search?'+params,d=>{
        const more=videos(d.items).filter(v=>!seen.has(v.id)&&seen.add(v.id));
        if(more.length)rows(more);
        else box.append(el('small','新しい動画が見つかりませんでした。'));
        const next=d.continuationToken||d.nextToken;
        if(next&&!seenTokens.has(next)){
          seenTokens.add(next);
          const b=btn('さらに表示',()=>{b.remove();append(next)});box.append(b);
        }
      });
    }
    append('');
  }
  function filterList(){
    show('絞り込み');
    const word=el('input');word.placeholder='タイトル・チャンネル';
    const type=choice('動画の種類',[['all','すべて'],['long','ロング'],['short','ショート']],filter,v=>{filter=v;apply()});
    const views=choice('最低再生回数',[[0,'制限なし'],[10000,'1万回以上'],[100000,'10万回以上'],[1000000,'100万回以上']],0,apply);
    const result=el('small');
    function apply(){
      const data=extra.items||[],grid=body.querySelector('.lb-yt-grid');
      const matches=v=>v.id&&(filter==='all'||!!v.short===(filter==='short'))&&
        count(v)>=Number(views.value)&&[v.title,v.author].join(' ').toLowerCase().includes(word.value.trim().toLowerCase());
      const any=filter!=='all'||Number(views.value)||word.value.trim();
      if(grid)Array.from(grid.children).forEach((n,i)=>{n.hidden=!!any&&!matches(data[i])});
      result.textContent=data.filter(matches).length+' 本';
    }
    word.oninput=apply;
    box.append(line(type,views,word,btn('解除',()=>{word.value='';type.value=filter='all';views.value='0';apply()})),result);
    apply();
  }
  async function load(path,apply,parent=box){
    const token=page,loading=el('small','読み込み中…');parent.append(loading);
    try{
      const data=await request(path);
      if(signal.aborted||token!==page||!parent.isConnected)return;
      loading.remove();apply(data);
    }catch(error){
      if(signal.aborted||token!==page||!parent.isConnected)return;
      loading.textContent=error?.message==='RATE_LIMITED'?'配信元の回数制限中です。':'情報を取得できませんでした。';
      loading.append(btn('再取得',()=>{loading.remove();load(path,apply,parent)}));
    }
  }
  function comments(sort='top'){
    show('コメント');
    box.append(line(btn('評価順',()=>comments()),btn('新しい順',()=>comments('new'))));
    function fetchPage(parent,cursor='',reply=false){
      const q=new URLSearchParams({videoId:current.id});
      if(!reply)q.set('sort',sort);
      if(cursor)q.set('continuation',cursor);
      load((reply?'/comment/replies?':'/comments?')+q,data=>{
        const entries=data.comments||data.replies||[];
        if(!entries.length)parent.append(el('small','表示できるコメントがありません。'));
        for(const entry of entries){
          const card=el('div');
          card.append(el('strong',clean(entry.author?.name)),el('small',[entry.publishedTime,entry.likes?.text].filter(Boolean).join(' ・ ')),el('div',entry.text,'ytx-text'));
          if(!reply&&entry.replyContinuation){
            const below=el('div');below.style.paddingLeft='15px';
            const toggle=btn('返信を表示 '+(entry.replies?.count||''),()=>{
              if(!below.childElementCount)fetchPage(below,entry.replyContinuation,true);
              below.hidden=!below.hidden;
              toggle.textContent=below.hidden?'返信を表示':'返信を閉じる';
            });
            below.hidden=true;card.append(toggle,below);
          }
          parent.append(card);
        }
        if(data.nextContinuation&&data.nextContinuation!==cursor){
          const more=btn('さらに表示',()=>{more.remove();fetchPage(parent,data.nextContinuation,reply)});
          parent.append(more);
        }
      },parent);
    }
    fetchPage(box);
  }
  function details(){
    show('動画の詳細');
    function display(data){
      remoteInfo=data;
      const author=data.author||{},href=channelLink(author.id);
      box.append(el('strong',data.title),el('small',[data.views,data.relativeDate,author.name,author.subscribers].filter(Boolean).join(' ・ ')));
      if(href)box.append(line(btn('チャンネルを見る',()=>go(new URL(href))),subscribe(href,author.name||author.id)));
      box.append(el('div',data.description?.text||'説明はありません。','ytx-text'));
      for(const co of author.collaborators||[])if(channelId(co.id))box.append(btn(co.name||co.id,()=>go(new URL(channelLink(co.id)))));
      const related=videos(data['Related-videos']?.relatedVideos);
      if(related.length){box.append(el('h3','関連動画'));rows(related)}
    }
    if(remoteInfo)display(remoteInfo);else load('/video/'+current.id,display);
  }
  function remoteList(id){
    if(!listId(id))return;
    show('公開再生リスト');
    const list=[];
    function more(token){
      load('/playlist/'+id+(token?'?token='+encodeURIComponent(token):''),data=>{
        list.push(...videos(data.items));
        show(data.title||'再生リスト');
        box.append(el('small',data.author||''),el('div',data.description||'','ytx-text'));
        rows(list);
        if(data.nextToken&&data.nextToken!==token)box.append(btn('さらに読み込む',()=>more(data.nextToken)));
      });
    }
    more('');
  }
  function about(id){
    show('チャンネル情報');
    load('/channel/'+id,data=>{
      box.append(el('strong',data.title),el('div',data.description,'ytx-text'));
      if(listId(data.uploadsPlaylistId))box.append(btn('すべてのアップロード',()=>remoteList(data.uploadsPlaylistId)));
      for(const section of data.sections||[]){
        const list=videos(section.items);
        if(!list.length&&!listId(section.playlistId))continue;
        box.append(line(btn(section.title||'動画',()=>{
          if(listId(section.playlistId))remoteList(section.playlistId);
          else {show(section.title||'動画');rows(list)}
        })));
      }
      for(const post of data.posts||[])if(post.text)box.append(el('div',post.text,'ytx-text'));
    });
  }
  const video=()=>player?.holder.querySelector('video');
  function toggle(name,key,run){
    const b=btn(name,()=>{tab[key]=!tab[key];update();run?.()});
    function update(){b.setAttribute('aria-pressed',String(!!tab[key]))}
    update();return b;
  }
  function settings(){
    show('再生設定');
    const speeds=[.25,.5,.75,1,1.25,1.5,1.75,2];
    const speed=choice('再生速度',speeds.map(v=>[v,v+'倍']),tab.speed||1,n=>{tab.speed=Number(n);extra.setSpeed?.(tab.speed)});
    const limit=choice('自動再生の長さ',[[0,'時間制限なし'],[5,'5分以下'],[10,'10分以下'],[20,'20分以下'],[60,'60分以下']],tab.maxMinutes||0,n=>{tab.maxMinutes=Number(n)});
    box.append(line(el('strong','再生速度'),speed,toggle('繰り返し','loop'),toggle('連続再生','continuous'),limit));
    box.append(el('small','連続再生は現在の一覧順です。長さが不明な動画は対象に含みます。'));
    const v=video();
    if(!v)return;
    const volume=el('input');volume.type='range';volume.min=0;volume.max=1;volume.step=.05;volume.value=v.volume;volume.setAttribute('aria-label','音量');
    volume.oninput=()=>{if(video())video().volume=Number(volume.value)};
    box.append(line(el('strong','音量'),volume));
    const action=(title,fn)=>btn(title,async()=>{try{await fn(video())}catch{say('この端末または現在の再生状態では利用できません。')}});
    box.append(line(action('全画面',v=>v.requestFullscreen?v.requestFullscreen():v.webkitEnterFullscreen()),
      action('ピクチャインピクチャ',v=>v.requestPictureInPicture?v.requestPictureInPicture():v.webkitSetPresentationMode('picture-in-picture')),
      toggle('アンビエントライト','light',light),btn('音声のみ',audioMode),btn('字幕',captions)));
    box.append(line(btn('リンクをコピー',async()=>{
      try{await navigator.clipboard.writeText(root+'/watch?v='+current.id+'&t='+Math.floor(video()?.currentTime||0));say('再生位置付きのリンクをコピーしました。')}catch{say('コピーできませんでした。')}
    }),btn('保存・ダウンロード',saveMenu)));
  }
  function light(){
    body.classList.toggle('ytx-light',!!tab.light);
    if(tab.light&&current)body.style.setProperty('--ytx-glow','hsla('+(current.id.charCodeAt(0)*19%360)+',85%,58%,.48)');
  }
  function audioMode(){
    const media=extra.media(),choice=media.download?.find(x=>x.audioUrl&&!x.nativeHls)||media.download?.find(x=>x.hasAudio&&!x.nativeHls);
    if(!choice)return say('音声ストリームを取得できません。動画の読み込み後にお試しください。');
    const a=el('audio');a.controls=true;a.src=choice.audioUrl||choice.url;
    const t=video()?.currentTime||0;
    a.onloadedmetadata=()=>{a.currentTime=t};
    a.onplay=()=>{if(player.controls.panel.querySelector('button[aria-label=一時停止]'))player.controls.panel.querySelector('button[aria-label=一時停止]').click();else video()?.pause()};
    a.onerror=()=>say('音声を読み込めませんでした。');
    show('音声のみ');box.append(a);a.play().catch(()=>say('音声の再生ボタンを押してください。'));
    const stop=()=>{a.pause();a.removeAttribute('src');a.load()};
    const v=video();
    v?.addEventListener('play',stop,{once:true});
    disposeBox=()=>{v?.removeEventListener('play',stop);stop()};
  }
  function captions(){
    show('字幕');
    const v=video();
    if(!v)return;
    const clear=()=>{for(const t of v.querySelectorAll('track[data-ytx]')){URL.revokeObjectURL(t.src);t.remove()}};
    const add=blob=>{
      if(signal.aborted||v!==video())return;
      clear();const track=el('track');track.dataset.ytx='';track.kind='subtitles';track.label='字幕';
      const src=track.src=URL.createObjectURL(blob);track.default=true;v.append(track);track.track.mode='showing';
      signal.addEventListener('abort',()=>URL.revokeObjectURL(src),{once:true});
    };
    const file=el('input');file.type='file';file.accept='.vtt,text/vtt';
    file.onchange=()=>{if(file.files[0])add(new Blob([file.files[0]],{type:'text/vtt'}))};
    box.append(line(btn('オフ',clear),el('small','端末のWebVTT字幕'),file));
    const subs=extra.media().catalog?.subtitles;
    for(const [lang,tracks] of Object.entries(subs||{})){
      const track=(Array.isArray(tracks)?tracks:[tracks]).find(t=>t?.ext==='vtt'||t?.format==='vtt');
      if(!track)continue;
      let u;try{u=new URL(track.url)}catch{continue}
      if(u.protocol!=='https:'||!/(^|\.)youtube\.com$/.test(u.hostname)||u.pathname!=='/api/timedtext'||u.username||u.password||u.port)continue;
      box.append(btn(lang,async()=>{
        try{
          const r=await fetch(u,{signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
          const text=await r.text();if(!r.ok||!text.startsWith('WEBVTT'))throw Error();
          add(new Blob([text],{type:'text/vtt'}));
        }catch{say('字幕を取得できませんでした。')}
      }));
    }
  }
  function saved(){
    show('端末の動画');
    if(!lib.saved.size)box.append(el('small','再生設定の「保存・ダウンロード」から、端末のMP4を登録できます。'));
    for(const [id,{item,file}] of lib.saved){
      const entry=line(btn(item.title,()=>{
        if(current?.id===id)extra.startLocal(file);
        else {tab.openLocal=id;play(item,[item])}
      }),btn('一覧から削除',()=>{lib.saved.delete(id);saved()}));
      box.append(entry);
    }
  }
  function saveMenu(){
    show('保存・ダウンロード');
    box.append(el('small','保存が許可されている動画だけを対象にしてください。端末に保存したMP4は、次回ファイルを選ぶと再生できます。'));
    const {download:formats,local}=extra.media();
    const file=el('input');file.type='file';file.accept='video/mp4,.mp4';
    file.onchange=()=>{
      const f=file.files[0];if(!f?.size||!(/\.mp4$/i.test(f.name)||f.type==='video/mp4'))return say('MP4を選択してください。');
      if(lib.saved.has(current.id))return say('登録済みです。');
      lib.saved.set(current.id,{item:current,file:f});saved();
    };
    box.append(line(file));
    if(local)box.append(btn('現在の端末ファイルを登録',()=>{if(!lib.saved.has(current.id))lib.saved.set(current.id,{item:current,file:local});saved()}));
    const source=formats?.find(x=>!x.audioUrl&&!x.nativeHls&&x.hasAudio);
    if(!source)return box.append(el('small','保存可能な音声付きMP4はありません。'));
    const save=btn('MP4を保存（'+source.height+'p）',async()=>{
      save.disabled=true;
      const controller=new AbortController(),cancel=()=>controller.abort();
      const status=el('small','準備中…'),stop=btn('中止',cancel);box.append(line(status,stop));
      disposeBox=cancel;signal.addEventListener('abort',cancel,{once:true});
      try{
        const response=await fetch(source.url,{signal:controller.signal,redirect:'error',credentials:'omit',referrerPolicy:'no-referrer'});
        if(!response.ok||!/^video\/mp4\b/i.test(response.headers.get('content-type')||''))throw Error();
        const reader=response.body.getReader(),chunks=[];let size=0;
        while(true){
          const {done,value}=await reader.read();if(done)break;
          chunks.push(value);size+=value.length;status.textContent=(size/1048576).toFixed(1)+' MB';
        }
        if(!size||signal.aborted)throw Error();
        const blob=new Blob(chunks,{type:'video/mp4'});
        if(!lib.saved.has(current.id))lib.saved.set(current.id,{item:current,file:blob});
        download(blob,current.id+'.mp4');status.textContent='保存用MP4の取得完了';
      }catch{status.textContent=controller.signal.aborted?'中止しました。':'配信元から保存用のMP4を取得できませんでした。'}
      finally{signal.removeEventListener('abort',cancel);stop.remove();save.disabled=false}
    });
    box.append(save);
  }
  function refresh(){
    if(signal.aborted)return;
    const first=player!==extra.player;
    player=extra.player;
    items=videos(player?.items||extra.items);
    bar.replaceChildren();
    bar.classList.add('ytx-actions');
    const more=el('details',null,'ytx-more'),summary=el('summary','その他'),menu=el('div');
    more.append(summary,menu);
    more.onkeydown=e=>{if(e.key==='Escape'){more.open=false;summary.focus()}};
    menu.onclick=()=>{more.open=false};
    more.ontoggle=()=>{if(more.open){close();extra.hideQuality?.()}};
    const libraryButton=btn('ライブラリ',libraryMenu);
    const primary=el('div',null,'ytx-primary');
    bar.append(primary,more);
    const addSubscribe=(href,name)=>{
      const b=subscribe(href,name);
      b.className='ytx-subscribe';
      if(player){
        player.actions.querySelector('.ytx-subscribe')?.remove();
        player.actions.insertBefore(b,player.actions.lastElementChild);
      }else primary.prepend(b);
    };
    if(player){
      const id=player.route.id;
      if(!tools.isConnected)player.main.append(tools);
      const list=player.url.searchParams.get('list');
      if(listId(list))menu.append(btn('再生リストを表示',()=>remoteList(list)));
      if(!videoId(id))return;
      current=videoInfo(player.item||{id,title:player.main.querySelector('h2')?.textContent});
      if(!items.some(x=>x.id===id))items.unshift(current);
      primary.append(btn('コメント',()=>comments()),btn('保存',()=>saveTo(current)),btn('再生設定',settings));
      menu.append(btn('動画の詳細',details),libraryButton,btn('保存・ダウンロード',saveMenu));
      if(!current.channelUrl){
        const link=player.actions.querySelector('a:not([target])');
        let initial=true;
        const check=()=>{
          if(!link?.href||current.channelUrl)return;
          const valid=videoInfo({...current,channelUrl:link.href});
          if(valid.channelUrl){
            current.channelUrl=valid.channelUrl;current.author=link.textContent;
            if(!initial)addSubscribe(current.channelUrl,current.author);
          }
        };
        if(link&&first){
          check();initial=false;
          const observer=new MutationObserver(check);
          observer.observe(link,{attributes:true,attributeFilter:['href']});
          signal.addEventListener('abort',()=>observer.disconnect(),{once:true});
        }
      }
      if(current.channelUrl)addSubscribe(current.channelUrl,current.author||'チャンネル');
      if(sequence().length>1&&!player.route.short){
        const pair=el('div',null,'ytx-step');
        pair.append(btn('‹ 前へ',()=>move(-1,true)),btn('次へ ›',()=>move(1,true)));
        player.main.querySelector('.ytx-step')?.remove();
        player.main.querySelector('.lb-media-source')?.append(pair);
      }
      if(first){
        light();

        let lastTime=0,lastPosition=0,lastWrite=0,dirty=false;
        function flush(){
          if(dirty){save('history');dirty=false;lastWrite=performance.now()}
        }
        function record(position,length,playing,ended){
          if(privateMode||signal.aborted||!Number.isFinite(position)||position<0)return;
          const now=performance.now(),prev=lib.history.get(id);
          if(!playing||!position){
            if(ended&&prev&&Number.isFinite(length)&&length>0){prev.position=prev.length=length;dirty=true}
            lastTime=0;flush();return;
          }
          const dt=(now-lastTime)/1000,delta=position-lastPosition;
          let watched=prev?.watched||0;
          if(lastTime&&dt>0&&dt<8&&delta>0&&delta<=dt*4+0.4)watched+=Math.min(dt,delta*4);
          if(position!==lastPosition||!lastTime){
            lastPosition=position;lastTime=now;
            const entry={...current,position,watched,at:Date.now(),length:Number.isFinite(length)&&length>0?length:prev?.length||seconds(current)};
            lib.history.delete(id);lib.history.set(id,entry);
            if(lib.history.size>1000)lib.history.delete(lib.history.keys().next().value);
            dirty=true;
            if(!prev||now-lastWrite>=4000)flush();
          }
        }
        extra.recordTime=record;
        for(const type of ['timeupdate','pause','ended','seeking']){
          player.holder.addEventListener(type,e=>{
            if(e.target!==video())return;
            const v=e.target;
            if(type==='seeking'){lastTime=0;return}
            record(v.currentTime,v.duration,!v.paused&&!v.seeking,v.ended);
          },{capture:true,signal});
        }
        signal.addEventListener('abort',flush,{once:true});
        window.addEventListener('pagehide',flush,{signal});
        document.addEventListener('visibilitychange',flush,{signal});
        player.holder.addEventListener('ended',e=>{
          if(player.route.short||document.hidden||!view.isConnected)return;
          const master=player.holder.querySelector('audio')||video();
          if(e.target!==master||!master.ended)return;
          if(tab.loop){
            const v=video();if(!v)return;v.currentTime=0;master.currentTime=0;
            queueMicrotask(()=>{if(!signal.aborted)v.play().catch(()=>say('再生ボタンを押してください。'))});
          }else if(tab.continuous)move(1,true);
        },{capture:true,signal});
      }
    }else{
      const chips=body.querySelector('.lb-yt-chips');
      if(chips)chips.after(tools);else body.append(tools);
      menu.append(libraryButton);
      if(term)menu.append(btn('追加検索',moreSearch));
      if(items.length)primary.append(btn('絞り込み',filterList),btn('動画一覧',()=>{show('動画一覧');rows(items)}));
      if(/^\/(?:@|channel\/|user\/|c\/)/.test(url.pathname)){
        const base=url.pathname.replace(/\/(videos|shorts|streams|playlists|featured)\/?$|\/$/,'');
        const href=root+base+'/videos';
        const id=base.match(/^\/channel\/(UC[\w-]{22})$/)?.[1]||items[0]?.channelUrl.match(/\/channel\/(UC[\w-]{22})\//)?.[1];
        addSubscribe(href,body.querySelector('.lb-yt-channel-name')?.textContent||base);
        if(id)menu.append(btn('チャンネル情報',()=>about(id)));
      }
    }
  }
  function openLibrary(){
    const subscriptions=route.libraryPage==='subscriptions';
    body.classList.add('ytx','ytx-library');
    const title=el('h1',subscriptions?'登録チャンネル':'視聴履歴');
    const search=el('input');search.type='search';search.placeholder=subscriptions?'チャンネルを検索':'履歴を検索';
    search.setAttribute('aria-label',search.placeholder);
    const head=line(title,search),content=el('section');
    body.replaceChildren(head,notice,content);
    const match=text=>text.toLowerCase().includes(search.value.trim().toLowerCase());
    function card(v,queue,historical){
      const row=el('article',null,'ytx-entry'),pic=el('div',null,'ytx-shot'),img=el('img');
      img.src='https://i.ytimg.com/vi/'+v.id+'/hqdefault.jpg';img.loading='lazy';img.alt='';img.referrerPolicy='no-referrer';
      pic.append(img);
      const h=lib.history.get(v.id),length=h?.length||seconds(v);
      if(length)pic.append(el('span',stamp(length)));
      if(h&&length){
        const progress=el('i');progress.style.width=Math.min(100,h.position/length*100)+'%';pic.append(progress);
      }
      const link=el('a'),copy=el('div');
      link.href=root+(v.short?'/shorts/':'/watch?v=')+v.id;
      link.onclick=e=>{
        if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
        e.stopPropagation();e.preventDefault();
        play(v,queue,true,h&&(!length||h.position<length-2)?h.position:0);
      };
      copy.append(el('strong',v.title),el('small',v.author||'YouTube'));
      if(historical){
        copy.append(el('small',new Date(v.at).toLocaleTimeString('ja-JP',{hour:'2-digit',minute:'2-digit'})+' ・ '+stamp(v.position)+' / '+(length?stamp(length):'--:--')+' ・ 視聴時間 '+stamp(v.watched)));
      }else if(v.meta)copy.append(el('small',v.meta));
      link.append(pic,copy);row.append(link);
      if(historical){
        const del=btn('×',()=>{lib.history.delete(v.id);save('history');render()});
        del.setAttribute('aria-label',v.title+' を履歴から削除');row.append(del);
      }
      return row;
    }
    const feeds=new Map();
    let generation=0;
    function render(){
      const turn=++generation;
      content.replaceChildren();
      if(subscriptions){
        const rows=[...lib.channels].filter(([,name])=>match(name));
        if(!rows.length)content.append(el('p',lib.channels.size?'一致するチャンネルがありません。':'チャンネルを登録すると、ここに新着動画が表示されます。'));
        let index=0;
        const more=btn('さらに表示',batch);
        async function batch(){
          more.remove();
          const end=Math.min(index+5,rows.length);
          while(index<end&&turn===generation&&!signal.aborted){
            const [href,name]=rows[index++];
            const heading=el('a',name);heading.href=href;
            const badge=el('b',Array.from(name)[0]);heading.prepend(badge);
            const grid=el('div',null,'ytx-uploads');
            content.append(line(heading,btn('登録解除',()=>{lib.channels.delete(href);save('channels');render()})),grid);
            grid.textContent='新着動画を読み込み中…';
            try{
              if(!feeds.has(href))feeds.set(href,extra.channelFeed(href));
              const result=await feeds.get(href);
              if(result.issue)feeds.delete(href);
              if(signal.aborted||turn!==generation)return;
              const list=videos(result.items).map(v=>({...v,author:v.author||name,channelUrl:v.channelUrl||href}));
              grid.replaceChildren(...list.slice(0,6).map(v=>card(v,list,false)));
              if(!list.length)grid.textContent=result.issue||'動画がありません。';
              if(result.issue&&/集中|認証|許可|ログイン/.test(result.issue))break;
            }catch{feeds.delete(href);grid.textContent='新着動画を読み込めませんでした。'}
          }
          if(index<rows.length&&turn===generation)content.append(more);
        }
        batch();
      }else{
        const list=[...lib.history.values()].reverse().filter(v=>match(v.title+' '+v.author));
        const today=new Date(),yesterday=new Date();yesterday.setDate(today.getDate()-1);
        let last='';
        for(const v of list){
          const d=new Date(v.at),key=d.toDateString();
          if(last!==key)content.append(el('h2',key===today.toDateString()?'今日':key===yesterday.toDateString()?'昨日':d.toLocaleDateString('ja-JP',{dateStyle:'long'})));
          last=key;content.append(card(v,list,true));
        }
        if(!list.length)content.append(el('p',lib.history.size?'一致する履歴がありません。':'視聴した動画がここに表示されます。'));
      }
    }
    if(!subscriptions)head.append(btn('履歴をすべて削除',()=>{if(confirm('このブラウザの視聴履歴をすべて削除しますか？')){lib.clearHistory();render()}}));
    let timer;
    search.oninput=()=>{clearTimeout(timer);timer=setTimeout(render,subscriptions?400:80)};
    signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
    render();
  }
  if(route.libraryPage){openLibrary();return}
  extra.refresh=refresh;refresh();
}

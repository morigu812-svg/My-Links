// Keep remote scripts out of the admin document. Public lists are read as JSON, never as executable markup.
const site='https://www.youtube.com';
const videoId=id=>typeof id==='string'&&/^[\w-]{11}$/.test(id);
const playlistId=id=>typeof id==='string'&&/^[\w-]{2,128}$/.test(id);
function seconds(value){
  const m=/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/i.exec(value||'');
  const n=m&&(+m[1]||0)*3600+(+m[2]||0)*60+(+m[3]||0);
  return Number.isSafeInteger(n)&&n>0?n:0;
}

export function youtubeRoute(url){
  const {hostname:host,pathname:path,searchParams:params}=url;
  if(url.protocol!=='https:'||url.port||url.username||url.password||
    !/^(?:(?:www\.|m\.|music\.)?youtube\.com|(?:www\.)?youtu\.be|(?:www\.)?youtube-nocookie\.com)$/.test(host))return null;
  const short=host.endsWith('youtu.be');
  const id=path==='/embed/videoseries'?null:short?path.slice(1).replace(/\/$/,''):path==='/watch'?params.get('v'):
    path.match(/^\/(?:embed|shorts|live|v)\/([\w-]+)\/?$/)?.[1];
  const list=params.get('list');
  const standalone=['/playlist','/embed/videoseries','/watch'].includes(path)&&!videoId(id);
  if(videoId(id)||(standalone&&playlistId(list))){
    const frame=new URL('/embed/'+(videoId(id)?id:'videoseries'),site);
    frame.searchParams.set('playsinline','1');
    if(playlistId(list))frame.searchParams.set('list',list);
    const start=seconds(params.get('start')||params.get('t')||new URLSearchParams(url.hash.slice(1)).get('t'));
    if(start)frame.searchParams.set('start',String(start));
    const end=seconds(params.get('end'));
    if(end>start)frame.searchParams.set('end',String(end));
    return {frame:frame.href,id:videoId(id)?id:null};
  }
  // Never pass account pages, share tokens, or arbitrary URL parameters to GAS.
  if(!/^(?:www\.|m\.)?youtube\.com$/.test(host))return {};
  if(path==='/')return {catalog:site+'/'};
  if(path==='/results'&&params.get('search_query')?.trim()){
    const search=new URL('/results',site);
    search.searchParams.set('search_query',params.get('search_query'));
    if(params.get('sp'))search.searchParams.set('sp',params.get('sp'));
    return {catalog:search.href};
  }
  if(/^\/(?:@[^/]+|(?:channel|user|c)\/[\w-]+)(?:\/(?:videos|shorts|streams|playlists|featured))?\/?$/.test(path)){
    return {catalog:site+path};
  }
  return {};
}

function initialData(html){
  const re=/(?:\bytInitialData|window\[["']ytInitialData["']\])\s*=\s*(?=\{)/g;
  for(const match of html.matchAll(re)){
    const start=match.index+match[0].length;
    let depth=0,quoted=false;
    for(let i=start;i<html.length;i++){
      const ch=html[i];
      if(quoted&&ch==='\\'){i++;continue;}
      if(ch==='"')quoted=!quoted;
      if(quoted)continue;
      if(ch==='{')depth++;
      if(ch==='}'&&!--depth){
        try{return JSON.parse(html.slice(start,i+1));}catch{return null;}
      }
    }
    return null;
  }
}
function label(value){
  const str=value?.simpleText||value?.content||(Array.isArray(value?.runs)&&value.runs.map(x=>x?.text).join(''));
  return typeof str==='string'?str.slice(0,350):'';
}
export function youtubeItems(html){
  const data=initialData(html),items=new Map();
  function collect(node,depth){
    if(!node||typeof node!=='object'||depth>60||items.size>=100)return;
    if(node.adSlotRenderer||node.promotedVideoRenderer)return;
    const video=node.videoRenderer||node.gridVideoRenderer||node.compactVideoRenderer||node.videoWithContextRenderer||node.playlistVideoRenderer||node.reelItemRenderer;
    const model=node.shortsLockupViewModel||node.lockupViewModel;
    const meta=model?.metadata?.lockupMetadataViewModel;
    const id=video?.videoId||video?.navigationEndpoint?.watchEndpoint?.videoId||
      model?.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId||
      model?.rendererContext?.commandContext?.onTap?.innertubeCommand?.watchEndpoint?.videoId||model?.contentId;
    const title=label(video?.title)||label(video?.headline)||label(meta?.title)||label(model?.overlayMetadata?.primaryText);
    if(videoId(id)&&title){
      const author=label(video?.ownerText)||label(video?.shortBylineText)||label(video?.longBylineText)||label(meta?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts?.[0]?.text);
      const href=site+'/watch?v='+id;
      const duration=label(video?.lengthText);
      const metaText=[label(video?.shortViewCountText)||label(video?.viewCountText),label(video?.publishedTimeText)].filter(Boolean).join(' • ');
      if(!items.has(href))items.set(href,{href,id,title,author,...(duration&&{duration}),...(metaText&&{meta:metaText})});
      return;
    }
    const channel=node.channelRenderer,playlist=node.playlistRenderer||node.gridPlaylistRenderer;
    const list=playlist?.playlistId||model?.contentId;
    if(channel&&/^UC[\w-]{22}$/.test(channel.channelId)&&label(channel.title)){
      const href=site+'/channel/'+channel.channelId+'/videos';
      items.set(href,{href,title:label(channel.title),author:'チャンネル'});
    }else if((playlist||model?.contentType==='LOCKUP_CONTENT_TYPE_PLAYLIST')&&playlistId(list)&&(title||label(playlist?.title))){
      const href=site+'/playlist?list='+list;
      items.set(href,{href,title:title||label(playlist.title),author:'再生リスト'});
    }else for(const value of Object.values(node))collect(value,depth+1);
  }
  collect(data?.contents||data?.response?.contents,0);
  if(!items.size)collect(data?.onResponseReceivedCommands||data?.onResponseReceivedActions,0);
  // Older HTML and server-rendered lists may have links instead of renderers.
  if(!Array.from(items.values()).some(x=>x.id)&&typeof document!=='undefined'&&/(?:\/watch\?|\/shorts\/|\/live\/)/.test(html)){
    const template=document.createElement('template');
    template.innerHTML=html;
    for(const a of template.content.querySelectorAll('a[href*="/watch?"],a[href*="/shorts/"],a[href*="/live/"]')){
      if(items.size>=100)break;
      let url;
      try{url=new URL(a.getAttribute('href'),site);}catch{continue;}
      const id=youtubeRoute(url)?.id;
      const title=(a.getAttribute('title')||a.getAttribute('aria-label')||a.textContent).trim().slice(0,350);
      if(!id||!title||a.closest('[hidden],[aria-hidden=true]'))continue;
      const href=site+'/watch?v='+id;
      if(!items.has(href))items.set(href,{href,id,title,author:'YouTube'});
    }
  }
  return Array.from(items.values());
}

export function youtubeWebItems(results){
  const items=new Map();
  for(const {href,title} of results){
    let id;
    try{id=youtubeRoute(new URL(href))?.id;}catch{continue;}
    if(!id||items.has(id)||!title?.trim())continue;
    items.set(id,{href:site+'/watch?v='+id,id,title:title.replace(/ - YouTube$/i,''),author:'YouTube'});
  }
  return Array.from(items.values());
}

function element(tag,text){
  const el=document.createElement(tag);
  if(text)el.textContent=text;
  return el;
}
function external(url,text){
  const link=element('a',text);
  link.href=url;link.target='_blank';link.rel='noopener noreferrer';
  // The reader normally intercepts every link for internal navigation.
  link.addEventListener('click',event=>event.stopPropagation());
  return link;
}
const icons={
  menu:'M3 6h18M3 12h18M3 18h18',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
  home:'M3 10 12 3l9 7v11h-6v-7H9v7H3Z',
  shorts:'M16 2a4 4 0 0 1 3 7l-3 2a4 4 0 0 1 1 7l-9 4a4 4 0 0 1-3-7l3-2a4 4 0 0 1-1-7ZM10 9v6l5-3Z',
  subscriptions:'M7 2h10M5 5h14M2 8h20v13H2ZM10 12l5 2.5-5 2.5Z',
  history:'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l4 2',
  list:'M3 5h17M3 11h10M3 17h8M16 13v8l6-4Z',
  open:'M14 3h7v7M21 3 11 13M9 5H4v15h15v-5'
};
function icon(name){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  const path=document.createElementNS(svg.namespaceURI,'path');
  path.setAttribute('d',icons[name]);svg.append(path);return svg;
}
function card(item){
  const link=element('a');link.href=item.href;
  const pic=element('div');pic.className='lb-yt-thumb';
  if(item.id){
    const img=element('img');img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';
    img.src='https://i.ytimg.com/vi/'+item.id+'/hqdefault.jpg';
    pic.append(img);
    if(item.duration)pic.append(element('span',item.duration));
  }else pic.append(icon('list'));
  const info=element('div');info.className='lb-yt-info';
  const avatar=element('span',Array.from(item.author||'▶')[0]);avatar.setAttribute('aria-hidden','true');
  const caption=element('div');
  caption.append(element('strong',item.title),element('small',item.author),element('small',item.meta));
  info.append(avatar,caption);link.append(pic,info);
  return link;
}
function watchPage(body,route,runScript,signal,items,url){
  const main=element('div'),side=element('div'),holder=element('div'),status=element('span');
  body.classList.add('lb-yt-watch');side.className='lb-yt-grid';
  const item=items.find(x=>x.id===route.id);
  const load=element('button','公式プレーヤーを読み込む');
  load.type='button';load.className='primary';
  holder.className='lb-yt-player';
  const actions=element('div');actions.className='lb-yt-options';
  actions.append(status,external(url.href,'YouTubeで見る ↗'));
  status.textContent=item?.author||'YouTube';
  main.append(holder,element('h2',item?.title||'YouTube'),actions);
  body.append(main);
  for(const other of items)if(other.id&&other.id!==route.id)side.append(card(other));
  if(side.childElementCount)body.append(side);else body.classList.add('solo');
  function mount(){
    if(signal.aborted)return;
    const player=element('iframe');
    player.title='YouTube 動画プレーヤー';
    player.referrerPolicy='strict-origin-when-cross-origin';
    player.allow='fullscreen; encrypted-media; picture-in-picture; web-share';
    player.allowFullscreen=true;player.src=route.frame;
    holder.replaceChildren(player);
  }
  const suspend=()=>holder.replaceChildren(load);
  load.onclick=mount;
  if(runScript)mount();else suspend();
  return suspend;
}

export function youtubeView(url,route,form,runScript,signal,items=[]){
  const view=element('section'),bar=element('div'),home=element('a','YouTube'),toggle=element('button');
  view.className='lb-youtube lb-source-page';bar.className='lb-yt-bar';
  home.href=site+'/';home.className='lb-yt-logo';
  toggle.type='button';toggle.append(icon('menu'));toggle.setAttribute('aria-label','メニュー');
  const open=external(url.href,'YouTubeで開く ↗');
  open.setAttribute('aria-label','YouTubeで開く ↗');open.title='YouTubeで開く';open.replaceChildren(icon('open'));
  const search=form.querySelector('button');
  search.setAttribute('aria-label','検索');search.replaceChildren(icon('search'));search.className='';
  form.querySelector('input').placeholder='検索';
  bar.append(toggle,home,form,open);
  const nav=element('nav');nav.setAttribute('aria-label','YouTube メニュー');
  for(const [name,path,symbol] of [['ホーム','/','home'],['ショート','/shorts/','shorts'],['登録チャンネル','/feed/subscriptions','subscriptions'],['履歴','/feed/history','history'],['再生リスト','/feed/playlists','list']]){
    const link=path==='/'?element('a',name):external(site+path,name);
    link.href=site+path;link.prepend(icon(symbol));link.title=path==='/'?name:name+'をYouTubeで開く';
    if(path==='/'&&url.pathname==='/')link.setAttribute('aria-current','page');
    nav.append(link);
  }
  const body=element('div');body.className='lb-yt-main';
  view.append(bar,nav,body);
  const collapsed=matchMedia('(max-width:900px)').matches||!!route.frame;
  view.classList.toggle('compact',collapsed);
  toggle.setAttribute('aria-expanded',String(!collapsed));
  toggle.onclick=()=>toggle.setAttribute('aria-expanded',String(!view.classList.toggle('compact')));
  if(route.frame)return {view,suspend:watchPage(body,route,runScript,signal,items,url)};
  const chips=element('div');chips.className='lb-yt-chips';
  const query=url.searchParams.get('search_query');
  const categories=['すべて','ゲーム','ライブ','ニュース','スポーツ','学習','科学','旅行','料理','動物','テクノロジー'];
  for(const name of categories){
    const chip=element('a',name);
    chip.href=name==='すべて'?site+'/':site+'/results?search_query='+encodeURIComponent(name);
    if(name==='すべて'?!categories.includes(query):query===name)chip.setAttribute('aria-current','page');
    if(name!=='すべて')chip.onclick=event=>{
      event.stopPropagation();event.preventDefault();form.querySelector('input').value=name;form.requestSubmit();
    };
    chips.append(chip);
  }
  const status=element('p',route.catalog?'動画を読み込んでいます…':'このページは右上のボタンからYouTubeで開けます。');
  status.setAttribute('role','status');
  body.append(chips,status);
  function searchingWeb(){
    status.textContent='Yahoo! JAPANでYouTubeの動画を探しています…';
  }
  function render(items,fromWeb=false,issue='',source=''){
    if(query&&source){
      const details=element('details');
      details.style.cssText='font-size:13px;margin:6px 0;color:var(--yt-muted)';
      const summary=element('summary','検索元 ・ '+(fromWeb?'Yahoo! JAPAN':'YouTube')+' ・ '+items.filter(x=>x.id).length+' 件');
      summary.style.cursor='pointer';
      details.append(summary,element('div',source));
      body.insertBefore(details,status);
    }
    if(!items.length){
      const isHome=url.pathname==='/';
      status.className='lb-yt-empty';
      const heading=isHome?'検索してみましょう':issue||'動画が見つかりませんでした';
      const hint=isHome?'検索欄にキーワードを入力してください。':issue?'時間をおいて再度お試しください。':
        query?'別のキーワードでも検索できます。':'YouTubeの公式ページで確認できます。';
      status.replaceChildren(element('strong',heading),element('span',hint),
        external(url.href,query?'YouTubeの検索結果を開く ↗':'YouTubeで開く ↗'));
      if(query){
        const retry=element('button','再検索');
        retry.type='button';retry.onclick=()=>form.requestSubmit();
        status.append(retry);
      }
      return;
    }
    status.hidden=!fromWeb;
    if(fromWeb){
      status.textContent='Yahoo! JAPANで見つかったYouTube動画';
      status.style.margin='8px 0';
    }
    const grid=element('div');grid.className='lb-yt-grid';
    if(query)grid.classList.add('results');
    for(const item of items)grid.append(card(item));
    body.append(grid);
  }
  return {view,render,searchingWeb};
}

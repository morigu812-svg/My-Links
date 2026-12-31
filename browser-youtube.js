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
    return {frame:frame.href,id:videoId(id)?id:null,...(path.startsWith('/shorts/')&&{short:true})};
  }
  // Never pass account pages, share tokens, or arbitrary URL parameters to GAS.
  if(!/^(?:www\.|m\.)?youtube\.com$/.test(host))return {};
  if(path==='/feed/subscriptions'||path==='/feed/history')return {libraryPage:path.slice(6)};
  if(path==='/shorts'||path==='/shorts/')return {catalog:site+'/shorts/',feed:true};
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
function channelVideos(endpoint){
  const browse=endpoint?.browseEndpoint;
  const id=browse?.browseId;
  if(/^UC[\w-]{22}$/.test(id))return site+'/channel/'+id+'/videos';
  const path=browse?.canonicalBaseUrl||endpoint?.commandMetadata?.webCommandMetadata?.url;
  if(typeof path==='string'&&/^\/@[^/?#\\]+\/?$/.test(path))return site+path.replace(/\/$/,'')+'/videos';
}
export function youtubeItems(html,shortFeed=false){
  const limit=shortFeed?Infinity:100;
  const data=initialData(html),items=new Map();
  const owner=data?.metadata?.channelMetadataRenderer||data?.response?.metadata?.channelMetadataRenderer;
  const ownerUrl=channelVideos({browseEndpoint:{browseId:owner?.externalId}});
  // The Shorts landing page supplies a single reel outside the usual grid.
  const reel=data?.replacementEndpoint?.reelWatchEndpoint?.videoId||data?.reelWatchEndpoint?.videoId||data?.currentVideoEndpoint?.reelWatchEndpoint?.videoId;
  if(videoId(reel)){
    let title='',author='',channelUrl;
    function readOverlay(node,depth){
      if(!node||typeof node!=='object'||depth>35)return;
      const name=node.reelChannelBarViewModel?.channelName;
      title||=label(node.videoTitleHeaderViewModel?.videoTitle);
      author||=label(name);
      channelUrl||=channelVideos(name?.commandRuns?.[0]?.onTap?.innertubeCommand)||channelVideos(node.videoDescriptionHeaderRenderer?.channelNavigationEndpoint);
      for(const child of Object.values(node))readOverlay(child,depth+1);
    }
    readOverlay(data.overlay,0);readOverlay(data.engagementPanels,0);
    const href=site+'/shorts/'+reel;
    items.set(href,{id:reel,href,title:title||'ショート',author,channelUrl,short:true,...(!title&&{missingTitle:true})});
  }
  function collect(node,depth){
    if(!node||typeof node!=='object'||depth>60||items.size>=limit)return;
    if(node.adSlotRenderer||node.promotedVideoRenderer)return;
    const video=node.videoRenderer||node.gridVideoRenderer||node.compactVideoRenderer||node.videoWithContextRenderer||node.playlistVideoRenderer||node.playlistPanelVideoRenderer||node.reelItemRenderer;
    const model=node.shortsLockupViewModel||node.lockupViewModel;
    const meta=model?.metadata?.lockupMetadataViewModel;
    const id=video?.videoId||video?.navigationEndpoint?.watchEndpoint?.videoId||video?.navigationEndpoint?.reelWatchEndpoint?.videoId||
      model?.rendererContext?.commandContext?.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId||
      model?.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId||model?.onTap?.innertubeCommand?.watchEndpoint?.videoId||
      model?.rendererContext?.commandContext?.onTap?.innertubeCommand?.watchEndpoint?.videoId||model?.contentId;
    const title=label(video?.title)||label(video?.headline)||label(meta?.title)||label(model?.overlayMetadata?.primaryText)||
      (node.shortsLockupViewModel&&String(model.accessibilityText||(shortFeed?'':'ショート')).replace(/, [^,]*回視聴.*$/,'').slice(0,350));
    if(videoId(id)&&title){
      const parts=meta?.metadata?.contentMetadataViewModel?.metadataRows||[];
      const bylines=[video?.ownerText,video?.shortBylineText,video?.longBylineText];
      const texts=parts.flatMap(row=>row.metadataParts?.map(part=>part.text)||[]);
      const endpoint=[...bylines,...texts].flatMap(text=>[
        ...(text?.runs||[]).map(run=>run.navigationEndpoint),
        ...(text?.commandRuns||[]).map(run=>run.onTap?.innertubeCommand)
      ]).find(channelVideos);
      const channelUrl=channelVideos(endpoint)||channelVideos(video?.channelThumbnailSupportedRenderers?.channelThumbnailWithLinkRenderer?.navigationEndpoint)||ownerUrl;
      const author=bylines.map(label).find(Boolean)||(ownerUrl&&owner?.title)||label(texts[0])||'';
      const short=!!(node.shortsLockupViewModel||node.reelItemRenderer||video?.navigationEndpoint?.reelWatchEndpoint||
        model?.rendererContext?.commandContext?.onTap?.innertubeCommand?.reelWatchEndpoint);
      const href=site+(short?'/shorts/':'/watch?v=')+id;
      const duration=label(video?.lengthText);
      const metaText=[label(video?.shortViewCountText)||label(video?.viewCountText),label(video?.publishedTimeText)].filter(Boolean).join(' • ')||texts.map(label).filter(t=>t&&t!==author).join(' • ');
      const shortCount=short&&label(model?.overlayMetadata?.secondaryText);
      if(!items.has(href))items.set(href,{href,id,title,author,...(shortCount&&{shortCount}),...(short&&{short}),...(channelUrl&&{channelUrl}),...(duration&&{duration}),...(metaText&&{meta:metaText})});
      return;
    }
    const channel=node.channelRenderer,playlist=node.playlistRenderer||node.gridPlaylistRenderer;
    const list=playlist?.playlistId||model?.contentId;
    if(channel&&/^UC[\w-]{22}$/.test(channel.channelId)&&label(channel.title)){
      const href=site+'/channel/'+channel.channelId+'/videos';
      items.set(href,{href,title:label(channel.title),author:'チャンネル',channelCard:true});
    }else if((playlist||model?.contentType==='LOCKUP_CONTENT_TYPE_PLAYLIST')&&playlistId(list)&&(title||label(playlist?.title))){
      const href=site+'/playlist?list='+list;
      items.set(href,{href,title:title||label(playlist.title),author:'再生リスト'});
    }else for(const value of Object.values(node))collect(value,depth+1);
  }
  collect(data?.contents||data?.response?.contents,0);
  if(!Array.from(items.values()).some(x=>x.id)){
    collect(data?.onResponseReceivedCommands,0);
    collect(data?.onResponseReceivedActions,0);
    collect(data?.onResponseReceivedEndpoints,0);
  }
  // Older HTML and server-rendered lists may have links instead of renderers.
  if(!Array.from(items.values()).some(x=>x.id)&&typeof document!=='undefined'&&/(?:\/watch\?|\/shorts\/|\/live\/)/.test(html)){
    const template=document.createElement('template');
    template.innerHTML=html;
    for(const a of template.content.querySelectorAll('a[href*="/watch?"],a[href*="/shorts/"],a[href*="/live/"]')){
      if(items.size>=limit)break;
      let url;
      try{url=new URL(a.getAttribute('href'),site);}catch{continue;}
      const id=youtubeRoute(url)?.id;
      const title=(a.getAttribute('title')||a.getAttribute('aria-label')||a.textContent).trim().slice(0,350);
      if(!id||!title||a.closest('[hidden],[aria-hidden=true]'))continue;
      const short=url.pathname.startsWith('/shorts/');
      const href=site+(short?'/shorts/':'/watch?v=')+id;
      if(!items.has(href))items.set(href,{href,id,title,author:'YouTube',...(short&&{short})});
    }
  }
  return Array.from(items.values());
}

// Only read public YouTube pages. Never fall back across an access denial.
const seenKey='lb.youtube.v1.shorts';
export function shortMemory(lib,privateMode){
  const seen=lib.seenShorts??=new Set();
  if(!privateMode){
    try{
      for(const id of JSON.parse(localStorage.getItem(seenKey)||'[]'))if(videoId(id))seen.add(id);
      for(const [id,item] of JSON.parse(localStorage.getItem('lb.youtube.v1.history')||'[]'))
        if(videoId(id)&&item?.id===id&&item.position>0)seen.add(id);
    }catch{}
  }
  return {
    has:id=>seen.has(id),
    mark(id){
      if(!videoId(id)||seen.has(id))return;
      seen.add(id);
      if(privateMode)return;
      try{
        for(const other of JSON.parse(localStorage.getItem(seenKey)||'[]'))if(videoId(other))seen.add(other);
        localStorage.setItem(seenKey,JSON.stringify([...seen]));
      }catch{}
    }
  };
}
export async function youtubeCollection(route,read,stale,seen){
  const catalog=new URL(route.catalog);
  let issue='',blocked=false;
  async function page(target,accept){
    if(stale()||blocked)return [];
    target.searchParams.set('hl','ja');
    if(!route.feed)target.searchParams.set('gl','JP');
    target.searchParams.set('app','desktop');
    try{
      const res=await read(target);
      if(stale())return [];
      const final=new URL(res.base||target.href);
      if(!youtubeRoute(final)||!accept(final)){
        blocked=true;issue='YouTubeの転送先を確認してください。';return [];
      }
      const html=typeof res.html==='string'?res.html:'';
      if(!html.includes('ytInitialData')&&/captcha|unusual traffic|ロボットではない|before you continue to youtube/i.test(html)){
        blocked=true;issue='YouTubeで確認が必要です。';return [];
      }
      return youtubeItems(html,!!route.feed);
    }catch(error){
      const message=String(error?.message||'');
      if(/ログイン|認証/.test(message))issue='管理者として再ログインしてください。';
      else if(/取得が集中|処理が集中|HTTP 429/.test(message))issue='取得が集中しています。1分後にお試しください。';
      else if(/HTTP 40[13]/.test(message))issue='YouTubeが取得を許可しませんでした。';
      else if(/ブリッジ|秒以内|ロックのタイムアウト/.test(message))issue='GASからの応答がありません。';
      else {issue='YouTubeの一覧を読み込めませんでした。';return []}
      blocked=true;return [];
    }
  }
  if(route.feed){
    const reels=new Map();
    // YouTube's public Shorts landing page often returns only one reel.
    // Also read its format search, without any topic, hashtag or region.
    const search=new URL('/results',site);
    search.searchParams.set('search_query','ショート');
    for(const source of [search,catalog]){
      if(blocked||stale())break;
      const results=await page(source,u=>u.pathname===source.pathname||
        (source===catalog&&!!(youtubeRoute(u).short||youtubeRoute(u).feed)));
      for(const item of results){
        if(!item.short||!item.id||item.missingTitle||seen?.has(item.id))continue;
        const title=item.title.normalize('NFKC').replace(/https?:\/\/\S+|#[^\s#]+/gu,' ').trim();
        // Kana is strong evidence. Han-only titles can also be Japanese.
        if(/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(title)||
           (/\p{Script=Han}/u.test(title)&&!/[\p{Script=Hangul}]/u.test(title)))
          reels.set(item.id,item);
      }
    }
    return {items:[...reels.values()],issue:issue||(!reels.size?'未視聴の日本語ショートが見つかりませんでした。':'')};
  }
  const path=catalog.pathname.replace(/\/$/,'');
  const root=path.replace(/\/(videos|shorts|streams|featured|playlists)$/,'');
  const tab=path.slice(root.length);
  const channel=u=>/^\/(?:@|channel\/|user\/|c\/)/.test(u.pathname)&&youtubeRoute(u).catalog;
  let items=await page(catalog,channel);
  if(tab==='/shorts')items=items.filter(x=>x.short);
  if(!items.some(x=>x.id)&&(!tab||tab==='/videos'||tab==='/featured'||tab==='/shorts')){
    const id=root.match(/^\/channel\/(UC[\w-]{22})$/)?.[1];
    if(id&&tab==='/videos'){
      const list='UU'+id.slice(2);
      const uploads=await page(new URL('/playlist?list='+list,site),u=>u.pathname==='/playlist'&&u.searchParams.get('list')===list);
      items=uploads.filter(x=>x.id&&(!x.channelUrl||x.channelUrl===site+root+'/videos'));
    }else{
      const alternate=await page(new URL(root+(tab==='/videos'||tab==='/shorts'?'':'/videos'),site),channel);
      items=alternate.filter(x=>x.id&&(tab==='/shorts'?x.short:!x.short));
    }
  }
  return {items,issue};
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
  play:'M7 4v16l13-8Z',
  pause:'M7 4h3v16H7ZM14 4h3v16h-3Z',
  sound:'M3 9h4l5-4v14l-5-4H3ZM16 8q4 4 0 8M19 5q7 7 0 14',
  silent:'M3 9h4l5-4v14l-5-4H3ZM16 10l5 5M16 15l5-5',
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
function card(item,priority=false,related=false){
  const link=element('a');link.href=item.href;
  if(item.id)link.style.touchAction='manipulation';
  const row=element('div');row.className='lb-yt-card';
  if(item.short){link.classList.add('lb-yt-reel-link');row.classList.add('lb-yt-reel-link')}
  const pic=element('div');pic.className='lb-yt-thumb';
  if(item.id){
    const img=element('img');img.alt='';img.loading=priority?'eager':'lazy';img.decoding='async';if(priority)img.fetchPriority='high';img.referrerPolicy='no-referrer';
    if(related)img.fetchPriority='low';
    img.src='https://i.ytimg.com/vi/'+item.id+'/hqdefault.jpg';
    pic.append(img);
    if(item.short||item.duration)pic.append(element('span',item.short?'ショート':item.duration));
  }else if(item.channelCard){
    pic.classList.add('lb-yt-channel-pic');
    pic.append(element('span',Array.from(item.title)[0]));
  }else pic.append(icon('list'));
  const info=element('div');info.className='lb-yt-info';
  const avatar=element(item.channelUrl?'a':'span',Array.from(item.author||'▶')[0]);
  avatar.className='lb-yt-avatar';
  const author=element(item.channelUrl?'a':'small',item.author);
  if(item.channelUrl){
    avatar.href=author.href=item.channelUrl;
    avatar.tabIndex=-1;author.className='lb-yt-author';
    avatar.title=author.title=item.author+' のチャンネル';
  }
  avatar.setAttribute('aria-hidden','true');
  const caption=element('div');
  const heading=element('strong',item.title);
  if(item.channelUrl){
    const title=element('a');title.href=item.href;title.style.touchAction='manipulation';title.append(heading);
    link.setAttribute('aria-label',item.title);link.tabIndex=-1;
    link.append(pic);caption.append(title,author,element('small',item.meta));
    info.append(avatar,caption);row.append(link,info);
    return row;
  }
  caption.append(heading,author,element('small',item.meta));
  if(!item.channelCard)info.append(avatar);
  info.append(caption);link.append(pic,info);
  link.classList.add('lb-yt-card');
  return link;
}
// Keep third-party scripts out of the admin origin. Render only verified player state.
function playerControls(){
  const panel=element('div'),timeline=element('input'),time=element('span');
  panel.className='lb-video-controls';
  panel.setAttribute('role','group');panel.setAttribute('aria-label','LINK BASE プレーヤー');
  panel.hidden=true;
  let send,dragging=false,played=0,total=0,playing=false,muted=false;
  const clock=value=>{
    const n=Math.floor(value),minutes=Math.floor(n/60);
    return (minutes>=60?Math.floor(minutes/60)+':':'')+String(minutes%60).padStart(minutes>=60?2:1,'0')+':'+String(n%60).padStart(2,'0');
  };
  function control(label,action){
    const button=element('button');button.type='button';
    button.title=label;button.setAttribute('aria-label',label);button.onclick=action;
    return button;
  }
  function toggle(button,name,label){
    button.title=label;button.setAttribute('aria-label',label);
    button.replaceChildren(icon(name));
  }
  const seek=value=>send('seekTo',Math.max(0,Math.min(value,total)),true);
  const back=control('10秒戻る',()=>seek(played-10));
  const next=control('10秒進む',()=>seek(played+10));
  back.textContent='−10';next.textContent='+10';
  const play=control('再生',()=>send(playing?'pauseVideo':'playVideo'));
  const audio=control('ミュート',()=>send(muted?'unMute':'mute'));
  timeline.type='range';timeline.min=0;timeline.step='0.1';timeline.value=0;
  timeline.setAttribute('aria-label','再生位置');
  timeline.oninput=()=>{dragging=true;display(timeline.valueAsNumber)};
  timeline.onchange=()=>{dragging=false;seek(timeline.valueAsNumber)};
  timeline.onpointercancel=timeline.onblur=()=>{dragging=false;display(played)};
  function display(value){
    timeline.value=String(value);
    const elapsed=clock(value);
    const stamp=elapsed+' / '+(total?clock(total):'--:--');
    if(time.textContent!==stamp){time.textContent=stamp;timeline.setAttribute('aria-valuetext',stamp)}
  }
  panel.append(play,back,next,timeline,time,audio);
  function update(info){
    if(Number.isFinite(info.duration)&&info.duration>=0){
      total=info.duration;timeline.max=String(total);
    }
    if(Number.isFinite(info.currentTime)&&info.currentTime>=0)played=info.currentTime;
    if(Number.isInteger(info.playerState)){
      const running=info.playerState===1||info.playerState===3;
      if(playing!==running||!play.firstChild)toggle(play,running?'pause':'play',running?'一時停止':'再生');
      playing=running;
    }
    if(typeof info.muted==='boolean'&&(muted!==info.muted||!audio.firstChild)){
      muted=info.muted;toggle(audio,muted?'silent':'sound',muted?'ミュート解除':'ミュート');
    }
    timeline.disabled=back.disabled=next.disabled=!total;
    if(!dragging)display(played);
  }
  function bind(command){
    send=command;dragging=false;
    update({playerState:-1,muted:false,currentTime:0,duration:0});
    panel.hidden=true;
  }
  return {panel,update,bind};
}

// The stream endpoint may return an empty 429 or an HTML 503. Preserve HTTP
// status even when there's no JSON. Share the service's cooldown across players.
// Share timing only, never video IDs or signed URLs. A reload must not
// discard a Retry-After received by another player on this origin.
const trafficKey='lb.mp4.traffic.v1';
let retryUntil=0;
function sharedRetryUntil(){
  try{
    const saved=JSON.parse(localStorage.getItem(trafficKey));
    if(Number.isFinite(saved?.until))retryUntil=Math.max(retryUntil,saved.until);
  }catch{}
  return retryUntil;
}
function rememberRetry(delay){
  if(!delay)return;
  retryUntil=Math.max(sharedRetryUntil(),Date.now()+delay);
  // Keep the record readable by older tabs, without scheduling local gaps.
  try{localStorage.setItem(trafficKey,JSON.stringify({until:retryUntil,stream:0,limitedAt:0,strikes:0}))}catch{}
}
function mp4Wait(ms,signal){
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve()},ms);
    function abort(){clearTimeout(timer);reject(signal.reason)}
    signal.addEventListener('abort',abort,{once:true});
    if(signal.aborted)abort();
  });
}
function mp4RetryDelay(response,payload){
  const delays=[];
  for(const value of [response.headers.get('Retry-After'),payload?.retryAfter]){
    if(value==null||!String(value).trim())continue;
    const ms=Number.isFinite(+value)?Number(value)*1000:Date.parse(value)-Date.now();
    if(Number.isFinite(ms)&&ms>=0)delays.push(ms);
  }
  return delays.length?Math.max(...delays):null;
}
function mp4Transport(signal,onStatus,client){
  const preparing=!onStatus;
  let limits=0,temporary=0;
  // Serialize individual service calls across tabs. Release the lock
  // before the client performs any subsequent authentication step.
  return function send(url){
    if(!navigator.locks?.request)return transmit(url);
    return navigator.locks.request('lb.mp4.traffic',{signal},()=>transmit(url));
  };
  async function transmit(url){
    const endpoint=new URL(url);
    if(endpoint.origin!=='https://siatube.com')throw Error('Invalid stream request');
    const stream=endpoint.pathname.startsWith('/api/stream/');
    while(!signal.aborted){
      while(true){
        const wait=sharedRetryUntil()-Date.now();
        if(wait<=0)break;
        if(wait>60000)throw Error('RATE_LIMITED');
        if(wait>500)onStatus?.('約'+Math.ceil(wait/1000)+'秒後に配信情報を取得します。');
        await mp4Wait(wait,signal);
      }
      if(signal.aborted)break;
      // Another tab may have renewed the session during Retry-After.
      // Re-read it only after the shared cooldown and before the retry.
      if(stream&&limits>0)url=client.currentStreamUrl(url);
      if(stream)onStatus?.('動画の配信情報を取得しています…');
      let res,payload;
      const request=new AbortController();
      const cancel=()=>request.abort();
      signal.addEventListener('abort',cancel,{once:true});
      // Stream generation can outlast the handshake timeout. Keep one request
      // alive within the catalog budget rather than duplicating slow work.
      const deadline=setTimeout(cancel,stream?90000:20000);
      const progress=stream?setTimeout(()=>onStatus?.('配信元で動画を準備しています…'),12000):null;
      try{
        res=await fetch(url,{signal:request.signal,priority:stream?'high':'auto',mode:'cors',credentials:'omit',cache:'no-store',
          redirect:'error',referrerPolicy:'no-referrer',headers:{Accept:'application/json'}});
        payload=await res.json().catch(()=>null);
        if(request.signal.aborted)throw request.signal.reason;
      }catch(e){
        if(preparing||signal.aborted||request.signal.aborted||temporary++>=1)throw e;
        onStatus('配信元の応答が途切れたため、再接続しています…');
        continue;
      }finally{
        clearTimeout(deadline);clearTimeout(progress);
        signal.removeEventListener('abort',cancel);
      }
      if(signal.aborted)break;
      // Leave authentication and access decisions entirely to the service client.
      if(res.status!==401&&res.status!==403){
        const limited=res.status===429||payload?.code==='RATE_LIMITED';
        const transient=res.status===408||res.status>=500||(res.ok&&!payload);
        if(limited||transient){
          const delay=mp4RetryDelay(res,payload);
          // An unspecified 429 is not permission to retry immediately.
          if(limited&&delay===null)throw Error('RATE_LIMITED');
          rememberRetry(delay);
          if(preparing||(limited?limits++>=2:temporary++>=1))throw Error(limited?'RATE_LIMITED':'TEMPORARY');
          continue;
        }
      }
      return {ok:res.ok,status:res.status,payload};
    }
    throw signal.reason;
  };
}

let clientModule;
const mp4Client=()=>clientModule??=import('./browser-mp4-client.js?v=15').catch(error=>{
  clientModule=null;throw error;
});
let preparingSession;
const failedWarmups=new WeakSet();
// Only the connection is shared across views. No search terms or video IDs
// are sent during setup. A failed warmup leaves the normal request path intact.
function prepareSession(client,files){
  if(preparingSession)return preparingSession;
  if(failedWarmups.has(files)||Date.now()<sharedRetryUntil())return;
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),30000);
  const {signal}=controller;
  preparingSession=client.preparePlayback({send:mp4Transport(signal),signal})
    .catch(()=>{failedWarmups.add(files)})
    .finally(()=>{clearTimeout(timer);preparingSession=null});
  return preparingSession;
}
async function mp4Streams(client,id,signal,onStatus){
  if(!videoId(id))throw Error('Invalid video ID');
  const endpoint='https://siatube.com/api/stream/'+id;
  // Direct links and manual loads can go straight to the normal client.
  if(preparingSession){
    onStatus?.('配信元への接続と認証を待っています…');
    await preparingSession;
  }
  if(signal.aborted)throw signal.reason;
  const send=mp4Transport(signal,onStatus,client);
  const {ok,payload}=await client.requestStream(endpoint,{send,signal});
  if(!ok||payload?.error||payload?.unavailable||(!payload?.streams&&!payload?.m3u8?.list?.length)||(payload.id&&payload.id!==id))throw Error('No stream');
  return payload;
}

// Keep a bounded history of usable catalogs in this tab, never on disk.
// Every reuse rechecks media URL expiry through the normal selector.
const recentPlayback=new WeakMap(),catalogLifetime=600000;
function rememberPlayback(files,id,catalog,obtained,choice,badTracks){
  const remaining=obtained+catalogLifetime-Date.now();
  if(remaining<=0)return;
  let entries=recentPlayback.get(files);
  if(!entries)recentPlayback.set(files,entries=new Map());
  const previous=entries.get(id);
  if(previous?.catalog===catalog){
    previous.choice=choice;
    previous.badTracks=new Set(badTracks);
    return;
  }
  entries.delete(id);
  if(entries.size>=6)entries.delete(entries.keys().next().value);
  const entry={catalog,obtained,choice,badTracks:new Set(badTracks)};
  entries.set(id,entry);
  setTimeout(()=>{if(entries.get(id)===entry)entries.delete(id)},remaining);
}

function shortNavigation(body,holder,items,id,signal,seen){
  body.classList.add('lb-yt-reel');
  const reels=items.filter(item=>item.short&&item.id);
  const index=reels.findIndex(item=>item.id===id);
  const controls=element('div');controls.className='lb-reel-nav';
  function arrow(step,name,glyph){
    const link=element('a',glyph);
    link.setAttribute('aria-label',name);link.title=name;
    const target=step>0?reels.slice(index+1).find(x=>!seen?.has(x.id)):reels[index-1];
    if(target)link.href=target.href;
    else if(step>0)link.href=site+'/shorts/';
    else link.setAttribute('aria-disabled','true');
    controls.append(link);
    return link;
  }
  const prev=arrow(-1,'前のショート','↑');
  if(index>=0)controls.append(element('span',(index+1)+' / '+reels.length));
  const next=arrow(1,'次のショート','↓');
  holder.after(controls);
  const move=step=>{
    const link=step>0?next:prev;
    if(link.href&&!signal.aborted&&holder.isConnected)link.click();
  };
  let start;
  holder.addEventListener('touchstart',e=>{
    start=e.touches.length===1?e.touches[0]:null;
  },{passive:true,signal});
  holder.addEventListener('touchcancel',()=>{start=null},{signal});
  holder.addEventListener('touchend',e=>{
    if(!start||!e.changedTouches.length)return;
    const end=e.changedTouches[0],dy=start.clientY-end.clientY,dx=start.clientX-end.clientX;
    start=null;
    if(Math.abs(dy)>50&&Math.abs(dy)>Math.abs(dx)*1.3)move(dy);
  },{passive:true,signal});
  body.addEventListener('keydown',e=>{
    if(e.target.matches('input,select,textarea')||e.altKey||e.metaKey||e.ctrlKey)return;
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();if(!e.repeat)move(e.key==='ArrowDown'?1:-1);
    }
  },{signal});
  holder.tabIndex=0;
}

function watchPage(body,route,runScript,signal,items,url,files,extra){
  const main=element('div'),side=element('div'),holder=element('div'),status=element('a');
  body.classList.add('lb-yt-watch');side.className='lb-yt-grid';
  const queued=extra&&extra.tab.pending?.id===route.id?extra.tab.pending:null;
  const item=items.find(x=>x.id===route.id)||queued;
  if(extra)delete extra.tab.pending;
  const load=element('button','MP4を読み込む');
  load.type='button';load.className='primary';
  holder.className='lb-yt-player';
  const actions=element('div');actions.className='lb-yt-options';
  if(item?.channelUrl)status.href=item.channelUrl;
  actions.append(status,external(url.href,'YouTubeで見る ↗'));
  status.textContent=item?.author||'YouTube';
  const controls=playerControls();
  let session;
  function disconnect(keepRequest=false){
    session?.abort();session=null;
    if(!keepRequest&&pending){
      pending.controller.abort();pending=null;
    }
    controls.bind(null);
    holder.replaceChildren();
  }
  signal.addEventListener('abort',()=>disconnect(),{once:true});
  main.append(holder,controls.panel,element('h2',item?.title||'YouTube'),actions);
  body.append(main);
  if(route.short){
    shortNavigation(body,holder,items,route.id,signal,extra?.seen);
    holder.addEventListener('timeupdate',e=>{
      const v=e.target;
      if(v.localName==='video'&&!v.paused&&!v.seeking&&v.currentTime>0)extra?.seen?.mark(route.id);
    },{capture:true,signal});
  }
  const related=route.short?[]:items.filter(other=>other.id&&other.id!==route.id);
  if(related.length){
    body.append(side);
    // Let the selected stream start before building the recommendation grid.
    // Keep synchronous layout for history navigation and scroll restoration.
    if(extra?.playOnOpen){
      let index=0;
      const renderBatch=()=>{
        if(signal.aborted)return;
        const end=Math.min(index+8,related.length);
        while(index<end)side.append(card(related[index++],false,true));
        if(index<related.length)requestAnimationFrame(renderBatch);
      };
      requestAnimationFrame(renderBatch);
    }else for(const other of related)side.append(card(other,false,true));
  }else body.classList.add('solo');
  // Files selected by the viewer stay with this browser tab, never in storage or GAS.
  const id=route.id;
  const source=element('div'),choose=element('input'),attach=element('button','端末のMP4を選ぶ');
  const remove=element('button','動画のMP4に戻す'),note=element('span');
  const mode=element('select');
  mode.setAttribute('aria-label','再生方式と画質');
  for(const [value,text] of [['720p','720p HD'],['360p','MP4 360p'],['auto','MP4 自動']]){
    mode.add(new Option(text,value));
  }
  // The visible selection is authoritative, including before the first change event.
  mode.value=route.short?'auto':'360p';
  mode.style.cssText='width:auto;max-width:100%;height:36px;padding:0 10px;border:0;border-radius:18px;background:var(--yt-chip);color:var(--yt-fg);font:600 13px system-ui';
  function playbackError(reason){
    disconnect();
    note.textContent=reason;
    load.textContent='MP4の取得を再試行';
    holder.append(load);
  }
  // A quality change replaces the player, not the in-flight request for this ID.
  // Leaving the page, suspending it or choosing a local file cancels both.
  let playbackClient,catalog,obtained=0,pending,playRequested=false;
  const failedQualities=new Set();
  function requestCatalog(client,loading){
    if(pending){
      pending.loading=loading;
      loading.textContent=pending.message;
      return pending.promise;
    }
    recentPlayback.get(files)?.delete(id);
    const controller=new AbortController();
    const job=pending={controller,loading,message:loading.textContent};
    const timer=setTimeout(()=>controller.abort(),120000);
    const notify=message=>{job.message=message;job.loading.textContent=message};
    job.promise=mp4Streams(client,id,controller.signal,notify).then(data=>{
      if(controller.signal.aborted)throw controller.signal.reason;
      if(!status.hasAttribute('href')){
        const channel=channelVideos({browseEndpoint:{browseId:data.channelId||data.channel_id}});
        if(channel){
          status.href=channel;
          status.textContent=data.channelName||data.uploader||item?.author||'チャンネルを見る';
        }
      }
      catalog=data;obtained=Date.now();failedQualities.clear();
      // Navigation during buffering should not repeat a successful lookup.
      // Only confirm a preferred pair after both clocks have advanced.
      rememberPlayback(files,id,data,obtained,null,[]);
      return data;
    }).finally(()=>{
      clearTimeout(timer);
      if(pending===job)pending=null;
    });
    return job.promise;
  }
  // Keep media elements scoped to the watch page so that quality changes
  // retain per-element playback permission. Each attempt still owns its listeners.
  const tracks={video:element('video'),audio:element('audio')};
  async function stream(position,resume=false,muted=false){
    if(signal.aborted)return;
    playRequested=resume;
    disconnect(true);
    session=new AbortController();
    const active=session.signal,quality=mode.value;
    const loading=element('span','MP4を読み込んでいます…');
    note.textContent='';
    holder.append(loading);
    const attempted=new Set(),badTracks=new Set();
    let alternate=null,triedBackup=false,lastFailure='';
    const failure=error=>{
      if(active.aborted)return;
      playbackError(error?.message==='RATE_LIMITED'?'配信元のリクエスト制限中です。':
        error?.name==='AbortError'?'MP4の取得がタイムアウトしました。':'MP4の配信情報を取得できませんでした。');
    };
    try{
      const client=playbackClient??(playbackClient=await mp4Client());
      if(active.aborted)return;
      const select=data=>client.selectMp4PlaybackCandidates(data,quality,'ja');
      const retry=failedQualities.has(quality);
      const recent=recentPlayback.get(files)?.get(id);
      if(!catalog&&recent)({catalog,obtained}=recent);
      const cached=catalog&&!retry&&Date.now()-obtained<catalogLifetime;
      let choices=cached?select(catalog):[];
      if(cached&&recent?.catalog===catalog){
        for(const url of recent.badTracks)badTracks.add(url);
        const preferred=recent.choice&&choices.find(c=>c.url===recent.choice.url&&c.audioUrl===recent.choice.audioUrl);
        if(preferred)alternate=preferred;
      }
      // A user retry or an explicit refresh for missing HD already requests
      // a new list. Never start an unbounded cycle of catalog refreshes.
      let refreshed=retry||!!cached&&!choices.length;
      if(!cached||refreshed||pending){
        try{
          const data=await requestCatalog(client,loading);
          if(active.aborted)return;
          const fresh=select(data);
          if(fresh.length||!choices.length){choices=fresh;alternate=null;badTracks.clear()}
        }catch(error){
          if(active.aborted)return;
          if(!choices.length)throw error;
        }
      }
      const key=item=>JSON.stringify([item.url,item.audioUrl]);
      const usable=item=>!attempted.has(key(item))&&!badTracks.has(item.url)&&!badTracks.has(item.audioUrl);
      async function next(){
        if(active.aborted)return;
        let choice=alternate&&usable(alternate)?alternate:choices.find(usable);
        alternate=null;
        // Only the selector's auto mode may mix resolutions. Each pair is
        // tried at most once. Even a fresh catalog can contain expired URLs.
        // Refresh once after actual failures, keeping rejected tracks excluded.
        if(!choice&&!refreshed&&(cached||attempted.size)){
          refreshed=true;
          note.textContent='';
          loading.textContent='配信情報を更新しています…';
          holder.replaceChildren(loading);
          try{
            const data=await requestCatalog(client,loading);
            if(active.aborted)return;
            choices=select(data);
            choice=choices.find(usable);
          }catch(error){failure(error);return}
        }
        if(!choice){
          failedQualities.add(quality);
          if(quality==='720p'){
            playbackError((lastFailure||(attempted.size?'720pの映像または音声を読み込めませんでした。':'この配信情報には再生できる720pがありません。'))+
              '再試行するか、画質を「自動」に変更してください。');
          }else playbackError(attempted.size?'映像または音声を読み込めませんでした。':'選択した画質のMP4がありません。');
          return;
        }
        attempted.add(key(choice));
        let progressed=false;
        const attempt=new AbortController();
        const cancel=()=>attempt.abort();
        active.addEventListener('abort',cancel,{once:true});
        // Stagger up to three backups for each missing track of the selected HD video.
        // Keep the original requests alive until a complete usable pair is ready.
        function backupFor(){
          if(triedBackup||choice.height!==720||!choice.audioUrl||choice.nativeHls||
              navigator.connection?.saveData||document.hidden||!resume||progressed)return;
          const {signal}=attempt;
          const video=tracks.video,audio=tracks.audio;
          const pairs=choices.filter(c=>usable(c)&&!c.nativeHls&&c.height===720&&c.audioUrl);
          const v=video.readyState<2&&pairs.find(c=>c.url!==choice.url&&c.audioUrl===choice.audioUrl);
          const a=audio.readyState<2&&pairs.find(c=>c.audioUrl!==choice.audioUrl&&c.url===choice.url);
          if(!v&&!a)return;
          triedBackup=true;
          const sources=new Map([[choice.url,video],[choice.audioUrl,audio]]);
          const ready=el=>el&&!el.error&&el.readyState>=2;
          const pick=()=>{
            if(signal.aborted||progressed||!resume||document.hidden||ready(video)&&ready(audio))return;
            const winner=pairs.find(c=>ready(sources.get(c.url))&&ready(sources.get(c.audioUrl))&&
              (!ready(video)||c.url===choice.url)&&(!ready(audio)||c.audioUrl===choice.audioUrl));
            if(!winner)return;
            const picture=sources.get(winner.url),sound=sources.get(winner.audioUrl);
            muted=video.muted;
            alternate=winner;
            tracks.keep=picture===video?video:sound===audio?audio:null;
            sources.delete(winner.url);sources.delete(winner.audioUrl);
            active.removeEventListener('abort',cancel);
            cancel();
            tracks.keep=null;
            if(!position)for(const el of [picture,sound]){
              if(el.currentTime>0&&!el.seeking)el.currentTime=0;
            }
            tracks.video=picture;tracks.audio=sound;
            controls.bind(null);
            next().catch(failure);
          };
          for(const [original,first,type] of [[video,v?.url,'video'],[audio,a?.audioUrl,'audio']]){
            original.addEventListener('loadeddata',pick,{signal});
            if(!first)continue;
            const urls=[...new Set(pairs.map(c=>type==='video'?c.url:c.audioUrl))]
              .filter(src=>src!==choice.url&&src!==choice.audioUrl).slice(0,3);
            let index=0,timer;
            function probe(){
              clearTimeout(timer);
              if(signal.aborted||progressed||!resume||document.hidden||ready(original)||
                 index>=urls.length||urls.some(src=>ready(sources.get(src))))return;
              const src=urls[index++];
              const spare=element(type);
              spare.playsInline=true;spare.preload='auto';
              sources.set(src,spare);
              const release=()=>{
                if(!sources.delete(src))return;
                spare.removeAttribute('src');spare.load();
              };
              signal.addEventListener('abort',release,{once:true});
              original.addEventListener('loadeddata',release,{once:true,signal});
              spare.addEventListener('loadeddata',pick,{once:true,signal});
              spare.addEventListener('error',()=>{
                if(!sources.has(src))return;
                release();probe();
              },{once:true,signal});
              spare.src=src;
              if(index<urls.length)timer=setTimeout(probe,index===1?450:750);
            }
            signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
            if(type==="audio"&&a?.muxedAudio)timer=setTimeout(probe,520);
            else probe();
          }
        }
        const failed=reason=>{
          if(attempt.signal.aborted)return;
          const media=reason?.target;
          const part=media===tracks.audio?'音声':'映像';
          if(reason?.stalled)lastFailure='720pの'+part+'の読み込みが止まりました。';
          else if(media?.error){
            const cause=['','読み込みが中断されました','通信に失敗しました','デコードできませんでした','この配信を再生できませんでした'][media.error.code];
            lastFailure='720pの'+part+'で'+(cause||'エラーが発生しました')+'。';
          }else if(reason==='interrupted')lastFailure='720pの映像と音声の同時再生が中断されました。';
          else if(reason?.badTrack)lastFailure='720pの解像度または再生時間が一致しませんでした。';
          if(reason?.restart){
            position=0;
            alternate=choice;
            attempted.delete(key(choice));
          }
          if(reason?.badTrack)badTracks.add(reason.badTrack);
          if(reason==='interrupted'){
            const native=choices.find(item=>item.nativeHls&&!item.audioUrl&&usable(item));
            if(native)choices=choices.slice(choices.indexOf(native));
          }
          if(recentPlayback.get(files)?.get(id)?.catalog===catalog)recentPlayback.get(files).delete(id);
          // Reusing a broken video with another audio track (or vice versa)
          // cannot repair that URL. Retain the healthy track for other pairs.
          // Both elements can fail in the same turn before the second error event.
          for(const media of holder.querySelectorAll('video,audio')){
            if(media.error)badTracks.add(media.tagName==='AUDIO'?choice.audioUrl:choice.url);
          }
          // An idle pair can have two missing tracks. Avoid reusing the
          // same stalled audio with every HD variant. If only one side
          // has data, retain that side and prefer a new partner for it.
          if(reason?.stalled&&choice.audioUrl){
            const missingVideo=tracks.video.readyState===0;
            const missingAudio=tracks.audio.readyState===0;
            if(missingVideo&&missingAudio){
              alternate=choices.find(item=>usable(item)&&item.height===choice.height&&
                item.url!==choice.url&&item.audioUrl&&item.audioUrl!==choice.audioUrl);
              if(alternate)badTracks.add(choice.audioUrl);
            }else if(missingVideo||missingAudio){
              alternate=choices.find(item=>usable(item)&&item.height===choice.height&&
                (missingAudio?item.url===choice.url:item.audioUrl===choice.audioUrl));
            }
          }
          if(reason?.target?.error||reason?.stalled){
            badTracks.add(reason.target.tagName==='AUDIO'?choice.audioUrl:choice.url);
          }
          const video=holder.querySelector('video');
          if(video){
            if(!reason?.restart&&progressed&&video.currentTime>0)position=video.currentTime;
            muted=video.muted;
          }
          active.removeEventListener('abort',cancel);
          cancel();
          controls.bind(null);
          holder.replaceChildren();
          next().catch(failure);
        };
        try{
          note.textContent=(choice.nativeHls?'HLS ・ ':choice.webm?'WebM ・ ':'MP4 ・ ')+choice.height+'p'+(choice.audioUrl?'（映像・音声を同期）':'');
          playMedia({tracks,backupFor,hd:choice.height===720,
            canReplace:bad=>choices.some(c=>usable(c)&&c.url!==bad&&c.audioUrl!==bad),
            active:attempt.signal,url:choice.url,audioUrl:choice.audioUrl,
            pair:client.createMp4AudioMasterPlayback,failed,position,resume,muted,
            intent:playing=>{playRequested=resume=playing},
            onReady:()=>{
              progressed=true;
              if(catalog)rememberPlayback(files,id,catalog,obtained,choice,badTracks);
            }});
        }catch{failed()}
      }
      await next();
    }catch(error){failure(error)}
  }
  function selectMode(){
    const current=holder.querySelector('video');
    stream(current?.currentTime,current?!current.ended&&(playRequested||!current.paused):playRequested,!!current?.muted);
  }
  let normal=true;
  const options=element('div'),fallback=element('button','再生できない場合');
  options.className='lb-quality-options';
  options.style.cssText='flex-wrap:wrap;gap:6px;flex-basis:100%';
  function showOptions(show){
    for(const button of options.querySelectorAll('button[data-quality]')){
      const selected=button.dataset.quality===(normal?'normal':mode.value);
      button.setAttribute('aria-pressed',String(selected));
      if(button.dataset.quality==='normal')button.hidden=normal;
    }
    options.hidden=!show;
    options.style.display=show?'flex':'none';
    fallback.setAttribute('aria-expanded',String(show));
  }
  fallback.type='button';
  fallback.onclick=()=>{
    if(options.hidden)extra?.close?.();
    showOptions(options.hidden);
  };
  if(extra)extra.hideQuality=()=>showOptions(false);
  showOptions(false);
  async function normalPlayer(autoplay){
    disconnect();
    normal=true;mode.hidden=true;
    note.textContent='通常再生';
    session=new AbortController();
    const active=session.signal;
    const status=element('span','動画を読み込んでいます…');
    holder.append(status);
    try{
      const client=await mp4Client();
      if(preparingSession)await preparingSession;
      if(active.aborted)return;
      const endpoint='https://siatube.com/api/stream/youtubeeducation/'+id+'?origin=siatube';
      const send=mp4Transport(active,message=>{status.textContent=message},client);
      const {ok,payload}=await client.requestStream(endpoint,{send,signal:active});
      if(active.aborted)return;
      if(!ok)throw Error();
      const target=new URL(typeof payload==='string'?payload:payload?.url);
      if(!['https://www.youtubeeducation.com','https://youtubeeducation.com'].includes(target.origin)||
        target.username||target.password||target.pathname!=='/embed/'+id)throw Error();
      const params=target.searchParams;
      for(const [key,value] of Object.entries({autoplay:autoplay?'1':'0',controls:'1',playsinline:'1',cc_load_policy:'0',origin:location.origin})){
        params.set(key,value);
      }
      if(route.short){
        params.set('mute','0');params.set('loop','1');params.set('playlist',id);
      }
      const initial=new URL(route.frame).searchParams;
      for(const key of ['start','end'])if(initial.has(key))params.set(key,initial.get(key));
      const frame=element('iframe');
      frame.title=item?.title||'YouTube Education';
      frame.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';
      frame.allowFullscreen=true;
      frame.referrerPolicy='strict-origin-when-cross-origin';
      params.set('enablejsapi','1');
      const widget='lb'+Date.now();
      params.set('widgetid',widget);
      let playing=false,duration=0,position=0,timer;
      function listen(){
        frame.contentWindow?.postMessage(JSON.stringify({event:'listening',id:widget,channel:'widget'}),target.origin);
      }
      if(route.short||!extra?.privateMode){
        frame.addEventListener('load',()=>{
          clearInterval(timer);listen();
          let tries=0;
          timer=setInterval(()=>{if(++tries>10)clearInterval(timer);else listen()},500);
        },{signal:active});
        active.addEventListener('abort',()=>clearInterval(timer),{once:true});
        window.addEventListener('message',event=>{
          if(event.origin!==target.origin||event.source!==frame.contentWindow)return;
          let data=event.data;
          if(typeof data==='string'){try{data=JSON.parse(data)}catch{return}}
          if(!['infoDelivery','initialDelivery'].includes(data?.event)||!data.info)return;
          const info=data.info;
          if(info.videoData?.video_id&&info.videoData.video_id!==id)return;
          if(Number.isFinite(info.duration)&&info.duration>0)duration=info.duration;
          if(Number.isFinite(info.currentTime))position=info.currentTime;
          if(Number.isFinite(info.playerState))playing=info.playerState===1;
          if(playing)clearInterval(timer);
          if(route.short&&playing&&position>0)extra?.seen?.mark(id);
          extra?.recordTime?.(position,duration,playing,info.playerState===0);
        },{signal:active});
      }
      frame.src=target.href;
      holder.replaceChildren(frame);
    }catch(error){
      if(active.aborted)return;
      playbackError(error?.message==='RATE_LIMITED'?'配信元のリクエスト制限中です。':'通常再生を開始できませんでした。');
      load.textContent='通常再生を再試行';
      showOptions(true);
    }
  }
  for(const [value,label] of [['720p','画質がいいけど取得が遅い'],['360p','画質悪いけど取得速い'],['auto','自動'],['normal','通常再生に戻す']]){
    const button=element('button',label);
    button.type='button';button.dataset.quality=value;
    if(value==='720p'||value==='360p')button.append(element('small',' ・ '+value));
    button.onclick=()=>{
      showOptions(false);
      if(value==='normal')return normalPlayer(true);
      normal=false;mode.value=value;
      const current=holder.querySelector('video');
      stream(current?.currentTime,true,!!current?.muted);
    };
    options.append(button);
  }
  mode.onchange=selectMode;
  source.className='lb-media-source';
  note.setAttribute('role','status');
  choose.type='file';choose.accept='.mp4,video/mp4';choose.hidden=true;
  attach.type=remove.type='button';
  remove.hidden=!files.has(id);
  attach.onclick=()=>choose.click();
  remove.onclick=()=>{
    files.delete(id);
    remove.hidden=true;
    fallback.hidden=false;
    if(normal)normalPlayer(true);else selectMode()
  };
  choose.onchange=()=>{
    const file=choose.files?.[0];
    choose.value='';
    if(!file||signal.aborted)return;
    if(!/\.mp4$/i.test(file.name)||!file.size||file.type&&file.type!=='video/mp4'){
      note.textContent='MP4ファイルを選択してください。';return;
    }
    files.set(id,file);
    startFile(file);
  };
  if(id){
    mode.hidden=true;
    // Manual playback still needs the fallback menu if normal playback fails.
    source.append(fallback);
    if(runScript){
      remove.textContent='動画に戻す';
      const device=element('div');
      device.className='lb-device-actions';
      device.append(attach);
      options.append(device);
      source.append(choose,remove,note,options);
    }else source.append(choose,attach,remove,note,options);
    source.append(mode);
    main.append(source);
  }else note.textContent='再生する動画を選択してください。';
  function startFile(file){
    disconnect();
    session=new AbortController();
    const active=session.signal,url=URL.createObjectURL(file);
    active.addEventListener('abort',()=>URL.revokeObjectURL(url),{once:true});
    remove.hidden=false;mode.hidden=true;fallback.hidden=true;showOptions(false);
    note.textContent='端末のMP4 ・ '+file.name+'（このタブのみ）';
    playMedia({active,url,local:true,failed:()=>{
      if(active.aborted)return;
      files.delete(id);remove.hidden=true;fallback.hidden=false;mode.hidden=true;
      if(runScript)playbackError('このMP4を再生できませんでした。');
      else suspend();
    }});
  }
  function playMedia({tracks,backupFor,hd,canReplace,active,url,local=false,failed,position,audioUrl,pair,resume,muted,intent,onReady}){
    const video=tracks?.video||element('video'),audio=audioUrl?tracks.audio:null;
    const params=new URL(route.frame).searchParams;
    const start=position??(Number(params.get('start'))||0);
    const end=Number(params.get('end'))||0;
    video.loop=false;video.playsInline=true;video.controls=true;video.preload=resume&&!local&&!navigator.connection?.saveData?'auto':'metadata';
    if(route.short&&!local){
      video.poster='https://i.ytimg.com/vi/'+id+'/hqdefault.jpg';
      if(!audio)video.loop=true;
    }
    video.muted=!!muted;
    video.setAttribute('aria-label','LINK BASE MP4');
    let binding,timeout,interruptions=0,started=false;
    const media=audio?[video,audio]:[video];
    const durationText=String(item?.duration||'').trim();
    const expected=/^\d+(?::[0-5]\d){1,2}$/.test(durationText)
      ?durationText.split(':').reduce((n,v)=>60*n+Number(v),0)
      :Number(catalog?.durationSeconds||catalog?.lengthSeconds||catalog?.duration);
    const valid=n=>Number.isFinite(n)&&n>0;
    const doubled=(n,base)=>valid(n)&&valid(base)&&n>1.8*base&&Math.abs(n-2*base)<=Math.max(2,base*.04);
    let cap=0;
    function checkPicture(){
      if(active.aborted)return false;
      if(hd&&video.videoWidth&&video.videoHeight&&Math.min(video.videoWidth,video.videoHeight)<720){
        failed({badTrack:url});
        return false;
      }
      return true;
    }
    function checkStart(){
      if(!hd||active.aborted||!(start>0)||!audio)return;
      const shortVideo=valid(video.duration)&&start>=video.duration;
      const shortAudio=valid(audio.duration)&&start>=audio.duration;
      if(!shortVideo&&!shortAudio)return;
      const badTrack=shortVideo?url:audioUrl;
      if(canReplace(badTrack))return failed({badTrack});
      // A position outside the new pair seeks both elements to ended.
      // Keep the selected resolution and restart together when there is no longer track.
      failed({restart:true});
    }
    function checkLength(){
      if(!hd||active.aborted||!valid(video.duration)||audio&&!valid(audio.duration))return;
      const v=video.duration,a=audio?.duration;
      const badVideo=doubled(v,expected)||(!valid(expected)&&doubled(v,a));
      const badAudio=audio&&(doubled(a,expected)||(!valid(expected)&&doubled(a,v)));
      if(!badVideo&&!badAudio)return;
      const badTrack=badVideo?url:audioUrl;
      if(canReplace(badTrack))return failed({badTrack});
      // If no other HD track exists, stop at the verified content boundary.
      cap=valid(expected)?expected:Math.min(a,v);
      if(audio&&!badAudio)cap=a;
      if(!badVideo)cap=v;
      if(badVideo)video.controls=false;
    }
    const playLength=()=>{
      if(cap)return cap;
      if(audio&&valid(audio.duration)&&valid(video.duration))return Math.min(audio.duration,video.duration);
      if(hd&&doubled(video.duration,expected))return expected;
      return video.duration;
    };
    const stopWatch=()=>{clearInterval(timeout);timeout=null};
    // Only advancing playback counts. A healthy audio download cannot keep a
    // stalled video alive, and an internal pause may be waiting for audio.
    const watch=()=>{
      if(timeout||local||active.aborted)return;
      if(hd&&audio){
        const timer=setTimeout(backupFor,180);
        active.addEventListener('abort',()=>clearTimeout(timer),{once:true});
      }
      const clocks=media.map(el=>({el,time:el.currentTime,since:performance.now(),state:el.readyState}));
      timeout=setInterval(()=>{
        const now=performance.now();
        if(active.aborted||video.ended||audio?.ended)return stopWatch();
        for(const clock of clocks){
          const el=clock.el;
          // Metadata or the first frame is progress during startup. Give
          // the other half time to finish before blaming a paused partner.
          if(!started&&hd&&audio&&el.readyState>clock.state){
            clock.state=el.readyState;
            for(const partner of clocks)partner.since=now;
          }
          if(document.hidden||(el.readyState>=2&&el.currentTime!==clock.time)){
            clock.time=el.currentTime;clock.since=now;
          }
        }
        // No metadata from either side is a different failure from
        // buffering during playback. Bound it from the tap, even if the
        // browser emits progress events or adjusts its clock while empty.
        const missing=media.filter(el=>el.readyState===0);
        // Both HD requests may share a slow connection. Neither is
        // evidence of a bad URL while both are still waiting for metadata.
        const limit=!started&&hd&&audio&&missing.length===media.length?15000:
          !started&&missing.length===media.length?6500:8000;
        if(!started&&!document.hidden&&now-clocks[0].since>=1000&&missing.length){
          note.textContent=label+' ・ '+(missing.length===2?'映像と音声':missing[0]===audio?'音声':'映像')+'を読み込み中';
        }
        const stuck=clocks.filter(c=>now-c.since>=limit)
          .sort((a,b)=>a.el.readyState-b.el.readyState)[0];
        if(stuck)failed({target:missing[0]||stuck.el,stalled:true});
      },1000);
    };
    const ready=()=>{
      if(!video.readyState||audio&&!audio.readyState)return;
      sync();controls.panel.hidden=false;
    };
    // Start both tracks synchronously inside the same tap. A native
    // video play event can arrive too late to authorize the audio element.
    const startButton=element('button');
    const label=note.textContent;
    function prompt(){
      if(active.aborted||local)return;
      stopWatch();intent?.(false);
      video.controls=false;
      if(!startButton.isConnected)holder.append(startButton);
      note.textContent='再生ボタンを押してください。';
      sync();
    }
    function begin(){
      if(active.aborted)return;
      startButton.remove();
      if(cap&&(audio?.ended||video.currentTime>=cap-.1)){video.currentTime=0;if(audio)audio.currentTime=0}
      video.controls=!cap||video.duration<=cap;
      note.textContent=label;
      intent?.(true);
      if(!local)watch();
      if(binding)binding.play();
      else video.play().catch(e=>{
        if(active.aborted||e.name==='AbortError'&&video.paused&&!timeout)return;
        if(e.name==='NotSupportedError')failed();
        else prompt();
      });
    }
    controls.bind((name,at)=>{
      if(active.aborted)return;
      if(name==='playVideo')begin();
      if(name==='pauseVideo'){intent?.(false);stopWatch();binding?binding.pause():video.pause()}
      if(name==='seekTo')video.currentTime=at;
      if(name==='mute'||name==='unMute')video.muted=name==='mute';
    });
    const sync=()=>{
      if(end&&video.currentTime>=end&&!video.paused)binding?binding.pause():video.pause();
      const length=playLength();
      if(cap&&(!audio||audio.duration>cap+.1)&&video.currentTime>=cap&&!video.paused){
        if(binding){if(binding.wantsPlay)binding.pause()}else video.pause();
      }
      const atEnd=audio?.ended||video.ended;
      controls.update({duration:length,currentTime:atEnd&&valid(length)?length:
        valid(length)?Math.min(video.currentTime,length):video.currentTime,
        playerState:(binding?binding.wantsPlay:!video.paused)?1:2,muted:video.muted});
    };
    active.addEventListener('abort',()=>{
      stopWatch();binding?.dispose();
      for(const el of media){
        el.pause();
        if(el===tracks?.keep)continue;
        el.removeAttribute('src');el.replaceChildren();el.load();
      }
    },{once:true});
    // The CDN may label a lower-resolution file as HD. Check the
    // decoded picture at metadata time, on resize and on first playback.
    if(hd)video.addEventListener('resize',checkPicture,{signal:active});
    for(const el of media){
      el.addEventListener('error',failed,{signal:active});
      if(hd)el.addEventListener('durationchange',checkLength,{signal:active});
      el.addEventListener('loadedmetadata',()=>{
        if(!checkPicture())return;
        checkStart();
        checkLength();
        if(active.aborted)return;
        if(!audio&&start&&start<video.duration)video.currentTime=start;
        ready();
      },{signal:active});
    }
    if(!local){
      // Anchor the deadline to source assignment. loadstart can be absent
      // or repeated, and a stopped transfer can report NETWORK_IDLE.
      let since=performance.now();
      const startup=setInterval(()=>{
        const missing=media.find(el=>el.readyState===0);
        if(active.aborted||!missing){clearInterval(startup);return}
        if(timeout||document.hidden){since=performance.now();return}
        if(performance.now()-since<10000)return;
        clearInterval(startup);
        failed({target:missing,stalled:true});
      },500);
      active.addEventListener('abort',()=>clearInterval(startup),{once:true});
    }
    // Metadata alone is not proof of a working pair.
    const confirm=()=>{
      if(!onReady||media.some(el=>el.paused||el.readyState<2||el.currentTime<=start))return;
      if(!checkPicture())return;
      started=true;note.textContent=label;
      onReady();onReady=null;
    };
    if(onReady)for(const el of media)el.addEventListener('timeupdate',confirm,{signal:active});
    if(audio)audio.addEventListener('playing',()=>{interruptions=0},{signal:active});
    for(const name of ['play','pause','timeupdate','volumechange','ended','durationchange']){
      video.addEventListener(name,sync,{signal:active});
    }
    holder.replaceChildren(video);
    if(!local){
      video.style.gridArea='1/1';
      startButton.type='button';
      startButton.setAttribute('aria-label','動画を再生');
      startButton.style.cssText='grid-area:1/1;z-index:1;width:64px;height:64px;border:0;border-radius:50%;background:#151515cc!important;color:white!important;padding:12px;display:grid;place-items:center;cursor:pointer';
      const glyph=icon('play');
      glyph.style.cssText='width:40px;height:40px;fill:currentColor';
      startButton.append(glyph);
      startButton.addEventListener('click',begin,{signal:active});
      if(audio&&!resume){
        video.controls=false;
        holder.append(startButton);
      }
      controls.panel.hidden=false;
      video.addEventListener('play',()=>{startButton.remove();video.controls=!cap||video.duration<=cap;intent(true);watch()},{signal:active});
      video.addEventListener('pause',()=>{
        if(!video.error&&!binding?.wantsPlay){intent(false);stopWatch()}
      },{signal:active});
    }
    if(audio){
      audio.addEventListener('ended',sync,{signal:active});
      video.addEventListener('ended',()=>{
        if(video.ended&&!audio.ended&&audio.duration>video.duration+1)binding?.pause();
      },{signal:active});
      audio.hidden=true;audio.preload='auto';audio.setAttribute('playsinline','');
      holder.append(audio);
      controls.panel.hidden=false;
      binding=pair({video,audio,videoSources:[url],audioSources:[audioUrl],initialTime:start,
        onPlaybackIntent:playing=>{if(playing)watch();else stopWatch();sync()},onPlayError:(e,media)=>{
          if(e.name==='NotAllowedError'||e.name==='AbortError'){
            stopWatch();
            if(++interruptions>1)failed('interrupted');
            if(active.aborted)return;
            prompt();
          }else failed({target:media});
        }});
      if(route.short)audio.addEventListener('ended',()=>{
        if(!active.aborted&&!document.hidden){video.currentTime=0;audio.currentTime=0;binding.play()}
      },{signal:active});
      video.addEventListener('ratechange',()=>{if(!binding?.wantsPlay)binding?.setPlaybackRate(video.playbackRate)},{signal:active});
    }else video.src=url;
    if(extra){
      extra.setSpeed=value=>{if(!active.aborted){if(binding)binding.setPlaybackRate(value);else video.playbackRate=value}};
      if(extra.tab.speed)extra.setSpeed(extra.tab.speed);
    }
    // A buffered replacement already fired its metadata events off screen.
    if(audio&&video.readyState&&audio.readyState){
      if(!checkPicture())return;
      checkStart();
      checkLength();
      if(active.aborted)return;
      ready();
    }
    if(resume)begin();
  }

  if(extra){
    extra.media=()=>({catalog,download:catalog&&playbackClient?.selectMp4PlaybackCandidates(catalog,'auto','ja'),
      local:files.get(id)});
    extra.startLocal=file=>{if(!signal.aborted&&!files.has(id)){files.set(id,file);startFile(file)}};
    extra.player={route,item,items,url,main,holder,controls,actions};
    queueMicrotask(()=>extra.refresh?.());
  }
  if(extra&&extra.tab.openLocal===id){
    delete extra.tab.openLocal;
    const saved=extra.library.saved?.get(id);
    if(saved&&!files.has(id))files.set(id,saved.file);
  }
  const hasFile=()=>source.parentElement===main&&files.has(id);
  const suspend=()=>{
    extra?.close?.();
    disconnect();catalog=null;
    load.textContent=hasFile()?'端末のMP4を読み込む':normal?'通常再生':'MP4を読み込む';
    holder.append(load);
  };
  load.onclick=()=>hasFile()?startFile(files.get(id)):normal?normalPlayer(true):selectMode();
  if(hasFile())startFile(files.get(id));else if(runScript&&id){normalPlayer(!!(route.short||extra?.playOnOpen||queued?.play))}else suspend();
  return suspend;
}

export function youtubeView(url,route,form,runScript,signal,items=[],files=new Map(),extra){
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
    const internal=path!=='/feed/playlists';
    const link=internal?element('a',name):external(site+path,name);
    link.href=site+path;link.prepend(icon(symbol));link.title=internal?name:name+'をYouTubeで開く';
    if(path===url.pathname||(path==='/shorts/'&&(route.short||route.feed)))link.setAttribute('aria-current','page');
    nav.append(link);
  }
  const body=element('div');body.className='lb-yt-main';
  view.append(bar,nav,body);
  if(extra){
    // Extensions load independently. Basic navigation and playback work even
    // when this optional asset is unavailable during a cache update.
    extra.request=async path=>{
      if(!/^\/(?:video|comments|comment\/replies|channel|playlist|suggest|search)(?:\/|\?)/.test(path))throw Error();
      const endpoint=new URL('/api'+path,'https://siatube.com');
      if(endpoint.origin!=='https://siatube.com'||!endpoint.pathname.startsWith('/api/'))throw Error();
      const client=await mp4Client();
      if(preparingSession)await preparingSession;
      if(signal.aborted)throw signal.reason;
      const send=mp4Transport(signal,()=>{},client);
      const {ok,payload}=await client.requestStream(endpoint.href,{send,signal});
      if(!ok||!payload||payload.error)throw Error();
      return payload;
    };
    import('./browser-youtube-tools.js?v=3').then(({mount})=>{
      if(!signal.aborted)mount({view,body,form,url,route,signal,extra});
    }).catch(()=>{if(route.libraryPage&&!signal.aborted)body.append(element('p','一覧を読み込めませんでした。'))});
  }
  const collapsed=matchMedia('(max-width:900px)').matches||!!route.frame||!!route.feed;
  view.classList.toggle('compact',collapsed);
  toggle.setAttribute('aria-expanded',String(!collapsed));
  toggle.onclick=()=>toggle.setAttribute('aria-expanded',String(!view.classList.toggle('compact')));
  if(route.libraryPage)return {view};
  if(route.frame)return {view,suspend:watchPage(body,route,runScript,signal,items,url,files,extra)};
  if(runScript&&route.catalog&&!navigator.connection?.saveData){
    mp4Client().then(client=>{if(!signal.aborted)return prepareSession(client,files)}).catch(()=>{});
  }
  if(route.feed){
    const status=element('p','ショートを読み込んでいます…');
    status.setAttribute('role','status');body.append(status);
    let suspend;
    return {view,suspend:()=>suspend?.(),render(reels,fromWeb,issue){
      if(signal.aborted)return;
      if(!reels.length){
        status.textContent=issue||'ショートを取得できませんでした。';
        const retry=element('a','もう一度読み込む');retry.href=site+'/shorts/';status.append(retry);
        return;
      }
      const first=new URL(reels[0].href);
      status.remove();open.href=first.href;
      suspend=watchPage(body,youtubeRoute(first),runScript,signal,reels,first,files,extra);
    }};
  }
  const chips=element('div');chips.className='lb-yt-chips';
  const query=url.searchParams.get('search_query');
  const categories=['すべて','ゲーム','ライブ','ニュース','スポーツ','学習','科学','旅行','料理','動物','テクノロジー'];
  const channelBase=route.catalog&&/^\/(?:@|channel\/|user\/|c\/)/.test(url.pathname)
    ?url.pathname.replace(/\/(?:videos|shorts|streams|playlists|featured)\/?$|\/$/,''):'';
  if(channelBase){
    for(const [tab,name] of [['videos','動画'],['shorts','ショート'],['streams','ライブ']]){
      const link=element('a',name);
      link.href=site+channelBase+'/'+tab;
      if(url.pathname.replace(/\/$/,'')===channelBase+'/'+tab)link.setAttribute('aria-current','page');
      chips.append(link);
    }
  }
  for(const name of channelBase?[]:categories){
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
    if(extra){extra.items=items;queueMicrotask(()=>extra.refresh?.())}
    if(channelBase){
      const owner=items.find(x=>x.channelUrl&&x.author);
      const heading=element('h2',owner?.author||channelBase.split('/').pop());
      heading.className='lb-yt-channel-name';
      body.insertBefore(heading,chips);
    }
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
    for(const [index,item] of items.entries())grid.append(card(item,index<3));
    body.append(grid);
  }
  return {view,render,searchingWeb};
}

// Keep remote scripts out of the admin document. Only the official cross-origin
// player runs code. Public lists are read as JSON, never as executable markup.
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
    return {frame:frame.href};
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
    const video=node.videoRenderer||node.gridVideoRenderer||node.compactVideoRenderer||node.reelItemRenderer;
    const model=node.shortsLockupViewModel||node.lockupViewModel;
    const meta=model?.metadata?.lockupMetadataViewModel;
    const id=video?.videoId||model?.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId||model?.contentId;
    const title=label(video?.title)||label(video?.headline)||label(meta?.title)||label(model?.overlayMetadata?.primaryText);
    if(videoId(id)&&title){
      const author=label(video?.ownerText)||label(video?.shortBylineText)||label(meta?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts?.[0]?.text);
      const href=site+'/watch?v='+id;
      if(!items.has(href))items.set(href,{href,id,title,author});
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
  collect(data?.contents,0);
  return Array.from(items.values());
}

export function youtubeWebItems(results){
  const items=new Map();
  for(const {href,title} of results){
    const url=new URL(href),id=url.searchParams.get('v');
    if(url.pathname!=='/watch'||!videoId(id)||!youtubeRoute(url)?.frame||items.has(id))continue;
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
export function youtubeView(url,route,form,runScript){
  const view=element('section');
  view.className='lb-youtube lb-source-page';
  const bar=element('div'),home=element('a','YouTube');
  home.href=site+'/';
  bar.className='lb-yt-bar';
  bar.append(home,external(url.href,'YouTubeで開く ↗'));
  view.append(bar,form);
  if(route.frame){
    const holder=element('div'),load=element('button','公式プレーヤーを読み込む');
    load.className='primary';load.type='button';
    const mount=()=>{
      const player=element('iframe');
      player.title='YouTube 動画プレーヤー';
      player.referrerPolicy='strict-origin-when-cross-origin';
      player.allow='fullscreen; encrypted-media; picture-in-picture; web-share';
      player.allowFullscreen=true;
      player.src=route.frame;
      holder.replaceChildren(player);
    };
    load.onclick=mount;
    holder.className='lb-yt-player';
    if(runScript)mount();else holder.append(load);
    view.append(holder,element('p','再生できない場合や、コメント・高評価・チャンネル登録には「YouTubeで開く」を使ってください。'));
    // Removing the frame stops audio even when the dialog stays in memory.
    return {view,suspend:()=>holder.replaceChildren(load)};
  }
  const status=element('p',route.catalog?'動画を読み込んでいます…':'このページは「YouTubeで開く」から利用できます。');
  status.setAttribute('role','status');
  const nav=element('nav');
  for(const [name,path] of [['ショート','/shorts/'],['登録チャンネル','/feed/subscriptions'],['履歴','/feed/history'],['再生リスト','/feed/playlists']]){
    nav.append(external(site+path,name+' ↗'));
  }
  view.append(nav,status);
  function render(items,fromWeb=false){
    status.textContent=fromWeb?'Yahoo! JAPANで見つかったYouTube動画':items.length?'':url.pathname==='/'?'動画を検索するか、上のアドレス欄に動画のURLを入力してください。':
      '公開動画の一覧を取得できませんでした。「YouTubeで開く」で元のページを確認できます。';
    if(!items.length)return;
    const grid=element('div');
    grid.className='lb-yt-grid';
    for(const item of items){
      const link=element('a');
      link.href=item.href;
      if(item.id){
        const img=element('img');
        img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';
        img.src='https://i.ytimg.com/vi/'+item.id+'/hqdefault.jpg';
        link.append(img);
      }
      link.append(element('strong',item.title),element('small',item.author));
      grid.append(link);
    }
    view.append(grid);
  }
  return {view,render};
}

import {images} from './browser-page.js?v=2';
import {names,aliases} from './assets/formats/languages.js?v=1';
// Document previews share a single inert rendering path, including code carried
// inside a page's JSON. No remote nodes, event handlers or styles are adopted.
function element(tag,text,cls){
  const node=document.createElement(tag);
  if(text!=null)node.textContent=text;
  if(cls)node.className=cls;
  return node;
}
function address(raw,base){
  if(!raw)return '';
  try{
    const url=new URL(raw,base);
    if(url.protocol==='https:'&&!url.username&&!url.password)return url.href;
  }catch{}
  return '';
}
function link(label,url){
  const a=element('a',label);
  a.href=url;
  a.rel='noreferrer noopener';
  return a;
}
function fragment(html){
  const template=document.createElement('template');
  template.innerHTML=html;
  return template.content;
}
const allowed=new Set('article h1 h2 h3 h4 h5 h6 p div span br hr ol ul li em b i strong del blockquote pre code kbd table thead tbody tr td th details summary dl dt dd ruby rt rp bdi sup sub mark'.split(' '));
function richText(html,base){
  const body=element('article',null,'lb-prose');
  let budget=40000;
  function append(source,parent,depth){
    if(depth>60)return;
    for(const node of source.childNodes){
      if(--budget<0)return;
      if(node.nodeType===3){parent.append(node.data);continue;}
      if(node.nodeType!==1||node.matches('script,style,template,iframe,svg,object,embed,form,[hidden],[aria-hidden=true]'))continue;
      const tag=node.localName;
      let dest;
      if(allowed.has(tag))dest=element(tag);
      else if(tag==='a'){
        const url=address(node.getAttribute('href'),base);
        if(url)dest=link('',url);
      }else if(tag==='img'&&!base.startsWith('file:')){
        dest=images.copy(node,base);
      }
      if(dest)parent.append(dest);
      append(node,dest||parent,depth+1);
    }
  }
  append(fragment(html),body,0);
  return body;
}

function format(request,signal,receive){
  if(signal.aborted||!window.Worker)return;
  let worker;
  try{worker=new Worker('./assets/formats/worker.js?v=1');}catch{return;}
  const timer=setTimeout(stop,5000);
  function stop(){
    clearTimeout(timer);worker.terminate();signal.removeEventListener('abort',stop);
  }
  signal.addEventListener('abort',stop,{once:true});
  worker.onerror=stop;
  worker.onmessage=event=>{
    stop();
    if(!signal.aborted)receive(event.data);
  };
  worker.postMessage(request);
  return stop;
}
function languageFor(filename,mime='',hint=''){
  const name=filename.toLowerCase().split('/').pop();
  const ext=name.split('.').pop();
  const key=hint.toLowerCase()||ext;
  const map=new Map(Object.entries({
    'c++':'cpp','c#':'csharp','f#':'fsharp','objective-c':'objectivec','shell':'bash',
    'js':'javascript',mjs:'javascript',cjs:'javascript',jsx:'javascript',ts:'typescript',tsx:'typescript',
    'vue':'xml','svelte':'xml','html':'xml','svg':'xml',md:'markdown',mdx:'markdown',
    'py':'python',pyw:'python',rb:'ruby',rs:'rust',kt:'kotlin',kts:'kotlin',cs:'csharp',
    'h':'c',hpp:'cpp',cc:'cpp',cxx:'cpp',yml:'yaml',toml:'ini',sh:'bash',zsh:'bash',
    'ps1':'powershell',bat:'dos',ex:'elixir',exs:'elixir',jl:'julia',hs:'haskell',pl:'perl',
    'clj':'clojure',tex:'latex',txt:'plaintext',jsonl:'json',jsonc:'json',ipynb:'json',
    'm':'objectivec',v:'verilog',asm:'x86asm',proto:'protobuf',vb:'vbnet',fs:'fsharp'
  }));
  if(!hint&&mime&&!/^text\/plain$/.test(mime)){
    if(mime.endsWith('json'))return 'json';
    if(mime.endsWith('xml'))return 'xml';
    const subtype=mime.split('/').pop().replace(/^x-/,'');
    return map.get(subtype)||subtype;
  }
  return map.get(key)||key;
}
function codeView(view,text,name,language,base,signal,rendered){
  const header=element('div',null,'lb-file-info');
  const title=element('strong',name);
  const lines=(text.match(/\n/g)?.length||0)+(text.endsWith('\n')?0:1);
  const info=element('span',lines.toLocaleString('ja-JP')+'行');
  const select=element('select');
  select.setAttribute('aria-label','コードの言語');
  for(const [id,label] of Object.entries(names).sort((a,b)=>a[1].localeCompare(b[1],'en'))){
    select.add(new Option(label,id));
  }
  select.value=Object.hasOwn(names,language)?language:Object.hasOwn(aliases,language)?aliases[language]:'plaintext';
  header.append(title,select,info);
  const pre=element('pre',null,'lb-file-code'),code=element('code',text);
  code.dir='ltr';pre.append(code);view.append(header,pre);
  function article(html){
    const body=richText(html,base);
    if(!body.textContent.trim()&&!body.querySelector('img'))return;
    const toggle=element('button','コードを表示');
    toggle.type='button';pre.hidden=true;
    toggle.onclick=()=>{
      pre.hidden=!pre.hidden;body.hidden=!pre.hidden;
      toggle.textContent=pre.hidden?'コードを表示':'プレビュー';
    };
    header.append(toggle);view.append(body);
  }
  if(rendered)article(rendered);
  else if(language==='markdown'&&text.length<=500000){
    format({mode:'markdown',text},signal,({html})=>article(html));
  }
  let cancel;
  function highlight(){
    cancel?.();
    code.textContent=text;
    if(select.value==='plaintext')return;
    cancel=format({mode:'highlight',language:select.value,text},signal,({html})=>{
      if(!html||html.length>2400000)return;
      const marked=fragment(html);
      // Allow only highlighting spans and require a lossless text round trip.
      if(marked.textContent!==text||marked.querySelector('*:not(span)'))return;
      for(const span of marked.querySelectorAll('span')){
        if(span.attributes.length!==1||!/^hljs-[\w -]+$/.test(span.className))return;
      }
      code.replaceChildren(marked);
    });
  }
  if(text.length<=400000){
    select.onchange=highlight;
    highlight();
  }else{
    select.replaceWith(element('span',names[select.value]+' ・ 大きなファイルのため色分けを省略'));
  }
}
function repository(doc,url,view,signal){
  const data=doc.querySelector('script[data-target="react-app.embeddedData"]');
  if(!data)return;
  const payload=JSON.parse(data.textContent)?.payload;
  const layout=payload?.codeViewLayoutRoute,repo=layout?.repo;
  if(!repo?.ownerLogin||!repo.name)return;
  const route=payload.codeViewRepoRoute||payload.codeViewTreeRoute;
  const blob=payload.codeViewBlobLayoutRoute?.blob||payload.blob;
  const ref=layout.refInfo?.name||route?.refInfo?.name||repo.defaultBranch;
  const path=layout.path||route?.path||'';
  const encode=p=>p.split('/').map(encodeURIComponent).join('/');
  const root=url.origin+'/'+encodeURIComponent(repo.ownerLogin)+'/'+encodeURIComponent(repo.name);
  const fileUrl=(path,dir)=>root+(dir?'/tree/':'/blob/')+encode(ref)+'/'+encode(path);
  const nav=element('nav',null,'lb-repo-path');
  nav.append(link(repo.ownerLogin+' / '+repo.name,root),element('span',ref));
  const parts=path.split('/').filter(Boolean);
  parts.forEach((part,i)=>{
    nav.append(' / ',i===parts.length-1?part:link(part,fileUrl(parts.slice(0,i+1).join('/'),true)));
  });
  view.append(nav);
  if(Array.isArray(route?.tree?.items)){
    const list=element('ul',null,'lb-file-list');
    for(const item of route.tree.items){
      if(typeof item?.name!=='string'||typeof item.path!=='string')continue;
      const dir=item.contentType==='directory';
      const row=element('li'),a=link(item.name,fileUrl(item.path,dir));
      a.className=dir?'lb-folder':'lb-file';row.append(a);list.append(row);
    }
    if(!list.childElementCount)return;
    view.append(list);
    const readme=route.overview?.overviewFiles?.find(item=>item.preferredFileType==='readme');
    if(readme?.richText)view.append(richText(readme.richText,root+'/'));
    return repo.name+' ・ '+list.childElementCount+'件';
  }
  const lines=payload['codeViewBlobLayoutRoute.StyledBlob']?.rawLines||blob?.rawLines||payload.codeViewBlobRoute?.rawLines;
  const rich=payload.codeViewBlobRoute?.richText;
  if(Array.isArray(lines)&&lines.length&&lines.every(line=>typeof line==='string')){
    codeView(view,lines.join('\n'),blob?.displayName||parts.at(-1),languageFor(path,'',blob?.language||''),url.href,signal,rich);
    if(blob?.truncated)view.append(element('p','配信元がファイルの一部のみを返しました。'));
  }else if(rich)view.append(richText(rich,url.href));
  else return;
  return repo.name+' / '+path;
}

// Read structured content without evaluating script or expanding arbitrary state.
function articleData(doc){
  let best,remaining=12000;
  function visit(data,depth){
    if(!data||typeof data!=='object'||depth>14||--remaining<0)return;
    const title=data.headline||data.title||data.name;
    const body=data.articleBody||data.bodyHtml||data.contentHtml||data.markdown||data.body||data.content;
    if(typeof body==='string'&&body.trim()&&(data.articleBody||typeof title==='string')&&body.length>(best?.body.length||0))
      best={title:typeof title==='string'?title:'',body,markdown:!!data.markdown};
    for(const key of Object.keys(data)){
      if(remaining<=0)break;
      if(!/token|session|credential|password|cookie|secret/i.test(key))visit(data[key],depth+1);
    }
  }
  for(const node of doc.querySelectorAll('script[type="application/ld+json"],script[type="application/json"],script#__NEXT_DATA__')){
    if(remaining<=0)break;
    try{visit(JSON.parse(node.textContent),0);}catch{}
  }
  return best;
}
export function documentView({html,mime},url,signal,prepared){
  const view=element('section',null,'lb-doc lb-source-page');
  view.dir='auto';
  if(mime&&!['text/html','application/xhtml+xml'].includes(mime)){
    let title=url.pathname.split('/').pop()||url.hostname;
    try{title=decodeURIComponent(title);}catch{}
    codeView(view,html,title,languageFor(title,mime),url.href,signal);
    return {view,title};
  }
  if(!/embeddedData|application\/(?:ld\+)?json|__NEXT_DATA__/i.test(html))return;
  const doc=prepared||fragment(html);
  if(url.hostname==='github.com'){
    const title=repository(doc,url,view,signal);
    if(title)return {view,title};
    view.replaceChildren();
  }
  const article=articleData(doc);
  if(!article)return;
  // Reuse the parsed HTML without removing the original scripts or styles.
  const main=doc.querySelector('article,main,[role=main]')||doc.body||doc;
  const walker=document.createTreeWalker(main,NodeFilter.SHOW_TEXT);
  let length=0;
  for(let node=walker.nextNode();node;node=walker.nextNode()){
    if(node.parentElement?.closest('script,style,noscript,template,[hidden]'))continue;
    length+=node.data.trim().length;
    if(length>=article.body.length*.8)return;
  }
  if(article.title)view.append(element('h1',article.title));
  if(article.markdown)codeView(view,article.body,'Markdown','markdown',url.href,signal);
  else if(/<(?:p|div|article|h[1-6]|ul|br)\b/i.test(article.body))view.append(richText(article.body,url.href));
  else view.append(element('p',article.body,'lb-text'));
  return {view,title:article.title||url.hostname,article:true};
}

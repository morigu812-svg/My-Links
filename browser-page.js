// Shared by the sanitized reader and the isolated live frame. The latter
// receives this function as source, with no references to the admin page.
export function imageTools(){
  const srcKeys=['data-src','data-original','data-lazy-src','data-original-src','data-lazy','data-actualsrc','data-defer-src','data-lazyload','data-flickity-lazyload-src','data-splide-lazy'];
  const setKeys=['data-srcset','data-lazy-srcset','data-original-srcset','data-src-set','data-flickity-lazyload-srcset','data-splide-lazy-srcset'];
  const first=(node,keys)=>keys.map(key=>node.getAttribute(key)?.trim()).find(Boolean);
  const placeholder=raw=>!raw||/^(?:data:image\/|about:blank|#)|(?:placeholder|spacer|blank|transparent|loading|pixel)\.(?:gif|png|svg|webp|jpg)/i.test(raw);
  function url(value,base){
    if(!value||value.startsWith('#'))return '';
    try{
      const u=new URL(value,base);
      if(u.username||u.password)return '';
      if(u.protocol==='http:')u.protocol='https:';
      if(u.protocol==='https:')return u.href;
      if(/^data:image\/(?:png|gif|jpe?g|avif|webp);base64,[a-z0-9+/=]+$/i.test(value))return value;
    }catch{}
    return '';
  }
  function lazyURL(node,base){
    const value=first(node,srcKeys);
    return /^(?:true|false|auto|lazy|[01])$/i.test(value)?'':url(value,base);
  }
  // Commas in CDN paths and data URLs belong to the URL token.
  function candidates(raw,base){
    const result=[];
    const tokens=/[^,\s]\S*/g;
    let match;
    while((match=tokens.exec(raw||''))){
      const token=match[0];
      let size='';
      if(!token.endsWith(',')){
        const start=tokens.lastIndex,comma=raw.indexOf(',',start);
        tokens.lastIndex=comma<0?raw.length:comma+1;
        size=raw.slice(start,comma<0?raw.length:comma).trim();
      }
      const href=url(token.replace(/,+$/,''),base);
      if(href&&(!size||/^(?:\d+w|\d*\.?\d+x)$/.test(size)))result.push([href,size]);
    }
    return result;
  }
  const promoted=new WeakMap(),sets=new WeakMap(),sizes=new WeakMap();
  function prepare(node,base){
    const lazySet=first(node,setKeys);
    const currentSet=node.getAttribute('srcset');
    if(lazySet&&(placeholder(currentSet)||sets.get(node)===currentSet)){
      const set=candidates(lazySet,base).map(([src,size])=>size?src+' '+size:src).join(', ');
      if(set&&set!==currentSet){sets.set(node,set);node.setAttribute('srcset',set);}
    }
    const size=node.dataset.sizes;
    if(size&&size!=='auto'&&(!node.hasAttribute('sizes')||sizes.get(node)===node.sizes)&&size!==node.sizes){
      sizes.set(node,size);node.sizes=size;
    }
    if(node.localName!=='img')return;
    const raw=node.getAttribute('src')?.trim();
    const src=lazyURL(node,base);
    if(src&&src!==raw&&(placeholder(raw)||promoted.get(node)===raw)){
      if(!node.hasAttribute('loading'))node.loading='lazy';
      promoted.set(node,src);node.src=src;
    }else if(/^http:\/\//i.test(raw)&&url(raw,base))node.src=url(raw,base);
  }
  function sources(img){
    return img.parentElement?.localName==='picture'?Array.from(img.parentElement.querySelectorAll('source')):[];
  }
  const failures=new WeakMap();
  function failed(img){
    if(!img.isConnected||img.naturalWidth)return;
    const failedURL=img.currentSrc||img.src;
    if(!failedURL||!failedURL.startsWith('https:'))return;
    const state=failures.get(img)||{seen:new Set(),retry:false};
    failures.set(img,state);
    if(state.timer||state.seen.size>=4)return;
    state.seen.add(failedURL);
    const base=img.baseURI;
    const choices=[...(state.remaining||[]),url(img.getAttribute('src'),base),lazyURL(img,base)];
    for(const node of [img,...sources(img)]){
      if(node.media&&!matchMedia(node.media).matches)continue;
      for(const [href] of candidates(node.srcset||first(node,setKeys),base))choices.push(href);
    }
    const available=Array.from(new Set(choices)).filter(href=>href&&!placeholder(href)&&!state.seen.has(href));
    const fallback=available.shift();
    state.remaining=available;
    if(!fallback&&state.retry)return;
    if(!fallback)state.retry=true;
    // A site may supply its own replacement while the timer is pending.
    const oldSrc=img.src,oldSet=img.srcset;
    state.timer=setTimeout(()=>{
      state.timer=null;
      if(!img.isConnected||img.naturalWidth||img.src!==oldSrc||img.srcset!==oldSet||
        (img.currentSrc&&img.currentSrc!==failedURL))return;
      if(fallback){
        for(const source of sources(img)){
          if(!source.media||matchMedia(source.media).matches)source.removeAttribute('srcset');
        }
        img.removeAttribute('srcset');
      }
      img.src=fallback||failedURL;
    },fallback?0:450);
  }
  function loaded(img,lazySet){
    clearTimeout(failures.get(img)?.timer);
    failures.delete(img);
    if(img.classList.contains('lazyload')&&img.naturalWidth&&(lazySet||first(img,srcKeys)||first(img,setKeys)))
      img.classList.replace('lazyload','lazyloaded');
  }
  function watch(){
    document.addEventListener('error',event=>{if(event.target?.localName==='img')failed(event.target);},true);
    document.addEventListener('load',event=>{if(event.target?.localName==='img')loaded(event.target);},true);
    const selector='img,picture source';
    new MutationObserver(records=>{
      const nodes=new Set();
      for(const record of records){
        if(record.type==='attributes'){
          if(record.target.matches(selector))nodes.add(record.target);
          continue;
        }
        for(const node of record.addedNodes){
          if(node.nodeType!==1)continue;
          if(node.matches(selector))nodes.add(node);
          if(node.childElementCount)for(const child of node.querySelectorAll(selector))nodes.add(child);
        }
      }
      for(const node of nodes)if(node.isConnected)prepare(node,document.baseURI);
    }).observe(document,{childList:true,subtree:true,attributes:true,attributeFilter:[...srcKeys,...setKeys,'data-sizes']});
  }
  // Copy only image attributes, never remote markup or event handlers.
  function copy(node,base){
    const img=document.createElement('img');
    img.alt=node.alt||'';img.loading='lazy';img.decoding='async';img.referrerPolicy='no-referrer';
    const lazy=lazyURL(node,base);
    const raw=node.getAttribute('src');
    const src=(placeholder(raw)&&lazy)||url(raw,base)||lazy;
    let root=img;
    function responsive(original,dest){
      const set=original.getAttribute('srcset');
      const values=candidates((placeholder(set)&&first(original,setKeys))||set,base);
      if(!values.length)return false;
      const sizes=original.getAttribute('sizes')||original.dataset.sizes;
      if(sizes&&sizes!=='auto')dest.sizes=sizes;
      dest.srcset=values.map(([src,size])=>size?src+' '+size:src).join(', ');
      return true;
    }
    for(const source of sources(node)){
      const dest=document.createElement('source');
      if(!responsive(source,dest))continue;
      dest.media=source.media;dest.type=source.type;
      if(root===img)root=document.createElement('picture');
      root.append(dest);
    }
    if(root!==img)root.append(img);
    if(lazy)img.dataset.src=lazy;
    const lazySet=!!first(node,setKeys);
    img.onerror=()=>failed(img);
    img.onload=()=>loaded(img,lazySet);
    if(!responsive(node,img)&&!src&&root===img)return;
    if(src)img.src=src;
    return root;
  }
  return {prepare,copy,watch};
}
export const images=imageTools();

// Document preparation is shared by the static reader and the isolated preview.
// Only edit the detached document. The original HTML is kept separately.
export function preparePage(doc,address){
  const page=new URL(address);
  let base=page;
  try{
    const raw=doc.querySelector('base[href]')?.getAttribute('href');
    const parsed=new URL(raw||page.href,page);
    if(parsed.protocol==='https:'&&!parsed.username&&!parsed.password)base=parsed;
  }catch{}
  // In an opaque preview even resources on the page's own host are
  // cross-origin. Integrity verification requires a readable CORS response.
  for(const node of doc.querySelectorAll('script[src][integrity],link[href][integrity]')){
    if(node.integrity?.trim()&&!node.hasAttribute('crossorigin'))node.crossOrigin='anonymous';
  }
  for(const node of doc.querySelectorAll('img, picture source'))images.prepare(node,base);
  return {base:base.href,title:doc.title?.replace(/\s+/g,' ').trim().slice(0,200)};
}

// Only navigation controls with an explicit public destination. A form with
// any other fields is never converted into a link or serialized.
export function buttonLink(button,page,base){
  if(!button||button.closest('[hidden],[inert],[aria-disabled=true],:disabled,a[href]'))return;
  const form=button.form;
  let raw;
  if(form){
    if(button.type!=='submit'||button.name||form.method!=='get'||
       button.hasAttribute('formmethod')||Array.from(form.elements).some(el=>el!==button))return;
    raw=button.getAttribute('formaction')||form.getAttribute('action');
  }else raw=button.getAttribute('data-href')||button.getAttribute('data-url');
  if(!raw?.trim()||raw.trim().startsWith('#'))return;
  try{
    const dest=new URL(raw,base);
    if(dest.protocol==='https:'&&dest.origin===new URL(page).origin&&!dest.username&&!dest.password)return dest.href;
  }catch{}
}

// Shared by the static reader and the preview. Never serialize a whole form.
// Extra filters must be chosen by the reader, not supplied by a hidden field.
export function searchChoices(form,visible){
  const filters=[
    ['lang,language','検索言語',/^[a-z]{2,3}(-[a-z]{2,8})?$/i],
    ['sort,sort_by,orderby','並べ替え',/^(?:relevance|relevant|popular|popularity|views|newest|oldest|recent|updated|title|date|name|price|rating|score)(?:[-_](?:asc|desc))?$/i],
    ['order,direction','順序',/^(?:asc|desc|ascending|descending)$/i],
    ['type','種類',/^(?:all|web|images?|news|videos?|articles?|posts?|pages?|books?|products?|repositories|issues|discussions|code)$/i]
  ];
  const fields=[];
  for(const [names,label,valid] of filters){
    const field=form.querySelector(names.split(',').map(n=>'select[name="'+n+'"]').join(','));
    if(!field||field.form!==form||field.multiple||field.matches(':disabled')||field.options.length>300||
       field.closest('[hidden],[inert],[aria-hidden=true]')||field.style.display==='none'||field.style.visibility==='hidden'||
       (visible&&!visible(field)))continue;
    const options=Array.from(field.options).filter(o=>!o.matches(':disabled')&&!o.closest('[hidden],[aria-hidden=true]')&&
      o.style.display!=='none'&&valid.test(o.value)).map(o=>({
        label:(o.label||o.value).trim().slice(0,80),code:o.value,selected:o.selected
      }));
    const language=names==='lang,language';
    if(options.length&&(!language||options.some(o=>o.selected)))fields.push({field,key:field.name,label,options,language});
  }
  return fields;
}

// Serialized into srcdoc. No closures over the administrator document, account,
// or GAS bridge. The port is established before any site script runs.
export function installPage(port,send,initial,searchKey,findText,buttonLink,searchChoices){
  const NativeURL=window.URL;
  const site=new NativeURL(initial);
  const base=document.querySelector('base[href]');
  const fixedBase=document.baseURI!==initial;
  let current=site.href;
  // Document metadata follows virtual routes without changing the security origin.
  for(const key of ['URL','documentURI']){
    try{Object.defineProperty(document,key,{configurable:true,get:()=>current});}catch{}
  }
  const isSrcdoc=value=>value==='about:srcdoc'||value===location;
  const resolve=value=>isSrcdoc(value)?current:value;
  // Routers often construct a base from location.origin inside an opaque frame.
  // Only normalize the base argument. Keep the real origin and network policy intact.
  function resolveBase(value){
    if(typeof value==='string'){
      if(value==='null'||value==='null/')return site.origin+'/';
      if(/^about:srcdoc[?#]/.test(value))return current;
    }
    return resolve(value);
  }
  // Libraries use new URL(relative, location.href) instead of document.baseURI.
  // Leave actual origin checks and the Location object to the browser.
  window.URL=class URL extends NativeURL{
    constructor(value,relativeTo){
      super(resolve(value),resolveBase(relativeTo));
    }
  };

  // In srcdoc, location.origin + '/api/...' becomes a relative 'null/api/...'.
  // Repair only simple reads on the original host. Never forward a Request,
  // headers, credentials or a body, and let the browser enforce CORS and CSP.
  if(location.origin==='null'&&site.protocol==='https:'&&typeof window.fetch==='function'){
    const nativeFetch=window.fetch.bind(window);
    window.fetch=function fetch(input,init){
      if(typeof input==='string'&&/^null\/api\//.test(input)&&
         (!init||Object.keys(init).every(key=>key==='signal'))){
        const url=new NativeURL(input.slice(4),site.origin);
        if(url.origin===site.origin&&url.pathname.startsWith('/api/')){
          return nativeFetch(url.href,{credentials:'omit',mode:'cors',referrerPolicy:'no-referrer',signal:init?.signal});
        }
      }
      return nativeFetch(input,init);
    };
  }
  for(const method of ['canParse','parse']){
    if(typeof NativeURL[method]==='function')Object.defineProperty(window.URL,method,{
      configurable:true,writable:true,value:(value,relativeTo)=>NativeURL[method](resolve(value),resolveBase(relativeTo))
    });
  }
  function visible(el){
    if(!el||el.disabled||el.readOnly||el.closest('[hidden],[inert],[aria-hidden="true"]'))return false;
    const rect=el.getBoundingClientRect();
    if(rect.width<=1||rect.height<=1||rect.top>=innerHeight||rect.bottom<=0||rect.left>=innerWidth||rect.right<=0)return false;
    if(el.checkVisibility)return el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true});
    for(let node=el;node;node=node.parentElement){
      const style=getComputedStyle(node);
      if(style.visibility!=='visible'||style.opacity==='0')return false;
    }
    return true;
  }
  // A public site search is a single search term, never a serialized form.
  // Keep changes made by script, hidden fields and credentials out of the URL.
  const edits=new WeakMap(),selections=new WeakMap();
  addEventListener('change',event=>{
    if(event.isTrusted&&event.target.localName==='select')selections.set(event.target,event.target.value);
  },true);
  addEventListener('input',event=>{
    const el=event.target;
    if(event.isTrusted&&(el.type==='text'||el.type==='search'||(el.localName==='textarea'&&(searchKey||el.form?.getAttribute('role')==='search'))))
      edits.set(el,el.value);
  },true);
  function search(event,field,button){
    if(!event.isTrusted||event.defaultPrevented||!visible(field)||edits.get(field)!==field.value)return;
    const value=field.value.trim();
    if(!value||value.length>2048||field.matches('[autocomplete*="password" i],[autocomplete*="one-time-code" i]'))return;
    const form=field.form;
    if(form?.querySelector('input[type=password i],input[type=file i],input[type=email i]'))return;
    if(searchKey&&field.name===searchKey){
      event.preventDefault();
      send({type:'query',query:value});
      return;
    }
    if(!form||(field.type==='textarea'&&form.getAttribute('role')!=='search')||!['search','text','textarea'].includes(field.type)||! /^(?:q|s|query|search|search_query|searchterm|searchword|keyword|keywords|term|word|text|k|p)$/i.test(field.name))return;
    const method=button?.getAttribute('formmethod')??form.getAttribute('method')??'get';
    if(method.toLowerCase()!=='get')return;
    let target;
    try{
      const raw=button?.getAttribute('formaction')??form.getAttribute('action');
      target=new NativeURL(raw||current,document.baseURI);
    }catch{return;}
    if(target.origin!==site.origin||target.username||target.password)return;
    if(field.type!=='search'&&form.getAttribute('role')!=='search'&&
      !/search|find|lookup|検索/i.test([target.pathname,field.placeholder,form.className,form.id].join(' ')))return;
    target.search='';target.hash='';
    target.searchParams.set(field.name,value);
    for(const choice of searchChoices(form,visible)){
      if(!choice.language&&selections.get(choice.field)!==choice.field.value)continue;
      const selected=choice.options.find(item=>item.selected);
      if(selected)target.searchParams.set(choice.key,selected.code);
    }
    event.preventDefault();
    send({type:'search',href:target.href,top:scrollY});
  }
  function searchField(form){
    if(!form)return;
    const candidates=Array.from(form.querySelectorAll('input,textarea')).filter(e=>edits.has(e)&&visible(e));
    return candidates.length===1?candidates[0]:undefined;
  }
  // Form navigation is sandboxed, so Chromium suppresses submit itself.
  // Run the site's validation and cancelable handlers before our search fallback.
  function submitSearch(event,field,button){
    if(!event.isTrusted||event.defaultPrevented||!visible(field)||!edits.has(field))return;
    const form=field.form;
    if(form){
      if(field.type==='textarea'&&!searchKey&&form.getAttribute('role')!=='search')return;
      if(!form.noValidate&&!button?.formNoValidate&&!form.reportValidity())return;
      if(!form.dispatchEvent(new SubmitEvent('submit',{bubbles:true,cancelable:true,submitter:button||null})))return;
      if(!form.isConnected||field.form!==form)return;
    }
    search(event,field,button);
  }
  addEventListener('keydown',event=>{
    if(event.key!=='Enter'||event.isComposing||event.keyCode===229||event.shiftKey||!edits.has(event.target))return;
    const field=event.target;
    if(field.form&&field.type!=='textarea'){
      // Native implicit submission clicks the default submitter first.
      if(Array.from(field.form.elements).some(el=>el.type==='submit'||el.type==='image'))return;
      if(searchField(field.form)!==field)return;
    }
    submitSearch(event,field,null);
  });
  addEventListener('click',event=>{
    const button=event.target.closest?.('button,input[type="submit" i],input[type="image" i]');
    if(button&&(button.type==='submit'||button.type==='image')&&button.name!=='btnI')
      submitSearch(event,searchField(button.form),button);
  });
  addEventListener('submit',event=>{
    if(event.submitter?.name!=='btnI')search(event,searchField(event.target),event.submitter);
  });

  // A mobile disclosure can be inert when the site's menu bundle fails.
  // Only offer links from its own menu, after giving the real button time
  // to open it. Keep the dialog, labels and link targets inside the sandbox.
  function linkText(a){
    const text=a.getAttribute('aria-label')?.trim();
    if(text)return [text];
    const labels=[];
    const nodes=document.createTreeWalker(a,NodeFilter.SHOW_TEXT);
    for(let node=nodes.nextNode();node;node=nodes.nextNode()){
      if(node.parentElement.closest('svg,style,script,[aria-hidden=true]'))continue;
      if(node.data.trim())labels.push(node.data.trim().replace(/\s+/g,' '));
    }
    if(!labels.length&&a.querySelector('img')?.alt)labels.push(a.querySelector('img').alt);
    return labels;
  }
  let disclosureTimer;
  function checkMenu(event){
    clearTimeout(disclosureTimer);
    const button=event.composedPath().find(el=>el.matches?.('button,[role=button]'));
    if(!button||button.form||button.closest('a[href]')||button.getAttribute('aria-expanded')==='true')return;
    const label=button.getAttribute('aria-label')||button.textContent.trim();
    const named=/^(?:(?:toggle|open|show|main|site|global)\s+)*(?:menu|navigation|nav)|^(?:メイン|サイト|グローバル)?(?:メニュー|ナビゲーション)/i.test(label);
    const id=button.getAttribute('aria-controls');
    const controlled=id&&button.getRootNode().getElementById?.(id);
    const nav=controlled||(named&&(
      button.closest('nav')||button.closest('header')?.querySelector('nav')||document.querySelector('nav,[role=navigation]')));
    if(!nav||(!named&&(!controlled||!button.hasAttribute('aria-expanded'))))return;
    const wasHidden=nav.hidden;
    // Visible links elsewhere in the header do not mean this panel opened.
    const shown=()=>Array.from(nav.querySelectorAll('a[href]')).filter(visible);
    const initial=shown();
    const open=()=>!button.isConnected||!nav.isConnected||button.getAttribute('aria-expanded')==='true'||
      document.querySelector('dialog[open],[role=dialog][aria-modal=true]:not([hidden])')||
      shown().some(link=>!initial.includes(link));
    if(open()||(initial.length&&initial.length===nav.querySelectorAll('a[href]').length))return;
    const before=current;
    disclosureTimer=setTimeout(()=>{
      if(open()||before!==current||!visible(button)||!document.hasFocus())return;
      if(controlled&&wasHidden&&!nav.querySelector('a[href]')&&nav.hidden&&
         !nav.matches('dialog,[popover]')&&!nav.querySelector('form,input,textarea,iframe')){
        nav.hidden=false;
        button.setAttribute('aria-expanded','true');
        const close=()=>{
          nav.hidden=true;
          button.setAttribute('aria-expanded','false');
        };
        button.addEventListener('click',close,{once:true});
        return;
      }
      const links=new Map();
      for(const a of nav.querySelectorAll('a[href]:not([download])')){
        const text=linkText(a);
        const raw=a.getAttribute('href').trim();
        if(!text.length||!raw||raw==='#')continue;
        try{
          const url=new NativeURL(raw,raw.startsWith('#')?current:document.baseURI);
          if(url.protocol==='https:'&&!url.username&&!url.password&&!links.has(url.href))links.set(url.href,text);
        }catch{}
      }
      if(!links.size)return;
      const host=document.createElement('div'),root=host.attachShadow({mode:'open'});
      root.innerHTML='<style>dialog{color-scheme:light dark;box-sizing:border-box;width:min(430px,94vw);max-height:82vh;overflow:auto;overscroll-behavior:contain;padding:0 18px 9px;color:CanvasText;background:Canvas;border:0;border-radius:20px;font:16px/1.45 system-ui;overflow-wrap:anywhere}dialog::backdrop{background:#11182770}header{display:flex;align-items:center;gap:8px;position:sticky;top:0;padding:8px 0;background:Canvas}button{border:0;background:none;color:LinkText;margin-left:auto;font:inherit;padding:10px;cursor:pointer}a{display:block;text-decoration:none;color:inherit;padding:13px 4px;border-top:1px solid #8884}a:hover{text-decoration:underline}small{display:block;color:GrayText}</style>'+
        '<dialog aria-label="メニュー"><header><strong>メニュー</strong><button type="button">閉じる</button></header></dialog>';
      const dialog=root.querySelector('dialog');
      if(!dialog.showModal)return;
      for(const [href,[title,...rest]] of links){
        const a=document.createElement('a');
        a.href=href;a.textContent=title;
        if(a.origin!==site.origin)rest.push(a.hostname);
        if(rest.length){
          const details=document.createElement('small');
          details.textContent=rest.join(' ');a.append(details);
        }
        dialog.append(a);
      }
      dialog.addEventListener('click',e=>{
        if(e.target.closest('a,button')||e.target===dialog)dialog.close();
      });
      dialog.onclose=()=>host.remove();
      document.body.append(host);
      dialog.showModal();
    },500);
  }
  // Modifier clicks must not navigate the opaque frame or leak its origin.
  function backgroundLink(event){
    if(!event.isTrusted||event.defaultPrevented||event.altKey||
       !(event.button===1||event.button===0&&(event.ctrlKey||event.metaKey)))return;
    const link=event.composedPath().find(el=>el.matches?.('a[href]:not([download])'));
    const raw=link?.getAttribute('href')?.trim();
    if(!raw)return;
    try{
      const dest=new NativeURL(raw,document.baseURI);
      if(dest.protocol!=='https:'||dest.username||dest.password)return;
      event.preventDefault();
      send({type:'background',href:dest.href});
    }catch{}
  }
  addEventListener('click',backgroundLink,true);
  addEventListener('auxclick',backgroundLink,true);
  let click=null;
  addEventListener('click',event=>{
    if(!event.isTrusted||event.button!==0||event.metaKey||event.ctrlKey||event.altKey||event.shiftKey)return;
    checkMenu(event);
    click={event,top:scrollY,handled:false};
    const gesture=click;
    // Save the destination during capture. The composed path is cleared
    // after dispatch and a site can stop propagation before the window.
    const path=event.composedPath();
    const link=path.find(el=>el.matches?.('a[href],area[href]'));
    const button=!link&&path.find(el=>el.matches?.('button,input[type=submit i],[role=link],[role=button]'));
    const raw=(link?.getAttribute('href')||buttonLink(button,current,document.baseURI)||'').trim();
    setTimeout(()=>{
      if(click===gesture)click=null;
      if(button&&gesture.dest&&button.isConnected&&visible(button)&&!event.defaultPrevented&&
         !gesture.handled&&button.getAttribute('aria-expanded')!=='true'&&!document.querySelector('dialog[open]'))follow(gesture);
    },0);
    if(!raw||link?.hasAttribute('download')||(link||button).closest('[inert],[aria-disabled=true],:disabled'))return;
    let dest;
    try{dest=new NativeURL(raw,document.baseURI);}catch{return;}
    if(!['http:','https:'].includes(dest.protocol)||dest.username||dest.password||(button&&dest.origin!==site.origin))return;
    gesture.dest=dest;
    gesture.anchor=raw.startsWith('#')||dest.href.split('#')[0]===current.split('#')[0]&&dest.href.includes('#');
    if(!link){
      // A GET form with no fields would otherwise be blocked by form-action.
      if(!button.form)gesture.deferred=true;
      return;
    }
    // A stopped click still has a browser default action. Keep it out of
    // the srcdoc frame even when an ancestor stops bubbling.
    const stopped=e=>{
      if(e===event&&e.cancelBubble)handleLink(e);
    };
    const listeners=new AbortController();
    for(const el of path)if(el.nodeType===1)el.addEventListener('click',stopped,{signal:listeners.signal});
    setTimeout(()=>listeners.abort(),0);
  },true);
  function follow(gesture){
    if(!gesture.dest||gesture.handled)return;
    gesture.handled=true;
    if(gesture.anchor)send({type:'anchor',hash:gesture.dest.hash||'#',top:gesture.top});
    else send({type:'link',href:gesture.dest.href,top:gesture.top});
  }
  function handleLink(event){
    if(click?.event!==event||click.deferred||!click.dest||event.defaultPrevented)return;
    event.preventDefault();
    follow(click);
  }
  addEventListener('click',handleLink);

  // location.assign/replace and scripted navigation do not dispatch a link
  // click. Keep user-initiated document navigation in the HTML reader.
  if (window.navigation?.addEventListener) {
    window.navigation.addEventListener('navigate', event => {
      if (!event.cancelable || event.hashChange || event.downloadRequest != null ||
          event.formData || event.destination?.sameDocument || !event.userInitiated) return;
      let target;
      try { target = new NativeURL(event.destination.url, current); } catch { return; }
      if (target.protocol !== 'https:' || target.username || target.password) return;
      event.preventDefault();
      send({type:'link',href:target.href,top:scrollY});
    });
  }

  // Keep client-side route state inside this frame. In particular, a site's
  // replaceState during startup cannot change the parent URL or request a page.
  const states=new Map();
  let route=0,sequence=0;
  const originalState=history.state;
  states.set(route,{url:current,state:originalState});
  function setBase(url){
    current=url;
    if(!fixedBase&&base)base.href=url;
  }
  function stateChange(replace,state,href){
    const url=href==null||isSrcdoc(href)?new NativeURL(current):new NativeURL(href,current);
    if(url.origin!==site.origin||url.username||url.password)
      throw new DOMException('Invalid route origin','SecurityError');
    const copy=typeof structuredClone==='function'?structuredClone(state):state;
    const changed=url.href!==current;
    const user=click&&!click.handled&&changed&&url.href.length<=2048;
    if(user&&!replace)route=++sequence;
    setBase(url.href);
    states.set(route,{url:current,state:copy});
    if(user){
      click.handled=true;
      send({type:'route',href:current,route,replace,top:click.top});
    }
  }
  function travel(step){
    if(!click||click.handled||(step!==1&&step!==-1))return;
    click.handled=true;
    send({type:'travel',step,top:click.top});
  }
  try{
    Object.defineProperties(history,{
      state:{configurable:true,get:()=>states.get(route)?.state},
      back:{configurable:true,writable:true,value:()=>travel(-1)},
      forward:{configurable:true,writable:true,value:()=>travel(1)},
      go:{configurable:true,writable:true,value:step=>travel(Number(step))},
      pushState:{configurable:true,writable:true,value:(state,title,url)=>stateChange(false,state,url)},
      replaceState:{configurable:true,writable:true,value:(state,title,url)=>stateChange(true,state,url)}
    });
  }catch{}
  let queued=false;
  addEventListener('scroll',()=>{
    if(queued)return;
    queued=true;
    requestAnimationFrame(()=>{queued=false;send({type:'scroll',top:scrollY});});
  },{passive:true});
  let cancelRestore=()=>{};
  function restore({hash,top,route:destination}){
    cancelRestore();
    const oldURL=current;
    if(destination!==route&&states.has(destination)){
      route=destination;
      const item=states.get(route);
      setBase(item.url);
      dispatchEvent(new PopStateEvent('popstate',{state:item.state}));
    }
    const next=current.split('#')[0]+(hash||'');
    if(current!==next)setBase(next);
    if(new NativeURL(oldURL).hash!==new NativeURL(current).hash)dispatchEvent(new HashChangeEvent('hashchange',{oldURL,newURL:current}));
    let id=hash.slice(1);
    try{id=decodeURIComponent(id);}catch{}
    let lastTarget,lastPosition;
    function apply(){
      if(typeof top==='number'||!id){
        scrollTo({top:top||0,behavior:'instant'});
        return !top||scrollY>=top-1;
      }
      const match=document.getElementById(id)||document.getElementsByName(id)[0];
      if(match){
        const position=match.getBoundingClientRect().top+scrollY;
        if(match!==lastTarget||Math.abs(position-lastPosition)>0.5){
          match.scrollIntoView({block:'start',behavior:'instant'});
          lastTarget=match;lastPosition=position;
        }
        return true;
      }
      if(id.toLowerCase()==='top'){scrollTo(0,0);return true;}
      return false;
    }
    if(apply()&&(typeof top==='number'||!id||id.toLowerCase()==='top'))return;
    // Late rendering and images can move the target. User input always wins.
    let frame=0;
    const observer=new MutationObserver(retry);
    const resize=typeof ResizeObserver==='function'?new ResizeObserver(retry):null;
    if(document.body)resize?.observe(document.body);
    const events=['wheel','touchstart','pointerdown','keydown'];
    const timer=setTimeout(()=>cancelRestore(),3000);
    const stop=cancelRestore=()=>{
      observer.disconnect();resize?.disconnect();cancelAnimationFrame(frame);clearTimeout(timer);
      for(const key of events)removeEventListener(key,stop,true);
      removeEventListener('load',retry,true);
    };
    function retry(){
      if(!frame)frame=requestAnimationFrame(()=>{
        frame=0;
        if(apply()&&typeof top==='number')stop();
      });
    }
    for(const key of events)addEventListener(key,stop,true);
    addEventListener('load',retry,true);
    observer.observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['id','name']});
  }
  addEventListener('keydown',event=>{
    if(event.isTrusted&&(event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='f'){
      event.preventDefault();send({type:'findOpen'});
    }
  },true);
  port.onmessage=({data})=>{
    if(data?.type==='restore')restore(data);
    if(data?.type==='find'){
      const result=findText(document.body,data.query,data.index);
      send({type:'matches',id:data.id,...result});
    }
  };
  return visible;
}

// Some applications only deliver a navigation shell before their APIs run.
// Offer the public links that are actually present, without fabricating results.
export function siteNavigation(doc,page,base){
  const main=doc.querySelector('main,[role="main"]');
  if(!main||main.querySelector('img[src],iframe,video,canvas,input,button,textarea,select,object,picture')||
     main.querySelector('h1,h2,p,article')?.textContent.trim().length>32)return;
  const text=main.cloneNode(true);
  text.querySelectorAll('script,style,template,noscript,svg,[hidden],[aria-hidden="true"]').forEach(el=>el.remove());
  if(!/^(?:loading|読み込み中|読込中|please wait)?[.…\s]*$/i.test(text.textContent.trim()))return;
  const site=new URL(page);
  const links=new Map();
  for(const a of doc.querySelectorAll('a[href]')){
    if(a.closest('[hidden],footer,[aria-hidden=true],template')||a.hasAttribute('download'))continue;
    const raw=a.getAttribute('href').trim();
    if(!raw||raw.startsWith('#'))continue;
    try{
      const href=new URL(raw,base);
      if(href.origin!==site.origin||href.username||href.password||href.href===site.href||links.has(href.href))continue;
      const label=(a.getAttribute('aria-label')||a.textContent||a.querySelector('img')?.alt||'')
        .trim().replace(/\s+/g,' ').slice(0,120).replace(/^(.{2,})\1$/u,'$1');
      if(label)links.set(href.href,label);
    }catch{}
  }
  if(!links.size)return;
  return links;
}

// A static copy cannot run the site's form. Build a separate, visibly labelled
// search box using only a same-origin GET endpoint and its search parameter.
export function searchDescriptor(doc,page,base,accept){
  const site=new URL(page);
  for(const form of doc.querySelectorAll('form')){
    if((form.getAttribute('method')||'get').toLowerCase()!=='get'||
       form.closest('[hidden],[aria-hidden=true]')||
       form.querySelector('input[type="password" i],input[type="email" i],input[type="file" i],[formaction],[formmethod]'))continue;
    let url;
    try{url=new URL(form.getAttribute('action')||page,base);}catch{continue;}
    if(url.origin!==site.origin||url.username||url.password)continue;
    url.hash='';url.search='';
    for(const field of form.querySelectorAll('input[name],textarea[name]')){
      if(field.type==='textarea'&&form.getAttribute('role')!=='search')continue;
      if(field.form!==form||!['search','text','textarea'].includes(field.type)||field.matches(':disabled,[readonly],[autocomplete*="password" i],[autocomplete*="one-time-code" i]')||
         !/^(?:q|s|query|search|search_query|searchterm|searchword|keyword|keywords|term|word|text|k|p)$/i.test(field.name))continue;
      if(field.type!=='search'&&form.getAttribute('role')!=='search'&&
         !/search|find|lookup|検索/i.test([url.pathname,field.placeholder,form.className,form.id].join(' ')))continue;
      if(accept&&!accept(field))continue;
      const result={name:site.hostname,key:field.name,url:url.href};
      if(!accept)result.filters=searchChoices(form).map(({key,label,options,language})=>({key,label,options,language}));
      return result;
    }
  }
}

// Direct fallback only for an explicit public document whose network fetch
// failed. Cross-origin opt-in, content type and browser permission still apply.
export async function readPublicPage(target,signal){
  if(target.protocol!=='https:'||target.port||target.origin===location.origin||
     target.username||target.password||!/^([a-z0-9-]+\.)+[a-z]{2,63}$/i.test(target.hostname)||
     /\.(local|localhost|test|invalid|lan|home|internal|corp|arpa|onion)$/i.test(target.hostname))return;
  const controller=new AbortController();
  const abort=()=>controller.abort();
  if(signal.aborted)return;
  let timeout=setTimeout(abort,9000);
  signal.addEventListener('abort',abort,{once:true});
  try{
    const response=await fetch(target.href,{method:'GET',mode:'cors',credentials:'omit',referrerPolicy:'no-referrer',
      cache:'no-store',redirect:'error',signal:controller.signal});
    const type=response.headers.get('content-type')||'';
    const mime=type.split(';')[0].trim().toLowerCase();
    if(!response.ok||response.type!=='cors'||!['text/html','application/xhtml+xml','text/plain','application/json','text/markdown'].includes(mime))return;
    if(!response.body?.getReader)return;
    const stream=response.body.getReader();
    // Buffer only the header, even when the server splits a meta tag across packets.
    const prefix=new Uint8Array(1024);
    let used=0,decoder;
    function start(){
      const bytes=prefix.subarray(0,used);
      const header=new TextDecoder('windows-1252').decode(bytes).replace(/<!--[\s\S]*?-->/g,'');
      const bom=bytes[0]===239&&bytes[1]===187&&bytes[2]===191?'utf-8':
        bytes[0]===255&&bytes[1]===254?'utf-16le':bytes[0]===254&&bytes[1]===255?'utf-16be':null;
      const meta=mime==='text/html'&&/<meta\s[^>]*?\bcharset\s*=\s*["']?([\w.-]+)/i.exec(header)?.[1];
      for(const label of [bom,/charset\s*=\s*["']?([\w.-]+)/i.exec(type)?.[1],meta,'utf-8']){
        if(label)try{decoder=new TextDecoder(label);break;}catch{}
      }
      html=decoder.decode(bytes,{stream:true});
    }
    let html='';
    while(true){
      const {value,done}=await stream.read();
      if(done)break;
      // Apply the timeout to inactivity, allowing large downloads to finish.
      clearTimeout(timeout);
      timeout=setTimeout(abort,9000);
      let offset=0;
      if(!decoder){
        offset=Math.min(value.length,prefix.length-used);
        prefix.set(value.subarray(0,offset),used);used+=offset;
        if(used<prefix.length)continue;
        start();
      }
      html+=decoder.decode(value.subarray(offset),{stream:true});
    }
    if(!decoder)start();
    html+=decoder.decode();
    if(html.trim()&&!html.includes('\0'))return {base:target.href,host:target.hostname,html,mime,direct:true};
  }finally{
    abort();clearTimeout(timeout);signal.removeEventListener('abort',abort);
  }
}

// One active Range, even when a source file contains thousands of matches.
// Text nodes stay intact so React and other frameworks keep ownership of them.
export function findText(root,query,index,viewport){
  const marks=globalThis.CSS?.highlights;
  const selection=getSelection();
  marks?.delete('lb-match');
  if(!marks&&selection?.rangeCount)selection.removeAllRanges();
  if(!query||!root)return {index:0,total:0};
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  const pattern=new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'giu');
  let first,last,chosen,total=0;
  for(let node=walker.nextNode();node;node=walker.nextNode()){
    if(!node.data.trim())continue;
    const el=node.parentElement;
    if(!el||el.closest('script,style,template,noscript,select,textarea,[hidden],[inert]'))continue;
    let checked=false;
    for(const match of node.data.matchAll(pattern)){
      if(!checked){
        if(!el.getClientRects().length||el.checkVisibility?.({checkOpacity:true,checkVisibilityCSS:true})===false)break;
        checked=true;
      }
      last={node,offset:match.index,length:match[0].length};
      first??=last;
      if(++total===index)chosen=last;
    }
  }
  if(!total)return {index:0,total};
  if(!chosen){chosen=index<1?last:first;index=index<1?total:1;}
  const range=document.createRange();
  range.setStart(chosen.node,chosen.offset);
  range.setEnd(chosen.node,chosen.offset+chosen.length);
  if(marks&&globalThis.Highlight)marks.set('lb-match',new Highlight(range));
  else selection?.addRange(range);
  chosen.node.parentElement.scrollIntoView({block:'nearest',inline:'nearest'});
  const box=range.getBoundingClientRect();
  const bounds=viewport?.getBoundingClientRect()||{top:0,bottom:innerHeight};
  if(box.top<bounds.top+12||box.bottom>bounds.bottom-12)
    (viewport||window).scrollBy({top:box.top-(bounds.top+bounds.bottom)/2,behavior:'instant'});
  return {index,total};
}

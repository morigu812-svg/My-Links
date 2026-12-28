'use strict';
// Runs once in the isolated world of the active tab. Rebuild only visible
// content, never serialise the document, inputs, scripts or arbitrary attributes.
function capturePage(destination){
  function snapshot(){
    const safeURL=value=>{
      try{
        const url=new URL(value);
        if(!/^https?:$/.test(url.protocol)||url.username||url.password)return '';
        url.hash='';
        return url.href;
      }catch{return '';}
    };
    const properties=('display color background-color font-family font-size font-weight font-style line-height letter-spacing text-align text-decoration-line white-space word-break border-radius border-width border-color border-style padding margin box-sizing flex-direction flex-wrap align-items justify-content gap object-fit vertical-align').split(' ');
    const styles=new Map();
    const allowed=new Set('article main aside section figure figcaption header footer nav p div ul ol li h1 h2 h3 h4 h5 h6 a img br hr span time strong small em b i pre code table thead tbody tfoot tr td th blockquote dl dt dd'.split(' '));
    const skip=new Set('script template style noscript input select option textarea button iframe object embed canvas svg video audio dialog datalist'.split(' '));
    const out=document.implementation.createHTMLDocument('');
    let count=0,length=0,partial=false;
    function walk(node,parent,depth){
      if(count++>=18000||length>1800000||depth>55){partial=true;return;}
      if(node.nodeType===3){
        const value=node.data.slice(0,100000);
        if(value.length<node.data.length)partial=true;
        parent.append(out.createTextNode(value));length+=value.length;return;
      }
      if(node.nodeType!==1||node.namespaceURI!=='http://www.w3.org/1999/xhtml'||skip.has(node.localName)||
          node.hidden||node.isContentEditable||node.matches('[role="textbox"],[aria-hidden="true"],[inert]'))return;
      const css=getComputedStyle(node);
      if(css.display==='none'||css.visibility!=='visible'||css.opacity==='0'||css.contentVisibility==='hidden')return;
      const tag=node.localName;
      const el=out.createElement(allowed.has(tag)?tag:(css.display==='inline'?'span':'div'));
      if(tag==='img'){
        const src=safeURL(node.currentSrc||node.src);
        if(!src)return;
        el.setAttribute('data-src',src);
        el.alt=node.alt.slice(0,500);
        const width=Math.round(node.getBoundingClientRect().width);
        if(width>0)el.width=width;
      }
      if(tag==='a'&&node.hasAttribute('href')){
        const url=safeURL(node.href);
        if(url)el.setAttribute('href',url);
      }
      const style=properties.map(k=>{
        const v=css.getPropertyValue(k);
        return v&&v.length<220&&!/[{}<>@;\\]|url\s*\(/i.test(v)?k+':'+v:'';
      }).filter(Boolean).join(';');
      if(!styles.has(style)&&styles.size<2000)styles.set(style,'c'+styles.size);
      if(styles.has(style))el.className=styles.get(style);
      else partial=true;
      parent.append(el);
      for(const child of node.childNodes){
        if(count>=18000||length>1800000){partial=true;break;}
        walk(child,el,depth+1);
      }
    }
    if(!document.body)return null;
    walk(document.body,out.body,0);
    const sheet=Array.from(styles,([style,key])=>'.'+key+'{'+style+'}').join('\n');
    const html='<style>'+sheet+'</style>'+out.body.innerHTML;
    if(html.length>5000000||new Blob([html]).size>5000000)return {large:true};
    return {html,base:location.origin+'/',partial};
  }
  globalThis.lbStopCapture?.();
  if(document.querySelector('input[type="password"]'))return {protected:true};
  const first=snapshot();
  if(!destination||!first?.html)return first;
  const address=location.href,started=Date.now();
  let heartbeat=started;
  if(destination.origin!==location.origin)return null;
  const port=chrome.runtime.connect({name:'lb-stream'});
  let last=first.html,dirty=false,closed=false,ready=false;
  const stopButton=document.createElement('button');
  stopButton.type='button';
  stopButton.textContent='LINK BASE 同期を停止';
  stopButton.style.cssText='all:initial!important;position:fixed!important;bottom:16px!important;right:16px!important;z-index:2147483647!important;background:#132237!important;color:white!important;font:600 14px system-ui!important;padding:12px 16px!important;cursor:pointer!important;border-radius:18px!important';
  const observer=new MutationObserver(()=>{dirty=true;});
  function stop(){
    if(closed)return;
    closed=true;
    observer.disconnect();clearInterval(timer);clearTimeout(limit);
    window.removeEventListener('pagehide',stop);
    stopButton.remove();
    delete globalThis.lbStopCapture;
    port.disconnect();
  }
  globalThis.lbStopCapture=stop;
  const limit=setTimeout(stop,600000);
  const timer=setInterval(()=>{
    if(Date.now()-started>=600000||location.href!==address||!stopButton.isConnected||document.querySelector('input[type="password"]'))return stop();
    if(ready&&Date.now()-heartbeat>=20000){
      heartbeat=Date.now();
      try{port.postMessage({type:'heartbeat'});}catch{stop();return;}
    }
    if(!ready||!dirty)return;
    dirty=false;
    try{
      const update=snapshot();
      if(!update?.html)return stop();
      if(last!==update.html){
        last=update.html;ready=false;
        port.postMessage({type:'update',...update});
      }
    }catch{stop();}
  },1000);
  stopButton.addEventListener('click',stop);
  document.body.append(stopButton);
  window.addEventListener('pagehide',stop,{once:true});
  observer.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['class','style','src','hidden','href','open']});
  port.onDisconnect.addListener(stop);
  return new Promise(resolve=>{
    const timeout=setTimeout(()=>{stop();resolve(null);},5000);
    port.onMessage.addListener(msg=>{
      if(msg.type==='refresh'){last='';dirty=true;}
      if(msg.type==='ack'){ready=true;clearTimeout(timeout);resolve({stream:true});}
    });
    port.postMessage({type:'start',id:destination.id,key:destination.key,...first});
  });
}

const button=document.getElementById('capture'),liveButton=document.getElementById('live'),statusLine=document.getElementById('status');
let source;
async function init(){
  [source]=await chrome.tabs.query({active:true,currentWindow:true});
  if(!source?.url||!/^https?:\/\//.test(source.url))throw Error('通常のウェブページを開いてください。');
  const url=new URL(source.url);
  if(url.origin==='https://link-base2.onrender.com'&&url.pathname==='/admin.html')throw Error('先に取り込みたいページを開いてください。');
  document.getElementById('site').textContent=url.hostname;
  inspectButton.disabled=button.disabled=liveButton.disabled=false;
}
button.addEventListener('click',()=>start(false));
liveButton.addEventListener('click',()=>start(true));
async function start(live){
  inspectButton.disabled=button.disabled=liveButton.disabled=true;statusLine.textContent='管理画面を確認しています…';
  try{
    const tabs=await chrome.tabs.query({currentWindow:true});
    const receivers=(await Promise.all(tabs.filter(t=>t.id!==source.id).map(async tab=>{
      try{
        const reply=await chrome.tabs.sendMessage(tab.id,{type:'lb-ready'},{frameId:0});
        if(reply?.key)return {id:tab.id,key:reply.key};
      }catch{/* No LINK BASE receiver in this tab. */}
    }))).filter(Boolean);
    if(receivers.length!==1)throw Error('同じウィンドウでLINK BASEの「開いたページを取り込む」を1つだけ開いてください。');
    const dest=receivers[0];
    statusLine.textContent='表示内容を取得しています…';
    const destination=live?{...dest,origin:new URL(source.url).origin}:null;
    const [{result}]=await chrome.scripting.executeScript({target:{tabId:source.id},func:capturePage,args:[destination]});
    if(result?.stream){window.close();return;}
    if(result?.protected)throw Error('パスワード欄のあるページは取り込めません。');
    if(result?.large)throw Error('ページが大きすぎます。必要な箇所のHTMLを貼り付けてください。');
    if(!result?.html||new URL(source.url).origin!==new URL(result.base).origin)throw Error('ページを開き直してください。');
    const ack=await chrome.tabs.sendMessage(dest.id,{type:'lb-import',key:dest.key,...result},{frameId:0});
    if(!ack?.accepted)throw Error('管理画面を開き直してください。');
    await chrome.tabs.update(dest.id,{active:true});
    window.close();
  }catch(e){
    statusLine.textContent=e.message||'このページは取得できません。';
    inspectButton.disabled=button.disabled=liveButton.disabled=false;
  }
}
// A separate, local-only inspector. Never pass this text to the live relay.
const inspectButton=document.getElementById('getSource');
const sourceText=document.getElementById('sourceText');
function inspectDocument(expectedOrigin){
  if(location.origin!==expectedOrigin||!document.documentElement)return null;
  const type=document.doctype?new XMLSerializer().serializeToString(document.doctype)+'\n':'';
  const text=type+document.documentElement.outerHTML;
  if(text.length>16777216||new Blob([text]).size>16777216)return {large:true};
  return {text};
}
inspectButton.onclick=async()=>{
  inspectButton.disabled=button.disabled=liveButton.disabled=true;
  statusLine.textContent='HTMLを取得しています…';
  try{
    const [{result}]=await chrome.scripting.executeScript({
      target:{tabId:source.id},func:inspectDocument,args:[new URL(source.url).origin]
    });
    if(result?.large){statusLine.textContent='HTMLが16MBを超えています。';return;}
    if(!result?.text)throw Error();
    document.getElementById('options').hidden=true;
    document.getElementById('sourceView').hidden=false;
    sourceText.value=result.text;
    statusLine.textContent=result.text.length.toLocaleString('ja-JP')+'文字 ・ JavaScript実行後のHTML';
  }catch{
    statusLine.textContent='このタブのHTMLを取得できません。通常のWebページを開き、拡張機能の許可を確認してください。';
  }finally{inspectButton.disabled=button.disabled=liveButton.disabled=false;}
};
document.getElementById('closeHTML').onclick=()=>{
  sourceText.value='';
  statusLine.textContent='';
  document.getElementById('sourceView').hidden=true;
  document.getElementById('options').hidden=false;
};
document.getElementById('copyHTML').onclick=async()=>{
  try{await navigator.clipboard.writeText(sourceText.value);statusLine.textContent='コピーしました。';}
  catch{sourceText.select();statusLine.textContent='選択したHTMLを手動でコピーしてください。';}
};
document.getElementById('saveHTML').onclick=()=>{
  const link=document.createElement('a');
  link.download='source.html.txt';
  link.href=URL.createObjectURL(new Blob([sourceText.value],{type:'text/plain;charset=utf-8'}));
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
};
init().catch(e=>{statusLine.textContent=e.message;});

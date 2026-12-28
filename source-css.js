// Prepare one set of styles for both the filtered reader and the sandbox.
// Only operate on an inert document. Never attach unfiltered CSS to the admin page.
// These control concurrency and the GAS request format, not page totals.
// Three full 650,000-byte fallback responses fit in the GAS 2 MiB envelope.
const parallel=6, batchLimit=3;
function address(value,base){
  if(!value)return '';
  try{
    const url=new URL(value,base);
    if(url.protocol==='https:'&&!url.username&&!url.password&&url.href.length<=2048)return url.href;
  }catch{}
  return '';
}

// Skip strings and comments when rewriting url(). Keep fragment references
// (SVG filters), inline images and CSS content strings intact.
const tokens=/\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|@import\s+(?:url\(\s*)?(?:"([^"]+)"|'([^']+)'|([^\s'";)]+))\s*\)?\s*([^;{}]*);|\burl\(\s*(?:"([^"]*)"|'([^']*)'|([^\s()'"]+))\s*\)/gi;
function parse(text,base){
  const parts=[],imports=[];
  let offset=0;
  for(const m of text.matchAll(tokens)){
    if(!m[1]&&!m[2]&&!m[3]&&!m[5]&&!m[6]&&!m[7])continue;
    const raw=m[1]||m[2]||m[3]||m[5]||m[6]||m[7];
    if(raw.startsWith('#')||raw.includes('\\'))continue;
    const href=address(raw,base);
    if(!href)continue;
    parts.push(text.slice(offset,m.index));
    offset=m.index+m[0].length;
    if(m[4]!==undefined){
      const item={href,condition:m[4].trim()};
      imports.push(item);
      parts.push(item);
    }else parts.push('url("'+href+'")');
  }
  parts.push(text.slice(offset));
  return {parts,imports};
}

async function download(url,signal){
  const controller=new AbortController(),abort=()=>controller.abort();
  let timer=setTimeout(abort,4000);
  signal.addEventListener('abort',abort,{once:true});
  try{
    const response=await fetch(url,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'});
    if(!response.ok||!/^text\/css(?:\s*;|$)/i.test(response.headers.get('content-type')||''))return null;
    const base=address(response.url,url);
    if(!base)return null;
    const charset=/charset\s*=\s*["']?([\w.-]+)/i.exec(response.headers.get('content-type'))?.[1];
    let decoder;
    try{decoder=new TextDecoder(charset||'utf-8');}catch{decoder=new TextDecoder();}
    if(!response.body?.getReader)return {base,css:decoder.decode(await response.arrayBuffer())};
    const stream=response.body.getReader();
    let css='';
    while(true){
      const {done,value}=await stream.read();
      if(done)break;
      // A large sheet making progress should not time out mid-download.
      clearTimeout(timer);
      timer=setTimeout(abort,4000);
      css+=decoder.decode(value,{stream:true});
    }
    return {base,css:css+decoder.decode()};
  }catch{return null;}
  finally{clearTimeout(timer);signal.removeEventListener('abort',abort);}
}

export async function combineStyles(doc,page,signal,fetchBatch){
  const base=address(doc.querySelector('base[href]')?.getAttribute('href'),page)||page;
  const sheets=new Map(),roots=[],queue=new Set();
  let partial=false;
  function enqueue(href){
    if(!href||sheets.has(href)||queue.has(href))return;
    queue.add(href);
  }
  const nodes=doc.querySelectorAll('style,link[rel~="stylesheet" i]');
  for(const node of nodes){
    if(node.hasAttribute('disabled')||node.relList?.contains('alternate')||
       (node.type&&node.type.toLowerCase()!=='text/css')){node.remove();continue;}
    if(node.localName==='link'){
      const href=address(node.getAttribute('href'),base);
      if(!href){partial=true;continue;}
      // Leave integrity-protected links to the browser. Never substitute
      // unverified CSS for them, even when another link has the same URL.
      if(node.integrity){partial=true;continue;}
      roots.push({node,href});
      enqueue(href);
    }else if(/@import\b/i.test(node.textContent)){
      const inline=parse(node.textContent,base);
      roots.push({node,inline});
      for(const item of inline.imports)enqueue(item.href);
    }
  }
  function storeSheet(url,row){
    const valid=typeof row?.css==='string'&&address(row.base,url);
    if(!valid)partial=true;
    sheets.set(url,valid?parse(row.css.replace(/^@charset\s+["'][^"']+["'];/i,''),valid):null);
  }
  // Bound the depth of remote discovery. Deeper imports stay as browser URLs.
  for(let depth=0;depth<3&&queue.size&&!signal.aborted;depth++){
    const batch=Array.from(queue);
    queue.clear();
    const missing=[];
    let next=0;
    async function worker(){
      while(next<batch.length&&!signal.aborted){
        const url=batch[next++];
        const row=await download(url,signal);
        if(signal.aborted)return;
        if(row)storeSheet(url,row);
        else missing.push(url);
      }
    }
    await Promise.all(Array.from({length:Math.min(parallel,batch.length)},worker));
    for(let i=0;i<missing.length&&!signal.aborted;i+=batchLimit){
      const group=missing.slice(i,i+batchLimit);
      let fallback;
      try{fallback=await fetchBatch(group);}catch{/* Preserve all other styles. */}
      if(signal.aborted)return;
      group.forEach((url,j)=>storeSheet(url,fallback?.[j]));
    }
    if(signal.aborted)return;
    for(const url of batch)for(const item of sheets.get(url)?.imports||[])enqueue(item.href);
  }
  if(signal.aborted)return;
  // Expand each imported sheet once per root and media context. Keep repeats
  // as URLs so a branching graph cannot multiply the downloaded text.
  function expand(sheet,seen,included,media=[]){
    let output='';
    for(const part of sheet.parts){
      if(typeof part==='string'){
        output+=part;
        continue;
      }
      const {href,condition}=part;
      if(seen.has(href))continue;
      const child=sheets.get(href);
      const scope=condition?[...media,condition]:media;
      const key=JSON.stringify([href,...scope]);
      if(!child||included.has(key)||/^(layer|supports)\b/i.test(condition)){
        partial=true;
        output+='@import url("'+href+'") '+condition+';';
        continue;
      }
      included.add(key);
      const css=expand(child,new Set([...seen,href]),included,scope);
      output+=condition?'@media '+condition+'{'+css+'}':css;
    }
    return output;
  }
  for(const {node,href,inline} of roots){
    const sheet=inline||sheets.get(href);
    if(!sheet)continue;
    try{
      const style=doc.createElement('style');
      for(const key of ['media','id','nonce','title'])if(node.hasAttribute(key))style.setAttribute(key,node.getAttribute(key));
      // A literal end tag in CSS must not close the style when serializing srcdoc.
      style.textContent=expand(sheet,new Set([href]),new Set()).replace(/<\/style/gi,'<\\/style');
      node.replaceWith(style);
    }catch{partial=true;}
  }
  return {partial,count:Array.from(sheets.values()).filter(Boolean).length};
}

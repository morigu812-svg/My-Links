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
    const policy=response.headers.get('cache-control')||'';
    const maxAge=Number(/(?:^|,)\s*max-age=(\d+)/i.exec(policy)?.[1]||0);
    const ttl=/private|no-cache|no-store/i.test(policy)?0:Math.max(0,maxAge-Number(response.headers.get('age')||0));
    const charset=/charset\s*=\s*["']?([\w.-]+)/i.exec(response.headers.get('content-type'))?.[1];
    let decoder;
    try{decoder=new TextDecoder(charset||'utf-8');}catch{decoder=new TextDecoder();}
    if(!response.body?.getReader)return {base,ttl,css:decoder.decode(await response.arrayBuffer())};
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
    return {base,ttl,css:css+decoder.decode()};
  }catch{return null;}
  finally{clearTimeout(timer);signal.removeEventListener('abort',abort);}
}

// Scope reuse to one browsing dialog and one site. A refresh or close drops
// this small cache. Its size does not limit how many styles a page can use.
export function styleCache(){
  const entries=new Map();
  let size=0;
  function remove(key){
    size-=entries.get(key)?.size||0;
    entries.delete(key);
  }
  return {
    get(key){
      const entry=entries.get(key);
      if(!entry)return;
      if(entry.until<=Date.now()){remove(key);return;}
      entries.delete(key);entries.set(key,entry);
      return entry.sheet;
    },
    put(key,row,sheet){
      // GAS returns only the body and base of a public stylesheet.
      const ttl=Math.min(60,row.ttl??60);
      if(!(ttl>0)||!key.endsWith('.css')||/[?#]/.test(key)||/[?#]/.test(row.base))return;
      const weight=row.css.length+sheet.parts.length*64;
      if(weight>1000000)return;
      remove(key);
      entries.set(key,{sheet,size:weight,until:Date.now()+ttl*1000});
      size+=weight;
      while(size>3000000||entries.size>96)remove(entries.keys().next().value);
    }
  };
}

// Run browser requests and GAS batches independently. A slow origin must
// not hold back imports or fallbacks already discovered by other requests.
function pool(limit){
  let active=0;
  const waiting=[];
  return async task=>{
    if(active>=limit)await new Promise(resolve=>waiting.push(resolve));
    else active++;
    try{return await task();}
    finally{
      if(waiting.length)waiting.shift()();
      else active--;
    }
  };
}
function batchLoader(fetchBatch,signal){
  const run=pool(2);
  let pending=[],timer;
  function flush(){
    clearTimeout(timer);
    const group=pending;
    pending=[];
    run(async()=>{
      let rows;
      try{
        if(!signal.aborted)rows=await fetchBatch(group.map(item=>item.href));
      }catch{/* Keep all other styles if this batch fails. */}
      group.forEach(({resolve},i)=>resolve(rows?.[i]));
    });
  }
  return href=>new Promise(resolve=>{
    pending.push({href,resolve});
    if(pending.length===batchLimit)flush();
    else if(pending.length===1)timer=setTimeout(flush,24);
  });
}

export async function combineStyles(doc,page,signal,fetchBatch,cache){
  const base=address(doc.querySelector('base[href]')?.getAttribute('href'),page)||page;
  const sheets=new Map(),roots=[],queue=new Set();
  let partial=false;
  function enqueue(href){if(href)queue.add(href);}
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
  const direct=pool(parallel),viaGas=batchLoader(fetchBatch,signal);
  const requests=new Map(),discovered=new Map();
  const origin=new URL(page).origin;
  async function load(href){
    const key=origin+' '+href;
    const hit=cache?.get(key);
    if(hit)return hit;
    let row=await direct(()=>signal.aborted?null:download(href,signal));
    if(!row&&!signal.aborted)row=await viaGas(href);
    if(signal.aborted)return;
    const valid=typeof row?.css==='string'&&address(row.base,href);
    if(!valid){partial=true;return null;}
    const sheet=parse(row.css.replace(/^@charset\s+["'][^"']+["'];/i,''),valid);
    cache?.put(key,row,sheet);
    return sheet;
  }
  async function visit(href,depth){
    if(signal.aborted||depth>=8||(discovered.get(href)??Infinity)<=depth)return;
    discovered.set(href,depth);
    // Share the download only. Recursing on a shared traversal promise would
    // deadlock on import cycles. Revisit at a shallower depth if necessary.
    if(!requests.has(href))requests.set(href,load(href));
    const sheet=await requests.get(href);
    if(signal.aborted)return;
    sheets.set(href,sheet);
    if(sheet?.imports.length)await Promise.all(sheet.imports.map(item=>visit(item.href,depth+1)));
  }
  await Promise.all(Array.from(queue,href=>visit(href,0)));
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
      // CSS import qualifiers nest in layer, supports, media order.
      const qualifiers=/^(?:layer(?:\(\s*([\w.-]+)\s*\))?(?=\s|$)\s*)?(?:supports\(((?:[^()]|\([^()]*\))*)\)\s*)?([\s\S]*)$/i.exec(condition);
      const [,layer,test,query]=qualifiers;
      if(!child||included.has(key)||/^(layer|supports)\b/i.test(query)){
        partial=true;
        output+='@import url("'+href+'") '+condition+';';
        continue;
      }
      included.add(key);
      let css=expand(child,new Set([...seen,href]),included,scope);
      if(query)css='@media '+query+'{'+css+'}';
      if(test)css='@supports ('+test+'){'+css+'}';
      if(/^layer\b/i.test(condition))css='@layer'+(layer?' '+layer:'')+'{'+css+'}';
      output+=css;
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

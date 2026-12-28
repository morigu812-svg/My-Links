// Prepare one set of styles for both the filtered reader and the sandbox.
// Only operate on an inert document. Never attach unfiltered CSS to the admin page.
// Component-based pages often put their page-specific styles last.
// Keep the total bounded independently from the GAS per-request limit.
const maxSheets=32, maxSize=4*1024*1024, batchLimit=12;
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

async function download(url,read,signal){
  const controller=new AbortController(),abort=()=>controller.abort();
  const timer=setTimeout(abort,4000);
  signal.addEventListener('abort',abort,{once:true});
  try{
    const response=await fetch(url,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'});
    if(!response.ok||!/^text\/css(?:\s*;|$)/i.test(response.headers.get('content-type')||''))return null;
    const base=address(response.url,url);
    return base?{base,css:await read(response,1024*1024)}:null;
  }catch{return null;}
  finally{clearTimeout(timer);signal.removeEventListener('abort',abort);}
}

export async function combineStyles(doc,page,signal,read,fetchBatch){
  const base=address(doc.querySelector('base[href]')?.getAttribute('href'),page)||page;
  const sheets=new Map(),roots=[],queue=new Set();
  let partial=false,remaining=maxSize;
  function enqueue(href){
    if(!href||sheets.has(href)||queue.has(href))return;
    if(sheets.size+queue.size>=maxSheets){partial=true;return;}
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
  for(let depth=0;depth<3&&queue.size&&!signal.aborted;depth++){
    const batch=Array.from(queue.keys());
    const data=await Promise.all(batch.map(url=>download(url,read,signal)));
    queue.clear();
    const missing=batch.filter((_,i)=>!data[i]);
    for(let i=0;i<missing.length&&!signal.aborted;i+=batchLimit){
      const group=missing.slice(i,i+batchLimit);
      try{
        const fallback=await fetchBatch(group);
        group.forEach((url,j)=>{data[batch.indexOf(url)]=fallback?.[j];});
      }catch{/* Keep independent batches usable. */}
    }
    if(signal.aborted)return;
    batch.forEach((url,i)=>{
      const row=data[i];
      const valid=typeof row?.css==='string'&&row.css.length<=remaining&&address(row.base,url);
      if(valid)remaining-=row.css.length;
      else partial=true;
      sheets.set(url,valid?parse(row.css.replace(/^@charset\s+["'][^"']+["'];/i,''),valid):null);
    });
    for(const url of batch)for(const item of sheets.get(url)?.imports||[])enqueue(item.href);
  }
  if(signal.aborted)return;
  // Bound expansion even when many imports reference the same file.
  let budget=maxSize*2,expanded=0;
  function expand(sheet,seen){
    let output='';
    for(const part of sheet.parts){
      if(typeof part==='string'){
        budget-=part.length;
        if(budget<0)throw Error('CSS size limit');
        output+=part;
        continue;
      }
      if(++expanded>128)throw Error('CSS import limit');
      const {href,condition}=part;
      if(seen.has(href))continue;
      const child=sheets.get(href);
      if(!child||/^(layer|supports)\b/i.test(condition)){
        partial=true;
        output+='@import url("'+href+'") '+condition+';';
        continue;
      }
      const css=expand(child,new Set([...seen,href]));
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
      style.textContent=expand(sheet,new Set([href])).replace(/<\/style/gi,'<\\/style');
      node.replaceWith(style);
    }catch{partial=true;}
  }
  return {partial,count:Array.from(sheets.values()).filter(Boolean).length};
}

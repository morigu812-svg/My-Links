/* Render chat text without interpreting HTML. Only HTTP(S) becomes a link. */
(()=>{'use strict';
 function split(text){
  const source=String(text??''),tokens=[];let from=0;
  const pattern=/(?:https?:\/\/|www\.)[^\s<>"'`\u3000]+/giu;
  for(const match of source.matchAll(pattern)){
   const at=match.index,previous=source[at-1]||'';if(/[A-Za-z0-9_@]/.test(previous))continue;
   let value=match[0];
   // Remove surrounding prose, retaining balanced parentheses inside URLs.
   while(value){const last=value.at(-1);if(/[.,!?;:。、，．！？：；…]/u.test(last)){value=value.slice(0,-1);continue;}
    const pairs={')':'(',']':'[','}':'{','）':'（','］':'［','｝':'｛','」':'「','』':'『','】':'【','〉':'〈','》':'《'};
    if(pairs[last]&&value.split(last).length>value.split(pairs[last]).length){value=value.slice(0,-1);continue;}break;
   }
   let url;try{url=new URL(/^www\./i.test(value)?'https://'+value:value);}catch{continue;}
   if(!['http:','https:'].includes(url.protocol)||!url.hostname)continue;
   if(at>from)tokens.push({text:source.slice(from,at)});
   tokens.push({text:value,href:url.href});from=at+value.length;
  }
  if(from<source.length)tokens.push({text:source.slice(from)});
  return tokens;
 }

 let savedUrls=new Set();
 function urlKey(value){try{const url=new URL(/^www\./i.test(value)?'https://'+value:value);if(!['http:','https:'].includes(url.protocol))return '';url.hash='';return url.href;}catch{return '';}}
 function markSaved(a){
  const saved=savedUrls.has(urlKey(a.href));
  a.querySelector('.lc-chat-saved-icon')?.remove();
  a.classList.toggle('lc-chat-link-saved',saved);
  if(!saved){a.removeAttribute('title');return;}
  const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
  for(const [name,value] of Object.entries({class:'lc-chat-saved-icon',width:'16',height:'16',viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.75','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'}))icon.setAttribute(name,value);
  const circle=document.createElementNS(icon.namespaceURI,'circle');circle.setAttribute('cx','12');circle.setAttribute('cy','12');circle.setAttribute('r','9');
  const path=document.createElementNS(icon.namespaceURI,'path');path.setAttribute('d','m8 12 3 3 5-6');
  icon.append(circle,path);a.prepend(icon);a.title='リンク集に追加済み';
 }
 function setLinks(links){
  savedUrls=new Set((Array.isArray(links)?links:[]).map(link=>urlKey(link.url)).filter(Boolean));
  document.querySelectorAll('a.lc-chat-link').forEach(markSaved);
 }

 function render(node,text,{maxLength=Infinity}={}){node.replaceChildren();let remaining=maxLength;for(const part of split(text)){
  if(remaining<=0){node.append(document.createTextNode("…"));break;}const label=part.text.slice(0,remaining),clipped=label.length<part.text.length;remaining-=label.length;
  if(!part.href){node.append(document.createTextNode(label));if(clipped){node.append(document.createTextNode("…"));break;}continue;}
  const a=document.createElement('a');a.className='lc-chat-link';a.href=part.href;a.textContent=label;a.target='_blank';a.rel='noopener noreferrer';a.referrerPolicy='no-referrer';markSaved(a);node.append(a);if(clipped){node.append(document.createTextNode("…"));break;}
 }if(maxLength===Infinity)window.LinkBaseChatHtml?.decorate(node,text);return node;}
 window.LinkBaseChatLinks={split,render,setLinks};
})();

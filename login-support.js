/* Login support messages: text-only rendering, separate from the regular chat. */
(()=>{'use strict';
 const make=(tag,cls,text)=>{const el=document.createElement(tag);el.className=cls;if(text!==undefined)el.textContent=text;return el;};
 window.LinkBaseLoginSupport={render(host,messages,own){
  if(!host)return;
  const rows=Array.isArray(messages)?messages.filter(m=>m&&typeof m.text==='string'&&['visitor','admin'].includes(m.role)):[];
  const key=JSON.stringify(rows);if(host.dataset.lbSupportMessages===key)return;host.dataset.lbSupportMessages=key;
  const atBottom=host.scrollHeight-host.scrollTop-host.clientHeight<65;
  const first=!host.childElementCount;const oldScroll=host.scrollTop;
  if(!rows.length){host.replaceChildren(make('p','lb-login-support-empty','メッセージはまだありません。'));return;}
  host.replaceChildren(...rows.map(m=>{
   const row=make('article','lb-login-support-message'+(m.role===own?' is-own':''));
   const author=make('small','lb-login-support-author',m.role==='admin'?'管理者':'利用者');
   const bubble=make('div','lb-login-support-bubble',m.text);
   const time=make('time','lb-login-support-time',Number.isFinite(m.at)?new Date(m.at).toLocaleTimeString('ja-JP',{hour:'2-digit',minute:'2-digit'}):'');
   row.append(author,bubble,time);return row;
  }));
  host.scrollTop=atBottom||first?host.scrollHeight:oldScroll;
 }};
})();

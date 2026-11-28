addEventListener('DOMContentLoaded',()=>{
 const id=location.pathname.includes('/suika/')?'suika':location.pathname.includes('/pacman/')?'pacman':null;if(!id)return;
 try{const key='lb-import-code:'+id,code=localStorage.getItem(key);if(!code)return;const field=document.getElementById(id==='suika'?'saveInput':'savecode'),button=document.getElementById(id==='suika'?'loadSave':'load');if(!field||!button)return;field.value=code;button.click();globalThis.ArcadeScore?.invalidate();const status=document.getElementById(id==='suika'?'saveStatus':'save-status');if(status&&/正しく|対応していません|invalid/.test(status.textContent))return;localStorage.removeItem(key);}catch{}
});

/* Presentation preference only; no account/session data is accessed. */
(()=>{
 'use strict';
 const key='linkBaseDisplayModeV1';
 const root=document.documentElement;
 const dialog=document.getElementById('displayModeDialog');
 const trigger=document.getElementById('displayModeSettings');
 if(!dialog||!trigger)return;
 const radios=Array.from(dialog.querySelectorAll('input[name="lb-display-mode"]'));
 const status=document.getElementById('displayModeStatus');
 function read(){
  try{return document.cookie.split(';').some(item=>item.trim()===key+'=luxury')?'luxury':'standard';}catch{return 'standard';}
 }
 function apply(mode){
  root.dataset.lbDisplay=mode==='luxury'?'luxury':'standard';
  for(const radio of radios)radio.checked=radio.value===root.dataset.lbDisplay;
 }
 function save(mode){
  try{
   const path=new URL('./',location.href).pathname;
   document.cookie=key+'='+mode+'; Max-Age=31536000; Path='+path+'; SameSite=Lax'+(location.protocol==='https:'?'; Secure':'');
   return read()===mode;
  }catch{return false;}
 }
 apply(read());
 trigger.addEventListener('click',()=>{
  status.textContent='';
  if(!dialog.open)dialog.showModal();
 });
 for(const radio of radios)radio.addEventListener('change',()=>{
  if(!radio.checked)return;
  apply(radio.value);
  const saved=save(radio.value);
  status.textContent=(radio.value==='luxury'?'豪華モードに切り替えました。':'通常モードに切り替えました。')+(saved?'':' このブラウザでは設定を保存できないため、今回の表示にのみ適用します。');
 });
 window.addEventListener('pageshow',event=>{if(event.persisted)apply(read());});
})();

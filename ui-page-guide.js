
(function(){
 const trigger=document.getElementById('sidePageGuide');
 const overlay=document.getElementById('lc-page-guide-overlay');
 const close=document.getElementById('lc-page-guide-close');
 if(!trigger||!overlay||!close||trigger.dataset.bound)return;
 trigger.dataset.bound='1';
 function open(){overlay.classList.add('is-open');overlay.setAttribute('aria-hidden','false');close.focus()}
 function shut(){overlay.classList.remove('is-open');overlay.setAttribute('aria-hidden','true');trigger.focus()}
 trigger.addEventListener('click',open);
 close.addEventListener('click',shut);
 overlay.addEventListener('click',e=>{if(e.target===overlay)shut()});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&overlay.classList.contains('is-open'))shut()});
})();

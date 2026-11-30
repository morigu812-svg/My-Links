/* Shared by gameplay documents. Keep save-code/name inputs editable and copyable. */
(() => {
 const editable=e=>e.target instanceof Element&&!!e.target.closest('input,textarea,select,[contenteditable="true"],[data-allow-selection]')||e.composedPath?.().some(node=>node?.id==='lb-original-host'||node?.hasAttribute?.('data-lb-ranking'));
 const style=document.createElement('style');style.textContent=`html{overscroll-behavior:none}body{touch-action:manipulation}*:not(input):not(textarea){-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}input,textarea,[contenteditable=true],[data-allow-selection]{-webkit-user-select:text;user-select:text;-webkit-touch-callout:default;touch-action:manipulation}button,a,label{touch-action:manipulation}img,canvas{-webkit-user-drag:none}canvas{touch-action:none}html,body{max-width:100%}dialog{max-width:calc(100vw - 20px);max-height:calc(100dvh - 20px);overflow:auto}`;document.head.append(style);
 for(const name of ['selectstart','contextmenu','dragstart','dblclick'])document.addEventListener(name,e=>{if(!editable(e))e.preventDefault();},{capture:true});
 document.addEventListener('gesturestart',e=>{if(!editable(e))e.preventDefault();},{passive:false});
 let viewport=document.querySelector('meta[name=viewport]');if(!viewport){viewport=document.createElement('meta');viewport.name='viewport';document.head.append(viewport);}viewport.content='width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover';
})();

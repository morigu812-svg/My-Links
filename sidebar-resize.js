(() => {
 'use strict';
 const layout=document.getElementById('lbFinderLayout');
 const left=document.getElementById('mobileSidebar');
 const right=document.getElementById('lbRightSitePanel');
 const root=layout?.closest('.finder-window');
 const leftToggle=document.getElementById('lbLeftSidebarToggle');
 const rightToggle=document.getElementById('lbRightSiteToggle');
 const mobileToggle=document.querySelector('.mobile-menu-toggle');
 const leftGrip=document.getElementById('lbLeftSidebarResize');
 const rightGrip=document.getElementById('lbRightSidebarResize');
 if(!layout||!root||!left||!right||!leftToggle||!rightToggle||!leftGrip||!rightGrip)return;
 const wide=window.matchMedia('(min-width:761px)');
 const body=document.body;
 const panes={left,right};
 const grips={left:leftGrip,right:rightGrip};
 const expanded=side=>(side==='right'?rightToggle:wide.matches?leftToggle:mobileToggle)?.getAttribute('aria-expanded')==='true';
 const available=()=>!root.hidden&&!root.inert&&!root.classList.contains('hidden')&&!body.classList.contains('auth-locked');
 // The left pane now visually extends half way into the divider track.
 // Use the underlying track width for resizing to avoid a jump on drag.
 const width=side=>Math.max(0,panes[side].getBoundingClientRect().width-(side==='left'&&wide.matches&&expanded('left')?(parseFloat(getComputedStyle(layout).getPropertyValue('--lb-edge-width'))||24)/2:0));
 const iconRail=()=>!!root.matches?.('#finderWindow,#linksPanel');
 const expandedRail=()=>iconRail()&&!!left.querySelector?.(':scope > details[open]:not([hidden]):not(.sidebar-personal-hidden)')||iconRail()&&left.classList.contains('lb-sidebar-editing');
 const minimum=side=>side==='left'?(wide.matches&&iconRail()&&!expandedRail()?76:140):180;
 let drag=null,dragFrame=0;

 function bounds(side){
  const min=minimum(side);
  if(!wide.matches){const max=Math.max(0,window.innerWidth-44);return [Math.min(min,max),max];}
  const style=getComputedStyle(layout);
  const contentWidth=layout.clientWidth-(parseFloat(style.paddingLeft)||0)-(parseFloat(style.paddingRight)||0);
  const edgeWidth=parseFloat(style.getPropertyValue('--lb-edge-width'))||24;
  const other=side==='left'?(expanded('right')?width('right'):0):Math.max(minimum('left'),expanded('left')?width('left'):0);
  const max=Math.max(0,contentWidth-2*edgeWidth-220-other);
  return [Math.min(min,max),max];
 }
 function updateGrip(side){
  const grip=grips[side],visible=wide.matches&&available()&&expanded(side);
  if(grip.hidden===visible)grip.hidden=!visible;
  if(!visible)return;
  const [min,max]=bounds(side);
  for(const [key,value] of [['aria-valuemin',Math.floor(min)],['aria-valuemax',Math.floor(max)],['aria-valuenow',Math.round(width(side))]]){
   if(grip.getAttribute(key)!==String(value))grip.setAttribute(key,String(value));
  }
 }
 function sync(){updateGrip('left');updateGrip('right');}
 function apply(side,value,limits=bounds(side)){
  const px=Math.round(Math.max(limits[0],Math.min(limits[1],value)));
  if(wide.matches)layout.style.setProperty(side==='left'&&expandedRail()?'--lb-left-expanded-preferred':'--lb-'+side+'-preferred',px+'px');
  else body.style.setProperty('--lb-'+side+'-drawer-preferred',px+'px');
  return px;
 }
 function flushDrag(){
  dragFrame=0;
  if(!drag||drag.pending===undefined||!available()||drag.wide!==wide.matches||!expanded(drag.side))return;
  const value=drag.pending;drag.pending=undefined;
  const px=Math.round(Math.max(drag.limits[0],Math.min(drag.limits[1],value)));
  if(px===drag.applied)return;
  drag.applied=apply(drag.side,px,drag.limits);
  grips[drag.side].setAttribute('aria-valuenow',String(px));
 }
 function finish(){
  if(!drag)return;
  if(dragFrame){window.cancelAnimationFrame(dragFrame);dragFrame=0;}
  flushDrag();
  const old=drag;drag=null;
  body.classList.remove('lb-sidebar-resizing');
  if(old.moved){old.suppress();sync();}
  if(old.node.hasPointerCapture?.(old.id))old.node.releasePointerCapture(old.id);
 }
 function bind(node,side,button=false){
  if(!node)return;
  let suppress=false;
  node.addEventListener('click',event=>{
   if(suppress&&event.detail!==0){suppress=false;event.preventDefault();event.stopImmediatePropagation();}
  },true);
  node.addEventListener('pointerdown',event=>{
   suppress=false;
   if(drag||!available()||!expanded(side)||event.button!==0||event.isPrimary===false)return;
   drag={node,side,id:event.pointerId,startX:event.clientX,startWidth:width(side),limits:bounds(side),moved:false,wide:wide.matches,suppress:()=>{suppress=button;}};
   if(!button)event.preventDefault();
   try{node.setPointerCapture(event.pointerId);}catch{}
  });
  node.addEventListener('pointermove',event=>{
   if(!drag||drag.node!==node||drag.id!==event.pointerId)return;
   if(drag.wide!==wide.matches||!available()||!expanded(side)){finish();return;}
   const delta=event.clientX-drag.startX;
   if(!drag.moved&&Math.abs(delta)<5)return;
   if(!drag.moved){drag.moved=true;body.classList.add('lb-sidebar-resizing');}
   if(event.cancelable)event.preventDefault();
   drag.pending=drag.startWidth+(side==='left'?delta:-delta);
   if(!dragFrame)dragFrame=window.requestAnimationFrame(flushDrag);
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture'])node.addEventListener(type,event=>{
   if(drag&&drag.node===node&&drag.id===event.pointerId)finish();
  });
  if(!button)node.addEventListener('keydown',event=>{
   if(!available()||!wide.matches||!expanded(side))return;
   const limits=bounds(side);
   const step=event.shiftKey?40:10;
   let value=width(side);
   if(event.key==='Home')value=limits[0];
   else if(event.key==='End')value=limits[1];
   else if(event.key==='ArrowLeft'||event.key==='ArrowRight')value+=(event.key==='ArrowRight'?step:-step)*(side==='left'?1:-1);
   else return;
   event.preventDefault();apply(side,value,limits);sync();
  });
 }
 bind(leftGrip,'left');bind(rightGrip,'right');
 bind(leftToggle,'left',true);bind(rightToggle,'right',true);bind(mobileToggle,'left',true);
 const observer=new MutationObserver(()=>{if(drag){if(!available()||!expanded(drag.side))finish();else return;}sync();});
 observer.observe(root,{attributes:true,attributeFilter:['class','hidden','inert']});
 observer.observe(body,{attributes:true,attributeFilter:['class']});
 observer.observe(layout,{attributes:true,attributeFilter:['class']});
 for(const node of [leftToggle,rightToggle,mobileToggle])if(node)observer.observe(node,{attributes:true,attributeFilter:['aria-expanded']});
 if(typeof ResizeObserver==='function')new ResizeObserver(()=>{if(!drag)sync();}).observe(layout);
 const resized=()=>{finish();sync();};
 if(wide.addEventListener)wide.addEventListener('change',resized);else wide.addListener(resized);
 window.addEventListener('resize',resized);
 window.addEventListener('pagehide',finish);
 sync();
})();

const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const source=read('ui-mobile-sidebar.js'),css=read('right-site-panel.css');
function setup(isMobile,locked=false){
 const observers=[],keys={};let doc;
 function element(){
  const state=new Set();
  return {id:'',hidden:false,inert:false,style:{},attrs:{},events:{},children:[],
   classList:{contains:k=>state.has(k),toggle(k,on){if(on)state.add(k);else state.delete(k)}},
   setAttribute(k,v){this.attrs[k]=v},addEventListener(k,fn){this.events[k]=fn},
   prepend(...items){this.children.unshift(...items)},append(...items){this.children.push(...items)},
   contains(el){return this===el||this.children.includes(el)},focus(){doc.activeElement=this}
  };
 }
 const sidebar=element(),panel=element(),layout=element(),desktopToggle=element(),body=element();
 sidebar.closest=()=>panel;panel.querySelector=()=>layout;
 body.classList.toggle('auth-locked',locked);
 const media={matches:isMobile,addEventListener(k,fn){this.change=fn}};
 doc={body,activeElement:null,querySelector:()=>sidebar,getElementById:id=>id==='lbLeftSidebarToggle'?desktopToggle:null,createElement:element,addEventListener(k,fn){keys[k]=fn}};
 class Observer{constructor(fn){observers.push(fn)}observe(){}}
 new Function('document','matchMedia','MutationObserver',source)(doc,q=>{assert.equal(q,'(max-width:760px)');return media},Observer);
 return {sidebar,panel,layout,desktopToggle,body,media,doc,sync(){observers.forEach(fn=>fn())},mobileToggle:body.children[0],close:sidebar.children[0]};
}
for(const locked of [false,true]){
 const h=setup(false,locked);
 assert.equal(h.desktopToggle.hidden,locked);
 if(locked){h.desktopToggle.events.click();assert.equal(h.layout.classList.contains('lb-left-sidebar-hidden'),false);h.body.classList.toggle('auth-locked',false);h.sync();}
 assert.equal(h.sidebar.inert,false);
 h.desktopToggle.events.click();
 assert.equal(h.layout.classList.contains('lb-left-sidebar-hidden'),true);
 assert.equal(h.desktopToggle.attrs['aria-expanded'],'false');
 assert.equal(h.sidebar.inert,true);
 h.sync();assert.equal(h.sidebar.inert,true,'observer must not undo desktop toggle');
 h.media.matches=true;h.media.change();
 assert.equal(h.desktopToggle.hidden,true);
 assert.equal(h.layout.classList.contains('lb-left-sidebar-hidden'),false);
 assert.equal(h.mobileToggle.hidden,false);
 h.mobileToggle.events.click();
 assert.equal(h.sidebar.inert,false);
 assert.equal(h.body.classList.contains('mobile-menu-open'),true);
 h.close.events.click();
 assert.equal(h.sidebar.inert,true);
 h.media.matches=false;h.media.change();
 assert.equal(h.layout.classList.contains('lb-left-sidebar-hidden'),true);
 h.desktopToggle.events.click();
 assert.equal(h.sidebar.inert,false);
 assert.equal(h.layout.classList.contains('lb-left-sidebar-hidden'),false);
 assert.equal(h.desktopToggle.attrs['aria-expanded'],'true');
}
assert.match(css,/grid-template-columns:var\(--lb-left-track\) var\(--lb-edge-width\) minmax\(0,1fr\) var\(--lb-edge-width\) var\(--lb-right-track\)/);
assert.match(css,/height:100vh!important;height:100dvh!important;min-height:0!important/);
assert.match(css,/flex:1 1 0!important;height:auto!important;min-height:0!important;max-height:none!important/);
assert.match(css,/\.visitor-site-footer,\s*html body:not\(\.auth-locked\)>#lbAdminViewport>\.site-footer\{[^}]*flex:0 0 auto!important[^}]*margin:0!important/);
assert.match(css,/#lbRightSiteMusicNotice\{position:fixed;inset:auto max\(12px,env\(safe-area-inset-right\)\) max\(16px,env\(safe-area-inset-bottom\)\) auto/);
assert.ok(!css.includes('height:calc(100dvh - 105px)!important'));
assert.match(css,/\.finder-layout>\.finder-content\{[^}]*overflow-y:auto!important[^}]*overscroll-behavior-y:contain/);
assert.match(css,/\.finder-layout>#lbRightSitePanel\{[^}]*height:100%;max-height:100%/);
assert.match(css,/body>#lbRightSitePanel\{[^}]*height:100dvh;max-height:100dvh/);
assert.match(css,/\.lb-sidebar-edge\{[^}]*background:var\(--lb-side-bg\)/);
assert.match(css,/--lb-right-preferred:calc\(var\(--lb-left-default\) \* 4 \/ 3\)/);
assert.match(css,/--lb-right-track:min\(var\(--lb-right-preferred\)/);
assert.match(css,/lb-left-sidebar-hidden\{--lb-left-track:0px\}/);
for(const p of ['index.html','admin.html']){
 const html=read(p);assert.match(html,/id="lbLeftSidebarToggle"/);
 const layout=html.indexOf('<div class="finder-layout" id="lbFinderLayout">');assert.ok(layout>=0);
 for(const id of ['lbLeftSidebarToggle','lbRightSiteToggle'])assert.ok(html.indexOf('id="'+id+'"')>layout,'edge controls are not in the toolbar');
 assert.ok(html.includes('ui-mobile-sidebar.js?v=3'));
 assert.ok(html.includes('right-site-panel.css?v=12'));
}
assert.ok(read('sw.js').includes('ui-mobile-sidebar.js?v=3'));
assert.ok(read('sw.js').includes('right-site-panel.js?v=8'));
assert.ok(read('sw.js').includes('sidebar-resize.js?v=2'));
assert.ok(read('sw.js').includes('right-site-panel.css?v=12'));
assert.ok(read('sw.js').includes('site-thumbnails.css?v=6'));
assert.ok(!/\.finder-layout\s*\{[^}]*grid-template-columns/.test(read('site-thumbnails.css')),'thumbnail styles cannot override the shared pane grid');
assert.match(css,/>#lbFinderLayout\.finder-layout\{[^}]*grid-template-columns:var\(--lb-left-track\)/);
assert.match(css,/@media\(max-width:760px\)\{[^}]*display:block!important[^}]*width:100%!important/);
console.log('PASS: desktop hide/show, responsive drawer, inert and auth guard, shared 4/3 grid and cache versions');

const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=n=>fs.readFileSync(path.join(__dirname,'..',n),'utf8');
const src=read('right-site-panel.js');
const url="https://script.google.com/macros/s/AKfycbwtumg4suF9CifsEX_KpxaHX1CjPoAEBH8Rf7OZSDitE52NNZOGw6-MdiH-zKK3Kcsd/exec";
function run(admin,desktop){
 const nodes=new Map(),observers=[],created=[],globalEvents={},usage=[];
 const classes=()=>{const set=new Set();return {contains:k=>set.has(k),add:k=>set.add(k),remove:k=>set.delete(k),toggle(k,on){if(on)set.add(k);else set.delete(k)}}};
 function element(id){
  const el={id,hidden:false,inert:false,classList:classes(),attrs:{},children:[],parentElement:null,events:{},
   setAttribute(k,v){this.attrs[k]=v},
   append(child){child.remove();this.children.push(child);child.parentElement=this},
   remove(){if(this.parentElement){const parent=this.parentElement;parent.children=parent.children.filter(x=>x!==this);this.parentElement=null;}},
   addEventListener(k,fn){this.events[k]=fn},
   focus(){doc.activeElement=this},
   contains(x){return x===this||this.children.some(c=>c.contains(x))}
  };
  return el;
 }
 const body=element('body'),root=element('root'),layout=element('layout'),gate=admin?element('authGate'):null;
 root.querySelector=()=>layout;
 if(admin){gate.classList.remove('is-hidden');body.classList.add('auth-locked');}
 else root.classList.add('hidden');
 nodes.set(admin?'finderWindow':'linksPanel',root);if(gate)nodes.set('authGate',gate);
 for(const id of ['lbRightSitePanel','lbRightSiteToggle','lbRightSiteFrameHost','lbRightSiteMusicNotice','lbRightSiteReload',admin?'sidebarMusicFolder':'visitorMusicTab'])nodes.set(id,element(id));
 nodes.get('lbRightSiteMusicNotice').hidden=true;
 const panel=nodes.get('lbRightSitePanel'),host=nodes.get('lbRightSiteFrameHost'),toggle=nodes.get('lbRightSiteToggle'),reload=nodes.get('lbRightSiteReload');
 reload.disabled=true;
 panel.hidden=true;panel.append(host);body.append(panel);panel.dataset={siteUrl:url};
 const doc={dispatchEvent(event){assert.equal(event.type,"lb:navigation-change")},body,activeElement:null,getElementById:id=>nodes.get(id)||null,createElement:id=>{const el=element(id);if(id==='iframe'){el.navigations=0;Object.defineProperty(el,'src',{get(){return this.currentSrc},set(value){this.currentSrc=value;this.navigations++}})}created.push(el);return el},addEventListener(){}};
 const media={matches:desktop,addEventListener(type,fn){this.change=fn}};
 const win={LinkBaseRightSidebarUsage:{setOpen:value=>usage.push(value)},setTimeout:()=>1,clearTimeout(){},matchMedia:query=>{assert.equal(query,'(min-width:761px)');return media},addEventListener:(k,fn)=>globalEvents[k]=fn};
 class Observer{constructor(fn){observers.push(fn)}observe(){}}
 new Function('document','window','MutationObserver',src)(doc,win,Observer);
 assert.equal(created.length,0);assert.equal(panel.hidden,true);assert.equal(toggle.hidden,true);
 toggle.events.click();reload.events.click();assert.equal(created.length,0,'login guard');assert.equal(reload.disabled,true);
 root.classList.remove('hidden');body.classList.remove('auth-locked');gate?.classList.add('is-hidden');
 observers.forEach(f=>f());assert.equal(reload.disabled,false);reload.events.click();
 assert.equal(panel.hidden,false);assert.equal(host.children.length,1);assert.equal(created[0].src,url);assert.equal(created[0].referrerPolicy,'no-referrer');assert.equal(created[0].attrs.allow,'autoplay; picture-in-picture');
 assert.equal(toggle.hidden,false);assert.equal(toggle.parentElement,desktop?layout:body);
 assert.equal(panel.parentElement,desktop?layout:body);assert.equal(layout.classList.contains('lb-right-site-open'),desktop);
 assert.equal(toggle.attrs['aria-expanded'],'true');
 const firstFrame=host.children[0];
 const openedUsage=usage.length;reload.events.click();assert.equal(host.children[0],firstFrame);assert.equal(firstFrame.navigations,2,'open reload navigates only the iframe');assert.equal(usage.length,openedUsage);assert.equal(panel.hidden,false);
 const music=nodes.get(admin?'sidebarMusicFolder':'visitorMusicTab');music.events.click();
 assert.equal(host.children[0],firstFrame,'music must not reload an open frame');assert.equal(nodes.get('lbRightSiteMusicNotice').hidden,false);assert.equal(usage[0],true);
 layout.classList.toggle('lb-left-sidebar-hidden',true);observers.forEach(f=>f());
 assert.equal(host.children[0],firstFrame,'left panel must not recreate the GAS frame');
 toggle.events.click();assert.equal(host.children.length,1);assert.equal(host.children[0],firstFrame,'close retains frame');assert.equal(panel.hidden,true);assert.equal(panel.inert,true);assert.equal(panel.classList.contains('lb-right-site-background'),true);assert.equal(usage[usage.length-1],false);assert.equal(layout.classList.contains('lb-right-site-open'),false);
 const closedUsage=usage.length;reload.events.click();assert.equal(firstFrame.navigations,3,'closed frame reloads explicitly');assert.equal(host.children[0],firstFrame);assert.equal(panel.hidden,true);assert.equal(panel.inert,true);assert.equal(usage.length,closedUsage);
 music.events.click();assert.equal(host.children.length,1);assert.equal(host.children[0],firstFrame,'reopen resumes same frame');assert.equal(created.length,1);assert.equal(panel.inert,false);assert.equal(panel.classList.contains('lb-right-site-background'),false);assert.equal(nodes.get('lbRightSiteMusicNotice').hidden,false);
 toggle.events.click();assert.equal(host.children[0],firstFrame,'background frame remains until logout');
 if(admin)body.classList.add('auth-locked');else root.classList.add('hidden');
 observers.forEach(f=>f());assert.equal(reload.disabled,true);reload.events.click();assert.equal(host.children.length,0);assert.equal(panel.hidden,true);assert.equal(panel.classList.contains('lb-right-site-background'),false);
 root.classList.remove('hidden');body.classList.remove('auth-locked');gate?.classList.add('is-hidden');
 toggle.events.click();media.matches=!desktop;media.change();
 assert.equal(host.children.length,0);assert.equal(panel.parentElement,desktop?body:layout);
 toggle.events.click();toggle.events.click();assert.equal(host.children.length,1,'closed frame persists');const cached=host.children[0];globalEvents.pagehide({persisted:true});assert.equal(host.children[0],cached,'cached page retains player');globalEvents.pageshow({persisted:true});assert.equal(host.children[0],cached);globalEvents.pagehide({persisted:false});assert.equal(host.children.length,0,'real navigation cleans up even when already closed');
}
run(false,true);run(true,false);
for(const file of ['index.html','admin.html']){
 const html=read(file);assert.ok(html.includes('id="lbRightSiteToggle"'));assert.ok(html.includes('id="lbRightSitePanel"'));assert.ok(html.includes(url));assert.ok(html.includes('./right-site-panel.js?v=9'));assert.ok(html.includes('./right-site-panel.css?v=22'));assert.ok(!html.includes('id="lbRightSiteTitle"'));assert.ok(!html.includes('class="lb-right-site-note"'));assert.ok(html.includes('id="lbRightSiteReload"'));assert.match(html,/<div class="lb-toolbar-search-group">[\s\S]*?id="search"[\s\S]*?id="lbRightSiteReload"[\s\S]*?<\/button><\/div>/);assert.ok(html.indexOf('id="lbRightSiteReload"')<html.indexOf('id="lbFinderLayout"'));assert.ok(!html.includes('id="lbRightSiteExternal"'));assert.ok(!html.includes('class="lb-right-site-header"'));assert.ok(html.includes('sidebar-resize.js?v=4'));assert.ok(html.includes('BGMはここから再生できます'));assert.ok(!html.includes('./bgm.js?'));assert.ok(html.includes('right-sidebar-usage.js?v=2'));assert.ok(!html.includes('<iframe src="'+url+'"'));
}
console.log('PASS: direct lazy iframe, authenticated workspace, desktop/mobile, persistent frame, explicit iframe-only reload (open/closed/first use), logout, cached-page preservation, real pagehide and cache references');

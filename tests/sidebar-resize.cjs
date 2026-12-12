const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../sidebar-resize.js'),'utf8');
function setup(desktop){
 const nodes=new Map(),observers=[],events={},properties=new Map(),bodyProperties=new Map(),frames=new Map();let frameId=0,writes=0;
 const element=(id,w)=>{const flags=new Set(),attrs=new Map(),handlers={};return {id,hidden:false,inert:false,clientWidth:w,attrs,handlers,classList:{contains:k=>flags.has(k),add:k=>flags.add(k),remove:k=>flags.delete(k)},style:{setProperty:(k,v)=>{writes++;(id==='body'?bodyProperties:properties).set(k,v)}},getBoundingClientRect(){return {width:w}},setAttribute(k,v){attrs.set(k,v)},getAttribute:k=>attrs.get(k)||null,addEventListener(k,f){(handlers[k]??=[]).push(f)},emit(k,e){for(const f of handlers[k]||[])f(e)},setPointerCapture(){},hasPointerCapture(){return false}}};
 for(const [id,w] of [['lbFinderLayout',1100],['mobileSidebar',220],['lbRightSitePanel',293],['lbLeftSidebarToggle',24],['lbRightSiteToggle',24],['lbLeftSidebarResize',24],['lbRightSidebarResize',24],['mobile',28],['root',1100],['body',1100]])nodes.set(id,element(id,w));
 const get=id=>nodes.get(id),layout=get('lbFinderLayout'),body=get('body'),root=get('root');
 layout.closest=()=>root;
 for(const id of ['lbLeftSidebarToggle','lbRightSiteToggle','mobile'])get(id).setAttribute('aria-expanded','true');
 const media={matches:desktop,addEventListener(k,f){this.change=f}};
 const doc={body,getElementById:get,querySelector:()=>get('mobile')};
 const win={innerWidth:390,matchMedia:()=>media,addEventListener:(k,f)=>events[k]=f,requestAnimationFrame:f=>{frames.set(++frameId,f);return frameId},cancelAnimationFrame:id=>frames.delete(id)};
 class Observer{constructor(f){observers.push(f)}observe(){}}
 new Function('document','window','MutationObserver','ResizeObserver','getComputedStyle',source)(doc,win,Observer,undefined,()=>({paddingLeft:'0',paddingRight:'0',getPropertyValue:()=> '24px'}));
 function drag(id,x,delta){const node=get(id),e={button:0,isPrimary:true,pointerId:1,clientX:x,cancelable:true,preventDefault(){}};node.emit('pointerdown',e);node.emit('pointermove',{...e,clientX:x+delta});node.emit('pointerup',e);return node;}
 return {get,drag,properties,bodyProperties,media,events,frames,writes:()=>writes,tick:()=>{const batch=[...frames.values()];frames.clear();batch.forEach(f=>f())},sync:()=>observers.forEach(f=>f())};
}
const h=setup(true);
assert.equal(h.get('lbLeftSidebarResize').hidden,false);
h.drag('lbLeftSidebarResize',220,55);assert.equal(h.properties.get('--lb-left-preferred'),'275px');
h.drag('lbRightSidebarResize',800,-65);assert.equal(h.properties.get('--lb-right-preferred'),'358px');
h.drag('lbLeftSidebarResize',220,-500);assert.equal(h.properties.get('--lb-left-preferred'),'140px');
h.drag('lbRightSidebarResize',800,-2000);assert.equal(h.properties.get('--lb-right-preferred'),'612px');
const btn=h.drag('lbRightSiteToggle',800,30);
let blocked=false;btn.emit('click',{detail:1,preventDefault(){},stopImmediatePropagation(){blocked=true}});assert.equal(blocked,true);
blocked=false;btn.emit('click',{detail:1,preventDefault(){},stopImmediatePropagation(){blocked=true}});assert.equal(blocked,false);
h.get('lbLeftSidebarToggle').setAttribute('aria-expanded','false');h.sync();assert.equal(h.get('lbLeftSidebarResize').hidden,true);
h.get('root').classList.add('hidden');h.sync();assert.equal(h.get('lbRightSidebarResize').hidden,true);
const phone=setup(false);assert.equal(phone.get('lbLeftSidebarResize').hidden,true);
phone.drag('mobile',220,35);assert.equal(phone.bodyProperties.get('--lb-left-drawer-preferred'),'255px');
phone.drag('lbRightSiteToggle',97,-1000);assert.equal(phone.bodyProperties.get('--lb-right-drawer-preferred'),'346px');
assert.equal(phone.get('body').classList.contains('lb-sidebar-resizing'),false);
console.log('PASS: independent left/right resizing, bounds, drag click suppression, auth guard and touch drawer sizing');

const batch=setup(true),grip=batch.get('lbLeftSidebarResize'),e={button:0,isPrimary:true,pointerId:1,clientX:220,cancelable:true,preventDefault(){}};
grip.emit('pointerdown',e);
for(let i=1;i<=40;i++)grip.emit('pointermove',{...e,clientX:220+i});
assert.equal(batch.frames.size,1);assert.equal(batch.writes(),0);
batch.tick();assert.equal(batch.writes(),1);assert.equal(batch.properties.get('--lb-left-preferred'),'260px');
grip.emit('pointermove',{...e,clientX:280});grip.emit('pointerup',e);
assert.equal(batch.frames.size,0);assert.equal(batch.properties.get('--lb-left-preferred'),'280px');
const canceled=setup(true),node=canceled.get('lbRightSidebarResize');node.emit('pointerdown',e);node.emit('pointermove',{...e,clientX:200});canceled.get('root').classList.add('hidden');canceled.sync();assert.equal(canceled.frames.size,0);assert.equal(canceled.writes(),0);
console.log('PASS: frame batching, final position, auth cancellation');

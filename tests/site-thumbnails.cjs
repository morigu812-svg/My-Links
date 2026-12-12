const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(__dirname+'/../site-thumbnails.js','utf8');
class Element{constructor(tag='div',id=''){this.tagName=tag.toUpperCase();this.dataset=id?{linkId:id}:{};this.children=[];this.classes=new Set(id?['lc-link-card']:[]);this.classList={add:c=>this.classes.add(c),remove:c=>this.classes.delete(c),contains:c=>this.classes.has(c)};this.nodeType=1;this.events={};}matches(s){return s==='.lc-link-card'&&this.classes.has('lc-link-card')}querySelector(s){return this.children.find(c=>c.className==='site-thumbnail')||null}querySelectorAll(s){return this.children.flatMap(c=>[...(c.matches(s)?[c]:[]),...c.querySelectorAll(s)])}prepend(c){c.parent=this;this.children.unshift(c)}addEventListener(type,fn){this.events[type]=fn}remove(){this.parent.children=this.parent.children.filter(c=>c!==this)}}
const manifest=JSON.parse(fs.readFileSync(__dirname+'/../site-thumbnails-manifest.json','utf8')),ids=Object.keys(manifest),root=new Element(),known=new Element('article',ids[0]),unknown=new Element('article','not-configured');root.children=[known,unknown];let callback;
vm.runInNewContext(source,{window:{},document:{currentScript:{src:'https://example.org/My-Links/site-thumbnails.js?v=1'},getElementById:()=>root,createElement:t=>new Element(t)},URL,requestAnimationFrame:()=>1,addEventListener(){},MutationObserver:class{constructor(fn){callback=fn}observe(){}}});
assert.equal(known.children.length,1);assert.equal(unknown.children.length,0);const image=known.children[0];assert.equal(image.loading,'lazy');assert.equal(image.decoding,'async');assert(image.src.startsWith('https://example.org/My-Links/assets/site-thumbnails/'));callback([{addedNodes:[known]}]);assert.equal(known.children.length,1);const added=new Element('article');added.classes.add('lc-link-card');added.dataset.id=ids[1];callback([{addedNodes:[added]}]);assert.equal(added.children.length,1);image.events.error();assert.equal(known.children.length,0);assert(!known.classes.has('has-site-thumbnail'));console.log('PASS: mapped/unknown cards, lazy decoding, subpath assets, duplicate protection, dynamic admin cards, image error fallback');
const measureSource=source.slice(source.indexOf('function measureDescriptions('),source.indexOf('function flushMeasure()'));
const sections=[{expanded:false,height:66,full:132},{expanded:false,height:44,full:44},{expanded:true,height:132,full:132}].map(s=>({classList:{contains:()=>s.expanded},memo:{clientHeight:s.height,scrollHeight:s.full},button:{hidden:true},querySelector(q){return q==='.memo'?this.memo:this.button}}));
new Function('root','let measureFrame=1;'+measureSource+';measureDescriptions();')({querySelectorAll:()=>sections});assert.equal(sections[0].button.hidden,false);assert.equal(sections[1].button.hidden,true);assert.equal(sections[2].button.hidden,false);console.log('PASS: show more only for clipped text; expanded text keeps its close button');

const widthStart=source.indexOf('let lastWidth=root.clientWidth');
assert.ok(widthStart>=0);
const widthSource=source.slice(widthStart,source.indexOf("if(typeof ResizeObserver",widthStart));
let count=0,seq=0;const callbacks=new Map(),list={clientWidth:400};
const changed=new Function('root','scheduleMeasure','setTimeout','clearTimeout',widthSource+';return measureOnWidthChange;')(list,()=>count++,fn=>{callbacks.set(++seq,fn);return seq},id=>callbacks.delete(id));
for(let i=1;i<=40;i++){list.clientWidth=400+i;changed();}
assert.equal(callbacks.size,1);assert.equal(count,0);[...callbacks.values()][0]();assert.equal(count,1);
let rescans=0;const moved=new Element('article',ids[0]);moved.querySelectorAll=()=>{rescans++;return []};
callback([{removedNodes:[moved],addedNodes:[moved]}]);assert.equal(rescans,0);
console.log('PASS: coalesced resize measurements and card reordering');

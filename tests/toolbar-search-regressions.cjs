const assert=require('node:assert/strict'),fs=require('node:fs');
const source=fs.readFileSync(__dirname+'/../toolbar-search.js','utf8');
function run(source){
 const exported={exports:{}};new Function('module','document',source)(exported,undefined);
 const {matches}=exported.exports;
 assert.equal(matches('Ａｌｐｈａ　曲','alpha 曲'),true);
 assert.equal(matches('Hello WORLD','world hello'),true);
 assert.equal(matches('日本語','英語'),false);
 const events={},frames=[];let active='workspace';
 const make=(text='')=>({textContent:text,dataset:{},isConnected:true,hidden:false,attrs:new Map(),value:'',disabled:false,querySelectorAll:()=>[],querySelector:()=>null,getAttribute(n){return this.attrs.get(n)||null},setAttribute(n,v){this.attrs.set(n,v)},hasAttribute(n){return this.attrs.has(n)},removeAttribute(n){this.attrs.delete(n)},contains(n){return n===local},matches(){return false}});
 const root=make(),workspace=make(),chat=make(),music=make(),a=make('Alpha'),b=make('Beta'),input=make(),local=make(),clear=make();
 chat.attrs.set('aria-label','チャット');music.attrs.set('aria-label','曲');
 local.matches=()=>true;const localEvents=[];local.dispatchEvent=()=>{localEvents.push(local.value);events['root-input']?.({target:local});};
 root.querySelector=s=>s==='.workspace'?workspace:null;
 root.querySelectorAll=s=>s.includes('#chatOverlay')&&active==='chat'?[chat]:s.includes('#visitorMusicPanel')&&active==='music'?[music]:[];
 chat.querySelectorAll=s=>s==='input[type=search]'?[]:[a,b];
 music.querySelectorAll=s=>s==='input[type=search]'?[local]:[];
 root.addEventListener=(n,f)=>events['root-'+n]=f;root.parentElement=make();workspace.parentElement=chat.parentElement=music.parentElement=root;a.parentElement=b.parentElement=chat;local.parentElement=music;
 chat.closest=music.closest=()=>null;
 const doc={getElementById:()=>input,querySelector:s=>s==='.lc-search-clear'?clear:root,addEventListener:(n,f)=>events['doc-'+n]=f};
 let normal=0;input.addEventListener=(n,f)=>events[n]=f;input.dispatchEvent=()=>{let stop=false;events.input({stopImmediatePropagation(){stop=true}});if(!stop)normal++;};
 class Observer{constructor(fn){this.fn=fn}observe(){}}
 new Function('document','MutationObserver','requestAnimationFrame','getComputedStyle','Event',source)(doc,Observer,fn=>{frames.push(fn);return frames.length},()=>({display:'block',visibility:'visible'}),class{});
 const navigate=to=>{active=to;events['doc-click']();while(frames.length)frames.shift()();};
 const type=value=>{input.value=value;input.dispatchEvent();while(frames.length)frames.shift()();};
 navigate('chat');type('alpha');assert.equal(b.hasAttribute('data-lb-toolbar-filtered'),true);assert.equal(a.hasAttribute('data-lb-toolbar-filtered'),false);assert.equal(normal,0);
 type('');assert.equal(b.hasAttribute('data-lb-toolbar-filtered'),false);
 navigate('music');type('曲');assert.equal(local.value,'曲');local.value='別の曲';local.dispatchEvent();while(frames.length)frames.shift()();assert.equal(input.value,'別の曲');
 navigate('workspace');assert.equal(input.value,'');assert.equal(normal,1);assert.equal(local.value,'');type('link');assert.equal(normal,2);
}
if(require.main===module){run(source);console.log('PASS contextual search and navigation');}module.exports=run;

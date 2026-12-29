// Run the real stylesheet loader with controlled, out-of-order responses.
import assert from 'node:assert/strict';
import {combineStyles,styleCache} from '../source-css.js';

function documentWith(paths){
  const styles=new Array(paths.length);
  const links=paths.map((path,index)=>({
    localName:'link',getAttribute:key=>key==='href'?path:null,
    hasAttribute:()=>false,replaceWith:node=>{styles[index]=node.textContent;}
  }));
  return {styles,querySelector:()=>null,querySelectorAll:()=>links,createElement:()=>({})};
}
const page='https://example.org/one',cache=styleCache();
const seen=[],batches=[];
let unblock,notify;
const slow=new Promise(resolve=>{unblock=resolve;});
const concurrent=new Promise(resolve=>{notify=resolve;});
function progress(){
  if(seen.includes('child.css')&&batches.length===2)notify();
}
const gas=async urls=>{
  batches.push(urls);
  progress();
  await slow;
  return urls.map(base=>({base,css:'/* '+base+' */'}));
};
globalThis.fetch=async (url,options)=>{
  assert.equal(options.credentials,'omit');
  const name=url.split('/').at(-1);
  seen.push(name);
  progress();
  if(name==='slow.css')await slow;
  if(name.startsWith('gas'))throw Error('not readable directly');
  const css=name==='main.css'?'@import "child.css";body{color:red}':
    name==='child.css'?'@import "main.css";h1{color:blue}':'p{color:green}';
  const policy=name==='fresh.css'?'no-store':'public, max-age=300';
  return {ok:true,url,headers:new Headers({'Content-Type':'text/css','Cache-Control':policy}),
    arrayBuffer:async()=>new TextEncoder().encode(css)};
};
const paths=['slow.css','main.css',...Array.from({length:6},(_,i)=>'gas'+i+'.css'),'main.css'];
const doc=documentWith(paths);
const job=combineStyles(doc,page,new AbortController().signal,gas,cache);
let watchdog;
try{
  // Imports and both fallback batches must start before the slow sheet resolves.
  await Promise.race([concurrent,new Promise((_,reject)=>{
    watchdog=setTimeout(()=>reject(Error('styles blocked behind another download')),2000);
  })]);
  assert.ok(!doc.styles.some(Boolean));
}finally{clearTimeout(watchdog);unblock();}
const result=await job;
assert.equal(result.count,9);
assert.equal(result.partial,false);
assert.equal(seen.filter(x=>x==='main.css').length,1);
assert.deepEqual(batches.map(group=>group.length),[3,3]);
assert.equal(doc.styles[1],'h1{color:blue}body{color:red}');
assert.equal(doc.styles.at(-1),doc.styles[1]);
for(let i=0;i<6;i++)assert.ok(doc.styles[i+2].includes('gas'+i+'.css'));

seen.length=0;
for(let i=0;i<2;i++){
  const next=documentWith([...paths,'fresh.css','version.css?q=1']);
  await combineStyles(next,'https://example.org/two',new AbortController().signal,gas,cache);
  assert.deepEqual(next.styles.slice(0,paths.length),doc.styles);
}
assert.equal(batches.length,2);
assert.deepEqual(seen,['fresh.css','version.css?q=1','fresh.css','version.css?q=1']);
await combineStyles(documentWith(['https://example.org/slow.css']),'https://other.org/',new AbortController().signal,gas,cache);
assert.equal(seen.at(-1),'slow.css');
const controller=new AbortController(),canceled=documentWith(['gas-stop.css']);
const pending=combineStyles(canceled,page,controller.signal,gas,cache);
controller.abort();
assert.equal(await pending,undefined);
assert.equal(batches.length,2);
assert.ok(!canceled.styles.some(Boolean));
console.log('PASS concurrent styles, nested imports, order, scoped reuse and cancellation');

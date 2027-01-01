const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

(async()=>{
 const handlers={};
 const old=new Map([
  ['https://app.test/bgm.js?v=old',new Response('old script',{headers:{'content-type':'application/javascript'}})],
  ['https://app.test/display-mode.js?v=combined-v89',new Response('same script',{headers:{'content-type':'application/javascript'}})],
  ['https://app.test/assets/site-thumbnails/example.webp?v=2',new Response('thumbnail',{headers:{'content-type':'image/webp'}})],
  ['https://app.test/admin.html',new Response('stale admin html')],
  ['https://app.test/chat-api/private?v=2',new Response('private data')],
 ]);
 const stores=new Map([['link-core-static-previous',old],['other-application',new Map([['model',new Response('data')]])]]);
 const key=req=>typeof req==='string'?req:req.url;
 const caches={
  keys:async()=>[...stores.keys()],
  open:async name=>{if(!stores.has(name))stores.set(name,new Map());const entries=stores.get(name);return {
   keys:async()=>[...entries.keys()].map(url=>new Request(url)),
   match:async req=>entries.get(key(req)),
   put:async(req,response)=>entries.set(key(req),response),
  };},
  delete:async name=>stores.delete(name),
 };
 const self={location:{origin:'https://app.test',href:'https://app.test/sw.js'},registration:{scope:'https://app.test/'},clients:{claim:async()=>{}},addEventListener:(name,handler)=>handlers[name]=handler};
 const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
 const context={self,caches,URL,Set,Request,Response,Promise};
 vm.runInNewContext(read('sw.js'),context);
 // Check the live URL set, including lazy imports not present in the HTML.
 for(const url of context.STATIC_URLS){
  assert.doesNotMatch(new URL(url).pathname,/\/(?:browser-(?:youtube(?:-tools)?|mp4-client|page)|preview-indexeddb|html-source|source-(?:css|documents))\.js$/);
 }
 for(const file of ['admin.html','admin-page.js']){
  const pattern=file.endsWith('.html')?/(?:href|src)="(\.\/[^"]+\.(?:css|js)\?v=[^"]+)"/g:/import\(['"](\.\/[^'"]+\.js\?v=[^'"]+)['"]\)/g;
  const assets=Array.from(read(file).matchAll(pattern),match=>match[1]);
  if(file==='admin.html')assert.ok(assets.length,file);
  for(const asset of assets)assert.ok(context.STATIC_URLS.has(new URL(asset,self.location.href).href),file+' missing '+asset);
 }
 let task;handlers.activate({waitUntil:work=>task=work});await task;
 const current=[...stores.entries()].find(([name])=>name.startsWith('link-core-static-'))?.[1];
 assert.ok(current,'new app cache exists');
 assert.equal(current.has('https://app.test/display-mode.js?v=combined-v89'),false,'code with a reused version must be refetched');
 assert.equal(await current.get('https://app.test/assets/site-thumbnails/example.webp?v=2').text(),'thumbnail');
 assert.equal(current.has('https://app.test/bgm.js?v=old'),false,'changed script version is not reused');
 assert.equal(current.has('https://app.test/admin.html'),false,'unversioned HTML is not reused');
 assert.equal(current.has('https://app.test/chat-api/private?v=2'),false,'private data is not reused');
 assert.equal(stores.has('link-core-static-previous'),false);
 assert.equal(stores.has('other-application'),true);
 console.log('PASS cache upgrade preserves thumbnails but refetches code');
})().catch(error=>{console.error(error);process.exitCode=1});

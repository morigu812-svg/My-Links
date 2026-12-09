'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {refreshSite} = require('../site-refresh.js');
async function verifyRefresh(refresh, assert) {
  const scope = 'https://example.com/app/';
  const requests = ['index.html', 'admin-page.js?v=1', 'feature.mjs', 'theme.css?v=2', 'site-thumbnails-manifest.json', 'assets/thumb.webp', 'audio/bgm/song.mp3'].map(p => ({url:scope+p}));
  requests.push({url:scope}, {url:'https://example.com/other/index.html'});
  const deleted=[], opened=[], order=[];
  const cache = {keys:async()=>requests,delete:async r=>{deleted.push(r.url);return true}};
  const env={navigator:{onLine:true,serviceWorker:{getRegistration:async()=>({scope,update:async()=>{order.push('update')}})}},caches:{keys:async()=>['link-core-static-old','link-core-data-old','unrelated'],open:async name=>{opened.push(name);return cache}},location:{reload:()=>order.push('reload')}};
  await refresh(env);
  assert(order.join(',')==='update,reload','worker update before reload');
  assert(opened.join(',')==='link-core-static-old','only app static cache');
  assert(deleted.length===6,'six executable/shell cache entries removed');
  assert(!deleted.some(x=>/\.webp|\.mp3|\/other\//.test(x)),'preserve media and other scopes');
  let failure=false;
  try{await refresh({...env,navigator:{onLine:false}})}catch{failure=true}
  assert(failure && order.length===2,'offline does not reload');
  failure=false;
  try{await refresh({...env,navigator:{onLine:true,serviceWorker:{getRegistration:async()=>({scope,update:async()=>{throw Error('network')}})}}})}catch{failure=true}
  assert(failure && order.length===2,'failed update keeps current page');
  await refresh({navigator:{onLine:true},location:{reload:()=>order.push('fallback')}});
  assert(order.at(-1)==='fallback','normal reload without service worker');
}
(async()=>{
 await verifyRefresh(refreshSite, (value, message)=>assert.ok(value, message));
 for (const [file,count] of [['index.html',2],['admin.html',2],['admin-audit.html',1]]) {
  const html=fs.readFileSync(path.join(__dirname,'..',file),'utf8');
  assert.equal((html.match(/data-site-refresh\b/g)||[]).length,count,file);
  assert.ok(html.includes('./site-refresh.js?v=1'),file);
 }
 console.log('PASS site refresh, scoped cache removal, offline/failure safety and page integration');
})().catch(error=>{console.error(error);process.exitCode=1});

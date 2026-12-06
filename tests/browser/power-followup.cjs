/* Exercise the production broadcast module with a controlled JSONP response. */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const root = path.resolve(__dirname, '../..');

(async () => {
 const browser = await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE || undefined,args:['--no-sandbox']});
 try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => route.fulfill({contentType:'text/html',body:'<div id="linksPanel"></div>'}));
  await page.goto('https://power.test/');
  await page.evaluate(() => {
   window.calls = 0;
   window.broadcastResponse = {enabled:false,emoji:'',target:'non-chat'};
   window.scheduled = new Map();
   const originalSet = window.setTimeout;
   const originalClear = window.clearTimeout;
   let nextId = 100000;
   window.setTimeout = (fn,delay,...args) => {
    if (delay !== 20000 && delay !== 60000) return originalSet(fn,delay,...args);
    const id = ++nextId;
    scheduled.set(id,{fn,delay});
    return id;
   };
   window.clearTimeout = id => { scheduled.delete(id); originalClear(id); };
   window.tickBroadcast = () => {
    const [id,timer] = [...scheduled][0];
    assertTimer(id,timer);
    scheduled.delete(id);
    timer.fn();
   };
   function assertTimer(id,timer) { if (!id || !timer) throw Error('scheduled refresh is missing'); }
   const append = HTMLHeadElement.prototype.append;
   HTMLHeadElement.prototype.append = function(...nodes) {
    for (const node of nodes) if (node.tagName === 'SCRIPT' && node.src.includes('emojiBroadcast')) {
     window.calls++;
     const callback = new URL(node.src).searchParams.get('callback');
     queueMicrotask(() => window[callback](broadcastResponse));
     return;
    }
    return append.apply(this,nodes);
   };
  });
  await page.addScriptTag({content:fs.readFileSync(path.join(root,'emoji-broadcast.js'),'utf8')});
  await page.waitForFunction(() => scheduled.size === 1);
  assert.deepEqual(await page.evaluate(() => [calls,[...scheduled.values()][0].delay]),[1,60000]);
  await page.evaluate(() => { broadcastResponse={enabled:true,emoji:'✅',target:'non-chat'}; tickBroadcast(); });
  await page.waitForFunction(() => calls === 2 && scheduled.size === 1);
  assert.equal(await page.evaluate(() => [...scheduled.values()][0].delay),20000);
  await page.evaluate(() => { Object.defineProperty(document,'hidden',{configurable:true,value:true}); document.dispatchEvent(new Event('visibilitychange')); });
  assert.equal(await page.evaluate(() => scheduled.size),0,'hidden pages stop the timer');
  await page.evaluate(() => { Object.defineProperty(document,'hidden',{configurable:true,value:false}); document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForFunction(() => calls === 3 && scheduled.size === 1);
  assert.deepEqual(errors,[]);
  await page.close();

  for (const name of ['admin-page.css','index-page.css']) {
   const surface = await browser.newPage();
   await surface.route('**/*', route => route.fulfill({contentType:'text/html',body:'<div class="finder-window"><div class="finder-content"><div class="list"><div class="item">Link</div></div></div></div>'}));
   await surface.goto('https://power.test/');
   await surface.addStyleTag({content:fs.readFileSync(path.join(root,name),'utf8')});
   const filters = await surface.evaluate(() => ['.finder-window','.item'].map(selector => getComputedStyle(document.querySelector(selector)).backdropFilter));
   assert.equal(filters[0],'none',name+' Finder viewport must avoid backdrop sampling');
   if(name==='admin-page.css') assert.equal(filters[1],'none','admin cards must avoid per-card blur');
   await surface.close();
  }
  console.log('PASS adaptive emoji refresh, hidden pause/resume and Finder blur removal');
 } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode=1; });

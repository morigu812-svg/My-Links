/* Real DOM and production modules; network/audio are controlled fixtures.
 * POWER_BASELINE_REF optionally reports the same workload on an earlier tree. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../..');
const source=(file,ref)=>ref?execFileSync('git',['show',ref+':'+file],{cwd:root,encoding:'utf8'}):fs.readFileSync(path.join(root,file),'utf8');
const settle=page=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
async function searchCase(browser,ref){
 const page=await browser.newPage();
 await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:`<input id="search"><div id="linksPanel"><div class="finder-content"><div class="workspace"></div><section id="chatOverlay" class="open" aria-label="チャット"><h2>チャット</h2><output id="clock"></output><div id="chatMessages">${Array.from({length:105},(_,i)=>`<div class="chat-message">message ${i}</div>`).join('')}</div></section></div></div>`}));
 await page.goto('https://power.test/');
 await page.evaluate(()=>{
  window.work={frames:0,styles:0,rows:0};
  const raf=requestAnimationFrame,style=getComputedStyle,query=Element.prototype.querySelectorAll;
  window.requestAnimationFrame=fn=>{work.frames++;return raf(fn);};
  window.getComputedStyle=(...args)=>{work.styles++;return style(...args);};
  Element.prototype.querySelectorAll=function(selector){if(selector.includes('.chat-message'))work.rows++;return query.call(this,selector);};
 });
 await page.addScriptTag({content:source('toolbar-search.js',ref)});
 await settle(page);
 await page.evaluate(()=>window.work={frames:0,styles:0,rows:0});
 for(let i=0;i<12;i++){
  await page.evaluate(i=>{document.querySelector('#clock').textContent='0:'+i;},i);
  await settle(page);
 }
 const idle=await page.evaluate(()=>work);
 if(!ref){assert.equal(idle.styles,0,'clock ticks must not trigger panel layout reads');assert.equal(idle.rows,0);}
 await page.locator('#search').fill('message 104');await settle(page);
 assert.equal(await page.locator('[data-lb-toolbar-filtered]').count(),104,'search still filters 105 messages');
 await page.evaluate(()=>{document.querySelector('#chatMessages').lastElementChild.textContent='renamed';});await settle(page);
 assert.equal(await page.locator('[data-lb-toolbar-filtered]').count(),105,'active query follows text edits');
 await page.locator('#search').fill('');await settle(page);
 assert.equal(await page.locator('[data-lb-toolbar-filtered]').count(),0);
 await page.evaluate(()=>{document.querySelector('#chatOverlay').classList.remove('open');});await settle(page);
 assert.equal(await page.locator('#search').getAttribute('placeholder'),'リンクを検索','panel changes remain visible');
 await page.close();return idle;
}
async function musicCase(browser,ref){
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<div id="linksPanel"><aside class="sidebar"><button id="visitorMusicTab">曲</button></aside><div class="finder-content"><div class="workspace"></div></div></div>'}));
 await page.goto('https://power.test/');
 await page.evaluate(()=>{
  window.timers=[];window.calls=[];window.token='test';
  window.setInterval=(fn,ms)=>{timers.push({fn,ms});return timers.length;};
  window.fetch=async(url,options)=>{const op=JSON.parse(options.body).operation;calls.push(op);return{ok:true,json:async()=>op==='list'?[{path:'audio/bgm/test.mp3',title:'Test',published:true}]:[]};};
  window.Audio=class extends EventTarget{constructor(){super();window.testAudio=this;this.duration=120;this.currentTime=0;this.paused=true;}load(){}removeAttribute(){}pause(){this.paused=true;this.dispatchEvent(new Event('pause'));}play(){this.paused=false;return Promise.resolve();}};
 });
 await page.addScriptTag({content:source('visitor-main-panels.js',ref)});
 await page.addScriptTag({content:source('bgm.js',ref)});
 await page.evaluate(()=>setupLinkBaseMusic({getToken:()=>token,getIdentity:()=> 'browser',issueSession:async()=>({enabled:true,token:'fixture',expiresAt:Date.now()+120000})}));
 await page.waitForFunction(()=>calls.includes('counts'));await settle(page);
 const lists=()=>page.evaluate(()=>calls.filter(c=>c==='list').length);
 const initial=await lists();
 for(let i=0;i<4;i++){await page.evaluate(()=>timers.find(t=>t.ms===30000).fn());await settle(page);}
 const closedRequests=(await lists())-initial;
 if(!ref)assert.equal(closedRequests,0,'closed idle music must not refresh');
 await page.locator('#visitorMusicTab').click();await settle(page);
 const opened=await lists();assert.ok(opened>initial,'opening always loads fresh music');
 await page.evaluate(()=>timers.find(t=>t.ms===30000).fn());await settle(page);
 assert.equal(await lists(),opened+1,'open panel still refreshes');
 await page.evaluate(()=>{
  window.clockWrites=0;
  new MutationObserver(records=>clockWrites+=records.length).observe(document.querySelector('.lb-player-progress output'),{childList:true});
 });
 for(let i=0;i<12;i++){await page.evaluate(()=>testAudio.dispatchEvent(new Event('timeupdate')));await settle(page);}
 const writes=await page.evaluate(()=>clockWrites);
 if(!ref)assert.ok(writes<=1,'unchanged clock must not rebuild text');
 await page.evaluate(()=>{testAudio.currentTime=31;testAudio.dispatchEvent(new Event('timeupdate'));});
 assert.match(await page.locator('.lb-player-progress output').first().textContent(),/0:31/);
 await page.locator('.lb-player-controls button').filter({hasText:/^再生$/}).click();await settle(page);
 await page.evaluate(()=>document.querySelector('#visitorMusicPanel').close());
 const playing=await lists();await page.evaluate(()=>timers.find(t=>t.ms===30000).fn());await settle(page);
 assert.equal(await lists(),playing+1,'background playback still checks publication');
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});window.clockWrites=0;testAudio.currentTime=45;testAudio.dispatchEvent(new Event('timeupdate'));});await settle(page);
 if(!ref)assert.equal(await page.evaluate(()=>clockWrites),0,'hidden tab avoids clock DOM writes');
 const hidden=await lists();await page.evaluate(()=>timers.find(t=>t.ms===30000).fn());await settle(page);assert.equal(await lists(),hidden);
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'));});
 await page.locator('#visitorMusicTab').click();await settle(page);
 if(!ref)assert.match(await page.locator('.lb-player-progress output').first().textContent(),/0:45/);
 await page.evaluate(()=>{token='';timers.find(t=>t.ms===1000).fn();});
 assert.equal(await page.evaluate(()=>testAudio.paused),true,'logout still pauses playback');
 assert.deepEqual(errors,[]);await page.close();return{closedRequests,clockWrites:writes};
}
async function broadcastsCase(browser,ref){
 const page=await browser.newPage();
 await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<div id="linksPanel"><aside class="sidebar"></aside><div class="finder-content"><div class="workspace"><div id="visitorCounterStrip"></div></div></div></div>'}));
 await page.goto('https://power.test/');
 await page.evaluate(()=>{
  window.token='';window.timers=[];window.calls=0;
  window.setInterval=(fn,ms)=>{timers.push({fn,ms});return timers.length;};
  window.fetch=async()=>{calls++;return{ok:true,json:async()=>[]};};
 });
 await page.addScriptTag({content:source('visitor-main-panels.js',ref)});
 await page.addScriptTag({content:source('broadcasts.js',ref)});
 await page.evaluate(()=>{
  setupLinkBaseBroadcasts({getToken:()=>token,issueSession:async()=>({enabled:true,token,expiresAt:Date.now()+120000})});
  window.noticeWrites=0;
  new MutationObserver(records=>noticeWrites+=records.length).observe(document.querySelector('.lb-survey-notifications'),{attributes:true,childList:true});
 });await settle(page);
 for(let i=0;i<4;i++){await page.evaluate(()=>timers.find(t=>t.ms===1800000).fn());await settle(page);}
 const idleWrites=await page.evaluate(()=>noticeWrites);
 if(!ref)assert.equal(idleWrites,0,'signed-out announcement timer must not rewrite DOM');
 assert.equal(await page.evaluate(()=>calls),0);
 await page.evaluate(()=>{token='test';timers.find(t=>t.ms===1500).fn();});await settle(page);
 assert.equal(await page.evaluate(()=>calls),1,'login still fetches announcements immediately');
 await page.evaluate(()=>timers.find(t=>t.ms===1800000).fn());await settle(page);
 assert.equal(await page.evaluate(()=>calls),2,'signed-in notifications retain their update cadence');
 await page.close();return{signedOutWrites:idleWrites};
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE||undefined,args:['--no-sandbox']});
 try{
  if(process.env.POWER_BASELINE_REF)console.log('BASELINE',JSON.stringify({search:await searchCase(browser,process.env.POWER_BASELINE_REF),music:await musicCase(browser,process.env.POWER_BASELINE_REF),broadcasts:await broadcastsCase(browser,process.env.POWER_BASELINE_REF)}));
  console.log('PASS',JSON.stringify({search:await searchCase(browser),music:await musicCase(browser),broadcasts:await broadcastsCase(browser)}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

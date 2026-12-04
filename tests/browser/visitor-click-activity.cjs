/* Real private-chat UI; authenticated GAS results are local fixtures. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../..');
const A='browser_A',B='browser_B';
const row=(browser,id,title='Link '+id,url='https://example.com/'+id)=>({id,browserId:browser,title,url,clickedAt:'2026-12-04T01:02:03Z'});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE||undefined,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:820,height:1180}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<main class="finder-content"></main>'}));
  await page.goto('https://activity.test/');await page.clock.install();
  await page.addStyleTag({content:fs.readFileSync(path.join(root,'visitor-direct-chat.css'),'utf8')});
  await page.addScriptTag({content:fs.readFileSync(path.join(root,'visitor-direct-chat.js'),'utf8')});
  await page.evaluate(()=>{
   window.token='admin';window.clickRequests=[];window.chatRequests=[];
   window.chat=createVisitorDirectChat(async p=>{chatRequests.push(p);return {rooms:[],messages:[],online:true};},true,{
    main:true,container:document.querySelector('main'),getSession:()=>token,
    onOpen:panel=>panel.classList.add('open'),
    loadClickActivity:browser=>new Promise((resolve,reject)=>clickRequests.push({browser,resolve,reject}))
   });
  });
  const count=()=>page.evaluate(()=>clickRequests.length);
  const open=id=>page.evaluate(id=>chat.open(id),id);
  const respond=(index,logs)=>page.evaluate(({index,logs})=>clickRequests[index].resolve({pageSize:50,logs}),{index,logs});
  const tick=ms=>page.clock.runFor(ms);
  await open(A);assert.equal(await count(),1);
  await respond(0,[row(A,'1')]);
  assert.match(await page.locator('[data-click-latest]').textContent(),/Link 1/);
  assert.match(await page.locator('[data-click-latest] time').textContent(),/10:02:03/,'Japan time');
  await page.locator('textarea').fill('keep this draft');
  await page.evaluate(()=>{window.savedRow=document.querySelector('[data-click-list] li');});
  await tick(5000);assert.equal(await count(),2);await respond(1,[row(A,'1')]);
  assert.equal(await page.evaluate(()=>savedRow===document.querySelector('[data-click-list] li')),true,'unchanged history retains DOM');
  await tick(5000);await respond(2,[{...row(A,'2'),clickedAt:'2026-12-04T01:02:04Z'},row(A,'1')]);
  assert.match(await page.locator('[data-click-latest]').textContent(),/Link 2/);
  assert.equal(await page.locator('textarea').inputValue(),'keep this draft','activity updates preserve compose draft');
  await tick(5000);assert.equal(await count(),4);
  await tick(20000);assert.equal(await count(),4,'slow request is not duplicated');
  await open(B);assert.equal(await page.locator('[data-click-list] li').count(),0,'switch clears previous visitor immediately');
  await respond(3,[row(A,'stale')]);await tick(1);
  assert.equal(await count(),5);assert.equal(await page.evaluate(()=>clickRequests[4].browser),B);
  assert.doesNotMatch(await page.locator('[data-click-latest]').textContent(),/stale/);
  await respond(4,[row(B,'b')]);
  await page.locator('[data-click-pause]').click();const paused=await count();
  await tick(60000);assert.equal(await count(),paused,'manual pause has no activity requests');
  await page.locator('[data-click-pause]').click();assert.equal(await count(),paused+1);
  await respond(paused,[row(B,'b')]);
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});
  const hidden=await count();await tick(60000);assert.equal(await count(),hidden,'hidden tab has no activity requests');
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'));});
  assert.equal(await count(),hidden+1);await respond(hidden,[row(B,'b')]);
  await tick(5000);const closed=await count();await page.evaluate(()=>chat.close());
  await respond(closed-1,[row(B,'after-close')]);await tick(60000);
  assert.equal(await count(),closed);assert.equal(await page.locator('[data-click-list] li').count(),0);
  await open();await tick(30000);assert.equal(await count(),closed,'room list does not fetch click history');
  await open(A);await respond(closed,[row(B,'wrong-person')]);
  assert.equal(await page.locator('[data-click-list] li').count(),0,'reject a response for another visitor');
  assert.match(await page.locator('[data-click-status]').textContent(),/更新できません/);
  await tick(5000);assert.equal(await count(),closed+1,'errors back off');
  await tick(5000);assert.equal(await count(),closed+2);
  await respond(closed+1,[row(A,'safe','<img src=x onerror=alert(1)>','javascript:alert(1)')]);
  assert.equal(await page.locator('.visitor-dm-clicks img').count(),0);
  assert.equal(await page.locator('.visitor-dm-clicks a').count(),0,'unsafe URLs are plain text');
  await tick(5000);const logout=await count();await page.evaluate(()=>{token='';chat.close();});
  await respond(logout-1,[row(A,'after-logout')]);await tick(60000);assert.equal(await count(),logout);
  await page.evaluate(()=>{token='new-admin';});await open(A);
  await respond(logout,Array.from({length:50},(_,i)=>row(A,String(i),'Long '.repeat(80))));
  assert.equal(await page.locator('[data-click-list] li').count(),10,'history is bounded');
  await page.locator('.visitor-dm-clicks summary').click();
  for(const width of [390,820,1366]){
   await page.setViewportSize({width,height:1000});
   const dimensions=await page.locator('.visitor-dm-clicks').evaluate(e=>({width:e.clientWidth,scroll:e.scrollWidth}));
   assert.ok(dimensions.scroll<=dimensions.width+1,'no horizontal overflow at '+width);
  }
  await page.evaluate(()=>{document.querySelector('.visitor-dm').classList.remove('open');});
  const navigated=await count();await tick(60000);assert.equal(await count(),navigated,'navigation hides and stops activity');
  await page.evaluate(()=>{
   window.visitor=createVisitorDirectChat(async()=>({messages:[],online:false}),false,{getSession:()=>token,loadClickActivity:()=>{throw Error('visitor must not load logs');}});
   visitor.open();
  });
  assert.equal(await page.locator('.visitor-dm:not(.visitor-dm-main) .visitor-dm-clicks').count(),0,'administrator-only UI');
  assert.deepEqual(errors,[]);
  console.log('PASS live click activity: updates, drafts, single flight, visitor/session isolation, pause, visibility, close, backoff, safe text, 10-row bound, responsive widths and admin-only display');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

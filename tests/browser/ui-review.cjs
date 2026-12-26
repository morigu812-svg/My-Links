/* Real repo HTML/CSS, local fixtures and selected UI-only handlers.
 * All application, auth, API and external requests are blocked. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../..'),read=n=>fs.readFileSync(path.join(root,n),'utf8');
const sizes=[[320,568],[390,844],[667,320],[760,1024],[761,1024],[820,1180],[1024,768],[1366,768],[1920,1080]];
const output=process.env.UI_REVIEW_OUTPUT;let checks=0;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 let page=await browser.newPage();
 const offline=async route=>{
  const url=new URL(route.request().url());if(url.hostname!=='ui-review.test')return route.abort();
  const file=decodeURIComponent(url.pathname).replace(/^\//,''),full=path.resolve(root,file);
  if(!full.startsWith(root+path.sep))return route.abort();
  try{let body=fs.readFileSync(full);const ext=path.extname(full);if(ext==='.html')body=body.toString().replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
   await route.fulfill({body,contentType:({'.html':'text/html; charset=utf-8','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp'})[ext]||'application/octet-stream'});
  }catch{await route.fulfill({status:404,body:''});}
 };
 await page.route('**/*',offline);
 async function load(file,theme='standard'){
  await page.goto('http://ui-review.test/'+file);
  await page.evaluate(theme=>{
   document.getElementById('authGate')?.remove();document.body.classList.remove('auth-locked');
   const visitor=document.getElementById('linksPanel');if(visitor){visitor.hidden=false;visitor.classList.remove('hidden');document.getElementById('loginPanel')?.classList.add('hidden');}
   document.body.classList.toggle('night-mode',theme==='night');document.body.classList.toggle('lb-glass-active',theme==='glass');document.documentElement.dataset.lbDisplay=theme==='glass'?'luxury':'standard';
   const name=document.querySelector('#staffNicknameBadge,#visitorNicknameBadge');if(name)name.textContent='とても長いニックネームでも操作できる利用者';
  },theme);
 }
 try{
  for(const [width,height] of sizes){await page.setViewportSize({width,height});for(const theme of ['standard','night','glass'])for(const file of ['index.html','admin.html','admin-audit.html']){
   await load(file,theme);
   const rects=await page.evaluate(()=>{
    const r=e=>{const x=e.getBoundingClientRect();return {x:x.x,y:x.y,w:x.width,h:x.height,right:x.right,bottom:x.bottom}};
    const shell=document.querySelector('#linksPanel,#finderWindow');return {shell:r(shell),search:r(shell.querySelector('.toolbar-search')),tools:r(shell.querySelector('.toolbar-tools')),scroll:document.documentElement.scrollWidth};
   });
   const {search,tools,shell}=rects;assert.ok(search.right<=tools.x+1||tools.right<=search.x+1||search.bottom<=tools.y+1||tools.bottom<=search.y+1,`${file} ${theme} overlap ${width}: ${JSON.stringify(rects)}`);
   if(width>760&&file!=='admin-audit.html'){assert.ok(shell.x<=1&&Math.abs(shell.w-width)<=2,`${file} ${theme} width ${width}: ${JSON.stringify(shell)}`);}
   else if(file==='index.html')assert.ok(shell.x<=1&&Math.abs(shell.w-width)<=2,'phone visitor full width');
   assert.ok(rects.scroll<=width+1,'document overflow '+file+' '+theme+' '+width);
   if(output&&[390,820,1366].includes(width)){fs.mkdirSync(output,{recursive:true});await page.screenshot({path:path.join(output,`${file.replace('.html','')}-${theme}-${width}.png`)});}
   checks++;
  }}
  console.log("PASS 81 shell viewport/theme checks");
  // Modal keyboard containment, trigger restoration, preexisting inert state.
  for(const file of ['index.html','admin.html']){
   await page.setViewportSize({width:820,height:1180});await load(file);
   await page.addScriptTag({path:path.join(root,'ui-page-guide.js')});
   const shareScript=[...read(file).matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m=>m[1]).find(s=>s.includes("var overlay=document.getElementById('lc-share-overlay')"));
   assert.ok(shareScript);await page.addScriptTag({content:shareScript});
   await page.evaluate(()=>{const node=document.createElement('div');node.id='ui-review-inert';node.inert=true;document.body.append(node);});
   for(const [trigger,overlay,close] of [...(file==='index.html'?[['#sidePageGuide','#lc-page-guide-overlay','#lc-page-guide-close']]:[]),['#toolbarShareBtn','#lc-share-overlay','#lc-share-close']]){
    await page.locator(trigger).evaluate(e=>{for(let p=e.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;});
    await page.locator(trigger).click();await page.locator(close).focus();await page.keyboard.press('Shift+Tab');
    assert.ok(await page.locator(overlay).evaluate(e=>e.contains(document.activeElement)),'backward focus contained');
    for(let i=0;i<12;i++)await page.keyboard.press('Tab');assert.ok(await page.locator(overlay).evaluate(e=>e.contains(document.activeElement)),'forward focus contained');
    await page.keyboard.press('Escape');assert.equal(await page.locator(trigger).evaluate(e=>e===document.activeElement),true,'restored trigger');
    assert.equal(await page.locator('#linksPanel,#finderWindow').evaluate(e=>e.inert),false,'restored background');assert.equal(await page.locator('#ui-review-inert').evaluate(e=>e.inert),true,'preexisting inert retained');checks++;
   }
  }
  // Tablet touch targets and a synthesized tap; this is Chromium, not Safari hardware.
  const desktopPage=page;page=await browser.newPage({hasTouch:true,viewport:{width:820,height:1180}});await page.route('**/*',offline);
  for(const file of ['index.html','admin.html','admin-audit.html']){
   await load(file);await page.addScriptTag({path:path.join(root,'ui-page-guide.js')});
   for(const target of await page.locator('.toolbar-tools button').all()){
    const b=await target.boundingBox();assert.ok(b&&b.width>=44&&b.height>=44,file+' touch target');
   }
   if(file!=='admin-audit.html'){
    const shareScript=[...read(file).matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m=>m[1]).find(s=>s.includes("var overlay=document.getElementById('lc-share-overlay')"));await page.addScriptTag({content:shareScript});
    await page.locator('#toolbarShareBtn').tap();assert.equal(await page.locator('#lc-share-overlay').getAttribute('aria-hidden'),'false');await page.locator('#lc-share-close').tap();
   }
   checks++;
  }
  await page.close();page=desktopPage;
  // Real music renderer, with local data and no authentication/network requests.
  for(const [width,height] of [[390,844],[820,1180],[1366,768]])for(const theme of ['standard','night','glass']){
   await page.setViewportSize({width,height});await load('index.html',theme);
   await page.addScriptTag({path:path.join(root,'bgm.js')});
   await page.evaluate(()=>{
    window.fetch=async(url,options)=>({ok:true,json:async()=>JSON.parse(options?.body||'{}').operation==='list'?[{path:'audio/bgm/fixture.mp3',title:'長い日本語の曲名で操作ボタンを確認する'.repeat(6),published:true}]:[]});
    window.mountLinkBaseVisitorPanel=panel=>{document.querySelector('.workspace').hidden=true;document.querySelector('.finder-content').append(panel);panel.close=()=>{};panel.showModal=()=>{};};
    window.setupLinkBaseMusic({getToken:()=> 'local-fixture',getIdentity:()=> 'local-fixture',issueSession:async()=>({enabled:true,key:'fixture',token:'fixture',expiresAt:Date.now()+60000})});
   });
   await page.locator('[data-track]').first().waitFor();
   const music=page.locator('#visitorMusicPanel');
   assert.ok(await music.evaluate(e=>e.scrollWidth<=e.clientWidth+1),'music long title overflow '+width+' '+theme);
   assert.equal(await page.evaluate(()=>Array.from(document.querySelectorAll('audio')).some(e=>!e.paused)),false,'no autoplay');
   await music.locator('input[type=search]').fill('存在しない曲');
   assert.equal(await music.locator('[data-track]').count(),0,'music no results');
   if(output)await page.screenshot({path:path.join(output,`music-${theme}-${width}.png`)});checks++;
  }
  // The existing settings and link editor remain reachable in short viewports.
  for(const file of ['index.html','admin.html'])for(const [width,height] of [[320,568],[667,320],[820,1180]]){
   await page.setViewportSize({width,height});await load(file);
   for(const id of ['displayModeDialog',...(file==='admin.html'?['dlg']:[])]){
    const dialog=page.locator('#'+id);if(!await dialog.count())continue;
    if(file==='admin.html'&&id==='displayModeDialog'){
     await dialog.evaluate(e=>{
      if(!e.matches('section.lb-admin-setting-detail'))throw Error('Expected inline settings');
      document.querySelector('#finderWindow .workspace').hidden=true;
      e.hidden=false;
     });
     const done=dialog.locator('.lb-display-done');
     await done.scrollIntoViewIfNeeded();await done.click({trial:true,timeout:2500});
     const box=await done.boundingBox();
     assert.ok(box&&box.x>=-1&&box.x+box.width<=width+1&&box.y>=-1&&box.y+box.height<=height+1,'settings completion reachable '+width);
     await dialog.evaluate(e=>{e.hidden=true;document.querySelector('#finderWindow .workspace').hidden=false;});
     checks++;continue;
    }
    await dialog.evaluate(e=>e.showModal());
    const b=await dialog.boundingBox();assert.ok(b&&b.x>=-1&&b.y>=-1&&b.x+b.width<=width+1&&b.y+b.height<=height+1,id+' geometry '+width);
    const last=dialog.locator('button:visible').last();await last.scrollIntoViewIfNeeded();await last.click({trial:true,timeout:2000});
    if(id==='dlg')assert.equal(await dialog.getAttribute('aria-labelledby'),'dlgTitle');
    await dialog.evaluate(e=>e.close());checks++;
   }
  }
  await page.goto('http://ui-review.test/admin.html');
  const colors=await page.locator('#authDescription').evaluate(e=>({fg:getComputedStyle(e).color,bg:getComputedStyle(e.closest('form')).backgroundColor}));
  const channels=s=>s.match(/[\d.]+/g).slice(0,3).map(Number).map(c=>{c/=255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4});
  const lum=s=>channels(s).reduce((v,c,i)=>v+c*[.2126,.7152,.0722][i],0),ratio=(Math.max(lum(colors.fg),lum(colors.bg))+.05)/(Math.min(lum(colors.fg),lum(colors.bg))+.05);assert.ok(ratio>=4.5,'auth contrast '+ratio);checks++;
  console.log('PASS',checks,'responsive/theme, real overlay keyboard and login contrast checks');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

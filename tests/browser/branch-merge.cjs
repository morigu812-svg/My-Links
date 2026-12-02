/* Integration of the independently developed display settings and order editor.
 * No application, authentication or remote API scripts execute. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),root=path.resolve(__dirname,'../..');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE||undefined,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:820,height:1180}});
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url());if(u.hostname!=='merge-ui.test')return route.abort();
   const file=path.resolve(root,u.pathname.slice(1));if(!file.startsWith(root+path.sep))return route.abort();
   try{let body=fs.readFileSync(file),ext=path.extname(file);if(ext==='.html')body=body.toString().replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');await route.fulfill({body,contentType:({'.html':'text/html;charset=utf-8','.css':'text/css','.svg':'image/svg+xml'})[ext]||'application/octet-stream'});}catch{await route.fulfill({status:404,body:''});}
  });
  await page.goto('http://merge-ui.test/index.html');
  await page.evaluate(()=>{document.cookie='linkBaseDisplayModeV2=luxury; Path=/';document.getElementById('loginPanel').classList.add('hidden');document.getElementById('linksPanel').classList.remove('hidden');});
  await page.addScriptTag({path:path.join(root,'display-mode.js')});
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
  const emoji=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m=>m[1]).find(s=>s.includes('const seasons=')&&s.includes('lbSeasonalEmojiToggle'));
  assert.ok(emoji,'monthly emoji implementation retained');await page.addScriptTag({content:emoji});
  assert.equal(await page.locator('.lb-season-layer').count(),0,'seasonal effects default off');
  assert.equal(await page.locator('#lbSeasonalEmojiAnchor').evaluate(e=>e.hidden),true,'monthly emoji default off');
  await page.locator('#displayModeDialog').evaluate(e=>e.showModal());
  await page.locator('input[name="lb-season-effect"][value="intense"]').check();
  assert.equal(await page.locator('.lb-season-layer').count(),1,'one seasonal layer');
  await page.locator('#lbSeasonalEmojiToggle').check();
  assert.equal(await page.locator('#lbSeasonalEmojiAnchor').evaluate(e=>e.hidden),false,'monthly emoji independent control');
  assert.equal(await page.locator('#lbSeasonalEmojiLayer').count(),1,'one monthly emoji layer');
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(()=>!document.querySelector('.lb-season-layer')&&document.getElementById('lbSeasonalEmojiAnchor').hidden);
  await page.locator('#displayModeDialog').evaluate(e=>e.close());
  await page.addScriptTag({path:path.join(root,'sidebar-customize.js')});
  await page.evaluate(()=>{window.setupLinkBaseSidebarPreferences('visitor',()=> 'local-merge-fixture');window.setupLinkBaseSidebarPreferences('visitor',()=> 'local-merge-fixture');});
  assert.equal(await page.locator('.sidebar-customize-trigger').count(),1,'sidebar initializes once');
  assert.equal(await page.evaluate(()=>typeof window.createLinkBaseOrderDialog),'function','shared editor available for music');
  console.log('PASS merged display preferences, defaults, reduced motion, unique layers and shared sidebar/music editor');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

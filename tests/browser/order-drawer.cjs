/* Local real-DOM keyboard and interrupted-drag regression. No auth or API scripts. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),root=path.resolve(__dirname,'../..');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE||undefined,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.route('**/*',async route=>{const u=new URL(route.request().url());if(u.hostname!=='drawer.test')return route.abort();const f=path.resolve(root,u.pathname.slice(1));if(!f.startsWith(root+path.sep))return route.abort();try{let body=fs.readFileSync(f);const ext=path.extname(f);if(ext==='.html')body=body.toString().replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');await route.fulfill({body,contentType:({'.html':'text/html;charset=utf-8','.css':'text/css','.svg':'image/svg+xml','.png':'image/png'})[ext]||'application/octet-stream'});}catch{await route.fulfill({status:404,body:''});}});
  await page.goto('http://drawer.test/index.html');await page.evaluate(()=>{document.getElementById('loginPanel').classList.add('hidden');document.getElementById('linksPanel').classList.remove('hidden');});
  for(const file of ['ui-mobile-sidebar.js','ui-page-guide.js','sidebar-customize.js'])await page.addScriptTag({path:path.join(root,file)});
  const toggle=page.locator('.mobile-menu-toggle'),sidebar=page.locator('.sidebar');
  assert.equal(await sidebar.evaluate(e=>e.inert),true);await toggle.click();
  await page.waitForFunction(()=>document.activeElement.classList.contains('mobile-menu-close'));
  assert.equal(await page.locator('.finder-content').evaluate(e=>e.inert),true);
  for(let i=0;i<25;i++)await page.keyboard.press('Tab');assert.ok(await sidebar.evaluate(e=>e.contains(document.activeElement)));
  await page.locator('#sidePageGuide').evaluate(e=>{for(let p=e.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;});await page.locator('#sidePageGuide').click();
  assert.equal(await page.locator('#lc-page-guide-overlay').getAttribute('aria-hidden'),'false');assert.equal(await sidebar.evaluate(e=>e.inert),true);
  await page.keyboard.press('Escape');assert.ok(await toggle.evaluate(e=>e===document.activeElement));assert.equal(await page.locator('.finder-content').evaluate(e=>e.inert),false);
  await page.evaluate(()=>window.createLinkBaseOrderDialog({id:'testOrderTitle',title:'並び順',hint:'ローカル検証',getDefaults:()=>[],onSave:()=>{}}).open([{id:'a',label:'一番目'},{id:'b',label:'二番目'},{id:'c',label:'三番目'}]));
  const dialog=page.locator('.sidebar-customize-dialog');await dialog.getByRole('button',{name:'二番目を上へ',exact:true}).focus();await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-label')),'二番目を下へ');assert.match(await dialog.locator('[role=status]').innerText(),/1番目/);
  const names=()=>dialog.locator('.order-item-label').allTextContents(),before=await names();
  async function dragStart(){const h=await dialog.locator('.sidebar-customize-handle').first().boundingBox(),last=await dialog.locator('.sidebar-customize-row').last().boundingBox();await page.mouse.move(h.x+h.width/2,h.y+h.height/2);await page.mouse.down();await page.mouse.move(h.x+h.width/2,last.y+last.height-2,{steps:8});}
  await dragStart();await page.evaluate(()=>window.dispatchEvent(new Event('blur')));await page.mouse.up();assert.deepEqual(await names(),before);assert.equal(await dialog.locator('.is-dragging').count(),0);
  await dragStart();await page.mouse.up();assert.notDeepEqual(await names(),before);assert.equal(await dialog.locator('.is-dragging').count(),0);
  console.log('PASS drawer isolation/focus return, boundary reorder focus and interrupted/subsequent drag');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

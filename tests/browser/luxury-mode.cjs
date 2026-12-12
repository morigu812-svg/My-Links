/* Browser appearance regression: node tests/browser/luxury-mode.cjs.
 * Requires Playwright and Chromium (CHROME_EXECUTABLE may select a local binary).
 * All application scripts are inert; only the presentation module executes.
 */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../..');
const pages=['index.html','admin.html','admin-audit.html','memos.html','virtual/index.html','virtual/visitor.html','virtual/arcade/index.html','virtual/arcade/migration.html','virtual/login-required.html'];
const fixture=`<div id="themeFixture"><div class="undo-toast"><button>Undo</button></div><div class="visitor-reply-gate"><p>Reply required</p><button>Reply</button></div><div class="lc-reply-draft">Draft</div><div class="lc-reply-quote">Quote</div><dialog open class="visitor-dm"><div class="visitor-dm-message"><div class="visitor-dm-body">Message</div></div><div class="visitor-dm-message own"><div class="visitor-dm-body">Own</div></div><form><textarea placeholder="Message"></textarea><button type="submit">Send</button></form></dialog><div class="lb-survey-notifications"><button>Survey</button></div><div class="lb-music-player"><select><option>Music</option></select></div><div class="fa-section"><div class="fa-skeleton"></div></div><div class="visitor-directory-view"><div class="directory-badges"><span class="directory-online">Online</span><span class="directory-banned">Banned</span><span class="directory-waiting">Waiting</span></div><details open><summary>Visitor details</summary></details></div><div class="views-overview"><span>Views</span></div></div>`;
let baseline=false;
function source(file){if(baseline)return execFileSync('git',['show',(process.env.LUXURY_BASE_REF||'HEAD')+':'+file],{cwd:root,maxBuffer:8e6,stdio:['ignore','pipe','ignore']});return fs.readFileSync(path.join(root,file));}
async function prepare(page,file,mode){await page.goto('http://luxury.test/'+file);await page.evaluate(({fixture,mode})=>{for(const el of document.querySelectorAll('details'))el.open=true;for(const el of document.querySelectorAll('dialog'))el.setAttribute('open','');document.cookie='linkBaseDisplayModeV2='+mode+'; Path=/';document.documentElement.dataset.lbDisplay=mode;for(const el of document.querySelectorAll('#status,#loadStatus,#favoriteStatus'))el.textContent='Loading';if(document.querySelector('#finderWindow,#linksPanel'))document.querySelector('.finder-content').insertAdjacentHTML('beforeend',fixture);},{fixture,mode});}
async function fingerprint(page){return page.evaluate(()=>[...document.querySelectorAll('body *')].filter(e=>!['SCRIPT','LINK','STYLE'].includes(e.tagName)).map(e=>{const s=getComputedStyle(e);return [e.tagName,e.id,s.backgroundColor,s.backgroundImage,s.color,s.borderColor,s.borderRadius,s.fontSize,s.webkitTextFillColor];}));}
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{}),args:['--no-sandbox']});let checks=0;
 try{for(const width of [390,820,1366]){
 const context=await browser.newContext({viewport:{width,height:1024},reducedMotion:'reduce'});const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{const url=new URL(route.request().url());if(url.hostname!=='luxury.test')return route.abort();const name=decodeURIComponent(url.pathname).replace(/^\//,'');if(name.includes('..'))return route.abort();try{let body=source(name);const ext=path.extname(name);if(ext==='.html')body=body.toString().replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');await route.fulfill({body,contentType:({'.html':'text/html; charset=utf-8','.css':'text/css','.svg':'image/svg+xml','.js':'text/javascript'})[ext]||'application/octet-stream'});}catch{await route.fulfill({status:404,body:''});}});
 for(const file of pages){
 baseline=true;await prepare(page,file,'standard');await page.waitForTimeout(250);const before=await fingerprint(page);
 baseline=false;await prepare(page,file,'standard');await page.waitForTimeout(250);const after=await fingerprint(page);assert.deepEqual(after,before,file+' standard appearance must remain identical');checks++;
 let nativeBefore=null;if(file==='virtual/arcade/index.html'){nativeBefore=await page.evaluate(()=>{const b=document.createElement('button');b.className='board-cell';b.id='nativeTestCell';b.textContent='Native';document.getElementById('nativeRoot').append(b);return getComputedStyle(b).backgroundColor;});} await page.evaluate(()=>{document.cookie='linkBaseDisplayModeV2=luxury; Path=/';});await page.addScriptTag({content:fs.readFileSync(path.join(root,'display-mode.js'),'utf8')});await page.waitForTimeout(300);
 assert.equal(await page.locator('body').evaluate(e=>e.classList.contains('lb-glass-active')),true,file+' must apply theme through login and loading');checks++;if(nativeBefore!==null){assert.equal(await page.locator('#nativeTestCell').evaluate(e=>getComputedStyle(e).backgroundColor),nativeBefore,'Native game cells must retain their material');checks++;}
 const selectors=['#displayModeDialog','#authForm','#loginPanel','.audit-overview>div','.audit-section','.audit-table-wrap','#themeFixture .undo-toast','#themeFixture .visitor-reply-gate','#themeFixture .lc-reply-draft','#themeFixture .lc-reply-quote','#themeFixture .visitor-dm-body','#themeFixture textarea','#themeFixture .lb-survey-notifications button','#themeFixture .lb-music-player','#themeFixture .fa-section','#themeFixture .visitor-dm form button','#themeFixture .directory-online','#themeFixture .directory-banned','#themeFixture .directory-waiting','#themeFixture .views-overview span','.lb-transfer-page section','.lb-entry-page main'];
 for(const selector of selectors){const el=page.locator(selector).first();if(!await el.count())continue;const bg=await el.evaluate(e=>getComputedStyle(e).backgroundColor);assert.match(bg,/^rgba\(/,file+' '+selector+' retains opaque standard color: '+bg);checks++;}
 for(const id of ['lbVisitorTerms','lbTermsSimulation']){if(!await page.locator('#'+id).count())continue;for(const part of ['', ' .lbts-text',' .lbts-footer',' .lbts-primary',' .lbts-secondary']){const selector='#'+id+part;const s=await page.locator(selector).first().evaluate(e=>({bg:getComputedStyle(e).backgroundColor,text:getComputedStyle(e).webkitTextFillColor}));assert.notEqual(s.bg,'rgb(255, 255, 255)',selector+' white standard surface');assert.notEqual(s.text,'rgb(25, 103, 210)',selector+' inline standard text');checks++;}}
 if(await page.locator('#displayModeDialog input[value="standard"]').count()){
 await page.locator('#displayModeDialog input[value="standard"]').evaluate(e=>{e.checked=true;e.dispatchEvent(new Event('change',{bubbles:true}));});assert.equal(await page.locator('body').evaluate(e=>e.classList.contains('lb-glass-active')),false);checks++;
 await page.locator('#displayModeDialog input[value="luxury"]').evaluate(e=>{e.checked=true;e.dispatchEvent(new Event('change',{bubbles:true}));});assert.equal(await page.locator('body').evaluate(e=>e.classList.contains('lb-glass-active')),true);checks++;
 }
 if(await page.locator('#lbWallpaperChoices input[value="california"]').count()){
 for(const id of ['california','nordic','miami','ocean']){
  await page.locator('#lbWallpaperChoices input[value="'+id+'"]').evaluate(e=>{e.checked=true;e.dispatchEvent(new Event('change',{bubbles:true}));});
  const palette=await page.evaluate(()=>({id:document.documentElement.dataset.lbWallpaper,tone:document.documentElement.dataset.lbWallpaperTone,text:getComputedStyle(document.body).getPropertyValue('--lg-text').trim(),cookie:document.cookie}));
  assert.equal(palette.id,id);assert.equal(palette.tone,id==='ocean'?'dark':'light');assert.equal(palette.text,id==='ocean'?'#eff8ff':'#182b40');assert.ok(palette.cookie.includes('linkBaseWallpaperV1='+id));checks+=4;
 }
 }
 await page.evaluate(()=>{document.body.classList.add('auth-locked');document.querySelector('#finderWindow,#linksPanel')?.classList.add('hidden');});await page.waitForTimeout(20);assert.equal(await page.locator('body').evaluate(e=>e.classList.contains('lb-glass-active')),true);checks++;
 await page.evaluate(()=>{document.body.classList.add('night-mode');});await page.waitForTimeout(20);assert.equal(await page.locator('body').evaluate(e=>e.classList.contains('lb-glass-active')),false);checks++;
 assert.deepEqual(errors,[],file+' presentation errors');console.log('PASS',width,file);
 }
 await context.close();}
 console.log('PASS',checks,'appearance checks across 9 pages and 3 widths');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

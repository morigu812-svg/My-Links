const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'../..');
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE||undefined,args:['--no-sandbox']});try{
 {
  const page=await browser.newPage({viewport:{width:1280,height:720}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const source=fs.readFileSync(path.join(root,'site-thumbnails.js'),'utf8');
  await page.route('**/*',r=>r.request().url().endsWith('/site-thumbnails.js')?r.fulfill({contentType:'text/javascript',body:source}):r.fulfill({contentType:'text/html',body:'<html></html>'}));
  await page.goto('https://measure.test/');
  await page.setContent('<div id="list">'+Array.from({length:100},(_,i)=>'<article class="lc-link-card" data-link-id="unmapped-'+i+'"><section class="lc-card-description"><p class="memo">text</p><button data-description-toggle>もっと見る</button></section></article>').join('')+'</div>');
  await page.addScriptTag({url:'https://measure.test/site-thumbnails.js'});
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  await page.evaluate(()=>{window.reads=0;const d=Object.getOwnPropertyDescriptor(Element.prototype,'scrollHeight');Object.defineProperty(Element.prototype,'scrollHeight',{configurable:true,get(){if(this.classList.contains('memo'))window.reads++;return d.get.call(this);}});});
  await page.evaluate(()=>{const card=document.createElement('article');card.className='lc-link-card';card.dataset.linkId='new';card.innerHTML='<section class="lc-card-description"><p class="memo">new</p><button data-description-toggle>もっと見る</button></section>';document.querySelector('#list').append(card);});
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const count=await page.evaluate(()=>reads);assert.equal(count,1,'one inserted card only measures its description');
  await page.locator('[data-link-id="new"] [data-description-toggle]').evaluate(e=>e.click());
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  assert.ok(await page.locator('[data-link-id="new"] .lc-card-description').evaluate(e=>e.classList.contains('is-expanded')));
  await page.evaluate(()=>window.reads=0);
  await page.setViewportSize({width:1280,height:680});
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  // Wait beyond the implementation's 120ms width debounce. HEAD is not an old baseline.
  await page.waitForTimeout(250);
  const heightOnlyReads=await page.evaluate(()=>reads);
  assert.equal(heightOnlyReads,0,'height-only viewport changes do not remeasure cards');
  await page.evaluate(()=>window.reads=0);
  await page.setViewportSize({width:700,height:720});
  await page.waitForFunction(()=>window.reads>=100);
  assert.ok(await page.evaluate(()=>reads)>=100,'width change remeasures descriptions');
  assert.deepEqual(errors,[]);console.log('PASS','card reads after insertion:',count,'height-only resize:',heightOnlyReads);
  await page.close();
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});

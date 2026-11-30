/* Offline browser regression. Requires the existing Playwright/Chromium test setup.
 * No application/authentication/network scripts execute; all requests are intercepted. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const widths=[[320,568],[390,844],[667,320],[844,390],[820,1180],[1366,768]];
const gameCases=[
 ['virtual/race/index.html','#raceAudioGate',['#raceSoundOn','#raceSoundOff']],
 ['virtual/race/index.html','#menu',['#start','#practice']],
 ['virtual/race/index.html','#overlay',['#restart','#home']],
 ['virtual/factory/flow-foundry.html','#welcome',['#startSound','#startSilent']],
 ['virtual/factory/flow-foundry.html','#pausePanel',['#resume']],
 ['virtual/factory/index.html','#startPanel',['#startSound','#startSilent']],
 ['virtual/factory/quarry.html','#pausePanel',['#resume']],
 ['virtual/arcade/index.html','#result',['#again','#keep']]
];
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{}),args:['--no-sandbox']});
 try{
  const page=await browser.newPage();await page.route('**/*',async route=>{
   const url=new URL(route.request().url());if(url.hostname!=='ui-resilience.test')return route.abort();
   const file=decodeURIComponent(url.pathname).replace(/^\/+/,'');const full=path.resolve(root,file);
   if(!full.startsWith(root+path.sep))return route.abort();
   try{let body=fs.readFileSync(full);const ext=path.extname(file);
    if(ext==='.html')body=body.toString().replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
    await route.fulfill({body,contentType:({'.html':'text/html; charset=utf-8','.css':'text/css','.svg':'image/svg+xml','.js':'text/javascript','.png':'image/png'})[ext]||'application/octet-stream'});
   }catch{await route.fulfill({status:404,body:''});}
  });
  let checks=0;
  for(const [width,height] of widths){
   await page.setViewportSize({width,height});
   for(const [file,panel,buttons] of gameCases){
    await page.goto('http://ui-resilience.test/'+file);
    await page.evaluate(panel=>{
     for(const selector of ['#raceAudioGate','#overlay','#menu','#welcome','#startPanel','#pausePanel','#result','#hud','#player','#lobby']){
      const e=document.querySelector(selector);if(e)e.hidden=selector!==panel;
     }
    },panel);
    for(const selector of buttons){
     const button=page.locator(selector);await button.scrollIntoViewIfNeeded();
     const rect=await button.boundingBox();assert.ok(rect&&rect.x>=-1&&rect.y>=-1&&rect.x+rect.width<=width+1&&rect.y+rect.height<=height+1,file+' '+panel+' '+selector+' '+width+'x'+height);
     await button.click({trial:true,timeout:2000});checks++;
    }
   }
   for(const [file,dialog] of [['index.html','#lbVisitorTerms'],['admin.html','#lbTermsSimulation']]){
    await page.goto('http://ui-resilience.test/'+file);
    await page.evaluate(dialog=>{document.body.classList.add('night-mode');const d=document.querySelector(dialog);d.showModal();},dialog);
    const color=await page.locator(dialog).evaluate(e=>getComputedStyle(e).backgroundColor);
    assert.equal(color,'rgb(22, 30, 41)',file+' night consent');
    const primary=page.locator(dialog+' .lbts-primary:visible').first();
    assert.equal(await primary.evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(49, 106, 167)',file+' night primary');
    assert.equal(await page.locator(dialog+' button[hidden]:visible').count(),0,file+' hidden consent controls');
    checks++;
   }
  }
  console.log('PASS',checks,'offline actual HTML/CSS reachability and night consent checks');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

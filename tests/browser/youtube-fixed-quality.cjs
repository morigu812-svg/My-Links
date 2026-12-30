// Offline quality-selection regression. No network, credentials or live media.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const path=require('node:path');

async function check(browser,brokenHD){
  const page=await browser.newPage({hasTouch:true,isMobile:true});
  const origin='https://player.invalid',base='https://fixture.googlevideo.com/';
  const sd={mediaType:'muxed',height:360,ext:'mp4',url:base+'sd'};
  const hd={...sd,height:720,url:base+'hd'};
  const tracks=[];
  let lookups=0;
  await page.route('**/*',route=>{
    const u=new URL(route.request().url());
    if(u.origin===origin){
      if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:'<main></main>'});
      if(['/browser-youtube.js','/browser-mp4-client.js'].includes(u.pathname)){
        return route.fulfill({path:path.resolve(__dirname,'../..',u.pathname.slice(1)),contentType:'text/javascript'});
      }
    }
    if(u.origin==='https://siatube.com'&&u.pathname.startsWith('/api/stream/')){
      lookups++;
      return route.fulfill({headers:{'Access-Control-Allow-Origin':origin},
        json:{streams:{muxed:brokenHD?[hd,sd]:[sd]}}});
    }
    if(u.href.startsWith(base))tracks.push(u.pathname);
    return route.abort();
  });
  try{
    await page.goto(origin);
    await page.evaluate(async()=>{
      const {youtubeView,youtubeRoute}=await import('./browser-youtube.js');
      const url=new URL('https://www.youtube.com/watch?v=testvideo01');
      const form=document.createElement('form');
      form.innerHTML='<input><button></button>';
      const {view}=youtubeView(url,youtubeRoute(url),form,true,new AbortController().signal,
        [],new Map(),{playOnOpen:true,tab:{},library:{}});
      document.querySelector('main').append(view);
    });
    const mode=page.getByLabel('再生方式と画質');
    assert.equal(await mode.inputValue(),'360p');
    await mode.selectOption('720p');
    await page.getByRole('button',{name:'MP4の取得を再試行'}).waitFor({timeout:5000});
    assert.equal(await mode.inputValue(),'720p');
    assert.ok(lookups>=1);
    assert.equal(tracks.includes('/hd'),brokenHD);
    tracks.length=0;
    const requested=page.waitForRequest(base+'sd',{timeout:5000});
    await mode.selectOption('auto');
    await requested;
    assert.equal(await mode.inputValue(),'auto');
  }finally{await page.close()}
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    await check(browser,false);
    await check(browser,true);
    console.log('Fixed 720p never silently requests 360p. Auto still can.');
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});

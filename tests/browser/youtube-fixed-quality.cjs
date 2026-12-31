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
    if(u.pathname==='/api/stream/youtubeeducation/testvideo01'){
      return route.fulfill({headers:{'Access-Control-Allow-Origin':origin},
        json:{url:'https://www.youtubeeducation.com/embed/testvideo01?test=1'}});
    }
    if(u.hostname==='www.youtubeeducation.com')return route.fulfill({body:'<p>Test</p>',contentType:'text/html'});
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
    await page.evaluate(async short=>{
      const {youtubeView,youtubeRoute}=await import('./browser-youtube.js');
      const url=new URL('https://www.youtube.com/'+(short?'shorts/':'watch?v=')+'testvideo01');
      const form=document.createElement('form');
      form.innerHTML='<input><button></button>';
      const {view}=youtubeView(url,youtubeRoute(url),form,true,new AbortController().signal,
        [],new Map(),{playOnOpen:true,tab:{},library:{}});
      document.querySelector('main').append(view);
    },brokenHD);
    const mode=page.getByLabel('再生方式と画質');
    const frame=page.locator('iframe');
    await frame.waitFor({state:'attached',timeout:5000});
    assert.equal(lookups,0);
    assert.equal(new URL(await frame.getAttribute('src')).searchParams.get('autoplay'),'1');
    const fallback=page.getByRole('button',{name:'再生できない場合'});
    await fallback.tap();
    assert.equal(lookups,0);
    await page.getByRole('button',{name:/画質がいいけど取得が遅い/}).tap();
    assert.equal(await frame.count(),0);
    await page.getByRole('button',{name:'MP4の取得を再試行'}).waitFor({timeout:5000});
    assert.equal(await mode.inputValue(),'720p');
    assert.ok(lookups>=1);
    assert.equal(tracks.includes('/hd'),brokenHD);
    tracks.length=0;
    const requested=page.waitForRequest(base+'sd',{timeout:5000});
    await fallback.tap();
    await page.getByRole('button',{name:/画質悪いけど取得速い/}).tap();
    await requested;
    assert.equal(await mode.inputValue(),'360p');
    await fallback.tap();
    await page.getByRole('button',{name:'通常再生に戻す'}).tap();
    await frame.waitFor({state:'attached',timeout:5000});
  }finally{await page.close()}
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    await check(browser,false);
    await check(browser,true);
    console.log('Education default and explicit HD and SD modes passed.');
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});

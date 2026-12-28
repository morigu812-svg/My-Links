const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..');
const ext=path.join(root,'extensions/link-base-reader');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE||undefined,args:['--no-sandbox']});
  try{
    const context=await browser.newContext({viewport:{width:1024,height:768}});
    const page=await context.newPage();
    const errors=[],requests=[];
    page.on('pageerror',e=>errors.push(String(e)));
    page.setDefaultTimeout(4000);
    await context.route('**/*',route=>{
      const u=new URL(route.request().url());
      if(u.hostname==='sample.test'){
        requests.push(u.pathname);
        if(u.pathname==='/logo.png')return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'});
        return route.fulfill({contentType:'text/html; charset=utf-8',body:`<html><body><h1>見出し</h1><button onclick="document.querySelector('h1').textContent='ライブ変更'">更新</button>
          <p style="color:rgb(22,44,66)">文</p><input value="private-input"><div style="display:none">private-hidden</div>
          <textarea>private-textarea</textarea><span contenteditable>private-draft</span>
          <a href="/next" onclick="alert(0)">次へ</a><img src="/logo.png"><script>document.querySelector("p").textContent="JS追加本文"</script></body></html>`});
      }
      if(u.hostname!=='link-base2.onrender.com')return route.abort();
      const file=path.resolve(root,'.'+u.pathname);
      if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.abort();
      return route.fulfill({path:file});
    });
    await page.goto('https://link-base2.onrender.com/admin.html',{waitUntil:'domcontentloaded'});
    await page.evaluate(()=>{
      document.getElementById('authGate').classList.add('is-hidden');
      document.body.classList.remove('auth-locked');
      const finder=document.getElementById('finderWindow');
      finder.hidden=false;finder.classList.remove('hidden');finder.style.display='flex';
      document.getElementById('sidebarOperationsFolder').open=true;
      // Only the Chrome extension transport is simulated, in a local fixture.
      window.chrome??={};
      window.chrome.runtime={onConnect:{addListener(fn){window.connectView=fn;}},id:'test',onMessage:{addListener(fn){window.receive=fn;}}};
    });
    await page.addScriptTag({path:path.join(ext,'receiver.js')});
    await page.click('#sideBrowsing');
    const message=payload=>page.evaluate(data=>{
      let reply=null;
      window.receive(data,{id:'test'},value=>reply=value);
      return reply;
    },payload);
    assert.equal(await message({type:'lb-ready'}),null);
    await page.selectOption('#browseMode','capture');
    const ready=await message({type:'lb-ready'});
    assert.ok(ready.key);
    assert.ok(await page.locator('#captureSetup').isHidden());
    await page.fill('#browseAddress','https://sample.test/article');
    const opened=context.waitForEvent('page',{timeout:4000});
    await page.click('#browseSubmit');
    const tab=await opened;
    await tab.waitForLoadState();
    const popup=await context.newPage();
    await popup.setContent(fs.readFileSync(path.join(ext,'popup.html'),'utf8').replace('<script src="popup.js"></script>',''));
    await popup.exposeFunction('transfer',message);
    await popup.exposeFunction('extract',(code,args)=>tab.evaluate('('+code+')(...'+JSON.stringify(args)+')'));
    await popup.evaluate(()=>{
      window.chrome??={};
      window.chrome.tabs={
        query:async p=>p.active?[{id:1,url:'https://sample.test/article'}]:[{id:1},{id:2}],
        sendMessage:async(id,msg)=>id===2?window.transfer(msg):null,
        update:async()=>{}
      };
      window.chrome.scripting={executeScript:async({func,args})=>{
        const result=await window.extract(func.toString(),args);
        window.result=result;
        return [{result}];
      }};
    });
    await popup.addScriptTag({path:path.join(ext,'popup.js')});
    await popup.click('#getSource',{timeout:3000});
    await popup.waitForSelector('#sourceText',{timeout:3000});
    const dom=await popup.inputValue('#sourceText');
    assert.match(dom,/JS追加本文/);
    assert.match(dom,/<script>/);
    const saving=popup.waitForEvent('download',{timeout:4000});
    await popup.click('#saveHTML');
    assert.equal(fs.readFileSync(await (await saving).path(),'utf8'),dom);
    assert.ok(await page.isHidden('#browseReader'));
    await popup.click('#closeHTML');
    assert.equal(await popup.inputValue('#sourceText'),'');
    await popup.click('#capture',{timeout:3000});
    await page.waitForSelector('#browseReader h1');
    const reader=page.locator('#browseReader');
    assert.equal(await reader.locator('p').innerText(),'JS追加本文');
    assert.equal(await reader.locator('p').evaluate(p=>getComputedStyle(p).color),'rgb(22, 44, 66)');
    assert.equal(await reader.locator('a').getAttribute('href'),'https://sample.test/next');
    assert.equal(await reader.locator('img').getAttribute('src'),'https://sample.test/logo.png');
    assert.equal(await reader.locator('input,script,[onclick]').count(),0);
    assert.doesNotMatch(await reader.locator('body').innerText(),/private-/);
    // Exercise MutationObserver, relay and both ends with two separate tab documents.
    await page.exposeFunction('relayToSource',msg=>tab.evaluate(m=>window.sourceEvent(m),msg));
    await tab.exposeFunction('relayToViewer',msg=>page.evaluate(m=>window.viewerEvent(m),msg));
    await tab.evaluate(()=>{
      window.chrome??={};
      window.chrome.runtime={id:'test',onConnect:{addListener(fn){window.connectWorker=fn;}},
        connect({name}){
          window.connectWorker({name,sender:{url:location.href,id:'test',frameId:0,tab:{id:1}},
            onMessage:{addListener(fn){window.workerInput=fn;}},
            postMessage:m=>window.sourceAck(m),onDisconnect:{addListener(){}},disconnect(){window.stopSource();}});
          return {postMessage:m=>window.workerInput(m),onMessage:{addListener(fn){window.sourceAck=fn;}},
            onDisconnect:{addListener(fn){window.stopSource=fn;}},disconnect(){}};
        }};
      window.chrome.tabs={update:async(id,opts)=>{if(opts.active)window.focused=id;},connect(id,{name}){
        window.sourceEvent=m=>m==='stop'?window.disconnectRelay():window.inputRelay(m);
        return {postMessage:m=>window.relayToViewer({name,m}),disconnect(){},
          onMessage:{addListener(fn){window.inputRelay=fn;}},onDisconnect:{addListener(fn){window.disconnectRelay=fn;}}};
      }};
    });
    await page.evaluate(()=>{
      window.updates=0;
      window.viewerEvent=({name,m})=>{
        window.updates++;
        if(!window.incoming){
          window.connectView({name,sender:{id:'test'},onDisconnect:{addListener(){}},
            onMessage:{addListener(fn){window.incoming=fn;}},postMessage:msg=>window.relayToSource(msg),
            disconnect:()=>window.relayToSource('stop')});
        }
        window.incoming(m);
      };
    });
    await tab.addScriptTag({path:path.join(ext,'relay.js')});
    const livePopup=await context.newPage();
    await livePopup.setContent(fs.readFileSync(path.join(ext,'popup.html'),'utf8').replace('<script src="popup.js"></script>',''));
    await livePopup.exposeFunction('transfer',message);
    await livePopup.exposeFunction('extract',(code,args)=>tab.evaluate('('+code+')(...'+JSON.stringify(args)+')'));
    await livePopup.evaluate(()=>{
      window.chrome??={};
      window.chrome.tabs={
        query:async p=>p.active?[{id:1,url:'https://sample.test/article'}]:[{id:1},{id:2}],
        sendMessage:async(id,msg)=>id===2?window.transfer(msg):null
      };
      window.chrome.scripting={executeScript:async({func,args})=>[{result:await window.extract(func.toString(),args)}]};
    });
    await livePopup.addScriptTag({path:path.join(ext,'popup.js')});
    await livePopup.click('#live',{timeout:3000});
    await page.waitForSelector('#stopCapture');
    await tab.getByRole('button',{name:'更新'}).click();
    await reader.getByText('ライブ変更',{exact:true}).waitFor();
    assert.match(await page.textContent('#capturedStructure pre'),/ライブ変更/);
    await page.click('#focusOrigin');
    await tab.waitForFunction(()=>window.focused===1,null,{timeout:3000});
    await page.click('#browseRefresh');
    await page.waitForFunction(()=>window.updates>=3,null,{timeout:3500});
    await page.click('#stopCapture');
    await tab.getByText('LINK BASE 同期を停止',{exact:true}).waitFor({state:'detached',timeout:3000});
    await page.click('#clearCapture');
    await page.click('#manualCapture summary');
    await page.fill('#captureHTML','<link rel="stylesheet" href="/track.css"><script>window.bad=true</script><main><h2>貼り付け</h2><img src="/track.png" onload="alert(1)"><a href="./next">次</a><input value="secret"></main>');
    await page.click('#importHTML');
    await page.waitForSelector('#browseReader h2');
    assert.equal(await reader.locator('a').getAttribute('href'),'https://sample.test/next');
    assert.equal(await reader.locator('script,img,input').count(),0);
    assert.equal(await page.inputValue('#captureHTML'),'');
    assert.ok(!requests.some(item=>item.startsWith('/track')));
    await page.click('#clearCapture');
    await page.click('#manualCapture summary');
    await page.setInputFiles('#captureFile',{name:'sample.html',mimeType:'text/html',buffer:Buffer.from('<p>保存データ</p>')});
    await page.click('#importHTML');
    await page.getByText('保存データ',{exact:true}).waitFor();
    await page.selectOption('#browseMode','same');
    assert.equal(await reader.locator('p').count(),0);
    assert.equal(await message({type:'lb-ready'}),null);
    assert.deepEqual(errors,[]);
    console.log('PASS: live DOM, popup, receiver with simulated Chrome APIs, manual import, privacy and cleanup');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

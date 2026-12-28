const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '../..');

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXECUTABLE || undefined,
    args: ['--no-sandbox']
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    const source='<!DOCTYPE html><html><head><title>例</title><style>h1{color:rgb(12,34,56)}#browseSubmit{display:none}</style></head><body><script>window.bad=1</script><h1>本文</h1><form><input type=password><a href="next">次へ</a></form><img src="logo.svg" onload="window.bad=1"><iframe src="https://sample.test/never"></iframe></body></html>';
    const styled='<html class="site"><head><link rel="stylesheet" href="style/main.css"><style>h1{color:#123456}</style><link rel="stylesheet" media="print" href="style/main.css"></head><body class="article"><h1>Styles</h1><iframe src="https://sample.test/never"></iframe></body></html>';
    const startup={
      storage:`<h1>元の本文</h1><script>
        document.body.replaceChildren();
        const previous=localStorage.getItem('theme');
        localStorage.setItem('theme','dark');
        sessionStorage.setItem('tab','one');
        document.body.innerHTML='<h1>起動完了</h1>';
        window.result=[previous,localStorage.getItem('theme'),sessionStorage.getItem('tab'),
          sessionStorage.getItem('linkCoreAdminToken'),document.cookie];
      </script>`,
      waiting:'<h1>読み込み前</h1><script>document.body.replaceChildren();window.draw=()=>document.body.innerHTML="<p>描画完了</p>"</script>',
      failed:'<h1>表示を維持</h1><script>document.body.replaceChildren();throw Error("startup failed")</script>'
    };
    const googleHome='<form action="/search"><textarea name="q"></textarea><input name="hidden" value="skip"><button type="submit" name="btnK">Google 検索</button></form>';
    const requests=[];
    await page.addInitScript(()=>{if(location.hostname==='admin-scroll.test')sessionStorage.setItem('linkCoreAdminRoleProtocol','2');});
    await page.exposeFunction('captureRequest',args=>requests.push(args));
    const gasMock=`<script>
      const runner={
        withSuccessHandler(fn){this.done=fn;return this;},
        withFailureHandler(fn){this.fail=fn;return this;},
        async fetchPublicCss(urls,token){
          if(token!=='fixture-admin'||urls.length!==1||urls[0]!=='https://www.example.org/docs/style/main.css')return this.fail(Error('CSS request'));
          this.done([{base:'https://cdn.example.org/v1/main.css',css:'@import "common.css" screen; h1{color:red;background:url(../cover.png)} #browseSubmit{display:none}'}]);
        },
        async fetchPublicHtml(...args){
          const sample=${JSON.stringify(startup).replaceAll('<','\\u003c')}[args[0].split('/').pop()];
          if(sample)return this.done({base:args[0],html:sample,host:'example.org'});
          if(args[0].endsWith('/styled'))return this.done({base:'https://www.example.org/docs/article',html:${JSON.stringify(styled)},host:'www.example.org'});
          await captureRequest(args);
          const target=new URL(args[0]);
          if(target.hostname==='www.yahoo.co.jp'){
            return this.done({base:target.href,host:target.hostname,html:'<form><input name="p"><button type="submit">検索</button></form><h1>Yahoo! JAPAN</h1>'});
          }
          if(target.hostname==='search.yahoo.co.jp'){
            if(target.searchParams.get('p')==='failed')return this.fail(Error('HTTP 429'));
            const html='<div id="web"><h2>ウェブ</h2><ol><li><a href="https://example.org/read" ping="/track"><b>Yahoo記事</b></a><div>記事の説明</div></li><li><a href="javascript:alert(1)">不可</a></li></ol></div><a rel="next" href="/search?p=OpenAI&amp;b=11">次へ</a>';
            return this.done({base:'https://search.yahoo.co.jp/search',host:target.hostname,html});
          }
          if(target.hostname==='www.google.com'||target.hostname==='google.co.jp'){
            const q=target.searchParams.get('q');
            if(q==='blocked'||(q==='retry'&&this.retried))return this.fail(Error('HTTP 429'));
            if(q==='retry')this.retried=true;
            let html=${JSON.stringify(googleHome)};
            if(q)html+='<div id="rso"><div class="g"><a target="_blank" href="/url?q=https%3A%2F%2Fexample.org%2Fitem&amp;sa=test"><h3>記事</h3></a><div class="VwiC3b">検索の説明</div></div><a href="javascript:alert(1)"><h3>不正</h3></a><a href="https://example.org/item"><h3>重複</h3></a></div>';
            if(q==='bootstrap'||q==='realResults'){
              html='<noscript><style>div{display:none}</style><meta content="0;url=/httpservice/retry/enablejs" http-equiv="refresh"></noscript>';
              if(q==='realResults')html+='<a href="https://example.org/article"><h3>本文リンク</h3></a>';
            }
            if(q==='challenge')html='<form id="captcha-form">確認</form>';
            return this.done({base:'https://www.google.com'+target.pathname,host:'www.google.com',html});
          }
          if(args[0].endsWith('/deny'))return this.fail(new Error('取得先が HTTP 403 を返しました。'));
          if(args[0].endsWith('/delayed')){window.resolveLater=this.done;return;}
          if(args[0].endsWith('/dynamic'))return this.done({base:'https://www.example.org/docs/article',html:'<main></main><script src="app.js"><\\/script>',host:'www.example.org'});
          if(args[0].endsWith('/empty'))return this.done({html:'<div></div>',host:'example.org'});
          this.done({base:'https://www.example.org/docs/article',html:${JSON.stringify(source).replaceAll('<','\\u003c')},host:'example.org'});
        }
      };
      window.google={script:{run:runner}};
    </script>`;
    const bridgeHTML=fs.readFileSync(path.join(root,'bridge.html'),'utf8')
      .replace('https://link-base2.onrender.com','https://admin-scroll.test').replace('<body>','<body>'+gasMock);
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if(url.hostname==='script.google.com')return route.fulfill({contentType:'text/html; charset=utf-8',body:bridgeHTML});
      if (url.hostname !== 'admin-scroll.test') return route.abort();
      const file = path.resolve(root, url.pathname.slice(1));
      if (!file.startsWith(root + path.sep)) return route.abort();
      try {
        return route.fulfill({
          body: fs.readFileSync(file),
          contentType: { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' }[path.extname(file)] || 'application/octet-stream'
        });
      } catch {
        return route.fulfill({ status: 404, body: '' });
      }
    });
    await page.goto('https://admin-scroll.test/admin.html', { waitUntil: 'domcontentloaded' });
    page.setDefaultTimeout(3000);
    await page.route('https://example.org/**',r=>r.fulfill({body:'opened'}));
    await page.fill('#authPassword','https://');
    await page.click('#authSubmit');
    assert.match(await page.innerText('#authError'),/有効なURL/);
    await page.fill('#authPassword','https://example.org/login?q=1#abc');
    await page.click('#authSubmit');
    await page.waitForURL('https://example.org/login?q=1#abc');
    await page.goto('https://admin-scroll.test/admin.html',{waitUntil:'domcontentloaded'});
    await page.evaluate(()=>{
      sessionStorage.setItem('linkCoreAdminToken','fixture-admin');
      document.getElementById('authGate').style.display='none';
      const finder=document.getElementById('finderWindow');
      finder.hidden=false;finder.classList.remove('hidden');finder.style.display='flex';
      document.getElementById('sidebarOperationsFolder').open=true;
    });
    await page.click('#sideBrowsing');
    for(const [width,height] of [[390,760],[1366,768]]){
      await page.setViewportSize({width,height});
      assert.deepEqual(await page.locator('#browsePanel').evaluate(e=>[e.clientWidth,e.clientHeight,e.scrollWidth]),[width,height,width]);
    }
    await page.click('#browseClose');
    assert.ok(await page.isHidden('#browsePanel'));
    await page.click('#sideBrowsing');
    // A new browser starts with JS enabled. Keyword navigation takes the
    // embedded search path even from the initial tab, while URLs stay URLs.
    const activeFrame=page.frameLocator('.lb-source-runner');
    const waitForPage=async()=>{
      await page.waitForSelector('.lb-source-runner:not([inert])');
      assert.equal(await activeFrame.locator('h1').evaluate(()=>window.bad),1);
      assert.ok(await page.isChecked('#runOnFetch'));
    };
    await page.fill('#browseAddress','大阪 & C++');
    assert.equal(await page.textContent('#browseSubmit'),'検索');
    await page.press('#browseAddress','Enter');
    await page.waitForSelector('.lb-web-results li');
    assert.equal(requests.at(-1)[0],'https://search.yahoo.co.jp/search?p=%E5%A4%A7%E9%98%AA+%26+C%2B%2B');
    assert.equal(await page.inputValue('#browseMode'),'source');
    assert.equal(await page.inputValue('#readerWebQuery'),'大阪 & C++');
    assert.equal(await page.locator('.lb-web-results li').count(),1);
    assert.equal(await page.innerText('.lb-web-results li p'),'記事の説明');
    assert.equal(await page.getAttribute('.lb-web-results li a','ping'),null);
    await page.fill('#readerWebQuery','OpenAI');
    await page.click('.lb-web-search button');
    await page.waitForSelector('.lb-web-results nav a');
    assert.equal(requests.at(-1)[0],'https://search.yahoo.co.jp/search?p=OpenAI');
    await page.click('.lb-web-results nav a');
    await page.waitForSelector('.lb-web-results li');
    assert.equal(requests.at(-1)[0],'https://search.yahoo.co.jp/search?p=OpenAI&b=11');
    await page.click('.lb-web-results li a');
    await waitForPage();
    await activeFrame.locator('a').click();
    await page.waitForFunction(()=>document.querySelector('#browseAddress').value==='https://www.example.org/docs/next');
    await waitForPage();
    await page.click('#browsePrev');
    await waitForPage();
    assert.equal(await page.inputValue('#browseAddress'),'https://example.org/read');
    await page.click('#browseNext');
    await waitForPage();
    await page.click('#browseRefresh');
    await waitForPage();
    await page.click('#sourceScript');
    await page.fill('#browseAddress','example.org/static');
    await page.click('#browseSubmit');
    await page.waitForSelector('#browseReader h1');
    assert.equal(await page.locator('.lb-source-runner').count(),0);
    assert.equal(await page.isChecked('#runOnFetch'),false);
    await page.click('#sourceScript');
    await waitForPage();
    await page.fill('#browseAddress','www.yahoo.co.jp');
    assert.equal(await page.textContent('#browseSubmit'),'取得して表示');
    await page.click('#browseSubmit');
    await page.waitForSelector('.lb-source-runner:not([inert])');
    await activeFrame.locator('input[name=p]').fill('日本語');
    await activeFrame.locator('input[name=p]').press('Enter');
    await page.waitForSelector('.lb-web-results li');
    assert.equal(requests.at(-1)[0],'https://search.yahoo.co.jp/search?p=%E6%97%A5%E6%9C%AC%E8%AA%9E');
    await page.fill('#browseAddress','failed');
    await page.click('#browseSubmit');
    await page.getByText(/HTTP 429/).waitFor();
    assert.equal(await page.inputValue('#readerWebQuery'),'failed');
    assert.equal(page.context().pages().length,1);
    await page.click('#browseClose');
    await page.click('#sideBrowsing');
    requests.length=0;
    // The first click shows the page. View switching must not repeat the GAS request.
    let unexpected=0;
    await page.route('https://www.example.org/docs/logo.svg',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18"/>'}));
    await page.route('https://sample.test/never',r=>{unexpected++;return r.abort();});
    await page.route('https://example.org/source',r=>{unexpected++;return r.abort();});
    await page.click('[data-start-mode=source]');
    assert.ok(await page.isChecked('#runOnFetch'));
    await page.uncheck('#runOnFetch');
    await page.fill('#browseAddress','example.org/source#private');
    await page.click('#browseSubmit');
    assert.equal(await page.textContent('#browseReader .lb-source-code'),source);
    assert.deepEqual(requests,[['https://example.org/source','fixture-admin']]);
    assert.equal(await page.innerText('#browseReader h1'),'本文');
    assert.ok(await page.isHidden('#browseReader .lb-source-code'));
    assert.equal(await page.locator('#browseReader h1').evaluate(e=>getComputedStyle(e).color),'rgb(12, 34, 56)');
    assert.equal(await page.getAttribute('#browseReader a','href'),'https://www.example.org/docs/next');
    await page.waitForFunction(()=>document.querySelector('.lb-source-page>div').shadowRoot.querySelector('img').naturalWidth===18);
    assert.equal(await page.locator('#browseReader script,#browseReader iframe,#browseReader input,#browseReader [onload]').count(),0);
    assert.ok(await page.isVisible('#browseSubmit'));
    assert.equal(await page.evaluate(()=>window.bad),undefined);
    await page.click('#toggleSource');
    assert.ok(await page.isVisible('#browseReader .lb-source-code'));
    assert.ok(await page.isHidden('#browseReader h1'));
    await page.click('#toggleSource');
    assert.ok(await page.isVisible('#browseReader h1'));
    assert.equal(requests.length,1);
    // Executed content lives in an opaque sandbox and never becomes the admin page.
    const runFrame=page.frameLocator('iframe.lb-source-runner');
    await page.click('#sourceScript');
    await runFrame.locator('h1').waitFor();
    assert.equal(await page.getAttribute('.lb-source-runner','sandbox'),'allow-scripts');
    assert.equal(await runFrame.locator('h1').evaluate(()=>window.bad),1);
    assert.equal(await page.evaluate(()=>window.bad),undefined);
    assert.equal(await page.locator('.lb-source-runner').evaluate(f=>f.contentDocument),null);
    assert.ok(await page.locator('.lb-source-runner').evaluate(f=>f.clientHeight>300));
    await page.click('#sourceScript');
    assert.equal(await page.locator('.lb-source-runner').count(),0);
    assert.ok(await page.isVisible('#browseReader h1'));
    assert.equal(requests.length,1);
    const saved=page.waitForEvent('download');
    await page.click('#saveSource');
    const file=await saved;
    assert.equal(fs.readFileSync(await file.path(),'utf8'),source);
    await page.click('#browseAdd');
    await page.locator('#browseTabs [role=tab]').first().click();
    assert.equal(await page.textContent('#browseReader .lb-source-code'),source);
    await page.click('#browseTabs .lb-tab:not(.active) button:last-child');
    assert.ok(await page.isVisible('#browseReader h1'));
    await page.click('#browseReader a');
    await page.waitForSelector('#browseReader h1');
    assert.equal(requests[1][0],'https://www.example.org/docs/next');
    assert.equal(await page.isChecked('#runOnFetch'),false);
    assert.equal(await page.locator('.lb-source-runner').count(),0);
    await page.fill('#browseAddress','example.org/empty');
    await page.click('#browseSubmit');
    await page.waitForSelector('.lb-source-code');
    assert.ok(await page.isHidden('#toggleSource'));
    assert.equal(await page.textContent('#browseReader pre'),'<div></div>');
    await page.click('#clearSource');
    assert.equal(await page.locator('#browseReader pre').count(),0);
    // One-click execution for a page that is completely blank until JS runs.
    await page.route('https://www.example.org/docs/app.js',r=>r.fulfill({
      contentType:'text/javascript',body:`
        const root=document.querySelector('main');
        root.innerHTML='<input id="term"><button type="button">更新</button><output>準備完了</output>';
        document.querySelector('button').onclick=()=>{
          document.querySelector('output').textContent=document.querySelector('input').value;
        };
      `}));
    await page.setViewportSize({width:390,height:760});
    await page.fill('#browseAddress','example.org/dynamic');
    await page.check('#runOnFetch');
    await page.click('#browseSubmit');
    await runFrame.getByText('準備完了').waitFor();
    await runFrame.locator('#term').fill('JavaScript 動作確認');
    await runFrame.getByRole('button',{name:'更新'}).click();
    assert.equal(await runFrame.locator('output').innerText(),'JavaScript 動作確認');
    assert.equal(await page.locator('iframe.lb-source-runner').evaluate(f=>f.clientWidth),390);
    await page.click('#toggleSource');
    assert.ok(await page.isVisible('.lb-source-code'));
    await page.click('#toggleSource');
    assert.equal(await runFrame.locator('output').innerText(),'JavaScript 動作確認');
    await page.click('#browseAdd');
    await page.locator('#browseTabs [role=tab]').first().click();
    await runFrame.locator('output').waitFor();
    assert.ok(await page.isChecked('#runOnFetch'));
    await page.click('#browseTabs .lb-tab:not(.active) button:last-child');
    await page.click('#clearSource');
    assert.ok(await page.isChecked('#runOnFetch'));
    await page.uncheck('#runOnFetch');
    await page.setViewportSize({width:1366,height:768});
    await page.fill('#browseAddress','example.org/dynamic');
    await page.click('#browseSubmit');
    await page.waitForSelector('.lb-source-code');
    assert.equal(await page.locator('.lb-source-runner').count(),0);
    await page.click('#sourceScript');
    await runFrame.locator('output').waitFor();
    await page.click('#clearSource');
    assert.equal(await page.locator('.lb-source-runner').count(),0);
    // The sheet denies cross-origin reads. GAS returns a redirected CSS URL.
    await page.uncheck('#runOnFetch');
    let cssRequests=0;
    await page.route('https://www.example.org/docs/style/main.css',r=>{
      cssRequests++;
      return r.fulfill({contentType:'text/css',headers:{'access-control-allow-origin':'https://other.test'},body:'h1{color:pink}'});
    });
    await page.route('https://cdn.example.org/v1/common.css',r=>r.fulfill({contentType:'text/css',
      headers:{'access-control-allow-origin':'*'},body:'@supports (display:grid){html.site body.article h1{font-size:31px}}'}));
    await page.route('https://cdn.example.org/cover.png',r=>r.abort());
    await page.fill('#browseAddress','example.org/styled');
    await page.click('#browseSubmit');
    await page.waitForSelector('#browseReader h1');
    const computed=e=>{const s=getComputedStyle(e);return [s.color,s.backgroundImage,s.fontSize];};
    const expected=['rgb(18, 52, 86)','url("https://cdn.example.org/cover.png")','31px'];
    assert.deepEqual(await page.locator('#browseReader h1').evaluate(computed),expected);
    assert.equal(await page.textContent('#browseReader pre'),styled);
    assert.match(await page.innerText('#browsePanel [role=alert]'),/CSS 2件/);
    assert.ok(await page.isVisible('#browseSubmit'));
    await page.click('#sourceScript');
    await runFrame.locator('h1').waitFor();
    assert.equal(await runFrame.locator('link[rel=stylesheet]').count(),0);
    assert.deepEqual(await runFrame.locator('h1').evaluate(computed),expected);
    assert.equal(cssRequests,1);
    await page.click('#clearSource');
    const launchSample=async name=>{
      await page.fill('#browseAddress','example.org/'+name);
      await page.check('#runOnFetch');
      await page.click('#browseSubmit');
      await page.waitForSelector('iframe.lb-source-runner',{state:'attached'});
    };
    await page.evaluate(()=>localStorage.setItem('theme','admin'));
    for(let i=0;i<2;i++){
      await launchSample('storage');
      await runFrame.getByText('起動完了').waitFor();
      await page.waitForSelector('.lb-source-runner:not([inert])');
      assert.deepEqual(await runFrame.locator('body').evaluate(()=>window.result),[null,'dark','one',null,'']);
      assert.equal(await page.evaluate(()=>localStorage.getItem('theme')),'admin');
      await page.click('#clearSource');
    }
    await launchSample('waiting');
    await runFrame.locator('body').evaluate(()=>{if(!window.draw)throw Error('missing setup');});
    assert.ok(await page.isVisible('#browseReader h1'));
    assert.equal(await page.locator('.lb-source-runner').evaluate(f=>f.inert),true);
    await page.evaluate(()=>window.postMessage('lb-source-visible','*'));
    assert.ok(await page.isVisible('#browseReader h1'));
    await runFrame.locator('body').evaluate(()=>window.draw());
    await page.waitForSelector('.lb-source-runner:not([inert])');
    assert.ok(await page.isHidden('#browseReader h1'));
    assert.equal(await runFrame.locator('p').innerText(),'描画完了');
    await runFrame.locator('body').evaluate(body=>body.replaceChildren());
    await page.waitForSelector('#browseReader h1');
    await runFrame.locator('body').evaluate(()=>window.draw());
    await page.waitForSelector('.lb-source-runner:not([inert])');
    await page.click('#clearSource');
    await launchSample('failed');
    await page.getByText('表示を維持',{exact:true}).waitFor();
    await page.waitForSelector('.lb-source-runner',{state:'detached',timeout:16000});
    assert.ok(await page.isVisible('#browseReader h1'));
    assert.match(await page.innerText('#browsePanel [role=alert]'),/元の表示/);
    await page.click('#clearSource');
    // Only the query is forwarded. Google works in both previews with no
    // permission to submit general forms or access the parent document.
    await page.setViewportSize({width:390,height:760});
    assert.ok(await page.isChecked('#runOnFetch'));
    await page.uncheck('#runOnFetch');
    await page.fill('#browseAddress','google.co.jp/?hl=ja');
    await page.click('#browseSubmit');
    await page.waitForSelector('#readerWebQuery');
    assert.ok(await page.locator('#readerWebQuery').evaluate(el=>el.clientWidth>100));
    assert.equal(await page.textContent('#browseReader pre'),googleHome);
    const popupUrls=[];
    const recordPopup=p=>popupUrls.push(p.url());
    page.on('popup',recordPopup);
    await page.fill('#readerWebQuery','大阪 & C++');
    await page.click('.lb-web-search button.primary');
    await page.waitForSelector('.lb-web-results h3');
    assert.equal(requests.at(-1)[0],'https://www.google.com/search?q=%E5%A4%A7%E9%98%AA+%26+C%2B%2B');
    assert.equal(await page.inputValue('#readerWebQuery'),'大阪 & C++');
    assert.equal(await page.locator('.lb-web-results li').count(),1);
    assert.equal(await page.innerText('.lb-web-results li p'),'検索の説明');
    assert.equal(await page.getAttribute('.lb-web-results a','href'),'https://example.org/item');
    assert.ok(await page.isHidden('#browseOriginal'));
    await page.click('#toggleSource');
    assert.ok(await page.isVisible('.lb-source-code'));
    await page.click('#toggleSource');
    await page.click('.lb-web-results a');
    await page.waitForSelector('#browseReader h1');
    assert.equal(requests.at(-1)[0],'https://example.org/item');
    const afterClick=requests.length;
    await page.click('#browsePrev');
    await page.waitForSelector('.lb-web-results h3');
    assert.equal(requests.length,afterClick);
    await page.fill('#readerWebQuery','query2');
    await page.press('#readerWebQuery','Enter');
    await page.waitForSelector('.lb-web-results h3');
    assert.equal(await page.inputValue('#browseAddress'),'https://www.google.com/search?q=query2');
    const launchGoogle=async()=>{
      await page.fill('#browseAddress','google.co.jp/');
      await page.click('#browseSubmit');
      if(!await page.isChecked('#runOnFetch'))await page.click('#sourceScript');
      await page.waitForSelector('.lb-source-runner:not([inert])');
    };
    await launchGoogle();
    const query=runFrame.locator('textarea[name=q]');
    await query.fill('日本語');
    await query.press('Enter');
    await page.waitForSelector('.lb-web-results h3');
    assert.equal(await page.inputValue('#readerWebQuery'),'日本語');
    assert.equal(await page.locator('.lb-source-runner').count(),0);
    await launchGoogle();
    await query.fill('blocked');
    await runFrame.locator('button').click();
    await page.getByText(/HTTP 429/).waitFor();
    assert.equal(await page.inputValue('#readerWebQuery'),'blocked');
    assert.ok(await page.isHidden('#sourceActions'));
    assert.ok(await page.isHidden('#browseOriginal'));
    await page.fill('#readerWebQuery','retry');
    await page.click('.lb-web-search button.primary');
    await page.waitForSelector('.lb-web-results h3');
    await page.click('#browseRefresh');
    await page.getByText(/前回取得した結果/).waitFor();
    assert.ok(await page.isVisible('.lb-web-results h3'));
    await page.fill('#browseAddress','www.google.com/search?q=challenge');
    await page.click('#browseSubmit');
    await page.getByText(/Google側で確認/).waitFor();
    assert.equal(await page.inputValue('#readerWebQuery'),'challenge');
    await page.fill('#browseAddress','www.google.com/search?q=bootstrap');
    await page.click('#browseSubmit');
    await page.getByText(/Googleから検索結果を取得できませんでした/).waitFor();
    assert.equal(await page.inputValue('#readerWebQuery'),'bootstrap');
    assert.ok(await page.isHidden('#sourceActions'));
    await page.fill('#browseAddress','www.google.com/search?q=realResults');
    await page.click('#browseSubmit');
    await page.getByText('本文リンク',{exact:true}).waitFor();
    assert.equal(await page.getAttribute('#browseReader a','href'),'https://example.org/article');
    assert.deepEqual(popupUrls,[]);
    assert.equal(page.url(),'https://admin-scroll.test/admin.html');
    await page.setViewportSize({width:1366,height:768});
    await page.fill('#browseAddress','example.org/delayed');
    await page.click('#browseSubmit');
    const bridge=page.frames().find(f=>f.url().startsWith('https://script.google.com/'));
    await bridge.waitForFunction(()=>window.resolveLater!==undefined);
    await page.fill('#browseAddress','example.org/deny');
    await page.click('#browseSubmit');
    await page.getByText(/HTTP 403/).waitFor();
    await bridge.evaluate(()=>window.resolveLater({html:'late',host:'example.org'}));
    assert.ok(await page.isHidden('#browseReader'));
    assert.ok(await page.isVisible('#sourceChoose'));
    assert.equal(await page.getAttribute('#browseOriginal','target'),'_blank');
    const choose=(name,buffer)=>page.setInputFiles('#sourceFile',{name,mimeType:'application/octet-stream',buffer});
    await choose('test.html',Buffer.from(source));
    assert.equal(await page.textContent('#browseReader pre'),source);
    assert.ok(await page.isHidden('#sourceScript'));
    await page.click('#clearSource');
    // Binary plist with a separate subresource that must not appear.
    const archive=Buffer.from('YnBsaXN0MDDSAQIDCl8QD1dlYk1haW5SZXNvdXJjZV8QD1dlYlN1YnJlc291cmNlc9MEBQYHCAlfEA9XZWJSZXNvdXJjZURhdGFfEBNXZWJSZXNvdXJjZU1JTUVUeXBlXxAbV2ViUmVzb3VyY2VUZXh0RW5jb2RpbmdOYW1lTxAgPGh0bWw+PGJvZHk+g2WDWINnPC9ib2R5PjwvaHRtbD5ZdGV4dC9odG1sWVNoaWZ0X0pJU6EL0QQMSG5vbi1wYWdlCA0fMThKYH6hq7W3ugAAAAAAAAEBAAAAAAAAAA0AAAAAAAAAAAAAAAAAAADD','base64');
    await choose('test.webarchive',archive);
    assert.equal(await page.textContent('#browseReader pre'),'<html><body>テスト</body></html>');
    await page.click('#clearSource');
    await choose('broken.webarchive',archive.subarray(0,50));
    await page.getByText(/Webアーカイブを読み取れません/).waitFor();
    assert.equal(unexpected,0);
    await page.selectOption('#browseMode','same');
    await page.fill('#browseAddress','javascript:alert(1)');
    await page.click('#browseSubmit');
    assert.match(await page.innerText('#browsePanel [role=alert]'),/有効なURL/);
    await page.route('https://reader.test/**',r=>r.fulfill({contentType:'text/html',headers:{'access-control-allow-origin':'*'},body:'<link rel="stylesheet" href="/css/main.css"><style>h1{color:rgb(12,34,56)}#browseAddress{display:none}</style><main><h1>確認</h1><p class="article" style="font-weight:700">本文</p><script>window.bad=true</script><a href="/abc">次</a><a href="javascript:alert(1)">危険</a><img src="/x" onload="window.bad=true"></main>'}));
    await page.route('https://reader.test/css/main.css',r=>r.fulfill({contentType:'text/css',headers:{'access-control-allow-origin':'*'},body:'.article{font-size:23px;background-image:url(../x)}'}));
    await page.route('https://reader.test/x',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"/>'}));
    await page.selectOption('#browseMode','reader');
    await page.fill('#browseAddress','reader.test/article');
    await page.click('#browseSubmit');
    await page.waitForSelector('#browseReader h1');
    assert.equal(await page.innerText('#browseReader p'),'本文');
    await page.waitForFunction(()=>document.querySelector('#browseReader>div').shadowRoot.querySelector('img').naturalWidth===20);
    assert.equal(await page.locator('#browseReader script,#browseReader [onload]').count(),0);
    assert.equal(await page.locator('#browseReader h1').evaluate(e=>getComputedStyle(e).color),'rgb(12, 34, 56)');
    assert.ok(await page.isVisible('#browseAddress'));
    assert.deepEqual(await page.locator('#browseReader p').evaluate(e=>{const s=getComputedStyle(e);return [s.fontWeight,s.fontSize,s.backgroundImage]}),['700','23px','url("https://reader.test/x")']);
    assert.equal(await page.locator('#browseReader a').count(),1);
    assert.equal(await page.getAttribute('#browseReader a','href'),'https://reader.test/abc');
    await page.click('#browseReader a');
    await page.waitForSelector('#browseReader h1');
    assert.equal(await page.inputValue('#browseAddress'),'https://reader.test/abc');
    await page.click('#browsePrev');
    assert.equal(await page.inputValue('#browseAddress'),'https://reader.test/article');
    await page.click('#browseNext');
    await page.waitForSelector('#browseReader h1');
    assert.equal(await page.inputValue('#browseAddress'),'https://reader.test/abc');
    await page.click('#browseRefresh');
    await page.waitForSelector('#browseReader h1');
    await page.click('#browseAdd');
    assert.equal(await page.locator('#browseTabs [role=tab]').count(),2);
    assert.equal(await page.inputValue('#browseAddress'),'');
    await page.locator('#browseTabs [role=tab]').first().click();
    assert.equal(await page.innerText('#browseReader p'),'本文');
    await page.click('#browseTabs .lb-tab:not(.active) button:last-child');
    assert.equal(await page.locator('#browseTabs [role=tab]').count(),1);
    await page.fill('#browseAddress','google.com');
    await page.click('#browseSubmit');
    await page.waitForSelector('#readerWebQuery');
    assert.equal(await page.getAttribute('#browseReader form','target'),null);
    assert.ok(await page.isHidden('#browseOriginal'));
    await page.fill('#readerWebQuery','test query');
    await page.click('#browseReader button');
    await page.waitForSelector('.lb-web-results h3');
    assert.equal(requests.at(-1)[0],'https://www.google.com/search?q=test+query');
    await page.click('.lb-web-results a');
    await page.waitForSelector('#browseReader h1');
    await page.click('#browsePrev');
    await page.waitForSelector('.lb-web-results h3');
    assert.deepEqual(popupUrls,[]);
    await page.click('#browseNext');
    await page.waitForSelector('#browseReader h1');
    assert.equal(requests.at(-1)[0],'https://example.org/item');
    page.off('popup',recordPopup);
    await page.route('https://reader.test/xml',r=>r.fulfill({contentType:'application/xhtml+xml',headers:{'access-control-allow-origin':'*'},body:'<p>XML本文</p>'}));
    await page.fill('#browseAddress','reader.test/xml');
    await page.click('#browseSubmit');
    await page.getByText('XML本文').waitFor();
    await page.route('https://example.org/blocked',r=>r.abort());
    await page.fill('#browseAddress','example.org/blocked');
    await page.click('#browseSubmit');
    await page.getByText(/CORS/).waitFor();
    assert.equal(await page.getAttribute('#browseOriginal','href'),'https://example.org/blocked');
    await page.unroute('https://example.org/blocked');
    await page.selectOption('#browseMode','new');
    const popup=page.waitForEvent('popup');
    await page.click('#browseSubmit');
    await (await popup).close();
    await page.selectOption('#browseMode','same');
    await page.fill('#browseAddress','example.org/main');
    await page.click('#browseSubmit');
    await page.waitForURL('https://example.org/main');
    console.log('PASS admin URL navigation');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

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
    const source='<!DOCTYPE html><html><head><title>例</title><link rel="shortcut icon" href="icons/logo.png"><style>h1{color:rgb(12,34,56)}#browseSubmit{display:none}</style></head><body><script>window.bad=1</script><h1>本文</h1><form><input type=password><a href="next">次へ</a></form><img src="logo.svg" onload="window.bad=1"><iframe src="https://sample.test/never"></iframe></body></html>';
    const styled='<html class="site"><head><link rel="stylesheet" href="style/main.css"><style>h1{color:#123456}</style><link rel="stylesheet" media="print" href="style/main.css"></head><body class="article"><h1>Styles</h1><iframe src="https://sample.test/never"></iframe></body></html>';
    const intro='<nav>Menu</nav><main><div aria-hidden="true" style="opacity:0"><h1>Menu item</h1></div><div class="intro" style="opacity:0"><h1>Welcome</h1><p>First paragraph</p></div>'+
      '<aside style="opacity:0">Help</aside></main>';
    const articleBody='<main><h1>ニュース</h1><p>記事の本文</p></main>';
    const startup={
      coverBlack:articleBody+`<script>
        const veil=document.createElement('div');
        veil.id='veil';
        veil.style.cssText='position:fixed;inset:0;background:black;z-index:9999';
        document.body.append(veil);
      </script>`,
      blackInk:articleBody+'<script>document.body.style.cssText="background:#000;color:#000"</script>',
      blackOffset:articleBody+'<script>document.body.style.background="#000";document.querySelector("main").style.transform="translateX(-120vw)"</script>',
      nightOK:articleBody+'<script>document.body.style.cssText="background:black;color:white";document.querySelector("h1").textContent="夜間表示"</script>',
      adverts:'<main><div class="ad-slot">Static Ad</div><h1>Advertising news</h1><div id="address">Address</div><script src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"></script><script>setTimeout(()=>{const box=document.createElement("div");box.textContent="Dynamic Ad";document.body.append(box);box.setAttribute("data-ad-slot","123");document.body.dataset.inserted="yes"},80)</script></main>',
      area:'<form role="search" action="/results"><textarea name="query" rows="1"></textarea><input type="hidden" name="sid" value="omit"></form>',
      lookup:'<header>Portal</header><form role="search" action="/lookup"><input name="keyword" hidden></form><script>if(!window.indexedDB)setTimeout(()=>document.querySelector("input").hidden=false,900)</script>',
      offscreen:'<form action="/find"><input type="search" name="s" style="position:absolute;top:3000px"><input type="hidden" name="token" value="skip"></form>',
      secondary:'<header><form action="/find"><input type="search" name="s" hidden></form></header><main><p>Article body</p></main>',
      restricted:'<main>Account</main><form role="search" method="post"><input name="q"></form><form action="https://other.example.org/search"><input type="search" name="s"></form><form action="/search"><input name="q"><input type="password"></form>',
      reveal:'<style>main:not([data-ready]){display:none}</style><main><h1>表示完了</h1></main><script>setTimeout(()=>document.querySelector("main").setAttribute("data-ready","yes"),350)</script>',
      compact:'<main><p>'+('長い記事'.repeat(450))+'</p></main><script>document.querySelector("main").innerHTML="<h1>完了</h1><button>Start</button>"</script>',
      late:'<main>取得済みの本文</main><script>document.querySelector("main").replaceChildren();setTimeout(()=>document.querySelector("main").innerHTML="<h1>遅延表示</h1>",13000)</script>',

      frozen:intro,
      hydrated:intro+'<script>setTimeout(()=>document.querySelector(".intro").style.opacity="0.8",80)</script>',
      header:'<header>Menu</header><main><h1>Server text</h1></main><script>document.querySelector("main").replaceChildren()</script>',
      layers:Array.from({length:14},(_,i)=>'<link rel="stylesheet" href="/styles/'+i+'.css">').join('')+
        Array.from({length:90},(_,i)=>'<link rel="stylesheet" href="/bundle/'+i+'.css">').join('')+
        '<main><section class="fade"><h1>Many styles</h1></section></main>',
      themeStart:`<h1>Choose theme</h1><script>
        document.cookie='theme=dark; Path=/';
        document.cookie='unrelated=discard; Path=/';
      </script><a href="/themeRead">Continue</a>`,
      themeRead:`<h1 id="state">Loading</h1><script>
        document.querySelector('h1').textContent=document.cookie||'No preference';
      </script>`,
      apiRoot:`<h1>Data lookup</h1><script>
        fetch(location.origin+'/api/public?view=top').then(r=>r.json())
          .then(r=>document.querySelector('h1').textContent=r.title)
          .catch(()=>document.querySelector('h1').textContent='Data unavailable');
      </script>`,
      dbpreview:`<h1>Database needed</h1><script>
        if(window.indexedDB){
          const open=indexedDB.open('reader-fixture',1);
          open.onupgradeneeded=()=>{
            const store=open.result.createObjectStore('articles',{keyPath:'id'});
            store.createIndex('language','lang');
            store.add({id:1,lang:'ja',title:'記事'});
          };
          open.onsuccess=()=>{
            const db=open.result,tx=db.transaction('articles','readwrite'),store=tx.objectStore('articles');
            const read=store.index('language').get('ja');
            read.onsuccess=()=>{
              window.previous=read.result.title;
              store.put({...read.result,title:'Changed'});
            };
            tx.oncomplete=()=>{
              const again=db.transaction('articles').objectStore('articles').get(1);
              again.onsuccess=()=>{
                document.querySelector('h1').textContent=window.previous+' / '+again.result.title;
                db.close();
              };
            };
          };
        }
      </script>`,
      compatibility:`<h1>Local preferences</h1><script>
        window.before=document.cookie;
        document.cookie='color=light; Path=/';
        document.cookie='color=dark; Path=/';
        document.cookie='bad=domain; Domain=admin-scroll.test';
        document.cookie='bad=path; Path=/hidden';
        document.cookie='old=value; Max-Age=0';
        document.cookie='gone=yes';
        document.cookie='gone=; Expires=Thu, 01 Jan 1970 00:00:00 GMT';
        const src=URL.createObjectURL(new Blob(['onmessage=e=>postMessage(e.data*2)'],{type:'text/javascript'}));
        const task=new Worker(src);
        task.onmessage=event=>{window.calculated=event.data;task.terminate();URL.revokeObjectURL(src)};
        task.postMessage(21);
        fetch('https://example.org/public.json').then(r=>r.json()).then(data=>window.publicValue=data.value);
      </script>`,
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
    const embedded=payload=>'<script type="application/json" data-target="react-app.embeddedData">'+JSON.stringify({payload})+'</script>';
    const repoPath={repo:{ownerLogin:'sample',name:'demo'},refInfo:{name:'main'},path:'/'};
    const docs={
      '/sample/demo':{mime:'text/html',html:embedded({codeViewLayoutRoute:repoPath,codeViewRepoRoute:{
        tree:{items:[{name:'a b.py',path:'a b.py',contentType:'file'}]},
        overview:{overviewFiles:[{preferredFileType:'readme',richText:'<h2>Overview</h2><img onerror="alert(1)"><a href="javascript:x()">bad</a>'}]}
      }})},
      '/sample/demo/blob/main/a%20b.py':{mime:'text/html',html:embedded({codeViewLayoutRoute:{...repoPath,path:'a b.py'},
        'codeViewBlobLayoutRoute.StyledBlob':{rawLines:['def greet():','    print("hello")']}})},
      '/story':{mime:'text/html',html:'<main>Loading</main><script type="application/ld+json">'+JSON.stringify({
          headline:'多言語',articleBody:'こんにちは World 안녕하세요 مرحبا สวัสดี नमस्ते'})+'</script>'},
      '/next':{mime:'text/html',html:'<div id="app"></div><script id="__NEXT_DATA__" type="application/json">'+JSON.stringify({
        props:{pageProps:{title:'記事',contentHtml:'<p>本文です</p><a href="/next2">次</a>'}}})+'</script>'},
      '/features':{mime:'text/html',html:`<title>Docs &amp; Help</title><base href="/assets/">
        <main><h1>Guide</h1><a href="#part" id="toc">Part</a> <a href="next" id="relative">Next</a>
        <button id="route" onclick="history.pushState({n:2},'', '/topic');out.textContent='two'">Topic</button>
        <button id="back" onclick="history.back()">Back</button>
        <button id="forward" onclick="history.forward()">Forward</button>
        <output id="out">one</output><img data-src="icon.png" alt="cover">
        <script>window.initial=new URL('other',location.href).href;
          addEventListener('popstate',e=>out.textContent=e.state?.n===2?'two':'one');</script>
        <p style="height:1850px">Intro needle</p>
        <h2 id="part">Section NEEDLE</h2><a href="../features2">More</a><div style="height:1200px"></div></main>`},
      '/shell':{mime:'text/html',html:'<title>Catalog</title><nav><a href="/features">Docs</a><a href="javascript:bad()">bad</a></nav><form method="get" action="/search"><input type="search" name="q"><input type="hidden" name="secret"></form><main><div></div></main>'},
      '/photos':{mime:'text/html',html:`<base href="/album/"><h1>Gallery</h1>
        <picture><source media="(max-width: 700px)" data-srcset="phone.png 1x, retina.png 2x"><img id="size" src="wide.png"></picture>
        <picture><source srcset="missing.png"><img id="backup" src="normal.png"></picture>
        <img id="slow" src="retry.png">
        <img id="lazy" class="lazyload" data-lazy="flower.png"><style>.lazyload{opacity:0}</style>
        <img id="set" srcset="broken.png, full.png 2x">
        <img id="bad" data-src="javascript:bad()" srcset="file:///secret 1x">
        <script>setTimeout(()=>{const el=document.createElement("img");el.id="dynamic";document.body.append(el);el.dataset.src="later.png";const once=new Image();once.id="once";once.src="flaky.png";document.body.append(once)},50)</script>
        ${'<img src="wide.png" width="2" height="2">'.repeat(152)}
        <img id="last" src="last.png">`},
      '/features2':{mime:'text/html',html:'<h1>Second</h1>'},
      '/filter-search':{mime:'text/html',html:`<main><form action="/search?session=skip">
        <input type="search" name="q"><input type="hidden" name="token" value="ignore">
        <select name="sort"><option value="relevance">Best</option><option value="date">Date</option>
          <option value="date&amp;secret=true">Extra</option></select>
        <select name="order"><option value="asc">Ascending</option><option value="desc">Descending</option></select>
        <select name="type"><option value="web">Web</option><option value="news">News</option></select>
        <select name="account"><option value="private">Private</option></select>
        <button>Search articles</button>
      </form></main>`},
      '/choose-language':{mime:'text/html',html:`<main>
        <form action="/search?token=skip" method="get"><input type="search" name="q"><input type="hidden" name="token" value="skip">
        <select name="lang"><option value="en">English</option><option value="ja">日本語</option>
          <option value="fr" disabled>French</option><option value="de" hidden>German</option>
          <option value="ja&amp;token=skip">Invalid</option></select></form>
        <script>window.bad=1</script><p style="inline-size:120px">Language test</p>
        <button aria-expanded="false" aria-controls="secret">Credentials</button>
        <div id="secret" hidden><input type="password">Never show</div>
        <a href="#answer">Jump</a><button aria-expanded="false" aria-controls="explain">Explain</button>
        <div id="explain" hidden><p id="answer">Shown by link</p></div>
      </main>`},
      '/controls':{mime:'text/html',html:`<main>
        <a href="/features2" target="_blank" onclick="event.stopPropagation()"><span>Nested link</span></a>
        <button data-href="/features2">Go</button>
        <button data-url="/features2" onclick="event.preventDefault();this.textContent='Handled'">Local</button>
        <button data-url="https://elsewhere.example.net/login">External</button>
        <button aria-expanded="false" aria-controls="more">More</button>
        <section hidden id="more">Panel content</section>
        <button aria-expanded="false" aria-controls="submenu">Products</button>
        <div id="submenu" hidden><a href="/features2">Overview</a></div>
        <form action="/features2"><button>Next page</button></form>
        <form action="/features2" method="post"><button>Post data</button></form>
        <a href="/users/sign_in"><svg aria-hidden="true"></svg><span class="sr-only">Sign in</span></a>
      </main>`},
      '/navigation':{mime:'text/html',html:'<header><button aria-label="Open menu" aria-expanded="false">Menu</button>'+
        '<nav style="display:none"><a href="/features2"><span>Docs</span><span>Learn more</span></a>'+
        '<a href="javascript:bad()">Invalid</a><a href="/features2">Duplicate</a></nav></header><main>Home</main>'},
      '/find':{mime:'text/html',html:`<main>
        <form action="/search" method="get"><input type="search" name="q"><input type="hidden" name="token" value="skip">
        <select name="lang"><option value="ja">Japanese</option></select><button>Find</button></form>
        <form action="https://other.example.org/search"><input name="q" type="search"><button>Other</button></form>
        <form action="/search" method="post"><input name="q" type="search"><button>Post</button></form>
        <form action="/search"><input name="q" type="search"><input type="password"><button>Login</button></form>
        </main>`},
      '/long':{mime:'text/html',html:'<main style="height:3600px"><h1>Long</h1><section style="overflow:auto;height:220px"><div style="height:1300px">nested</div></section></main>'},
      '/test.js':{mime:'application/javascript',html:'const text = "<script>window.bad=true</script>";'},
      '/x.svg':{mime:'image/svg+xml',html:'<svg onload="alert(1)"></svg>'},
      '/x.json':{mime:'application/json',html:'{"hello":"<b>test</b>"}'},
      '/intro.md':{mime:'text/markdown',html:'# Hello Markdown\n\n[go](/x.json)\n\n<script>alert(1)</script>'}
    };
    const gasMock=`<script>
      let retried=false;
      const runner={
        withSuccessHandler(fn){return Object.assign(Object.create(this),{done:fn});},
        withFailureHandler(fn){this.fail=fn;return this;},
        async fetchPublicCss(urls,token){
          if(token==='fixture-admin'&&urls.length<=12&&urls.every(u=>u.startsWith('https://example.org/styles/'))){
            return this.done(urls.map(base=>({base,css:base.endsWith('/13.css')?'.fade{opacity:0}h1{color:#123456}':'h1{color:red}'})));
          }
          if(token!=='fixture-admin'||urls.length!==1||urls[0]!=='https://www.example.org/docs/style/main.css')return this.fail(Error('CSS request'));
          this.done([{base:'https://cdn.example.org/v1/main.css',css:'@import "common.css" screen; h1{color:red;background:url(../cover.png)} #browseSubmit{display:none}'}]);
        },
        async fetchPublicHtml(...args){
          const sample=${JSON.stringify(startup).replaceAll('<','\\u003c')}[args[0].split('/').pop()];
          if(sample)return this.done({base:args[0],html:sample,host:'example.org'});
          if(args[0].endsWith('/styled'))return this.done({base:'https://www.example.org/docs/article',html:${JSON.stringify(styled)},host:'www.example.org'});
          await captureRequest(args);
          const target=new URL(args[0]);
          if(target.hostname==='bing.com'||target.hostname==='www.bing.com'){
            const html=target.pathname==='/search'
              ?'<main><ol id="b_results"><li class="b_algo"><h2><a href="https://example.org/nasa">NASA result</a></h2><p>Details</p></li></ol></main>'
              :'<header>Bing</header><form action="/search"><input type="search" name="q" hidden></form><script>if(window.indexedDB)indexedDB.open("cache");setTimeout(()=>document.querySelector("input").hidden=false,450)</'+'script>';
            return this.done({base:'https://www.bing.com'+target.pathname,host:'www.bing.com',html});
          }
          if(target.hostname==='www.youtube.com'){
            if(target.pathname==='/shorts/'||(target.pathname==='/results'&&target.searchParams.get('search_query')==='ショート')){
              const reel=id=>({shortsLockupViewModel:{onTap:{innertubeCommand:{reelWatchEndpoint:{videoId:id}}},accessibilityText:'動画 '+id}});
              const data=target.pathname==='/shorts/'?{
                replacementEndpoint:{reelWatchEndpoint:{videoId:'abcdefghijk'}},
                overlay:{videoTitleHeaderViewModel:{videoTitle:{content:'最初の動画'}}}
              }:{contents:[reel('abcdefghijk'),{videoRenderer:{videoId:'11111111111',title:{simpleText:'Regular'}}},reel('12345678901')]};
              return this.done({base:target.href,html:'var ytInitialData = '+JSON.stringify(data)+';'});
            }
            const q=target.searchParams.get('search_query');
            const channelId='UCabcdefghijklmnopqrstuv';
            if(q==='channel-only'||target.pathname==='/channel/'+channelId+'/videos'){
              const channel=q==='channel-only';
              const contents=channel?[{channelRenderer:{channelId,title:{simpleText:'Space'}}}]:
                [{lockupViewModel:{contentId:'M7lc1UVf-VE',metadata:{lockupMetadataViewModel:{title:{content:'Launch'}}}}}];
              const metadata=channel?{}:{channelMetadataRenderer:{title:'Space',externalId:channelId}};
              return this.done({base:channel?target.href:'https://www.youtube.com/@Space/videos',host:target.hostname,html:'var ytInitialData = '+JSON.stringify({metadata,contents})+';'});
            }
            if(q==='busy')return this.fail(Error('HTML取得が集中しています。1分後に再度お試しください。'));
            if(q==='error')return this.fail(Error('取得先が HTTP 403 を返しました。'));
            if(q==='no matches')return this.done({base:target.origin+target.pathname,html:'<main></main>'});
            const contents=target.pathname==='/results'&&q!=='NASA'?[{videoRenderer:{videoId:'M7lc1UVf-VE',title:{simpleText:'Moon <em>test</em>'}}}]:[];
            return this.done({base:target.origin+target.pathname,host:target.hostname,html:'var ytInitialData = '+JSON.stringify({contents})+';'});
          }
          if(target.hostname==='www.yahoo.co.jp'){
            return this.done({base:target.href,host:target.hostname,html:'<form><input name="p"><button type="submit">検索</button></form><h1>Yahoo! JAPAN</h1>'});
          }
          const formatDoc=${JSON.stringify(docs).replaceAll('<','\\u003c')}[target.pathname];
          if(formatDoc)return this.done({base:target.href,host:target.hostname,...formatDoc});
          if(target.hostname==='search.yahoo.co.jp'){
            if(['NASA site:youtube.com/watch','error site:youtube.com/watch'].includes(target.searchParams.get('p'))){
              const html='<div id="web"><ol><li><a href="https://www.youtube.com/watch?v=M7lc1UVf-VE&amp;si=ignore">NASA - YouTube</a></li><li><a href="https://example.org/watch?v=M7lc1UVf-VE">Other</a></li></ol></div>';
              return this.done({base:target.origin+target.pathname,host:target.hostname,html});
            }
            if(target.searchParams.get('p')==='failed')return this.fail(Error('HTTP 429'));
            const html='<div id="web"><h2>ウェブ</h2><ol><li><span>スポンサー</span><a href="https://example.org/ad">Ad</a></li><li><a href="https://example.org/read" ping="/track"><b>Yahoo記事</b></a><div>記事の説明</div></li><li><a href="javascript:alert(1)">不可</a></li></ol></div><a rel="next" href="/search?p=OpenAI&amp;b=11">次へ</a>';
            return this.done({base:'https://search.yahoo.co.jp/search',host:target.hostname,html});
          }
          if(target.hostname==='www.google.com'||target.hostname==='google.co.jp'){
            const q=target.searchParams.get('q');
            if(q==='blocked'||(q==='retry'&&retried))return this.fail(Error('HTTP 429'));
            if(q==='retry')retried=true;
            let html=${JSON.stringify(googleHome)};
            if(q)html+='<div id="rso"><div class="g"><a target="_blank" href="/url?q=https%3A%2F%2Fexample.org%2Fitem&amp;sa=test"><h3>記事</h3></a><div class="VwiC3b">検索の説明</div></div><a href="javascript:alert(1)"><h3>不正</h3></a><a href="https://example.org/item"><h3>重複</h3></a></div>';
            if(q==='bootstrap'||q==='realResults'){
              html='<noscript><style>div{display:none}</style><meta content="0;url=/httpservice/retry/enablejs" http-equiv="refresh"></noscript>';
              if(q==='realResults')html+='<a href="https://example.org/article"><h3>本文リンク</h3></a>';
            }
            if(q==='challenge')html='<form id="captcha-form">確認</form>';
            return this.done({base:'https://www.google.com'+target.pathname,host:'www.google.com',html});
          }
          if(args[0].endsWith('/photo.png'))return this.fail(Error('HTML形式またはテキスト形式のページを指定してください。'));
          if(args[0].endsWith('/cors-public'))return this.fail(Error('GASからサイトに接続できませんでした。'));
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
      // WebKit also routes local worker Blobs through this offline fixture.
      if(url.protocol==='blob:'&&url.pathname.startsWith('null/'))return route.continue();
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
    page.setDefaultTimeout(7000);
    await page.route('https://www.example.org/docs/icons/logo.png',r=>r.fulfill({contentType:'image/png',body:fs.readFileSync(path.join(root,'favicon.png'))}));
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
      document.getElementById('authGate').classList.add('is-hidden');
      document.body.classList.remove('auth-locked');
      const finder=document.getElementById('finderWindow');
      finder.hidden=false;finder.classList.remove('hidden');finder.style.display='flex';
      document.getElementById('sidebarOperationsFolder').open=true;
    });
    await page.click('#sideBrowsing');
    const action=async selector=>{
      if(await page.isVisible('#browseMore')&&await page.isHidden('#sourceActions'))await page.click('#browseMore');
      await page.click(selector);
    };
    const reopen=async (escape=false)=>{
      if(escape){
        await page.focus('#browseClose');
        await page.keyboard.press('Escape');
      }else await page.click('#browseClose');
      await page.waitForSelector('#browsePanel',{state:'hidden'});
      if(page.viewportSize().width<=760)await page.click('.mobile-menu-toggle');
      await page.click('#sideBrowsing');
      await page.waitForSelector('#browsePanel');
    };
    // The reader supports navigation and public search without a content frame.
    const staticPage=async name=>{
      await page.fill('#browseAddress','example.org/'+name);
      await page.press('#browseAddress','Enter');
    };
    await page.uncheck('#runOnFetch');
    await staticPage('controls');
    const article=page.locator('#browseReader');
    await article.locator('summary',{hasText:'More'}).click();
    await article.getByText('Panel content',{exact:true}).waitFor();
    await article.locator('summary',{hasText:'Products'}).click();
    await article.getByText('Overview',{exact:true}).click();
    await article.getByRole('heading',{name:'Second'}).waitFor();
    assert.equal(await article.locator('iframe,object,embed,script').count(),0);
    assert.equal(page.url(),'https://admin-scroll.test/admin.html');
    await staticPage('navigation');
    await article.locator('summary',{hasText:'Open menu'}).click();
    assert.equal(await article.locator('nav a[href="https://example.org/features2"]').first().isVisible(),true);
    assert.equal(await article.locator('nav a[href^="javascript:"]').count(),0);
    await staticPage('filter-search');
    await page.fill('#readerWebQuery','星');
    assert.deepEqual(await article.getByLabel('並べ替え',{exact:true}).locator('option').allTextContents(),['並べ替えを指定しない','Best','Date']);
    await article.getByLabel('並べ替え',{exact:true}).selectOption('date');
    await article.getByLabel('順序',{exact:true}).selectOption('desc');
    await article.getByLabel('種類',{exact:true}).selectOption('news');
    await page.press('#readerWebQuery','Enter');
    await article.getByText('本文',{exact:true}).waitFor();
    assert.equal(requests.at(-1)[0],'https://example.org/search?q=%E6%98%9F&sort=date&order=desc&type=news');
    await staticPage('choose-language');
    assert.equal(await article.getByText('Language test',{exact:true}).evaluate(el=>getComputedStyle(el).width),'120px');
    assert.equal(await article.getByText('Never show',{exact:true}).count(),0);
    await article.getByText('Jump',{exact:true}).click();
    await article.getByText('Shown by link',{exact:true}).waitFor();
    assert.deepEqual(await page.getByLabel('検索言語',{exact:true}).locator('option').allTextContents(),['English','日本語']);
    await page.fill('#readerWebQuery','夏 & C++');
    await page.getByLabel('検索言語',{exact:true}).selectOption('ja');
    await page.press('#readerWebQuery','Enter');
    await article.getByText('本文',{exact:true}).waitFor();
    assert.equal(requests.at(-1)[0],'https://example.org/search?q=%E5%A4%8F+%26+C%2B%2B&lang=ja');
    assert.equal(await article.locator('iframe,object,embed,script').count(),0);
    assert.equal(await page.evaluate(()=>window.bad),undefined);
    await action('#clearSource');
    await page.check('#runOnFetch');
    console.log('PASS frame-free public navigation, disclosure, search and language');
    const publicApi='https://example.org/public.json',apiHeaders=[];
    await page.route(publicApi,route=>{
      apiHeaders.push(route.request().headers());
      return route.fulfill({json:{value:'public result'},headers:{'Access-Control-Allow-Origin':'*'}});
    });
    await page.evaluate(()=>{document.cookie='adminFixture=private; Path=/';});
    const adminCookies=await page.evaluate(()=>document.cookie);
    assert.match(adminCookies,/adminFixture=private/);
    for(let attempt=0;attempt<2;attempt++){
      await staticPage('compatibility');
      const preview=page.frameLocator('.lb-source-runner');
      await preview.getByText('Local preferences').waitFor();
      await page.waitForSelector('.lb-source-runner:not([inert])');
      const body=preview.locator('body');
      await body.evaluate(async()=>{
        for(let i=0;i<80&&(!window.calculated||!window.publicValue);i++)await new Promise(resolve=>setTimeout(resolve,25));
      });
      assert.deepEqual(await body.evaluate(()=>[self.origin,window.before,document.cookie,window.calculated,window.publicValue]),
        ['null','','color=dark',42,'public result']);
      assert.equal(await page.evaluate(()=>document.cookie),adminCookies);
      assert.equal(apiHeaders.at(-1).cookie,undefined);
      await action('#clearSource');
    }
    assert.equal(apiHeaders.length,2);
    await page.evaluate(()=>{document.cookie='adminFixture=; Path=/; Max-Age=0';});
    await page.unroute(publicApi);
    const previews=page.frameLocator('.lb-source-runner');
    await staticPage('filter-search');
    await previews.locator('input[type=search]').fill('Space');
    await previews.locator('select[name=sort]').press('ArrowDown');
    await previews.locator('select[name=order]').press('ArrowDown');
    await previews.locator('select[name=order]').evaluate(el=>{el.value='asc';});
    await previews.getByText('Search articles',{exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#browseAddress').value.includes('/search?q=Space'));
    assert.equal(await page.inputValue('#browseAddress'),'https://example.org/search?q=Space&sort=date');
    await action('#clearSource');
    console.log('PASS user-selected GET filters in reader and live preview');
    await staticPage('themeStart');
    await previews.getByText('Continue',{exact:true}).click();
    await previews.getByText('theme=dark',{exact:true}).waitFor();
    await page.fill('#browseAddress','other.example.org/themeRead');
    await page.press('#browseAddress','Enter');
    await previews.getByText('No preference',{exact:true}).waitFor();
    await action('#clearSource');
    await staticPage('themeStart');
    await previews.getByText('Choose theme',{exact:true}).waitFor();
    await action('#clearSource');
    await staticPage('themeRead');
    await previews.getByText('No preference',{exact:true}).waitFor();
    await action('#clearSource');
    console.log('PASS same-tab theme, origin boundary and home reset');
    const publicData='https://example.org/api/public?view=top';
    let dataCalls=0;
    await page.route(publicData,r=>{
      dataCalls++;
      return r.fulfill({json:{title:'Public data received'},headers:{'Access-Control-Allow-Origin':'*'}});
    });
    await staticPage('apiRoot');
    await previews.locator('h1').filter({hasText:/Public data received|Data unavailable/}).waitFor();
    assert.equal(await previews.locator('h1').textContent(),'Public data received');
    assert.equal(dataCalls,1);
    await page.unroute(publicData);
    await action('#clearSource');
    console.log('PASS public API lookup from an opaque preview');

    const databaseOption=async name=>{
      await page.click('#browseTools');
      await page.locator('#browseSheet').getByRole('button',{name,exact:true}).click();
    };
    await staticPage('dbpreview');
    await previews.getByText('Database needed').waitFor();
    await page.waitForSelector('.lb-source-runner:not([inert])');
    assert.equal(await previews.locator('body').evaluate(()=>typeof indexedDB),'undefined');
    for(let pass=0;pass<2;pass++){
      await databaseOption('一時DBでJavaScriptを再実行');
      await previews.getByText('記事 / Changed').waitFor();
      assert.equal(await article.locator('.lb-source-runner').count(),1);
      assert.equal(await previews.locator('body').evaluate(()=>self.origin),'null');
      assert.equal(await page.evaluate(async()=> (await indexedDB.databases()).some(db=>db.name==='reader-fixture')),false);
      await databaseOption('一時DBをオフにして再実行');
      await previews.getByText('Database needed').waitFor();
    }
    await action('#clearSource');
    console.log('PASS isolated memory database, index, record update and restart');
    // Reset ordinary visits before the independent private-history scenario.
    await page.click('#browseTools');
    await page.locator('#browseSheet').getByRole('button',{name:'履歴と一時キャッシュを消去',exact:true}).click();
    requests.length=0;
    console.log('PASS isolated preview preferences, Blob Worker and public API');
    for(const [width,height] of [[320,640],[390,760],[700,840],[768,1024],[1366,768]]){
      await page.setViewportSize({width,height});
      // visualViewport.resize can arrive after setViewportSize resolves.
      await page.waitForFunction(h=>document.getElementById('browsePanel').clientHeight===h,height);
      const bar=await page.locator('.lb-address-row').boundingBox();
      assert.ok(width<=700?Math.abs(bar.y+bar.height-height)<2:bar.y<70);
      if(width<=700)assert.ok(bar.height<=82);
      assert.equal(await page.isVisible('#browseMore'),width<=700);
      assert.equal(await page.isVisible('#browseSubmit svg'),width<=700);
      assert.equal(await page.isVisible('#browseSubmit span'),width>700);
      assert.ok(await page.locator('.lb-browser-brand img').evaluate(e=>e.naturalWidth>0));
      assert.ok(await page.isVisible('#browseIcon svg'));
      assert.deepEqual(await page.locator('#browsePanel').evaluate(e=>[e.clientWidth,e.clientHeight,e.scrollWidth]),[width,height,width]);
    }
    await page.click('#browseClose');
    assert.ok(await page.isHidden('#browsePanel'));
    await page.click('#sideBrowsing');
    assert.equal(await page.inputValue('#browseMode'),'source');
    // Toolbar and shared tab state on a desktop and a compact screen.
    await page.setViewportSize({width:1200,height:820});
    const sheetButton=name=>page.locator('#browseSheet').getByRole('button',{name,exact:true});
    const toolsMenu=()=>page.click('#browseTools');
    await page.fill('#browseAddress','example.org/features2');
    await page.press('#browseAddress','Enter');
    await page.waitForSelector('.lb-source-runner:not([inert])');
    await toolsMenu();
    await sheetButton('☆ ブックマークに追加').click();
    await sheetButton('あとで読む').click();
    await page.locator('#browseSheet .lb-tool-name').first().click();
    assert.match(await page.innerText('.lb-reading'),/Second/);
    await sheetButton('文字を大きく').click();
    assert.equal(await page.locator('.lb-reading').evaluate(n=>getComputedStyle(n).fontSize),'20px');
    await sheetButton('横に並べる').click();
    assert.match(await page.innerText('#browseReference article'),/Second/);
    await page.getByRole('button',{name:'比較を終了'}).click();
    await page.click('#browseNew');
    assert.equal(await page.innerText('#browseTabs'),'2');
    assert.equal(await page.inputValue('#browseAddress'),'');
    await page.fill('#browseAddress','example.org/long');
    await page.press('#browseAddress','Enter');
    await page.waitForSelector('.lb-source-runner:not([inert])');
    await page.locator('.lb-other-tab').first().click();
    await page.waitForSelector('.lb-source-runner:not([inert])');
    assert.equal(await page.inputValue('#browseAddress'),'https://example.org/features2');
    await page.setViewportSize({width:375,height:740});
    await page.click('#browseTabs');
    await page.waitForSelector('.lb-tab-cards');
    assert.equal(await page.locator('.lb-tab-cards .lb-tool-row').count(),2);
    await sheetButton('＋ 履歴を残さない').click();
    await page.fill('#browseAddress','example.org/navigation');
    await page.press('#browseAddress','Enter');
    await page.waitForSelector('.lb-source-runner:not([inert])');
    await toolsMenu();
    await sheetButton('履歴').click();
    assert.doesNotMatch(await page.innerText('#browseSheet'),/example.org\/navigation/);
    await page.click('#browseDone');
    await page.click('#browseTabs');
    await page.locator('.lb-tab-cards [aria-current] .lb-tool-x').click();
    assert.equal(await page.innerText('#browseTabs'),'2');
    await page.click('#browseDone');
    await toolsMenu();
    await page.selectOption('#browseSheet select[aria-label="検索エンジン"]','Bing');
    await page.click('#browseDone');
    await page.fill('#browseAddress','NASA mission');
    await page.press('#browseAddress','Enter');
    await page.getByText('NASA result',{exact:true}).waitFor();
    assert.equal(await page.inputValue('#browseAddress'),'https://www.bing.com/search?q=NASA+mission');
    await toolsMenu();
    await page.selectOption('#browseSheet select[aria-label="検索エンジン"]','Yahoo! JAPAN');
    await sheetButton('履歴と一時キャッシュを消去').click();
    await page.setViewportSize({width:1200,height:800});
    await page.click('#browseTabClose');
    await page.waitForSelector('.lb-source-runner:not([inert])');
    await action('#clearSource');
    requests.length=0;
    await page.setViewportSize({width:1366,height:768});
    // YouTube never executes a fetched page or sends a watch URL to GAS.
    const ytRequests=[],streamCalls=[],mediaCalls=[];
    // Preparing a connection must not disclose a search term or fetch any
    // video. Hold setup across navigation, then exercise the failure fallback.
    const setupCalls=[];
    let releaseSetup;
    const holdSetup=new Promise(resolve=>{releaseSetup=resolve});
    await page.route('https://siatube.com/api/__guard/**',async route=>{
      const request=route.request();
      setupCalls.push([request.url(),request.headers().referer,request.headers().cookie]);
      await holdSetup;
      return route.fulfill({status:403,headers:{'Access-Control-Allow-Origin':'https://admin-scroll.test'},json:{}});
    });
    const streamTimes=[];
    let retryStarted,releaseCatalog,notifyStarted;
    const catalogStarted=new Promise(resolve=>{notifyStarted=resolve});
    const holdCatalog=new Promise(resolve=>{releaseCatalog=resolve});
    const mode=page.getByLabel('再生方式と画質');
    const fallback=page.getByRole('button',{name:'再生できない場合',exact:true});
    const quality=value=>page.locator('.lb-quality-options [data-quality="'+value+'"]');
    const selectQuality=async value=>{
      if(await fallback.getAttribute('aria-expanded')!=='true')await fallback.click();
      await quality(value).click();
      assert.equal(await mode.inputValue(),value);
    };
    const educationCalls=[];
    await page.route('https://siatube.com/api/stream/**',async route=>{
      const request=route.request(),id='M7lc1UVf-VE';
      if(new URL(request.url()).pathname==='/api/stream/youtubeeducation/'+id){
        educationCalls.push(request.url());
        return route.fulfill({status:404,headers:{'Access-Control-Allow-Origin':'https://admin-scroll.test'},json:{}});
      }
      streamTimes.push(Date.now());
      streamCalls.push([request.url(),request.headers().referer,request.headers().cookie]);
      const cors={'Access-Control-Allow-Origin':'https://admin-scroll.test'};
      // The service sometimes replies with a completely empty 429 after verification.
      if(!retryStarted){
        notifyStarted();
        await holdCatalog;
        retryStarted=Date.now();
        return route.fulfill({status:429,headers:{...cors,'Retry-After':'1','Access-Control-Expose-Headers':'Retry-After'},body:''});
      }
      const muxed=(url,height,props={})=>({streamUrl:url,height,mediaType:'muxed',ext:'mp4',...props});
      return route.fulfill({headers:{'Access-Control-Allow-Origin':'https://admin-scroll.test'},
        json:{id,streams:{muxed:[
          muxed('https://media.googlevideo.com/encrypted',360,{hasDrm:true}),
          muxed('https://media.googlevideo.com/index.m3u8',360),
          muxed('https://googlevideo.com.invalid/test',360),
          muxed('https://media.googlevideo.com/expired?expire=1',360),
          muxed('https://media.googlevideo.com/test',360),
          ...(streamCalls.length===3?[muxed('https://media.googlevideo.com/replacement',360)]:[]),
          ...(streamCalls.length>=6?[{height:720,mediaType:'muxed',ext:'mp4',isM3u8:true,
            streamUrl:'https://manifest.googlevideo.com/api/manifest/hls_playlist/test'}]:[])
        ],videoOnly:[
          {height:360,mediaType:'video_only',ext:'mp4',streamUrl:'https://media.googlevideo.com/split'},
          ...(streamCalls.length>=6?['hd1','hd2'].map(name=>({qualityLabel:'720p60',mediaType:'video_only',
            ext:'mp4',streamUrl:'https://media.googlevideo.com/'+name})):[])
        ],audioByLanguage:{
          ja:{streams:[{mediaType:'audio_only',ext:'m4a',streamUrl:'https://media.googlevideo.com/stale?expire=1'}]},
          en:{streams:[
            {mediaType:'audio_only',ext:'m4a',streamUrl:'https://media.googlevideo.com/audio'},
            ...(streamCalls.length===7?[{mediaType:'audio_only',ext:'m4a',streamUrl:'https://media.googlevideo.com/audio2'}]:[])
          ]}
        }}}});
    });
    await page.route('https://*.googlevideo.com/**',async route=>{
      mediaCalls.push(route.request().url());
      // Both HD variants share audio. Fail only the video first, otherwise
      // rejecting the shared audio correctly disqualifies both candidates.
      if(streamCalls.length>=6&&route.request().url().endsWith('/audio')){
        await new Promise(resolve=>setTimeout(resolve,500));
        return route.fulfill({status:404,body:''}).catch(()=>{});
      }
      return route.fulfill({status:404,body:''});
    });
    await page.route('https://www.youtube.com/embed/**',route=>{
      ytRequests.push(route.request().url());
      return route.abort();
    });
    const retry=page.getByRole('button',{name:'MP4の取得を再試行'});
    await page.click('.lb-home-links [data-site="https://www.youtube.com/"]');
    await page.waitForSelector('.lb-youtube #readerWebQuery');
    await page.click('#browseHome');
    await page.waitForSelector('#browseHomeQuery');
    assert.equal(await page.inputValue('#browseAddress'),'');
    await page.click('#browsePrev');
    await page.waitForSelector('.lb-youtube #readerWebQuery');
    await page.click('#browseNext');
    await page.fill('#browseHomeQuery','youtube.com');
    await page.press('#browseHomeQuery','Enter');
    await page.waitForSelector('.lb-youtube #readerWebQuery');
    await page.fill('#readerWebQuery','月 & NASA');
    await page.press('#readerWebQuery','Enter');
    await page.waitForSelector('.lb-yt-grid a');
    assert.equal(requests.at(-1)[0],'https://www.youtube.com/results?search_query=%E6%9C%88+%26+NASA&hl=ja&gl=JP&app=desktop');
    assert.equal(await page.locator('.lb-yt-grid strong').textContent(),'Moon <em>test</em>');
    assert.equal(await page.locator('.lb-yt-grid em,.lb-source-runner').count(),0);
    const ytCount=requests.length;
    assert.equal(streamCalls.length,0);
    assert.deepEqual(setupCalls,[['https://siatube.com/api/__guard/status',undefined,undefined]]);
    await page.click('.lb-yt-grid a');
    await fallback.waitFor();
    assert.equal(await mode.inputValue(),'360p');
    await selectQuality('720p');
    assert.equal(streamCalls.length,0,'Join the existing setup before requesting the stream');
    releaseSetup();
    await Promise.race([catalogStarted,page.waitForTimeout(3000)]);
    assert.equal(await mode.inputValue(),'720p');
    await selectQuality('360p');
    // Observe only the read time, never the session value.
    await page.evaluate(()=>{
      const read=Storage.prototype.getItem;
      window.sessionReads=[];
      window.restoreRead=()=>{Storage.prototype.getItem=read};
      Storage.prototype.getItem=function(key){
        if(key==='siatube.guard.session.v1')window.sessionReads.push(performance.now());
        return read.call(this,key);
      };
      window.beforeLimit=performance.now();
    });
    releaseCatalog();
    await retry.waitFor({timeout:16000});
    const reread=await page.evaluate(()=>{
      window.restoreRead();
      return window.sessionReads[0]-window.beforeLimit;
    });
    assert.ok(reread>=950&&reread<=streamTimes[1]-retryStarted+150,'Read the saved session after cooldown, before the catalog refresh');
    assert.ok(streamTimes[1]-retryStarted>=950,'Respect Retry-After before sending a second request');
    assert.ok(streamTimes[2]-streamTimes[1]<2000,'No additional fixed delay after Retry-After');
    assert.deepEqual(streamCalls,Array(3).fill(['https://siatube.com/api/stream/M7lc1UVf-VE',undefined,undefined]));
    assert.equal(mediaCalls[0],'https://media.googlevideo.com/test');
    assert.ok(mediaCalls.includes('https://media.googlevideo.com/split'));
    assert.equal(mediaCalls.filter(url=>url.endsWith('/test')).length,1,'Do not replay a rejected URL');
    assert.ok(mediaCalls.includes('https://media.googlevideo.com/replacement'),'Pick up the replacement without a manual retry');
    assert.ok(mediaCalls.every(url=>/^https:\/\/media\.googlevideo\.com\/(test|split|audio|replacement)$/.test(url)));
    assert.equal(await mode.inputValue(),'360p');
    assert.equal(await mode.locator('option[value=official]').count(),0);
    assert.equal(ytRequests.length,0);
    const bar=page.locator('.lb-video-controls');
    const picker=page.locator('.lb-media-source input');
    await picker.setInputFiles({name:'wrong.txt',mimeType:'text/plain',buffer:Buffer.from('test')});
    await page.getByText('MP4ファイルを選択してください。').waitFor();
    assert.equal(await page.locator('.lb-yt-player iframe').count(),0);
    // Verify local media routing without depending on H.264 in open-source Chromium.
    await picker.setInputFiles({name:'unreadable.mp4',mimeType:'video/mp4',buffer:Buffer.from('not a video')});
    await page.getByText('このMP4を再生できませんでした。').waitFor();
    await retry.waitFor({timeout:16000});
    assert.equal(requests.length,ytCount);
    await reopen();
    await page.waitForSelector('.lb-yt-player button');
    assert.ok(await bar.isHidden());
    assert.equal(await page.locator('.lb-yt-player iframe').count(),0);
    await page.click('#browsePrev');
    await page.waitForSelector('.lb-yt-grid a');
    assert.equal(requests.length,ytCount);
    await page.click('#browsePrev');
    await page.waitForSelector('.lb-youtube');
    assert.equal(await page.getAttribute('#browseAddress','aria-label'),'YouTubeで検索またはURLを入力');
    await page.fill('#browseAddress','NASA');
    await page.press('#browseAddress','Enter');
    await page.getByText('Yahoo! JAPANで見つかったYouTube動画').waitFor();
    assert.equal(await page.locator('.lb-yt-grid a').count(),1);
    assert.equal(await page.getAttribute('.lb-yt-grid a','href'),'https://www.youtube.com/watch?v=M7lc1UVf-VE');
    assert.deepEqual(requests.slice(-2).map(args=>args[0]),[
      'https://www.youtube.com/results?search_query=NASA&hl=ja&gl=JP&app=desktop',
      'https://search.yahoo.co.jp/search?p=NASA+site%3Ayoutube.com%2Fwatch'
    ]);
    const searchAgain=async query=>{
      await page.fill('#readerWebQuery',query);
      await page.press('#readerWebQuery','Enter');
    };
    await searchAgain('no matches');
    await page.getByText('動画が見つかりませんでした').waitFor();
    assert.equal(await page.getAttribute('.lb-yt-empty a','href'),'https://www.youtube.com/results?search_query=no+matches');
    await searchAgain('busy');
    await page.getByText('検索が混み合っています',{exact:true}).waitFor();
    assert.equal(requests.at(-1)[0],'https://www.youtube.com/results?search_query=busy&hl=ja&gl=JP&app=desktop');
    await searchAgain('error');
    await page.getByText('Yahoo! JAPANで見つかったYouTube動画').waitFor();
    assert.equal(await page.locator('.lb-yt-grid a').count(),1);
    await page.locator('.lb-youtube summary',{hasText:'検索元'}).click();
    await page.getByText('YouTube 検索 ・ HTTP 403').waitFor();
    for(let i=0;i<5;i++){
      await page.click('#browsePrev');
      if(i!==4)await page.locator('.lb-youtube [role="status"]').waitFor({state:'attached'});
    }
    await page.waitForSelector('#runOnFetch');
    await page.uncheck('#runOnFetch');
    await page.fill('#browseAddress','youtu.be/M7lc1UVf-VE?t=1m5s');
    await page.press('#browseAddress','Enter');
    await page.waitForSelector('.lb-yt-player button');
    assert.equal(ytRequests.length,0);
    assert.equal(streamCalls.length,3);
    assert.equal(setupCalls.length,1,'Do not repeat failed background setup on each search');
    assert.equal(educationCalls.length,0,'Manual mode does not fetch before a click');
    await page.click('.lb-yt-player button');
    await quality('360p').waitFor();
    assert.equal(educationCalls.length,1);
    assert.equal(streamCalls.length,3,'Wait for explicit MP4 selection');
    await selectQuality('360p');
    await retry.waitFor({timeout:16000});
    for(const [width,height] of [[320,640],[768,1024],[1366,768]]){
      await page.setViewportSize({width,height});
      const box=await page.locator('.lb-yt-player').boundingBox();
      assert.ok(box.width>=200&&box.height>=200&&box.x>=0&&box.x+box.width<=width);
    }
    assert.equal(streamCalls.length,5,'Stop after one refresh with no new URL');
    assert.equal(streamCalls[3][0],'https://siatube.com/api/stream/M7lc1UVf-VE');
    // Simulate native HLS support. A failed first pair must not skip the next MP4.
    await page.evaluate(()=>{
      const native=window.originalCanPlay=HTMLMediaElement.prototype.canPlayType;
      HTMLMediaElement.prototype.canPlayType=function(type){
        return type==='application/vnd.apple.mpegurl'?'maybe':native.call(this,type);
      };
    });
    await selectQuality('720p');
    await retry.waitFor({timeout:16000});
    assert.equal(streamCalls.length,6,'Refresh a 360p-only catalog once for HD');
    const first=mediaCalls.indexOf('https://media.googlevideo.com/hd1');
    const second=mediaCalls.indexOf('https://media.googlevideo.com/hd2');
    assert.ok(first>=0&&second>first);
    assert.ok(!mediaCalls.some(url=>url.includes('stale')));
    assert.ok(mediaCalls.findIndex(url=>url.includes('manifest.googlevideo.com'))>second);
    assert.equal(ytRequests.length,0);
    // Neither request completes. Download progress alone must not leave
    // playback spinning forever or require a manual retry for the next URL.
    const held=[];
    const hang=route=>{held.push(route)};
    const stuckURL=/^https:\/\/media\.googlevideo\.com\/(hd1|audio)$/;
    await page.route(stuckURL,hang);
    const nextHD=page.waitForRequest('https://media.googlevideo.com/hd2',{timeout:22000});
    const nextAudio=page.waitForRequest('https://media.googlevideo.com/audio2',{timeout:22000});
    // The retry tap normally resumes playback. Exercise the gesture fallback
    // by blocking that first play, then let the user's next tap play both tracks.
    const blockAutoPlayOnce=()=>page.evaluate(()=>{
      const proto=HTMLMediaElement.prototype,play=proto.play;
      proto.play=function(){
        if(!this.closest('.lb-yt-player'))return play.call(this);
        proto.play=play;
        throw new DOMException('Gesture required','NotAllowedError');
      };
    });
    await blockAutoPlayOnce();
    await retry.click();
    await page.getByRole('button',{name:'動画を再生',exact:true}).click();
    await page.evaluate(()=>{
      const video=document.querySelector('.lb-yt-player video');
      const audio=document.querySelector('.lb-yt-player audio');
      window.reusedTracks=new Promise(resolve=>{
        const observer=new MutationObserver(()=>{
          const next=document.querySelector('.lb-yt-player video');
          if(!next?.src.endsWith('/hd2'))return;
          observer.disconnect();
          resolve(next===video&&document.querySelector('.lb-yt-player audio')===audio);
        });
        observer.observe(video.parentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['src']});
        setTimeout(()=>{observer.disconnect();resolve(false)},16000);
      });
    });
    await page.evaluate(()=>{
      const el=document.querySelector('.lb-yt-player audio');
      const timer=setInterval(()=>el.isConnected?el.dispatchEvent(new Event('progress')):clearInterval(timer),250);
    });
    await Promise.all([nextHD,nextAudio]);
    assert.equal(await page.evaluate(()=>window.reusedTracks),true,'Retain the media elements started by the tap');
    await page.unroute(stuckURL,hang);
    await Promise.all(held.map(r=>r.abort().catch(()=>{})));
    await retry.waitFor({timeout:16000});
    assert.equal(streamCalls.length,7,'Retry must refresh failed URLs');
    // A suspended metadata request can report NETWORK_IDLE and never emit
    // another loadstart. The player must advance without a second user tap.
    const idleURL='https://media.googlevideo.com/hd1';
    await page.route(idleURL,hang);
    await page.evaluate(()=>{
      const proto=HTMLMediaElement.prototype;
      const state=window.savedNetworkState=Object.getOwnPropertyDescriptor(proto,'networkState');
      Object.defineProperty(proto,'networkState',{...state,get(){
        return /\/(hd1|audio)$/.test(this.src)?this.NETWORK_IDLE:state.get.call(this);
      }});
    });
    const idleRecovery=page.waitForRequest('https://media.googlevideo.com/hd2',{timeout:22000});
    // Keep the audio response open too, so its error cannot trigger recovery.
    await page.route('https://media.googlevideo.com/audio',hang);
    await blockAutoPlayOnce();
    await retry.click();
    await page.getByRole('button',{name:'動画を再生',exact:true}).waitFor();
    await idleRecovery;
    await page.unroute(idleURL,hang);
    await page.unroute('https://media.googlevideo.com/audio',hang);
    await page.evaluate(()=>{
      Object.defineProperty(HTMLMediaElement.prototype,'networkState',window.savedNetworkState);
      delete window.savedNetworkState;
    });
    await Promise.all(held.map(r=>r.abort().catch(()=>{})));
    await retry.waitFor({timeout:16000});
    assert.equal(streamCalls.length,8,'Stalled metadata should reuse the HD catalog');
    await page.evaluate(()=>{HTMLMediaElement.prototype.canPlayType=window.originalCanPlay;delete window.originalCanPlay});
    await page.click('#browsePrev');
    await page.check('#runOnFetch');
    const beforeMp4=requests.length;
    await page.route('https://example.org/media/test.mp4**',r=>r.fulfill({status:404,body:''}));
    await page.fill('#browseAddress','https://example.org/media/test.mp4?private=keep#t=3');
    await page.press('#browseAddress','Enter');
    await page.waitForSelector('.lb-mp4-page video');
    assert.equal(await page.getAttribute('.lb-mp4-page video','src'),'https://example.org/media/test.mp4?private=keep#t=3');
    assert.ok(await page.locator('.lb-mp4-page video').evaluate(el=>el.controls&&el.playsInline));
    assert.equal(requests.length,beforeMp4);
    await page.click('#browsePrev');
    await page.waitForSelector('#runOnFetch');
    requests.length=0;
    await page.uncheck('#runOnFetch');
    await page.fill('#browseAddress','https://www.youtube.com/results?search_query=channel-only');
    await page.press('#browseAddress','Enter');
    await page.locator('.lb-yt-grid strong',{hasText:'Space'}).click();
    await page.waitForSelector('.lb-yt-channel-name');
    assert.equal(await page.innerText('.lb-yt-channel-name'),'Space');
    const videos='https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv/videos';
    assert.equal(await page.getAttribute('.lb-yt-author','href'),videos);
    assert.equal(await page.getAttribute('.lb-yt-avatar','href'),videos);
    await page.locator('.lb-yt-grid strong',{hasText:'Launch'}).click();
    await page.locator('.lb-yt-options a',{hasText:'Space'}).click();
    await page.waitForSelector('.lb-yt-channel-name');
    assert.equal(await page.innerText('.lb-yt-grid strong'),'Launch');
    // Local additions coexist with the existing YouTube navigation.
    const tools=page.locator('.lb-youtube .ytx');
    const toolButton=name=>tools.getByRole('button',{name,exact:true});
    const beforeTools=requests.length;
    await toolButton('チャンネル登録').click();
    await tools.locator('.ytx-more summary').click();
    await toolButton('ライブラリ').click();
    await toolButton('登録チャンネル').click();
    await toolButton('Space').waitFor();
    await toolButton('動画一覧').click();
    await toolButton('＋ 保存').click();
    await tools.getByPlaceholder('新しい再生リスト名').fill('Space clips');
    await toolButton('作成して追加').click();
    await tools.getByText('Space clips',{exact:true}).waitFor();
    await toolButton('絞り込み').click();
    await tools.getByLabel('動画の種類').selectOption('short');
    assert.equal(await page.locator('.lb-yt-grid strong').isVisible(),false);
    await toolButton('解除').click();
    await page.locator('.lb-yt-grid strong').waitFor();
    await toolButton('閉じる').click();
    assert.equal(requests.length,beforeTools,'Local tools perform no search or media requests');
    const beforeShorts=requests.length,previousStreams=streamCalls.length;
    await page.locator('.lb-youtube nav a[href$="/shorts/"]').click();
    await page.waitForSelector('.lb-reel-nav');
    assert.equal(await page.innerText('.lb-reel-nav span'),'1 / 2');
    assert.deepEqual(requests.slice(beforeShorts).map(([href])=>new URL(href).origin),Array(2).fill('https://www.youtube.com'));
    await page.getByLabel('次のショート').click();
    await page.getByText('動画 12345678901',{exact:true}).waitFor();
    assert.equal(await page.innerText('.lb-reel-nav span'),'2 / 2');
    await page.getByLabel('前のショート').click();
    await page.waitForSelector('.lb-reel-nav');
    assert.equal(await page.innerText('.lb-reel-nav span'),'1 / 2');
    assert.equal(streamCalls.length,previousStreams,'JS off preserves manual playback');
    assert.equal(requests.length,beforeShorts+2,'Moving between reels uses the YouTube list');
    await page.click("#browseHome");
    await page.waitForSelector("#browseHomeQuery");
    await page.check('#runOnFetch');
    requests.length=0;
    console.log('PASS YouTube catalog, 720p MP4 pairs, retry, suspend and navigation');
    await page.setViewportSize({width:390,height:844});
    await page.fill('#browseAddress','example.org/long');
    await page.press('#browseAddress','Enter');
    await page.waitForSelector('.lb-source-runner:not([inert])');
    const longFrame=page.frameLocator('.lb-source-runner');
    const scrollInFrame=y=>longFrame.locator('body').evaluate((body,y)=>body.ownerDocument.defaultView.scrollTo(0,y),y);
    const collapsed=async small=>{
      await page.waitForFunction(s=>document.querySelector('.lb-address-row').classList.contains('is-small')===s,small);
      await page.locator('#browseCompact').waitFor({state:small?'visible':'hidden'});
      await page.locator('#browseAddress').waitFor({state:small?'hidden':'visible'});
    };
    await scrollInFrame(300);
    await collapsed(true);
    assert.equal(await page.textContent('#browseCompact'),'example.org');
    const pill=await page.locator('#browseCompact').boundingBox();
    assert.ok(pill.height<40&&Math.abs(pill.x+pill.width/2-195)<2);
    await reopen();
    await longFrame.locator('body').evaluate(async()=>{
      for(let n=0;n<60&&scrollY!==300;n++)await new Promise(r=>requestAnimationFrame(r));
    });
    assert.equal(await longFrame.locator('body').evaluate(()=>scrollY),300);
    await scrollInFrame(284);
    await collapsed(false);
    await scrollInFrame(9999);
    await collapsed(true);
    await page.click('#browseCompact');
    await collapsed(false);
    await scrollInFrame(0);
    await longFrame.locator('section').evaluate(el=>el.scrollTop=100);
    await collapsed(true);
    await longFrame.locator('section').evaluate(el=>el.scrollTop=0);
    await collapsed(false);
    await action('#sourceScript');
    const scrollReader=y=>page.locator('#browseReader').evaluate((el,y)=>el.scrollTop=y,y);
    await scrollReader(240);
    await collapsed(true);
    await scrollReader(0);
    await collapsed(false);
    await scrollReader(200);
    await collapsed(true);
    await page.setViewportSize({width:1366,height:768});
    await collapsed(false);
    await scrollReader(400);
    await reopen(true);
    assert.equal(await page.locator('#browseReader').evaluate(el=>el.scrollTop),400);
    await action('#sourceScript');
    await page.waitForSelector('.lb-source-runner:not([inert])');
    await action('#clearSource');
    requests.length=0;
    const openLive=async path=>{
      await page.fill('#browseAddress','example.org/'+path);
      await page.press('#browseAddress','Enter');
      await page.waitForSelector('.lb-source-runner:not([inert])');
    };
    const live=page.frameLocator('.lb-source-runner');
    const waitAddress=value=>page.waitForFunction(url=>document.getElementById('browseAddress').value===url,'https://example.org/'+value);
    const waitScroll=async lower=>{
      await live.locator('body').evaluate(async(el,down)=>{
        for(let i=0;i<90&&(down?scrollY<1200:scrollY>50);i++)await new Promise(r=>requestAnimationFrame(r));
        if(down?scrollY<1200:scrollY>50)throw Error('Unexpected scroll position '+scrollY);
      },lower);
    };
    // Images use the original page base, including when the site's lazy loader is missing.
    const photoRequests=new Map();
    let flaky=true;
    await page.route('https://example.org/album/**',r=>{
      const name=new URL(r.request().url()).pathname.split('/').pop();
      photoRequests.set(name,(photoRequests.get(name)||0)+1);
      if(name==='flaky.png'&&photoRequests.get(name)===1)return r.abort();
      if(name==='retry.png'&&flaky){flaky=false;return r.abort();}
      if(['missing.png','broken.png'].includes(name))return r.fulfill({status:404,body:''});
      return r.fulfill({contentType:'image/png',body:fs.readFileSync(path.join(root,'favicon.png'))});
    });
    const checkPhoto=async (scope,id,file)=>{
      const image=scope.locator('img#'+id);
      await image.scrollIntoViewIfNeeded();
      await image.evaluate(async(el,name)=>{
        for(let i=0;i<100;i++){
          if(el.naturalWidth&&el.currentSrc.endsWith('/album/'+name)&&getComputedStyle(el).opacity!=='0'){
            await el.decode();return;
          }
          await new Promise(resolve=>setTimeout(resolve,30));
        }
        throw Error(el.id+' failed: '+el.currentSrc+' '+el.naturalWidth+' '+el.className);
      },file);
    };
    await page.setViewportSize({width:390,height:760});
    await openLive('photos');
    await checkPhoto(live,'size','phone.png');
    await checkPhoto(live,'lazy','flower.png');
    await checkPhoto(live,'dynamic','later.png');
    await live.locator('#dynamic').evaluate(img=>img.dataset.src='changed.png');
    await checkPhoto(live,'dynamic','changed.png');
    await checkPhoto(live,'backup','normal.png');
    await checkPhoto(live,'set','full.png');
    await checkPhoto(live,'once','flaky.png');
    assert.equal(photoRequests.get('flaky.png'),2);
    await page.setViewportSize({width:1366,height:768});
    await action('#sourceScript');
    const preview=page.locator('#browseReader .lb-source-page');
    await checkPhoto(preview,'size','wide.png');
    await checkPhoto(preview,'backup','normal.png');
    await checkPhoto(preview,'lazy','flower.png');
    await checkPhoto(preview,'set','full.png');
    await checkPhoto(preview,'last','last.png');
    await checkPhoto(preview,'slow','retry.png');
    assert.equal(await preview.locator('img[src^="javascript:"],img[srcset*="file:"]').count(),0);
    await page.setViewportSize({width:390,height:760});
    await checkPhoto(preview,'size','phone.png');
    await action('#clearSource');
    await page.check('#runOnFetch');
    await page.setViewportSize({width:1366,height:768});
    requests.length=0;
    await openLive('features');
    assert.equal(await page.innerText('#browseTitle'),'Docs & Help');
    assert.equal(await live.locator('body').evaluate(()=>window.initial),'https://example.org/other');
    assert.equal(await live.locator('img').evaluate(el=>el.src),'https://example.org/assets/icon.png');
    assert.equal(await live.locator('#relative').evaluate(el=>el.href),'https://example.org/assets/next');
    await action('#browseFind');
    await page.fill('#browseFindText','needle');
    await page.waitForFunction(()=>document.getElementById('browseMatches').textContent==='1/2');
    await page.press('#browseFindText','Enter');
    await page.waitForFunction(()=>document.getElementById('browseMatches').textContent==='2/2');
    await waitScroll(true);
    await page.press('#browseFindText','Shift+Enter');
    await page.waitForFunction(()=>document.getElementById('browseMatches').textContent==='1/2');
    await page.press('#browseFindText','Escape');
    await live.locator('body').evaluate(()=>scrollTo(0,0));
    assert.ok(await page.isHidden('#browseFindForm'));
    await page.fill('#browseAddress','unfinished');
    assert.ok(await page.isVisible('.lb-source-runner'));
    await page.press('#browseAddress','Escape');
    await waitAddress('features');
    await live.locator('#route').click();
    await waitAddress('topic');
    await reopen();
    await waitAddress('topic');
    assert.equal(await live.locator('#out').innerText(),'two');
    assert.equal(requests.length,1);
    await live.locator('#back').click();
    await live.getByText('one',{exact:true}).waitFor();
    await live.locator('#forward').click();
    await live.getByText('two',{exact:true}).waitFor();
    await page.click('#browsePrev');
    await live.locator('#toc').click();
    await waitAddress('features#part');
    await waitScroll(true);
    await page.click('#browsePrev');
    await waitScroll(false);
    await page.click('#browseNext');
    await waitScroll(true);
    assert.equal(requests.length,1);
    await live.getByText('More',{exact:true}).click();
    await waitAddress('features2');
    await page.waitForSelector('.lb-source-runner:not([inert])');
    await page.click('#browsePrev');
    await waitAddress('features#part');
    await page.waitForSelector('.lb-source-runner:not([inert])');
    await waitScroll(true);
    assert.equal(requests.length,2); // Back restores the recent public response.
    await page.click('#browseRefresh');
    await page.waitForSelector('.lb-source-runner:not([inert])');
    assert.equal(requests.length,3);
    assert.equal(requests.at(-1)[0],'https://example.org/features');
    await openLive('find');
    await action('#browseFind');
    await page.selectOption('#browseFindMode','site');
    await page.fill('#browseFindText','query');
    await page.press('#browseFindText','Enter');
    await waitAddress('search?q=query');
    await page.waitForSelector('.lb-source-runner:not([inert])');
    await openLive('find');
    const beforeForms=requests.length;
    for(const name of ['Post','Other','Login']){
      const form=live.locator('form').filter({hasText:name});
      await form.locator('[type=search]').fill('must not send');
      await form.getByText(name).click();
    }
    await live.locator('body').evaluate(()=>document.querySelector('button').click());
    assert.equal(requests.length,beforeForms);
    await live.locator('input[type=search]').first().fill('夏 & C++');
    await live.getByText('Find',{exact:true}).click();
    await waitAddress('search?q=%E5%A4%8F+%26+C%2B%2B&lang=ja');
    await page.waitForSelector('.lb-source-runner:not([inert])');
    assert.equal(requests.at(-1)[0],'https://example.org/search?q=%E5%A4%8F+%26+C%2B%2B&lang=ja');
    await openLive('find');
    await live.locator('input[type=search]').first().fill('music');
    await live.locator('input[type=search]').first().press('Enter');
    await waitAddress('search?q=music&lang=ja');
    await page.waitForSelector('.lb-source-runner:not([inert])');
    await openLive('controls');
    const priorControls=requests.length;
    await live.getByText('Local',{exact:true}).click();
    await live.getByText('Handled',{exact:true}).waitFor();
    await live.getByText('External',{exact:true}).click();
    await live.getByText('Post data',{exact:true}).click();
    await live.getByText('More',{exact:true}).click();
    await live.getByText('Panel content').waitFor();
    await live.getByText('More',{exact:true}).click();
    await live.getByText('Panel content').waitFor({state:'hidden'});
    assert.equal(requests.length,priorControls);
    await live.getByText('Products').click();
    await live.getByRole('dialog').getByText('Overview').click();
    await waitAddress('features2');
    for(const label of ['Go','Nested link','Next page']){
      await openLive('controls');
      await live.getByText(label,{exact:true}).click();
      await waitAddress('features2');
      await live.getByRole('heading',{name:'Second'}).waitFor();
    }
    await openLive('controls');
    const auth=page.waitForRequest('https://example.org/users/sign_in');
    await page.route('https://example.org/users/sign_in',r=>r.fulfill({status:204}));
    await live.locator('a[href="/users/sign_in"]').click();
    assert.equal((await auth).headers().referer,undefined);
    assert.ok(!requests.some(([url])=>url.includes('/users/sign_in')));
    await action('#sourceScript');
    assert.equal(await page.locator('#browseReader a[href="https://example.org/users/sign_in"]').innerText(),'Sign in');
    await page.locator('#browseReader').getByText('Go',{exact:true}).click();
    await waitAddress('features2');
    await action('#clearSource');
    await page.check('#runOnFetch');
    await openLive('navigation');
    await live.getByRole('button',{name:'Open menu'}).click();
    const fallbackMenu=live.getByRole('dialog',{name:'メニュー'});
    await fallbackMenu.waitFor();
    assert.equal(await fallbackMenu.locator('a').count(),1);
    await fallbackMenu.getByText('Docs',{exact:false}).click();
    await waitAddress('features2');
    await live.getByRole('heading',{name:'Second'}).waitFor();
    await action('#clearSource');
    requests.length=0;
    let direct=0;
    await page.route('https://example.org/cors-public',r=>{
      direct++;
      assert.equal(r.request().headers()['cookie'],undefined);
      assert.equal(r.request().headers()['referer'],undefined);
      return r.fulfill({contentType:'text/html',headers:{'access-control-allow-origin':'*'},body:'<title>Direct</title><h1>Public document</h1>'});
    });
    await page.context().addCookies([{name:'example',value:'test',domain:'example.org',path:'/',sameSite:'None',secure:true}]);
    await openLive('cors-public');
    assert.equal(await live.locator('h1').innerText(),'Public document');
    assert.equal(direct,1);
    await page.route('https://example.org/photo.png',r=>r.fulfill({contentType:'image/png',body:fs.readFileSync(path.join(root,'favicon.png'))}));
    await page.fill('#browseAddress','example.org/photo.png');
    await page.press('#browseAddress','Enter');
    await page.waitForFunction(()=>document.querySelector('.lb-image-page img')?.naturalWidth>0);
    await page.click('.lb-image-page img');
    assert.ok(await page.isVisible('.lb-image-page.natural'));
    await page.fill('#browseAddress','example.org/shell');
    await page.press('#browseAddress','Enter');
    await page.waitForSelector('.lb-site-links');
    assert.equal(await page.locator('.lb-site-links nav a').count(),1);
    assert.equal(await page.getAttribute('.lb-site-links nav a','href'),'https://example.org/features');
    await page.fill('.lb-site-links input','docs');
    await page.press('.lb-site-links input','Enter');
    await waitAddress('search?q=docs');
    await page.waitForSelector('.lb-source-runner:not([inert])');
    assert.equal(requests.at(-1)[0],'https://example.org/search?q=docs');
    await action('#clearSource');
    requests.length=0;
    const openDoc=async path=>{
      await page.fill('#browseAddress',path);
      await page.press('#browseAddress','Enter');
      await page.waitForSelector('.lb-doc');
    };
    await openDoc('github.com/sample/demo');
    await page.getByText('Overview',{exact:true}).waitFor();
    assert.equal(await page.locator('.lb-doc [onerror],.lb-doc a[href^="javascript"]').count(),0);
    await page.click('.lb-file-list a');
    await page.waitForSelector('.lb-file-code .hljs-keyword');
    assert.equal(await page.locator('.lb-file-info option').count(),192);
    assert.equal(await page.inputValue('.lb-file-info select'),'python');
    await page.selectOption('.lb-file-info select','plaintext');
    assert.equal(await page.locator('.lb-file-code span').count(),0);
    assert.equal(await page.textContent('.lb-file-code code'),'def greet():\n    print("hello")');
    await action('#browseFind');
    await page.fill('#browseFindText','greet()');
    await page.waitForFunction(()=>document.getElementById('browseMatches').textContent==='1/1');
    await page.click('#browseFindClose');
    assert.equal(await page.inputValue('#browseAddress'),'https://github.com/sample/demo/blob/main/a%20b.py');
    await page.click('#browsePrev');
    await page.waitForSelector('.lb-file-list a');
    for(const path of ['/test.js','/x.svg','/x.json']){
      await openDoc('example.org'+path);
      assert.equal(await page.textContent('.lb-file-code code'),docs[path].html);
      assert.equal(await page.locator('.lb-doc script,.lb-doc svg,.lb-source-runner').count(),0);
      assert.ok(await page.isHidden('#sourceScript'));
    }
    await openDoc('example.org/intro.md');
    await page.waitForSelector('.lb-prose h1');
    assert.equal(await page.textContent('.lb-prose h1'),'Hello Markdown');
    assert.equal(await page.locator('.lb-prose script').count(),0);
    await page.click('.lb-prose a');
    await page.waitForSelector('.lb-file-code');
    assert.equal(await page.inputValue('#browseAddress'),'https://example.org/x.json');
    await openDoc('example.org/story');
    await page.locator('.lb-text').getByText(/こんにちは World 안녕하세요/).waitFor();
    await page.waitForFunction(()=>document.querySelector('.lb-source-runner')?.contentWindow!=null);
    assert.equal(await page.locator('.lb-file-info').count(),0);
    await openDoc('example.org/next');
    await page.getByText('本文です',{exact:true}).waitFor();
    assert.equal(await page.getAttribute('.lb-prose a','href'),'https://example.org/next2');
    await action('#clearSource');
    requests.length=0;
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
    assert.ok(await page.isVisible('.lb-yh-logo'));
    assert.equal(await page.locator('.lb-yh-tabs a').first().getAttribute('href'),'https://search.yahoo.co.jp/image/search?p=%E5%A4%A7%E9%98%AA+%26+C%2B%2B');
    await page.fill('#readerWebQuery','OpenAI');
    await page.click('.lb-web-search button');
    await page.waitForSelector('.lb-web-results nav a');
    assert.equal(requests.at(-1)[0],'https://search.yahoo.co.jp/search?p=OpenAI');
    await page.click('.lb-web-results nav a');
    await page.waitForSelector('.lb-web-results li');
    assert.equal(requests.at(-1)[0],'https://search.yahoo.co.jp/search?p=OpenAI&b=11');
    await page.click('.lb-web-results li a');
    await waitForPage();
    await page.waitForSelector('#browseIcon img');
    assert.equal(await page.getAttribute('#browseIcon img','src'),'https://www.example.org/docs/icons/logo.png');
    await page.waitForSelector('.lb-browser-info.visible');
    const notice=page.locator('.lb-browser-info');
    assert.match(await notice.innerText(),/JavaScript実行中/);
    assert.ok(await notice.evaluate(el=>getComputedStyle(el).position==='fixed'));
    const readerBox=await page.locator('#browseReader').boundingBox();
    await notice.waitFor({state:'hidden',timeout:4000});
    assert.deepEqual(await page.locator('#browseReader').boundingBox(),readerBox);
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
    await action('#sourceScript');
    await page.fill('#browseAddress','example.org/static');
    await page.click('#browseSubmit');
    await page.waitForSelector('#browseReader h1');
    assert.equal(await page.locator('.lb-source-runner').count(),0);
    assert.equal(await page.isChecked('#runOnFetch'),false);
    await action('#sourceScript');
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
    await reopen();
    assert.equal(await page.inputValue('#readerWebQuery'),'failed');
    await page.click('#browsePrev');
    await page.waitForSelector('.lb-web-results li');
    await action('#clearSource');
    await reopen();
    assert.equal(await page.inputValue('#browseAddress'),'');
    assert.ok(await page.isDisabled('#browsePrev'));
    requests.length=0;
    // The first click shows the page. View switching must not repeat the GAS request.
    let unexpected=0;
    await page.route('https://www.example.org/docs/logo.svg',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18"/>'}));
    await page.route('https://sample.test/never',r=>{unexpected++;return r.abort();});
    await page.route('https://example.org/source',r=>{unexpected++;return r.abort();});
    assert.deepEqual(await page.locator('#browseMode option').evaluateAll(list=>list.map(x=>x.value)),['source','same']);
    assert.equal(await page.locator('#browseCapture,#browseAdd,#captureHTML,[data-start-mode]').count(),0);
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
    await action('#toggleSource');
    assert.ok(await page.isVisible('#browseReader .lb-source-code'));
    assert.ok(await page.isHidden('#browseReader h1'));
    await action('#toggleSource');
    assert.ok(await page.isVisible('#browseReader h1'));
    assert.equal(requests.length,1);
    // Executed content lives in an opaque sandbox and never becomes the admin page.
    const runFrame=page.frameLocator('iframe.lb-source-runner');
    await action('#sourceScript');
    await runFrame.locator('h1').waitFor();
    assert.equal(await page.getAttribute('.lb-source-runner','sandbox'),'allow-scripts');
    assert.equal(await runFrame.locator('h1').evaluate(()=>window.bad),1);
    assert.equal(await page.evaluate(()=>window.bad),undefined);
    assert.equal(await page.locator('.lb-source-runner').evaluate(f=>f.contentDocument),null);
    assert.ok(await page.locator('.lb-source-runner').evaluate(f=>f.clientHeight>300));
    await action('#sourceScript');
    assert.equal(await page.locator('.lb-source-runner').count(),0);
    assert.ok(await page.isVisible('#browseReader h1'));
    assert.equal(requests.length,1);
    const saved=page.waitForEvent('download');
    await page.click('#saveSource');
    const file=await saved;
    assert.equal(fs.readFileSync(await file.path(),'utf8'),source);
    assert.equal(await page.textContent('#browseReader .lb-source-code'),source);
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
    await action('#clearSource');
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
    const prior=requests.length;
    await reopen();
    assert.equal(await runFrame.locator('#term').inputValue(),'JavaScript 動作確認');
    assert.equal(requests.length,prior);
    await action('#toggleSource');
    await reopen();
    assert.ok(await page.isVisible('.lb-source-code'));
    await action('#toggleSource');
    assert.equal(await runFrame.locator('output').innerText(),'JavaScript 動作確認');
    await runFrame.locator('output').waitFor();
    assert.ok(await page.isChecked('#runOnFetch'));
    await action('#clearSource');
    assert.ok(await page.isChecked('#runOnFetch'));
    await page.uncheck('#runOnFetch');
    await page.setViewportSize({width:1366,height:768});
    await page.fill('#browseAddress','example.org/dynamic');
    await page.click('#browseSubmit');
    await page.waitForSelector('.lb-source-code');
    assert.equal(await page.locator('.lb-source-runner').count(),0);
    await action('#sourceScript');
    await runFrame.locator('output').waitFor();
    await action('#clearSource');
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
    await action('#sourceScript');
    await runFrame.locator('h1').waitFor();
    assert.equal(await runFrame.locator('link[rel=stylesheet]').count(),0);
    assert.deepEqual(await runFrame.locator('h1').evaluate(computed),expected);
    assert.equal(cssRequests,1);
    // A second page can reuse the shared stylesheet. Reload must ask again.
    await page.fill('#browseAddress','example.org/other/styled');
    await page.click('#browseSubmit');
    await page.waitForSelector('.lb-source-runner:not([inert])');
    assert.deepEqual(await runFrame.locator('h1').evaluate(computed),expected);
    assert.equal(cssRequests,1);
    await page.click('#browseRefresh');
    await page.waitForSelector('.lb-source-runner:not([inert])');
    assert.deepEqual(await runFrame.locator('h1').evaluate(computed),expected);
    assert.equal(cssRequests,2);
    await action('#clearSource');
    const launchSample=async name=>{
      await page.fill('#browseAddress','example.org/'+name);
      await page.check('#runOnFetch');
      await page.click('#browseSubmit');
      await page.waitForSelector('iframe.lb-source-runner',{state:'attached'});
    };
    // Geometric visibility alone does not mean the live page is readable.
    // Keep the static body, then promote the same preview when it recovers.
    for(const sample of ['coverBlack','blackInk','blackOffset']){
      await launchSample(sample);
      await runFrame.locator('main').waitFor({state:'attached'});
      await runFrame.locator('body').evaluate(()=>new Promise(resolve=>setTimeout(resolve,350)));
      assert.equal(await page.locator('.lb-source-runner').evaluate(f=>f.inert),true,sample);
      assert.equal(await page.locator('#browseReader .lb-source-page h1').innerText(),'ニュース');
      assert.ok(await page.isVisible('#browseReader .lb-source-page h1'),sample);
      await runFrame.locator('main').evaluate(main=>{
        document.querySelector('#veil')?.remove();
        document.body.style.color='white';
        main.style.transform='none';
        main.querySelector('h1').textContent='描画できました';
      });
      await page.waitForSelector('.lb-source-runner:not([inert])');
      assert.equal(await runFrame.locator('h1').innerText(),'描画できました');
      await action('#clearSource');
    }
    await launchSample('nightOK');
    await page.waitForSelector('.lb-source-runner:not([inert])');
    assert.equal(await runFrame.locator('h1').innerText(),'夜間表示');
    // CSSOM mutations do not necessarily trigger MutationObserver or resize.
    await runFrame.locator('body').evaluate(body=>{
      const style=document.createElement('style');
      document.head.append(style);
      window.addBlankRule=()=>style.sheet.insertRule('body {color: black !important}');
    });
    await runFrame.locator('body').evaluate(async()=>{
      await new Promise(resolve=>setTimeout(resolve,250));
      window.addBlankRule();
    });
    await page.waitForSelector('#browseReader .lb-source-page h1');
    await runFrame.locator('body').evaluate(()=>document.querySelector('head style:last-child').remove());
    await page.waitForSelector('.lb-source-runner:not([inert])');
    await action('#clearSource');
    console.log('PASS blank overlay, invisible ink, offscreen content, dark theme and delayed CSS');
    for(const name of ['reveal','compact','late']){
      await launchSample(name);
      await page.waitForSelector('.lb-source-runner:not([inert])',{timeout:name==='late'?16500:3000});
      assert.equal(await runFrame.locator('main h1').innerText(),{reveal:'表示完了',compact:'完了',late:'遅延表示'}[name]);
      await action('#clearSource');
    }
    let adRequests=0;
    await page.route('https://pagead2.googlesyndication.com/**',route=>{adRequests++;return route.abort();});
    await launchSample('adverts');
    await page.waitForSelector('.lb-source-runner:not([inert])');
    await runFrame.locator('body[data-inserted]').waitFor();
    assert.equal(await runFrame.locator('.ad-slot,[data-ad-slot]').count(),0);
    assert.equal(await runFrame.locator('#address').innerText(),'Address');
    assert.equal(adRequests,0);
    await action('#sourceScript');
    assert.equal(await page.locator('#browseReader .ad-slot').count(),0);
    assert.equal(await page.innerText('#browseReader h1'),'Advertising news');
    assert.match(await page.textContent('.lb-source-code'),/Static Ad/);
    await action('#clearSource');
    await launchSample('lookup');
    await page.waitForSelector('#readerWebQuery');
    assert.equal(await page.locator('.lb-source-runner').evaluate(f=>f.inert),true);
    await page.waitForSelector('.lb-source-runner:not([inert])');
    assert.ok(await runFrame.locator('input[name=keyword]').isVisible());
    await action('#clearSource');
    await launchSample('area');
    await page.waitForSelector('.lb-source-runner:not([inert])');
    await runFrame.locator('textarea').fill('City park');
    await runFrame.locator('textarea').press('Enter');
    await page.waitForFunction(()=>document.querySelector('#browseAddress').value==='https://example.org/results?query=City+park');
    await page.waitForSelector('.lb-source-runner:not([inert])');
    assert.equal(requests.at(-1)[0],'https://example.org/results?query=City+park');
    await action('#clearSource');
    await launchSample('offscreen');
    await page.fill('#readerWebQuery','夏 & C++');
    await page.press('#readerWebQuery','Enter');
    await page.waitForSelector('.lb-source-runner:not([inert])');
    assert.equal(requests.at(-1)[0],'https://example.org/find?s=%E5%A4%8F+%26+C%2B%2B');
    await action('#clearSource');
    await launchSample('secondary');
    await page.waitForSelector('.lb-source-runner:not([inert])');
    assert.equal(await runFrame.locator('main').innerText(),'Article body');
    await action('#clearSource');
    await launchSample('restricted');
    await page.waitForSelector('.lb-source-runner:not([inert])');
    assert.equal(await page.locator('#readerWebQuery').count(),0);
    await action('#clearSource');
    await page.fill('#browseAddress','bing.com');
    await page.click('#browseSubmit');
    await page.waitForSelector('.lb-source-runner:not([inert])');
    const bingQuery=runFrame.locator('input[name=q]');
    assert.ok(await bingQuery.isVisible());
    await bingQuery.fill('NASA');
    await bingQuery.press('Enter');
    await page.getByText('NASA result',{exact:true}).waitFor();
    assert.equal(requests.at(-1)[0],'https://www.bing.com/search?q=NASA');
    await action('#clearSource');
    // Missing client hydration must not leave the leading text invisible.
    const paintedText=el=>el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true});
    await launchSample('frozen');
    assert.ok(await page.locator('#browseReader .intro h1').evaluate(paintedText));
    assert.ok(!await page.locator('#browseReader [aria-hidden] h1').evaluate(paintedText));
    await page.waitForSelector('.lb-source-runner:not([inert])');
    assert.ok(await runFrame.locator('.intro h1').evaluate(paintedText));
    assert.ok(!await runFrame.locator('aside').evaluate(paintedText));
    assert.ok(!await runFrame.locator('[aria-hidden]').evaluate(paintedText));
    assert.equal(await page.textContent('.lb-source-code'),intro);
    await action('#clearSource');
    await launchSample('hydrated');
    await page.waitForSelector('.lb-source-runner:not([inert])');
    assert.equal(await runFrame.locator('.intro').evaluate(el=>getComputedStyle(el).opacity),'0.8');
    await action('#clearSource');
    await launchSample('header');
    await runFrame.locator('main:empty').waitFor({state:'attached'});
    await runFrame.locator('main').evaluate(el=>new Promise(done=>setTimeout(done,250)));
    assert.equal(await page.locator('.lb-source-runner').evaluate(f=>f.inert),true);
    assert.ok(await page.isVisible('#browseReader h1'));
    await action('#clearSource');
    // Simulate a CDN available only via GAS, plus a large CORS-enabled CSS bundle.
    await page.route('https://example.org/styles/**',r=>r.abort());
    // The last rule must survive both previews, past the former sheet, byte,
    // expansion and per-sheet rule limits. Responses can arrive out of order.
    const loadedSheets=new Set();
    await page.route('https://example.org/bundle/**',r=>{
      const i=parseInt(path.basename(r.request().url()),10);
      loadedSheets.add(i);
      const body=i<8?'/*'+'x'.repeat(1100000)+'*/h1{--part'+i+':ok}':
        i===89?'.unused{color:red}'.repeat(3501)+'h1{font-size:37px}':'h1{font-size:14px}';
      return r.fulfill({contentType:'text/css',headers:{'access-control-allow-origin':'*'},body});
    });
    await launchSample('layers');
    await page.waitForSelector('.lb-source-runner:not([inert])');
    assert.ok(await runFrame.locator('h1').evaluate(paintedText));
    assert.equal(await runFrame.locator('link[rel=stylesheet]').count(),0);
    assert.equal(loadedSheets.size,90);
    for(const heading of [runFrame.locator('h1'),page.locator('#browseReader h1')]){
      assert.ok(await heading.evaluate(paintedText));
      assert.deepEqual(await heading.evaluate(computed),['rgb(18, 52, 86)','none','37px']);
      assert.ok(await heading.evaluate(el=>Array.from({length:8},(_,i)=>
        getComputedStyle(el).getPropertyValue('--part'+i)).every(v=>v==='ok')));
      if(await page.locator('.lb-source-runner').count())await action('#sourceScript');
    }
    await action('#clearSource');
    await page.evaluate(()=>localStorage.setItem('theme','admin'));
    for(let i=0;i<2;i++){
      await launchSample('storage');
      await runFrame.getByText('起動完了').waitFor();
      await page.waitForSelector('.lb-source-runner:not([inert])');
      assert.deepEqual(await runFrame.locator('body').evaluate(()=>window.result),[null,'dark','one',null,'']);
      assert.equal(await page.evaluate(()=>localStorage.getItem('theme')),'admin');
      await action('#clearSource');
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
    await action('#clearSource');
    await launchSample('failed');
    await page.getByText('表示を維持',{exact:true}).waitFor();
    await page.waitForSelector('.lb-source-runner',{state:'detached',timeout:16000});
    assert.ok(await page.isVisible('#browseReader h1'));
    assert.match(await page.innerText('#browsePanel [role=alert]'),/元の表示/);
    await action('#clearSource');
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
    await action('#toggleSource');
    assert.ok(await page.isVisible('.lb-source-code'));
    await action('#toggleSource');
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
      if(!await page.isChecked('#runOnFetch'))await action('#sourceScript');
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
    // The hidden bridge may not receive animation frames in Chromium.
    const waitForRequest=()=>bridge.waitForFunction(()=>window.resolveLater!==undefined,undefined,{polling:50});
    await waitForRequest();
    await page.click('#browseClose');
    await bridge.evaluate(()=>{window.resolveLater({html:'late',host:'example.org'});window.resolveLater=undefined;});
    await page.click('#sideBrowsing');
    await waitForRequest();
    assert.equal(await page.inputValue('#browseAddress'),'https://example.org/delayed');
    assert.ok(await page.isVisible('#browseLoading'));
    assert.ok(await page.isHidden('#sourceGuide'));
    assert.ok(await page.isHidden('#browseReader'));
    assert.ok(await page.isHidden('.lb-browser-info'));
    await page.click('#browseStop');
    assert.ok(await page.isVisible('#browseFailure'));
    assert.ok(await page.isHidden('#browseLoading'));
    await bridge.evaluate(()=>{window.resolveLater({html:'late',host:'example.org'});window.resolveLater=undefined;});
    await page.click('#browseRetry');
    await waitForRequest();
    await page.fill('#browseAddress','example.org/deny');
    await page.click('#browseSubmit');
    await page.getByText(/HTTP 403/).waitFor();
    await bridge.evaluate(()=>window.resolveLater({html:'late',host:'example.org'}));
    assert.ok(await page.isHidden('#browseReader'));
    assert.ok(await page.isVisible('#sourceChoose'));
    assert.ok(await page.isHidden('#browseLoading'));
    assert.equal(await page.getAttribute('#browseOriginal','target'),'_self');
    const choose=(name,buffer)=>page.setInputFiles('#sourceFile',{name,mimeType:'application/octet-stream',buffer});
    await choose('test.html',Buffer.from(source));
    assert.equal(await page.textContent('#browseReader pre'),source);
    assert.ok(await page.isHidden('#sourceScript'));
    await action('#clearSource');
    // Binary plist with a separate subresource that must not appear.
    const archive=Buffer.from('YnBsaXN0MDDSAQIDCl8QD1dlYk1haW5SZXNvdXJjZV8QD1dlYlN1YnJlc291cmNlc9MEBQYHCAlfEA9XZWJSZXNvdXJjZURhdGFfEBNXZWJSZXNvdXJjZU1JTUVUeXBlXxAbV2ViUmVzb3VyY2VUZXh0RW5jb2RpbmdOYW1lTxAgPGh0bWw+PGJvZHk+g2WDWINnPC9ib2R5PjwvaHRtbD5ZdGV4dC9odG1sWVNoaWZ0X0pJU6EL0QQMSG5vbi1wYWdlCA0fMThKYH6hq7W3ugAAAAAAAAEBAAAAAAAAAA0AAAAAAAAAAAAAAAAAAADD','base64');
    await choose('test.webarchive',archive);
    assert.equal(await page.textContent('#browseReader pre'),'<html><body>テスト</body></html>');
    await action('#clearSource');
    // A different authenticated session must not inherit the parked page.
    await openLive('features');
    await page.click('#browseClose');
    await page.evaluate(()=>sessionStorage.setItem('linkCoreAdminToken','second-admin'));
    await page.click('#sideBrowsing');
    assert.ok(await page.isHidden('#browseReader'));
    assert.equal(await page.locator('.lb-source-runner').count(),0);
    assert.equal(await page.inputValue('#browseAddress'),'');
    assert.ok(await page.isDisabled('#browsePrev'));
    await choose('broken.webarchive',archive.subarray(0,50));
    await page.getByText(/Webアーカイブを読み取れません/).waitFor();
    assert.equal(unexpected,0);
    await page.selectOption('#browseMode','same');
    await page.fill('#browseAddress','javascript:alert(1)');
    await page.click('#browseSubmit');
    await page.getByRole('alert').filter({hasText:'有効なURL'}).waitFor();
    assert.match(await page.innerText('#browsePanel [role=alert]'),/有効なURL/);
    assert.deepEqual(popupUrls,[]);
    page.off('popup',recordPopup);
    await page.fill('#browseAddress','example.org/main');
    await page.click('#browseSubmit');
    await page.waitForURL('https://example.org/main');
    console.log('PASS admin URL navigation');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

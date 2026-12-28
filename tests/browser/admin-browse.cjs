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
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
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
      document.getElementById('authGate').style.display='none';
      const finder=document.getElementById('finderWindow');
      finder.hidden=false;finder.classList.remove('hidden');finder.style.display='flex';
      document.getElementById('sidebarOperationsFolder').open=true;
    });
    await page.click('#sideBrowsing');
    await page.fill('#browseAddress','javascript:alert(1)');
    await page.click('#browsePanel button');
    assert.match(await page.innerText('#browsePanel [role=alert]'),/有効なURL/);
    await page.route('https://reader.test/**',r=>r.fulfill({contentType:'text/html',headers:{'access-control-allow-origin':'*'},body:'<main><h1>確認</h1><p>本文</p><script>window.bad=true</script><a href="/abc">次</a><a href="javascript:alert(1)">危険</a><img src="/x"></main>'}));
    await page.selectOption('#browseMode','reader');
    await page.fill('#browseAddress','reader.test/article');
    await page.click('#browsePanel button');
    await page.waitForSelector('#browseReader h1');
    assert.equal(await page.innerText('#browseReader p'),'本文');
    assert.equal(await page.locator('#browseReader script,#browseReader img').count(),0);
    assert.equal(await page.locator('#browseReader a').count(),1);
    assert.equal(await page.getAttribute('#browseReader a','href'),'https://reader.test/abc');
    await page.fill('#browseAddress','example.org/blocked');
    await page.click('#browsePanel button');
    await page.getByText(/簡易表示できません/).waitFor();
    assert.equal(await page.getAttribute('#browseOriginal','href'),'https://example.org/blocked');
    await page.selectOption('#browseMode','new');
    const popup=page.waitForEvent('popup');
    await page.click('#browsePanel button');
    await (await popup).close();
    await page.selectOption('#browseMode','same');
    await page.fill('#browseAddress','example.org/main');
    await page.click('#browsePanel button');
    await page.waitForURL('https://example.org/main');
    console.log('PASS admin URL navigation');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

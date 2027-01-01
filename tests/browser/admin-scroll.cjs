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
    assert.equal(await page.locator('#sideBrowsing,#browsePanel').count(),0);
    await page.waitForSelector('#authPassword');
    await page.fill('#authPassword','https://example.org/read-only');
    await page.locator('#authForm').evaluate(form=>form.requestSubmit());
    await page.waitForFunction(()=>document.getElementById('authError').textContent.length>0);
    assert.equal(page.url(),'https://admin-scroll.test/admin.html');
    await page.evaluate(() => {
      document.getElementById('authGate').style.display = 'none';
      const finder = document.getElementById('finderWindow');
      finder.hidden = false;
      finder.classList.remove('hidden');
      finder.style.display = 'flex';
      document.getElementById('list').innerHTML = Array.from({ length: 180 }, (_, i) =>
        `<article class="item lc-link-card"><div class="lc-card-heading">Link ${i}</div><div class="lc-card-media">preview</div><div class="lc-card-footer">category</div></article>`
      ).join('');
      finder.querySelector('.sidebar').insertAdjacentHTML('beforeend', '<button class="side-item">more</button>'.repeat(30));
    });
    const layout = await page.evaluate(() => {
      const finder = document.getElementById('finderWindow');
      const content = finder.querySelector('.finder-content');
      const sidebar = finder.querySelector('.sidebar');
      return {
        pageHeight: document.documentElement.scrollHeight,
        viewportHeight: innerHeight,
        windowHeight: finder.getBoundingClientRect().height,
        paneHeight: content.clientHeight,
        paneScrollHeight: content.scrollHeight,
        sidebarHeight: sidebar.clientHeight,
        sidebarScrollHeight: sidebar.scrollHeight,
        sidebarOverflow: getComputedStyle(sidebar).overflowY
      };
    });
    assert.ok(layout.pageHeight <= layout.viewportHeight + 1, 'long lists must not expand the whole document');
    assert.ok(Math.abs(layout.windowHeight-layout.viewportHeight)<=1, 'Finder fills the viewport');
    assert.ok(layout.paneScrollHeight > layout.paneHeight, 'main pane scrolls independently');
    assert.ok(layout.sidebarScrollHeight > layout.sidebarHeight && layout.sidebarOverflow === 'auto', 'long navigation stays reachable');
    await page.locator('#finderWindow .finder-content').hover();
    await page.mouse.wheel(0, 240);
    await page.waitForFunction(() => document.querySelector('#finderWindow .finder-content').scrollTop > 0);
    assert.equal(await page.evaluate(() => window.scrollY), 0, 'wheel does not scroll the document');
    await page.evaluate(() => {
      document.querySelector('#finderWindow .workspace').hidden = true;
      const official = document.getElementById('officialPanel');
      official.classList.add('active');
      official.insertAdjacentHTML('beforeend', '<div style="height:1800px"></div>');
    });
    const official = await page.evaluate(() => {
      const content = document.querySelector('#finderWindow .finder-content');
      return { height: content.clientHeight, scrollHeight: content.scrollHeight, overflow: getComputedStyle(content).overflowY, pageHeight: document.documentElement.scrollHeight };
    });
    assert.ok(official.scrollHeight > official.height && official.overflow === 'auto', 'official links scroll in the main pane: ' + JSON.stringify(official));
    assert.ok(official.pageHeight <= layout.viewportHeight + 1, 'official panel does not expand the page');
    await page.setViewportSize({ width: 900, height: 600 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1), 'compact PC viewport remains contained');
    console.log('PASS admin Finder scrolls inside the viewport', layout);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

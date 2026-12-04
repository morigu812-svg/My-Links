const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE || undefined, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    await page.setContent(`
      <form id="chatForm"><textarea required></textarea><button type="submit">送信</button></form>
      <form id="staffChatForm"><textarea></textarea><button type="submit">送信</button></form>
      <div class="visitor-dm"><form data-form><textarea></textarea><button type="submit">送信</button></form></div>
      <form id="other"><textarea></textarea><button type="submit">保存</button></form>
    `);
    await page.evaluate(() => {
      window.submits = [];
      document.querySelectorAll('form').forEach(form => form.addEventListener('submit', event => {
        event.preventDefault();
        submits.push(form.id || 'direct');
      }));
    });
    await page.addScriptTag({ content: fs.readFileSync(path.resolve(__dirname, '../../chat-enter-submit.js'), 'utf8') });
    const publicInput = page.locator('#chatForm textarea');
    await publicInput.fill('hello');
    await publicInput.press('Shift+Enter');
    assert.equal(await publicInput.inputValue(), 'hello\n');
    assert.deepEqual(await page.evaluate(() => submits), []);
    await publicInput.press('Enter');
    assert.deepEqual(await page.evaluate(() => submits), ['chatForm']);
    await publicInput.fill('');
    await publicInput.press('Enter');
    assert.deepEqual(await page.evaluate(() => submits), ['chatForm'], 'required input remains validated');

    for (const selector of ['#staffChatForm textarea', '.visitor-dm textarea']) {
      await page.locator(selector).fill('message');
      await page.locator(selector).press('Enter');
    }
    assert.deepEqual(await page.evaluate(() => submits), ['chatForm', 'staffChatForm', 'direct']);
    await page.locator('#other textarea').fill('memo');
    await page.locator('#other textarea').press('Enter');
    assert.equal(await page.locator('#other textarea').inputValue(), 'memo\n', 'other forms keep native Enter');

    await publicInput.fill('日本語');
    await publicInput.evaluate(input => input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })));
    await publicInput.press('Enter');
    assert.equal((await page.evaluate(() => submits)).length, 3, 'IME confirmation does not send');
    await publicInput.evaluate(input => input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })));
    await publicInput.press('Enter');
    assert.equal((await page.evaluate(() => submits)).length, 3, 'immediate post-composition Enter does not send');
    console.log('PASS Enter sends chat, Shift+Enter adds a line, IME and other forms stay safe');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

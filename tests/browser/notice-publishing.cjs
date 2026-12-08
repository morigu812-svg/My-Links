const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE, args: ['--no-sandbox'] });
  let enabled = false, installed = true, failFirstResponse = true;
  const rows = [], history = [], requests = [];
  async function adminPage(reviewer) {
    const page = await browser.newPage();
    await page.route('https://notice.test/**', async route => {
      if (!route.request().url().includes('/rpc/')) return route.fulfill({
        contentType: 'text/html', body: '<main id="finderWindow"><aside class="sidebar"></aside></main>'
      });
      const { operation, payload } = route.request().postDataJSON();
      const policy = route.request().url().endsWith('/link_base_notice_publishing');
      requests.push({ policy, operation, payload });
      if (!policy) {
        if (operation === 'list') return route.fulfill({ json: rows });
        assert.equal(operation, 'publish');
        rows.push({ ...payload, approval_status: 'pending', active: false, created_at: new Date().toISOString() });
        return route.fulfill({ json: rows.at(-1) });
      }
      if (!installed) return route.fulfill({ status: 404, json: { code: 'PGRST202', message: 'missing' } });
      if (operation === 'status') return route.fulfill({ json: { enabled } });
      if (operation === 'history') return route.fulfill({ json: history });
      if (operation === 'enable' || operation === 'disable') {
        assert.ok(reviewer); enabled = operation === 'enable';
        return route.fulfill({ json: { enabled } });
      }
      assert.equal(operation, 'publish');
      if (!enabled) return route.fulfill({ status: 403, json: { message: '直接公開は無効です' } });
      if (!rows.some(row => row.id === payload.id)) {
        rows.push({ ...payload, kind: 'notice', active: true, approval_status: 'approved', created_at: new Date().toISOString() });
        history.push({ ...payload, event_id: 1, action: 'publish', actor: '担当者', actor_id: 'staff', occurred_at: new Date().toISOString() });
      }
      if (failFirstResponse) {
        failFirstResponse = false;
        return route.abort();
      }
      return route.fulfill({ json: { id: payload.id, published: true } });
    });
    await page.goto('https://notice.test/');
    await page.addScriptTag({ path: path.resolve(__dirname, '../../broadcasts.js') });
    await page.evaluate(reviewer => setupLinkBaseBroadcasts({
      admin: true, reviewer, getToken: () => 'fixture',
      issueSession: async () => ({ enabled: true, expiresAt: Date.now() + 120000 }),
      mountPanel(panel) {
        document.body.append(panel); panel.hidden = true;
        Object.defineProperty(panel, 'open', { get: () => !panel.hidden });
        panel.showModal = () => { panel.hidden = false; }; panel.close = () => { panel.hidden = true; };
      },
    }), reviewer);
    await page.locator('#broadcastManagementTab').click();
    return page;
  }
  try {
    const staff = await adminPage(false), review = await adminPage(true);
    const btn = (page, name) => page.getByRole('button', { name, exact: true });
    assert.equal(await btn(staff, 'お知らせの公開設定・履歴').count(), 0);
    installed = false;
    await btn(staff, 'お知らせを作成').click();
    await btn(staff, '最高管理者に配信を申請').waitFor();
    installed = true;
    await staff.locator('#broadcastManagementTab').click();
    await btn(review, 'お知らせの公開設定・履歴').click();
    await btn(review, '管理者全員にお知らせの直接公開を許可').click();
    await btn(review, 'お知らせを承認制に戻す').waitFor();
    await btn(staff, 'お知らせを作成').click();
    await staff.getByLabel('題名').fill('利用時間');
    await staff.getByLabel('お知らせ内容').fill('今日は17時までです。');
    const publish = btn(staff, 'お知らせを公開');
    await publish.click();
    await staff.waitForFunction(() => document.querySelector('form button[type=submit]')?.disabled === false);
    await publish.click();
    await staff.getByRole('heading', { name: '利用時間' }).waitFor();
    const sends = requests.filter(r => r.policy && r.operation === 'publish');
    assert.equal(sends.length, 2);
    assert.equal(sends[0].payload.id, sends[1].payload.id);
    assert.equal(rows.length, 1);
    await btn(review, '配信一覧に戻る').click();
    await btn(review, 'お知らせの公開設定・履歴').click();
    await review.getByText('お知らせを公開「利用時間」', { exact: true }).waitFor();
    await btn(staff, 'アンケートを作成').click();
    await btn(staff, '最高管理者に配信を申請').waitFor();
    await staff.locator('#broadcastManagementTab').click();
    await btn(staff, 'お知らせを作成').click();
    await staff.getByLabel('題名').fill('新規');
    await staff.getByLabel('お知らせ内容').fill('本文');
    await btn(review, 'お知らせを承認制に戻す').click();
    await btn(review, '管理者全員にお知らせの直接公開を許可').waitFor();
    await publish.click();
    await staff.getByText('直接公開は無効です', { exact: true }).waitFor();
    assert.equal(rows.length, 1);
    console.log('PASS notice setup, role-specific UI, publish retry, audit, survey and revoke');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });

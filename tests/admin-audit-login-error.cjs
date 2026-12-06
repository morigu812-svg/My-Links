const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(__dirname + '/../admin-page.js', 'utf8');
const helperStart = source.indexOf('  function isAuditPasswordMismatch(');
const helperEnd = source.indexOf('function loginSessionDeadline(', helperStart);
const submitStart = source.indexOf("  authForm.addEventListener('submit', async event => {");
const submitEnd = source.indexOf("document.getElementById('authSubmit').disabled = false;", submitStart);
assert(helperStart >= 0 && helperEnd > helperStart);
assert(submitStart >= 0 && submitEnd > submitStart);
const handlers = source.slice(helperStart, helperEnd) + source.slice(submitStart, submitEnd);
const retiredPasswordMessage = 'AUDIT_PASSWORD_RETIRED';
const mismatchMessage = '管理者アクティビティのパスワードが違います。';

function loginForm(serverCall) {
  const classes = new Set(['auth-gate']);
  const attributes = new Map();
  const listeners = new Map();
  const removedKeys = [];
  const handoffs = [];
  let submit;
  let selections = 0;
  const context = {
    authGate: {classList: {
      contains: name => classes.has(name),
      toggle(name, active) { if (active) classes.add(name); else classes.delete(name); },
    }},
    authField: {
      value: 'K:test-only-password',
      setAttribute: (name, value) => attributes.set(name, value),
      removeAttribute: name => attributes.delete(name),
      addEventListener(name, handler) {
        if (!listeners.has(name)) listeners.set(name, []);
        listeners.get(name).push(handler);
      },
      select() { selections += 1; },
    },
    authForm: {addEventListener(name, handler) { assert.equal(name, 'submit'); submit = handler; }},
    authError: {textContent: ''},
    authSubmit: {disabled: false},
    staffAuthPilot: false,
    originalStaffBrowserId: '',
    staffBrowserId: 'test-browser',
    performance: {now: () => 100},
    Date,
    serverCall,
    adminSession: {removeItem: key => removedKeys.push(key)},
    ADMIN_TOKEN_KEY: 'admin-token',
    AUTH_KEY: 'admin-authenticated',
    handoffAdminAuditSession(auth) { handoffs.push(auth); return true; },
  };
  vm.createContext(context);
  vm.runInContext(handlers, context);
  return {
    context, classes, attributes, removedKeys, handoffs,
    get selections() { return selections; },
    submit: () => submit({preventDefault() {}}),
    emit: name => listeners.get(name).forEach(handler => handler()),
  };
}

function assertMismatch(form, active) {
  assert.equal(form.classes.has('auth-password-mismatch'), active);
  assert.equal(form.attributes.get('aria-invalid'), active ? 'true' : undefined);
  assert.equal(form.classes.has('auth-gate'), true);
}

test('the previous K: password displays the exact requested text and enables its error portrait', async () => {
  for (const message of [retiredPasswordMessage, 'Error: ' + retiredPasswordMessage]) {
    const form = loginForm(async () => { throw new Error(message); });
    await form.submit();
    assert.equal(form.context.authError.textContent, 'パスワードが違うよ😘');
    assertMismatch(form, true);
    assert.equal(form.context.authSubmit.disabled, false);
    assert.equal(form.selections, 1);
    assert.deepEqual(form.removedKeys, ['admin-token', 'admin-authenticated']);
  }
});

test('other wrong passwords, ordinary logins and operational failures keep their errors without the portrait', async () => {
  const scenarios = [
    ['ordinary-test-password', retiredPasswordMessage],
    ['ordinary-test-password', mismatchMessage],
    ['ordinary-test-password', '管理者パスワードが違います。'],
    ['K:test-only-password', mismatchMessage],
    ['K:test-only-password', 'Error: ' + mismatchMessage],
    ['K:test-only-password', '管理者アクティビティの認証設定が正しくありません。'],
    ['K:test-only-password', '管理者アクティビティの認証用ライブラリが見つかりません。'],
    ['K:test-only-password', 'Failed to fetch'],
    ['K:test-only-password', 'ログインの試行回数が多すぎます。しばらく待ってください。'],
    ['K:test-only-password', retiredPasswordMessage + ' 設定を確認してください。'],
  ];
  for (const [password, message] of scenarios) {
    const form = loginForm(async () => { throw new Error(message); });
    form.context.authField.value = password;
    await form.submit();
    assert.equal(form.context.authError.textContent, message);
    assertMismatch(form, false);
  }
});

test('input and change clear the previous-password portrait while preserving unrelated errors', async () => {
  for (const event of ['input', 'change']) {
    const form = loginForm(async () => { throw new Error(retiredPasswordMessage); });
    await form.submit();
    form.emit(event);
    assertMismatch(form, false);
    assert.equal(form.context.authError.textContent, '');
    form.context.renderAdminAuthError(new Error('Failed to fetch'), true);
    form.emit(event);
    assert.equal(form.context.authError.textContent, 'Failed to fetch');
    assertMismatch(form, false);
  }
});

test('the attempted login mode is preserved if the field changes while a request is pending', async () => {
  for (const auditAttempt of [true, false]) {
    let reject;
    const form = loginForm(() => new Promise((resolve, rejectPromise) => { reject = rejectPromise; }));
    form.context.authField.value = auditAttempt ? 'K:test-only-password' : 'ordinary-test-password';
    const pending = form.submit();
    form.context.authField.value = auditAttempt ? 'ordinary-test-password' : 'K:test-only-password';
    reject(new Error(retiredPasswordMessage));
    await pending;
    assertMismatch(form, auditAttempt);
    assert.equal(form.context.authError.textContent, auditAttempt ? 'パスワードが違うよ😘' : retiredPasswordMessage);
  }
});

test('retry clears the old error immediately and a successful audit handoff leaves it cleared', async () => {
  let resolve;
  const form = loginForm(() => new Promise(resolvePromise => { resolve = resolvePromise; }));
  form.context.renderAdminAuthError(new Error(retiredPasswordMessage), true);
  const pending = form.submit();
  assertMismatch(form, false);
  assert.equal(form.context.authError.textContent, '認証中…');
  assert.equal(form.context.authSubmit.disabled, true);
  resolve({token: 'audit-test-token', role: 'audit'});
  await pending;
  assertMismatch(form, false);
  assert.equal(form.handoffs.length, 1);
  assert.deepEqual(form.removedKeys, []);
});

test('a missing authentication token remains a distinct error after a retired-password attempt', async () => {
  const form = loginForm(async () => ({role: 'audit'}));
  form.context.renderAdminAuthError(new Error(retiredPasswordMessage), true);
  await form.submit();
  assertMismatch(form, false);
  assert.equal(form.context.authError.textContent, '認証トークンを受け取れませんでした。');
  assert.equal(form.handoffs.length, 0);
});

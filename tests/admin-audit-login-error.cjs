const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(__dirname + '/../admin-page.js', 'utf8');
const css = fs.readFileSync(__dirname + '/../ui-admin-auth.css', 'utf8');
const helperStart = source.indexOf('  function renderAdminAuthError(');
const helperEnd = source.indexOf('  function updatePasswordPrefixMode(', helperStart);
const submitStart = source.indexOf("  authForm.addEventListener('submit', async event => {");
const submitEnd = source.indexOf("document.getElementById('authSubmit').disabled = false;", submitStart);
assert(helperStart >= 0 && helperEnd > helperStart);
assert(submitStart >= 0 && submitEnd > submitStart);
const handlers = source.slice(helperStart, helperEnd) + source.slice(submitStart, submitEnd);
const ordinary = '管理者アクティビティのパスワードが違います。';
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
  };
}


test('all old server error markers use the ordinary message, with no special background', async () => {
  for (const message of ['AUDIT_PASSWORD_RETIRED', 'Error: AUDIT_PASSWORD_RETIRED', 'Exception: AUDIT_PASSWORD_RETIRED', ordinary]) {
    const form = loginForm(async () => { throw new Error(message); });
    await form.submit();
    assert.equal(form.context.authError.textContent, ordinary);
    assert.deepEqual([...form.classes], ['auth-gate']);
    assert.equal(form.context.authSubmit.disabled, false);
    assert.equal(form.selections, 1);
    assert.deepEqual(form.removedKeys, ['admin-token', 'admin-authenticated']);
  }
});
test('ordinary login and operational errors keep their original message', async () => {
  for (const message of ['管理者パスワードが違います。', 'Failed to fetch', 'ログインの試行回数が多すぎます。しばらく待ってください。']) {
    const form = loginForm(async () => { throw new Error(message); });
    form.context.authField.value = 'ordinary-test-password';
    await form.submit();
    assert.equal(form.context.authError.textContent, message);
  }
});
test('successful audit handoff is unchanged and does not remove the session', async () => {
  const form = loginForm(async () => ({token:'audit-test-token',role:'audit'}));
  await form.submit();
  assert.equal(form.handoffs.length, 1);
  assert.deepEqual(form.removedKeys, []);
  assert.deepEqual([...form.classes], ['auth-gate']);
});
test('missing token is still rejected', async () => {
  const form = loginForm(async () => ({role:'audit'}));
  await form.submit();
  assert.equal(form.context.authError.textContent, '認証トークンを受け取れませんでした。');
  assert.equal(form.handoffs.length, 0);
});
test('no special error appearance remains in JS or CSS', () => {
  assert(!source.includes('auth-password-mismatch'));
  assert(!source.includes('パスワードが違うよ'));
  assert(!css.includes('auth-error-background.png'));
});

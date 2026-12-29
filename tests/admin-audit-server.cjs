const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');

function harness() {
  const props = new Map([
    ['LINK_CORE_ADMIN_PASSWORD', 'normal-test-password'],
    ['LINK_CORE_SUPER_ADMIN_PASSWORD', 'audit-test-password'],
    ['DAILY_CORE_SPREADSHEET_ID', 'sheet-test'],
  ]);
  const cache = new Map(), sheets = new Map(), logs = [], writes = [];
  let lockHeld = false;
  class Sheet {
    constructor() { this.rows = []; }
    getLastRow() { return this.rows.length; }
    getRange(row, col, count = 1, width = 1) {
      const sheet = this;
      return {
        setValues(values) {
          for (let i = 0; i < values.length; i++) {
            sheet.rows[row + i - 1] ??= [];
            for (let j = 0; j < values[i].length; j++) sheet.rows[row + i - 1][col + j - 1] = values[i][j];
          }
          return this;
        },
        getValues() {
          return Array.from({ length: count }, (_, i) => Array.from({ length: width }, (_, j) => sheet.rows[row + i - 1]?.[col + j - 1] ?? ''));
        },
      };
    }
  }
  const spreadsheet = {
    getSheetByName: n => sheets.get(n) || null,
    insertSheet: n => { const sheet = new Sheet(); sheets.set(n, sheet); return sheet; },
  };
  const cacheApi = {
    get: k => cache.get(k) || null,
    getAll: keys => Object.fromEntries(keys.filter(k => cache.has(k)).map(k => [k, cache.get(k)])),
    put: (k, v) => cache.set(k, v),
    putAll: values => Object.entries(values).forEach(([k, v]) => cache.set(k, v)),
    remove: k => cache.delete(k),
    removeAll: keys => keys.forEach(k => cache.delete(k)),
  };
  const propertyApi = {
    // Apps Script returns an empty stored string unchanged; only missing keys are null.
    getProperty: k => props.has(k) ? props.get(k) : null,
    setProperty(k, v) { writes.push({ operation: 'set', key: k, value: v, lockHeld }); props.set(k, v); return this; },
    deleteProperty(k) { writes.push({ operation: 'delete', key: k, lockHeld }); props.delete(k); return this; },
    getProperties: () => Object.fromEntries(props),
  };
  const lock = { tryLock() { this.acquire(); return true; }, acquire() { lockHeld = true; }, releaseLock() { lockHeld = false; } };
  const context = {
    console: Object.fromEntries(['warn', 'error', 'log'].map(level => [level, (...args) => logs.push([level, ...args])])),
    PropertiesService: { getScriptProperties: () => propertyApi },
    CacheService: { getScriptCache: () => cacheApi },
    LockService: { getScriptLock: () => lock },
    Session: { getTemporaryActiveUserKey: () => 'test-client' },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (_, value) => [...crypto.createHash('sha256').update(value).digest()],
      getUuid: () => crypto.randomUUID(), formatDate: date => date.toISOString().slice(0, 10),
    },
    SpreadsheetApp: { openById: () => spreadsheet },
    Date, Map, Set, JSON, Number, String, Math,
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(__dirname + '/../Code.gs', 'utf8'), context);
  context.resourceLock_ = () => lock;
  context.securityEvent_ = () => {};
  context.getLinksForToken_ = () => ({ links: [{ id: 'l1', title: 'テストリンク', url: 'https://example.org/path?token=private#secret' }], categories: [] });
  return { context, props, cache, sheets, logs, writes, propertyApi, lock, isLocked: () => lockHeld };
}

test('special password issues only an audit token and returns no regular link data',()=>{const {context:c}=harness();const result=c.authenticateAdmin('K:audit-test-password',true,{supportsAuditLogin:true});assert.equal(result.role,'audit');assert.equal(result.links,undefined);assert(c.isSessionValid_('AUDIT',result.token));assert(!c.isSessionValid_('ADMIN',result.token));assert.throws(()=>c.requireAdmin_(result.token));assert(c.checkAdminAuditSession(result.token).ok)});
test('regular admin and visitor tokens cannot read activity logs',()=>{const {context:c}=harness();const admin=c.authenticateAdmin('normal-test-password',false,{browserId:'staff-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'});assert(c.isSessionValid_('ADMIN',admin.token));assert.throws(()=>c.getAdminActivityLogs({},admin.token));assert.throws(()=>c.getAdminActivityOverview(''));const visitor=crypto.randomUUID()+crypto.randomUUID();c.storeSession_('VISITOR',visitor,'yes');assert.throws(()=>c.requireAdminAudit_(visitor))});
test('wrong and equal passwords are rejected',()=>{const {context:c,props}=harness();assert.throws(()=>c.authenticateAdmin('wrong',false));props.set('LINK_CORE_SUPER_ADMIN_PASSWORD','normal-test-password');assert.throws(()=>c.authenticateAdmin('K:normal-test-password',true,{supportsAuditLogin:true}),/別の値/)});
test('audit password rotation invalidates existing audit sessions',()=>{const {context:c,props}=harness();const token=c.authenticateAdmin('K:audit-test-password',true,{supportsAuditLogin:true}).token;props.set('LINK_CORE_SUPER_ADMIN_PASSWORD','new-audit-password');assert(!c.isSessionValid_('AUDIT',token))});
test('logging uses token-bound actor, strips URL secrets, ignores extra fields and deduplicates',()=>{const {context:c,sheets}=harness();const token=c.authenticateAdmin('normal-test-password',false,{browserId:'staff-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'}).token;const id=crypto.randomUUID();const event={id,type:'link',linkId:'l1',browserId:'forged-browser',password:'never-store',message:'private-message'};c.recordAdminActivities([event,event],token);c.recordAdminActivities([event],token);const rows=sheets.get('AdminActivityLogs').rows;assert.equal(rows.length,3);assert.equal(rows[2][2],'staff-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');assert.equal(rows[2][7],'https://example.org/path');assert(!JSON.stringify(rows).includes('never-store'));assert(!JSON.stringify(rows).includes('private-message'));assert(!JSON.stringify(rows).includes(token))});
test('only valid event types and bounded batches are accepted',()=>{const {context:c}=harness();const t=c.authenticateAdmin('normal-test-password').token;assert.throws(()=>c.recordAdminActivities([{id:crypto.randomUUID(),type:'password'}],t));assert.throws(()=>c.recordAdminActivities(Array.from({length:31},()=>({})),t))});
test('activity pagination and filtering keep records distinct from visitor sheets',()=>{const {context:c,sheets}=harness();const admin=c.authenticateAdmin('normal-test-password',false,{browserId:'staff-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'}).token;for(let i=0;i<4;i++)c.recordAdminActivities(Array.from({length:30},(_,k)=>({id:crypto.randomUUID(),type:'click',target:'sideClickLogs-'+(i*30+k)})),admin);const audit=c.authenticateAdmin('K:audit-test-password',true,{supportsAuditLogin:true}).token;const first=c.getAdminActivityLogs({type:'click'},audit);assert.equal(first.logs.length,100);assert(first.hasMore);const second=c.getAdminActivityLogs({type:'click',beforeRow:first.nextCursor},audit);assert.equal(second.logs.length,20);assert(!second.hasMore);assert.equal(new Set([...first.logs,...second.logs].map(e=>e.id)).size,120);const matched=c.getAdminActivityLogs({query:'sideClickLogs-119'},audit);assert.equal(matched.logs.length,1);assert(!sheets.has('ClickLogs'));assert.throws(()=>c.getAdminActivityLogs({beforeRow:1},audit));assert.throws(()=>c.getAdminActivityLogs({start:'2026-12-01',end:'2026-01-01'},audit))});
test('audit logout invalidates audit only; login records are attributed to distinct sessions',()=>{const {context:c}=harness();const a=c.authenticateAdmin('K:audit-test-password',true,{supportsAuditLogin:true}).token,normal=c.authenticateAdmin('normal-test-password').token;c.logoutAdminAuditSession(a);assert(!c.isSessionValid_('AUDIT',a));assert(c.isSessionValid_('ADMIN',normal));assert.throws(()=>c.recordAdminActivities([],a))});
test('operation audit is explicitly a request and never records argument data',()=>{const {context:c,sheets}=harness();const t=c.authenticateAdmin('normal-test-password').token;c.requireAdmin_(t,'saveLink');const row=sheets.get('AdminActivityLogs').rows.at(-1);assert.equal(row[4],'operation');assert.equal(row[5],'操作要求');assert.equal(row[6],'saveLink')});

test('expired audit token cannot read data',()=>{const {context:c,cache}=harness();const t=c.authenticateAdmin('K:audit-test-password',true,{supportsAuditLogin:true}).token;const key='LINK_CORE_AUDIT_'+t;cache.set(key,cache.get(key).split(':')[0]+':1');assert.throws(()=>c.getAdminActivityLogs({},t));});
test('an existing session cannot rebind its activity to another browser',()=>{const {context:c,sheets}=harness();const t=c.authenticateAdmin('normal-test-password',false,{browserId:'staff-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'}).token;c.attachAdminActivitySession({browserId:'staff-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'},t);c.recordAdminActivities([{id:crypto.randomUUID(),type:'click',target:'sideChat'}],t);assert.equal(sheets.get('AdminActivityLogs').rows.at(-1)[2],'staff-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');});

test('legacy login page is not issued an audit token it would treat as a normal admin token',()=>{const {context:c,cache}=harness();assert.throws(()=>c.authenticateAdmin('K:audit-test-password',true),/未対応の古い版/);assert(![...cache.keys()].some(key=>key.startsWith('LINK_CORE_AUDIT_')));});
test('legacy normal-admin login still returns its links without an audit capability flag',()=>{const {context:c}=harness();const result=c.authenticateAdmin('normal-test-password',true);assert.equal(result.links.length,1);assert(c.isSessionValid_('ADMIN',result.token));assert(!c.isSessionValid_('AUDIT',result.token));});


test('audit password without K prefix does not issue an audit session',()=>{const {context:c,cache}=harness();assert.throws(()=>c.authenticateAdmin('audit-test-password',true,{supportsAuditLogin:true}),/管理者パスワードが違います/);assert(![...cache.keys()].some(k=>k.startsWith('LINK_CORE_AUDIT_')));});
test('K prefix is case-sensitive and a wrong prefixed password never falls back to normal admin login',()=>{const {context:c}=harness();assert.throws(()=>c.authenticateAdmin('k:audit-test-password',true,{supportsAuditLogin:true}));assert.throws(()=>c.authenticateAdmin('K:normal-test-password',true,{supportsAuditLogin:true}));assert.throws(()=>c.authenticateAdmin('K:',true,{supportsAuditLogin:true}));});
test('K prefix is stripped once, preserving a prefix in the actual secret if configured',()=>{const {context:c,props}=harness();props.set('LINK_CORE_SUPER_ADMIN_PASSWORD','K:inside-secret');const result=c.authenticateAdmin('K:K:inside-secret',true,{supportsAuditLogin:true});assert.equal(result.role,'audit');});

test('only super admin can rename a browser; history, search and overview use the label',()=>{
 const {context:c,sheets}=harness(),browserId='staff-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
 const normal=c.authenticateAdmin('normal-test-password',false,{browserId}).token;
 const audit=c.authenticateAdmin('K:audit-test-password',true,{supportsAuditLogin:true}).token;
 assert.throws(()=>c.setAdminActivityNickname(browserId,'新しい名前',normal));
 assert.throws(()=>c.setAdminActivityNickname(browserId,'新しい名前',''));
 const original=JSON.stringify(sheets.get('AdminActivityLogs').rows);
 c.setAdminActivityNickname(browserId,' 新しい名前 ',audit);
 assert.equal(c.getAdminActivityLogs({},audit).logs[0].name,'新しい名前');
 assert.equal(c.getAdminActivityLogs({query:'新しい名前'},audit).logs.length,1);
 assert.equal(c.getAdminActivityOverview(audit).admins[0].name,'新しい名前');
 assert.equal(JSON.stringify(sheets.get('AdminActivityLogs').rows),original);
 c.recordAdminActivities([{id:crypto.randomUUID(),type:'click',target:'sideChat'}],normal);
 assert(c.getAdminActivityLogs({},audit).logs.every(x=>x.name==='新しい名前'));
});
test('nickname validation rejects malformed IDs, blank, long and control-character names',()=>{
 const {context:c}=harness(),token=c.authenticateAdmin('K:audit-test-password',true,{supportsAuditLogin:true}).token;
 for(const [id,name] of [['../bad','名前'],['staff-valid-id','   '],['staff-valid-id','a'.repeat(25)],['staff-valid-id','a\nb']])assert.throws(()=>c.setAdminActivityNickname(id,name,token));
});

// Public, deterministic test fixtures only. Never substitute production credentials here.
const HASH_PROPERTY = 'LINK_CORE_SUPER_ADMIN_PASSWORD_HASH';
const PREVIOUS_HASH_PROPERTY = 'LINK_CORE_SUPER_ADMIN_PREVIOUS_PASSWORD_HASH';
const LEGACY_PROPERTY = 'LINK_CORE_SUPER_ADMIN_PASSWORD';
const AUDIT_PASSWORD_MISMATCH = '管理者アクティビティのパスワードが違います。';
const MIGRATION_SALT = '$2b$14$abcdefghijklmnopqrstuu';
const HASH_FIXTURES = Object.freeze({
  audit: '$2b$12$abcdefghijklmnopqrstuuJM6sFLPB9M/glosJfd.Q3jafjeDRMe2',
  normal: '$2b$12$abcdefghijklmnopqrstuupDlW1.c7ZmGyKDuZnOggVXI0AANqJYO',
  rotated: '$2b$12$abcdefghijklmnopqrstuuDt8vzQ3EdxZvu9peA/fWrnNdj0Bp1Vu',
  unicode: '$2b$12$abcdefghijklmnopqrstuuHyS519ecMRu2K.PP6.xF7/ysb1KqMzu',
  ascii: '$2b$12$abcdefghijklmnopqrstuu54EclbqC8XduEGLYgonKPRJ3bZnTXsi',
});
const auditLogin = (context, password) => context.authenticateAdmin('K:' + password, true, { supportsAuditLogin: true });

test('hash credentials issue an audit-only token and reject stale plaintext, wrong passwords and the stored hash', () => {
  const { context: c, props, logs } = harness();
  props.set(HASH_PROPERTY, HASH_FIXTURES.audit);
  const result = auditLogin(c, 'protected-audit-password');
  assert.equal(result.role, 'audit');
  assert.equal(result.links, undefined);
  assert(c.isSessionValid_('AUDIT', result.token));
  assert(!c.isSessionValid_('ADMIN', result.token));
  assert.throws(() => c.requireAdmin_(result.token));
  for (const value of ['audit-test-password', 'wrong-password', HASH_FIXTURES.audit]) assert.throws(() => auditLogin(c, value));
  assert.throws(() => c.authenticateAdmin('protected-audit-password', true, { supportsAuditLogin: true }));
  const output = JSON.stringify({ result, logs });
  assert(!output.includes('protected-audit-password'));
  assert(!output.includes(HASH_FIXTURES.audit));
});

test('previous and other wrong passwords receive the same error and never issue an audit session', () => {
  const { context: c, props, cache, logs } = harness();
  props.set(HASH_PROPERTY, HASH_FIXTURES.audit);
  props.set(PREVIOUS_HASH_PROPERTY, HASH_FIXTURES.rotated);
  const current = auditLogin(c, 'protected-audit-password');
  assert(current.ok);
  const tokensBefore = [...cache.keys()].filter(key => key.startsWith('LINK_CORE_AUDIT_'));
  assert.throws(() => auditLogin(c, 'rotated-audit-password'), error => error.message === AUDIT_PASSWORD_MISMATCH);
  for (const password of ['wrong-password', HASH_FIXTURES.rotated, 'audit-test-password']) {
    assert.throws(() => auditLogin(c, password), error => error.message === '管理者アクティビティのパスワードが違います。');
  }
  assert.deepEqual([...cache.keys()].filter(key => key.startsWith('LINK_CORE_AUDIT_')), tokensBefore);
  assert(c.isSessionValid_('AUDIT', current.token));
  const output = JSON.stringify({ current, logs });
  for (const secret of ['protected-audit-password', 'rotated-audit-password', HASH_FIXTURES.audit, HASH_FIXTURES.rotated]) {
    assert(!output.includes(secret));
  }
});

test('historical credentials do not affect the current credential or error', () => {
  const { context: c, props } = harness();
  props.set(HASH_PROPERTY, HASH_FIXTURES.audit);
  props.set(PREVIOUS_HASH_PROPERTY, HASH_FIXTURES.unicode);
  assert(auditLogin(c, 'protected-audit-password').ok);
  assert.throws(() => auditLogin(c, 'あ'.repeat(24)), error => error.message === AUDIT_PASSWORD_MISMATCH);
  assert.throws(() => auditLogin(c, 'あ'.repeat(24) + 'い'), error => error.message === '管理者アクティビティのパスワードが違います。');
  props.set(PREVIOUS_HASH_PROPERTY, HASH_FIXTURES.audit);
  assert(auditLogin(c, 'protected-audit-password').ok, 'the current password must take precedence over the previous record');
});

test('previous verifiers are not checked at login, including valid or malformed ones', () => {
  for (const previous of [null, '', 'invalid', HASH_FIXTURES.rotated, HASH_FIXTURES.rotated.replace('$12$', '$31$')]) {
    const { context: c, props } = harness();
    props.set(HASH_PROPERTY, HASH_FIXTURES.audit);
    if (previous !== null) props.set(PREVIOUS_HASH_PROPERTY, previous);
    let comparisons = 0;
    c.LINK_BASE_PASSWORD_CRYPTO_ = {
      ...c.LINK_BASE_PASSWORD_CRYPTO_,
      compareSync() { comparisons++; return false; },
    };
    assert.throws(() => auditLogin(c, 'rotated-audit-password'), error => error.message === '管理者アクティビティのパスワードが違います。');
    assert.equal(comparisons, 1, 'only the valid current record should reach bcrypt');
  }
});

test('blank, malformed and unsupported hash records fail closed before bcrypt and never use legacy plaintext', () => {
  const invalid = ['', ' ', 'not-a-hash', HASH_FIXTURES.audit.replace('$12$', '$09$'),
    HASH_FIXTURES.audit.replace('$12$', '$31$'), HASH_FIXTURES.audit.replace('$2b$', '$2a$'),
    HASH_FIXTURES.audit.slice(0, -1), HASH_FIXTURES.audit + '\n'];
  for (const value of invalid) {
    const { context: c, props } = harness();
    props.set(HASH_PROPERTY, value);
    let comparisons = 0;
    c.LINK_BASE_PASSWORD_CRYPTO_ = { ...c.LINK_BASE_PASSWORD_CRYPTO_, compareSync() { comparisons++; return true; } };
    assert.throws(() => auditLogin(c, 'audit-test-password'));
    assert.throws(() => c.installAdminAuditPasswordHash_(value, false));
    assert.equal(comparisons, 0, 'invalid hash must not invoke the expensive comparison');
    const admin = c.authenticateAdmin('normal-test-password').token;
    assert(c.isSessionValid_('ADMIN', admin));
  }
});

test('a configured hash with a missing crypto library cannot fall back to the legacy secret', () => {
  const { context: c, props } = harness();
  props.set(HASH_PROPERTY, HASH_FIXTURES.audit);
  c.LINK_BASE_PASSWORD_CRYPTO_ = undefined;
  assert.throws(() => auditLogin(c, 'audit-test-password'), /認証用ライブラリ/);
  assert.throws(() => auditLogin(c, 'protected-audit-password'), /認証用ライブラリ/);
  assert(c.authenticateAdmin('normal-test-password').ok);
});

test('bcrypt byte limits reject longer passwords instead of accepting the matching 72-byte prefix', () => {
  for (const [fixture, prefix, suffix] of [
    [HASH_FIXTURES.ascii, 'a'.repeat(72), 'b'],
    [HASH_FIXTURES.unicode, 'あ'.repeat(24), 'い'],
  ]) {
    const { context: c, props } = harness();
    props.set(HASH_PROPERTY, fixture);
    assert.equal(Buffer.byteLength(prefix, 'utf8'), 72);
    assert(auditLogin(c, prefix).ok);
    assert.throws(() => auditLogin(c, prefix + suffix));
  }
});

test('installing a verifier removes only legacy plaintext, preserves unrelated settings and never outputs credentials', () => {
  const { context: c, props, logs, writes, isLocked } = harness();
  props.set('UNRELATED_SETTING', 'keep-me');
  const result = c.installAdminAuditPasswordHash_(HASH_FIXTURES.audit, true, MIGRATION_SALT);
  assert.equal(result.ok, true);
  assert.equal(props.get(HASH_PROPERTY), HASH_FIXTURES.audit);
  const previousHash = props.get(PREVIOUS_HASH_PROPERTY);
  assert(/^\$2b\$14\$/.test(previousHash));
  assert(c.LINK_BASE_PASSWORD_CRYPTO_.compareSync('audit-test-password', previousHash));
  assert(!props.has(LEGACY_PROPERTY));
  assert.equal(props.get('LINK_CORE_ADMIN_PASSWORD'), 'normal-test-password');
  assert.equal(props.get('DAILY_CORE_SPREADSHEET_ID'), 'sheet-test');
  assert.equal(props.get('UNRELATED_SETTING'), 'keep-me');
  assert.deepEqual(writes.filter(write => write.operation === 'delete').map(write => write.key), [LEGACY_PROPERTY]);
  assert.deepEqual(writes.filter(write => write.operation === 'set').map(write => write.key).sort(),
    [HASH_PROPERTY, PREVIOUS_HASH_PROPERTY].sort());
  assert(writes.findIndex(write => write.key === PREVIOUS_HASH_PROPERTY) < writes.findIndex(write => write.key === HASH_PROPERTY));
  assert(writes.findIndex(write => write.key === HASH_PROPERTY) < writes.findIndex(write => write.operation === 'delete'));
  assert(writes.every(write => write.lockHeld));
  assert(!isLocked());
  const output = JSON.stringify({ result, logs });
  for (const secret of ['audit-test-password', 'protected-audit-password', HASH_FIXTURES.audit, previousHash]) assert(!output.includes(secret));
  assert(auditLogin(c, 'protected-audit-password').ok);
  assert.throws(() => auditLogin(c, 'audit-test-password'), error => error.message === AUDIT_PASSWORD_MISMATCH);
});

test('initial migration refuses invalid salts and missing, truncated or unchanged legacy credentials before writes', () => {
  for (const salt of [undefined, '', '$2b$12$abcdefghijklmnopqrstuu', '$2b$31$abcdefghijklmnopqrstuu', MIGRATION_SALT + '\n']) {
    const { context: c, props, writes, isLocked } = harness();
    assert.throws(() => c.installAdminAuditPasswordHash_(HASH_FIXTURES.audit, true, salt));
    assert.equal(writes.length, 0);
    assert.equal(props.get(LEGACY_PROPERTY), 'audit-test-password');
    assert(!isLocked());
  }
  for (const legacy of [null, '', 'あ'.repeat(25), 'protected-audit-password']) {
    const { context: c, props, writes, isLocked } = harness();
    if (legacy === null) props.delete(LEGACY_PROPERTY);
    else props.set(LEGACY_PROPERTY, legacy);
    assert.throws(() => c.installAdminAuditPasswordHash_(HASH_FIXTURES.audit, true, MIGRATION_SALT));
    assert.equal(writes.length, 0);
    assert(!props.has(HASH_PROPERTY));
    assert(!props.has(PREVIOUS_HASH_PROPERTY));
    assert(!isLocked());
  }
});

test('ordinary-admin password reuse is rejected by both installation and hash login', () => {
  const { context: c, props, writes, isLocked } = harness();
  assert.throws(() => c.installAdminAuditPasswordHash_(HASH_FIXTURES.normal, true, MIGRATION_SALT), /別の値/);
  assert(!props.has(HASH_PROPERTY));
  assert.equal(props.get(LEGACY_PROPERTY), 'audit-test-password');
  assert.equal(writes.length, 0);
  assert(!isLocked());
  props.set(HASH_PROPERTY, HASH_FIXTURES.normal);
  assert.throws(() => auditLogin(c, 'normal-test-password'), /別の値/);
  assert(c.authenticateAdmin('normal-test-password').ok);
});

test('initial setup refuses a present record, including blank/corrupt values, and cannot reset a later rotation', () => {
  for (const existing of ['', 'invalid', HASH_FIXTURES.audit, HASH_FIXTURES.rotated]) {
    const { context: c, props, writes, isLocked } = harness();
    props.set(HASH_PROPERTY, existing);
    assert.throws(() => c.installAdminAuditPasswordHash_(HASH_FIXTURES.audit, true), /すでに登録/);
    assert.equal(props.get(HASH_PROPERTY), existing);
    assert.equal(writes.length, 0);
    assert(!isLocked());
  }
});

test('initial setup checks its precondition after acquiring the shared lock', () => {
  const { context: c, props, writes, lock } = harness();
  const acquire = lock.acquire;
  lock.acquire = () => { props.set(HASH_PROPERTY, HASH_FIXTURES.rotated); acquire(); };
  assert.throws(() => c.installAdminAuditPasswordHash_(HASH_FIXTURES.audit, true), /すでに登録/);
  assert.equal(props.get(HASH_PROPERTY), HASH_FIXTURES.rotated);
  assert.equal(writes.length, 0);
});

test('migration and later rotation invalidate audit sessions while admin and visitor sessions remain valid', () => {
  const { context: c, props } = harness();
  const admin = c.authenticateAdmin('normal-test-password').token;
  const visitor = crypto.randomUUID() + crypto.randomUUID();
  // Keep this regression focused on session generations, not the separate downtime feature.
  c.requireVisitorTimeAllowed_ = () => {};
  c.storeSession_('VISITOR', visitor, c.visitorSessionGeneration_(), {
    parentAdminToken: admin, bindings: { LINK_CORE_VISITOR_BROWSER_: 'visitor-test-browser' },
  });
  assert(c.isSessionValid_('VISITOR', visitor));
  const legacyAudit = auditLogin(c, 'audit-test-password').token;
  c.installAdminAuditPasswordHash_(HASH_FIXTURES.audit, true, MIGRATION_SALT);
  assert(!c.isSessionValid_('AUDIT', legacyAudit));
  assert(c.isSessionValid_('ADMIN', admin));
  assert(c.isSessionValid_('VISITOR', visitor));
  const hashedAudit = auditLogin(c, 'protected-audit-password').token;
  c.installAdminAuditPasswordHash_(HASH_FIXTURES.rotated, false);
  assert.equal(props.get(PREVIOUS_HASH_PROPERTY), HASH_FIXTURES.audit);
  c.installAdminAuditPasswordHash_(HASH_FIXTURES.rotated, false);
  assert.equal(props.get(PREVIOUS_HASH_PROPERTY), HASH_FIXTURES.audit, 'repeating the same rotation must preserve the actual previous credential');
  assert(!c.isSessionValid_('AUDIT', hashedAudit));
  assert(c.isSessionValid_('ADMIN', admin));
  assert(c.isSessionValid_('VISITOR', visitor));
  assert.throws(() => auditLogin(c, 'protected-audit-password'), error => error.message === AUDIT_PASSWORD_MISMATCH);
  assert.throws(() => auditLogin(c, 'audit-test-password'), error => error.message === '管理者アクティビティのパスワードが違います。');
  assert(auditLogin(c, 'rotated-audit-password').ok);
  assert(!props.has(LEGACY_PROPERTY));
});

test('rotation during password comparison cannot issue a token using an unverified replacement credential', () => {
  const { context: c, props, cache } = harness();
  props.set(HASH_PROPERTY, HASH_FIXTURES.audit);
  const cryptoApi = c.LINK_BASE_PASSWORD_CRYPTO_;
  c.LINK_BASE_PASSWORD_CRYPTO_ = {
    ...cryptoApi,
    compareSync(password, hash) {
      const matches = cryptoApi.compareSync(password, hash);
      props.set(HASH_PROPERTY, HASH_FIXTURES.rotated);
      return matches;
    },
  };
  assert.throws(() => auditLogin(c, 'protected-audit-password'), /認証設定が更新/);
  assert(![...cache.keys()].some(key => key.startsWith('LINK_CORE_AUDIT_')));
  c.LINK_BASE_PASSWORD_CRYPTO_ = cryptoApi;
  assert(auditLogin(c, 'rotated-audit-password').ok);
});

test('the existing authentication rate limit stops further expensive hash comparisons', () => {
  const { context: c, props } = harness();
  props.set(HASH_PROPERTY, HASH_FIXTURES.audit);
  props.set(PREVIOUS_HASH_PROPERTY, HASH_FIXTURES.rotated);
  let comparisons = 0;
  c.LINK_BASE_PASSWORD_CRYPTO_ = {
    ...c.LINK_BASE_PASSWORD_CRYPTO_,
    compareSync() { comparisons++; return false; },
  };
  for (let i = 0; i < 5; i++) assert.throws(() => auditLogin(c, 'wrong-password'), /パスワードが違います/);
  assert.equal(comparisons, 5);
  assert.throws(() => auditLogin(c, 'protected-audit-password'), /試行回数が上限/);
  assert.equal(comparisons, 5);
});

test('failed previous or current verifier writes preserve the old credential and release the lock', () => {
  for (const [failingKey, failure] of [
    [PREVIOUS_HASH_PROPERTY, 'throw'], [PREVIOUS_HASH_PROPERTY, 'discard'],
    [HASH_PROPERTY, 'throw'], [HASH_PROPERTY, 'discard'],
  ]) {
    const { context: c, props, propertyApi, isLocked } = harness();
    const setProperty = propertyApi.setProperty;
    propertyApi.setProperty = function (key, value) {
      if (key === failingKey) {
        if (failure === 'throw') throw new Error('simulated write failure');
        return this;
      }
      return setProperty.call(this, key, value);
    };
    assert.throws(() => c.installAdminAuditPasswordHash_(HASH_FIXTURES.audit, true, MIGRATION_SALT));
    assert(!props.has(HASH_PROPERTY));
    assert.equal(props.has(PREVIOUS_HASH_PROPERTY), failingKey === HASH_PROPERTY);
    assert.equal(props.get(LEGACY_PROPERTY), 'audit-test-password');
    assert(!isLocked());
    assert(auditLogin(c, 'audit-test-password').ok);
  }
});

test('legacy cleanup failure does not report success or reactivate the old password', () => {
  for (const failure of ['throw', 'discard']) {
    const { context: c, props, propertyApi, logs, isLocked } = harness();
    const oldToken = auditLogin(c, 'audit-test-password').token;
    propertyApi.deleteProperty = function () {
      if (failure === 'throw') throw new Error('simulated cleanup failure containing ' + HASH_FIXTURES.audit);
      return this;
    };
    let failureMessage = '';
    assert.throws(() => c.installAdminAuditPasswordHash_(HASH_FIXTURES.audit, true, MIGRATION_SALT), error => {
      failureMessage = error.message;
      return /旧パスワードの削除/.test(error.message);
    });
    assert.equal(props.get(HASH_PROPERTY), HASH_FIXTURES.audit);
    assert.equal(props.get(LEGACY_PROPERTY), 'audit-test-password');
    assert(!c.isSessionValid_('AUDIT', oldToken));
    assert.throws(() => auditLogin(c, 'audit-test-password'));
    assert(auditLogin(c, 'protected-audit-password').ok);
    assert(!isLocked());
    assert(!JSON.stringify({ failureMessage, logs }).includes(HASH_FIXTURES.audit));
  }
});

test('a main browser needs a matching device and explicit owner approval, revoked sessions stay revoked',()=>{
  const {context:c,propertyApi,props}=harness();
  propertyApi.getKeys=()=>Array.from(props.keys());
  const id='staff-'+'a'.repeat(32), secret=crypto.randomBytes(32).toString('hex');
  const admin=c.authenticateAdmin('normal-test-password',false,{browserId:id,identityId:id}).token;
  const sub=c.authenticateAdmin('normal-test-password',false,{browserId:'staff-'+'b'.repeat(32),identityId:id}).token;
  const owner=auditLogin(c,'audit-test-password').token;
  const access=(operation,t=admin,key=secret)=>c.adminAuditAccess({operation,id,secret:key},t);
  const manage=(operation,serial,t=owner)=>c.manageAuditBrowsers({operation,id,serial},t);
  assert.throws(()=>manage('preview'));
  assert.throws(()=>access('request',sub));
  assert.throws(()=>access('open'));
  const request=access('request');
  assert.throws(()=>manage('preview','',admin));
  const preview=manage('preview');
  assert.equal(request.code,preview.code);
  assert.throws(()=>manage('grant','stale'));
  manage('grant',preview.serial);
  assert.equal(access('status',admin,'f'.repeat(64)).allowed,false);
  assert.throws(()=>c.deskRequire_(admin,'edit'));
  assert.equal(access('status').staffAccess.features.length,33);
  c.deskRequire_(admin,'edit');
  assert.throws(()=>c.deskRequire_(sub,'edit'));
  assert.throws(()=>access('open',sub));
  assert.throws(()=>access('open',admin,'f'.repeat(64)));
  const session=access('open');
  assert.ok(c.checkAdminAuditSession(session.token).delegated);
  assert.ok(c.getAdminActivityOverview(session.token));
  assert.throws(()=>manage('list','',session.token));
  assert.throws(()=>c.reviewAdmin({operation:'status',device:secret},session.token));
  const list=manage('list').items;
  assert.equal(list.length,1);
  assert.equal(list[0].id,id);
  assert.ok(!JSON.stringify([...props]).includes(secret));
  assert.throws(()=>manage('revoke','stale'));
  manage('revoke',list[0].serial);
  assert.throws(()=>c.deskRequire_(admin,'edit'));
  assert.throws(()=>c.getAdminActivityOverview(session.token));
  access('request');
  manage('grant',manage('preview').serial);
  assert.throws(()=>c.checkAdminAuditSession(session.token));
  const next=access('open');
  c.logoutCurrentSession(admin);
  assert.throws(()=>c.checkAdminAuditSession(next.token));
  const again=c.authenticateAdmin('normal-test-password',false,{browserId:id,identityId:id}).token;
  assert.throws(()=>c.deskRequire_(again,'edit'));
  assert.equal(access('request',again).staffAccess.features.length,33);
  c.deskRequire_(again,'edit');
  const active=access('open',again);
  props.set(LEGACY_PROPERTY,'rotated');
  assert.throws(()=>c.checkAdminAuditSession(active.token));
  assert.throws(()=>access('open',again));
});

function linkedAuditFixture(){
  const h=harness(),c=h.context;
  h.propertyApi.getKeys=()=>Array.from(h.props.keys());
  const mainId='staff-'+'a'.repeat(32),subId='staff-'+'b'.repeat(32),otherId='staff-'+'c'.repeat(32);
  const mainSecret='a'.repeat(64),subSecret='b'.repeat(64);
  const login=(browserId,identityId=browserId)=>c.authenticateAdmin('normal-test-password',false,{browserId,identityId}).token;
  const main=login(mainId),sub=login(subId,mainId),other=login(otherId);
  const owner=auditLogin(c,'audit-test-password').token;
  const access=(operation,linked=false,extra={})=>c.adminAuditAccess({operation,id:linked?subId:mainId,secret:linked?subSecret:mainSecret,...extra},linked?sub:main);
  const grantMain=()=>{
    access('request');
    const preview=c.manageAuditBrowsers({operation:'preview',id:mainId},owner);
    c.manageAuditBrowsers({operation:'grant',id:mainId,serial:preview.serial},owner);
  };
  const grantSub=()=>{
    const request=access('request',true),pending=access('linkedList').pending.find(r=>r.id===subId);
    assert.equal(request.code,pending.code);
    access('linkedGrant',false,{target:subId,serial:pending.serial});
  };
  return {...h,c,mainId,subId,otherId,mainSecret,subSecret,main,sub,other,owner,access,grantMain,grantSub,login};
}

test('a sub browser can grant itself independent access using the highest administrator password',()=>{
  const {c,access,mainId,subId,owner,props,cache,main,sub,login}=linkedAuditFixture();
  const before=[...cache.keys()].filter(k=>k.startsWith('LINK_CORE_AUDIT_')).length;
  assert.throws(()=>access('selfGrant',true,{password:'wrong'}));
  assert.equal(access('status',true).allowed,false);
  assert.equal(props.has('LB_AUDIT_GRANT_V1_'+subId),false);
  assert.throws(()=>c.deskRequire_(sub,'edit'));
  const approval=access('selfGrant',true,{password:'audit-test-password'});
  assert.equal(approval.independent,true);
  assert.equal(approval.fullAccess,true);
  const features=c.staffOwnerDesk({operation:'status'},sub).features;
  assert.equal(features.length,33);
  c.deskRequire_(sub,features);
  assert.throws(()=>c.deskRequire_(main,'edit'));
  assert.throws(()=>c.deskRequire_(login(subId,mainId),'edit'));
  assert.equal(access('status',true).allowed,true);
  assert.equal(props.has('LB_AUDIT_GRANT_V1_'+mainId),false);
  assert.equal([...cache.keys()].filter(k=>k.startsWith('LINK_CORE_AUDIT_')).length,before);
  const session=access('open',true);
  assert(c.checkAdminAuditSession(session.token).delegated);
  assert.throws(()=>access('open',true,{secret:'f'.repeat(64)}));
  assert.throws(()=>access('linkedList',true));
  const grant=c.manageAuditBrowsers({operation:'list'},owner).items.find(r=>r.id===subId);
  c.manageAuditBrowsers({operation:'revoke',id:subId,serial:grant.serial},owner);
  assert.throws(()=>c.deskRequire_(sub,'edit'));
  assert.throws(()=>c.checkAdminAuditSession(session.token));
});

test('independently authorized subs survive main revocation but lose access on unlink or password rotation',()=>{
  const {c,access,grantMain,mainId,owner,props}=linkedAuditFixture();
  grantMain();access('selfGrant',true,{password:'audit-test-password'});
  const a=access('open',true);
  const grant=c.manageAuditBrowsers({operation:'list'},owner).items.find(r=>r.id===mainId);
  c.manageAuditBrowsers({operation:'revoke',id:mainId,serial:grant.serial},owner);
  assert(c.checkAdminAuditSession(a.token).ok);
  access('unlink',true);
  assert.throws(()=>c.checkAdminAuditSession(a.token));
  access('selfGrant',true,{password:'audit-test-password'});
  const b=access('open',true);
  props.set(LEGACY_PROPERTY,'rotated');
  assert.throws(()=>c.checkAdminAuditSession(b.token));
});

test('linked browsers require main approval and their own secret before audit access',()=>{
  const {c,access,grantMain,grantSub,subId,mainId,mainSecret,subSecret,main,sub,other,props}=linkedAuditFixture();
  assert.equal(access('request',true).linked,true);
  assert.throws(()=>access('open',true));
  grantMain();
  const request=access('request',true);
  assert.match(request.code,/^[A-F0-9]{8}$/);
  assert.equal(access('status',true).allowed,false);
  assert.throws(()=>access('open',true));
  assert.throws(()=>access('linkedList',true));
  assert.throws(()=>access('linkedGrant',false,{target:subId,serial:'stale'}));
  assert.throws(()=>c.adminAuditAccess({operation:'linkedList',id:mainId,secret:mainSecret},other));
  assert.throws(()=>c.adminAuditAccess({operation:'open',id:subId,secret:subSecret},main));
  grantSub();
  assert.equal(access('status',true).allowed,true);
  assert.equal(access('linkedList').pending.length,0);
  assert.equal(access('linkedList').approved.length,1);
  assert.throws(()=>access('open',true,{secret:mainSecret}));
  const session=access('open',true);
  assert(c.checkAdminAuditSession(session.token).delegated);
  assert(c.getAdminActivityOverview(session.token));
  assert.throws(()=>c.manageAuditBrowsers({operation:'list'},session.token));
  assert.throws(()=>c.reviewAdmin({operation:'status',device:subSecret},session.token));
  assert(!JSON.stringify([...props]).includes(subSecret));
  assert(c.isSessionValid_('ADMIN',sub));
});

test('main revocation and reapproval invalidate all old linked grants and sessions',()=>{
  const {c,access,grantMain,grantSub,owner,mainId}=linkedAuditFixture();
  grantMain();grantSub();
  const session=access('open',true);
  const serial=c.manageAuditBrowsers({operation:'list'},owner).items.find(r=>r.id===mainId).serial;
  c.manageAuditBrowsers({operation:'revoke',id:mainId,serial},owner);
  assert.equal(access('status',true).allowed,false);
  assert.throws(()=>c.getAdminActivityOverview(session.token));
  grantMain();
  assert.throws(()=>access('open',true));
  grantSub();
  assert.throws(()=>c.checkAdminAuditSession(session.token));
  assert(c.checkAdminAuditSession(access('open',true).token).ok);
});

test('sub revocation, unlinking and parent-login logout invalidate linked audit sessions',()=>{
  const {c,access,grantMain,grantSub,subId,sub}=linkedAuditFixture();
  grantMain();grantSub();
  const a=access('open',true),serial=access('linkedList').approved[0].serial;
  assert.throws(()=>access('linkedRevoke',false,{target:subId,serial:'stale'}));
  access('linkedRevoke',false,{target:subId,serial});
  assert.throws(()=>c.checkAdminAuditSession(a.token));
  grantSub();
  const b=access('open',true);
  access('unlink',true);
  assert.throws(()=>c.checkAdminAuditSession(b.token));
  grantSub();
  const d=access('open',true);
  c.logoutCurrentSession(sub);
  assert.throws(()=>c.checkAdminAuditSession(d.token));
});

test('expired, replaced and wrong-main sub requests cannot be approved',()=>{
  const {c,access,grantMain,subId,subSecret,cache,mainId,otherId,login}=linkedAuditFixture();
  grantMain();access('request',true);
  const key='LB_AUDIT_LINKED_REQUEST_V1_'+mainId;
  const pending=JSON.parse(cache.get(key));
  pending[0].expiresAt=1;cache.set(key,JSON.stringify(pending));
  assert.equal(access('linkedList').pending.length,0);
  assert.throws(()=>access('linkedGrant',false,{target:subId,serial:pending[0].serial}));
  access('request',true);
  const current=access('linkedList').pending[0];
  assert.notEqual(current.serial,pending[0].serial);
  access('linkedGrant',false,{target:subId,serial:current.serial});
  const wrong=login(subId,otherId);
  assert.equal(c.adminAuditAccess({operation:'status',id:subId,secret:subSecret},wrong).allowed,false);
  assert.throws(()=>c.adminAuditAccess({operation:'open',id:subId,secret:subSecret},wrong));
});

function staffFixture(){
  const h=harness(),c=h.context;
  c.SpreadsheetApp.create=()=>({getId:()=> 'private'});
  c.SpreadsheetApp.flush=()=>{};
  const book=c.SpreadsheetApp.openById('private'),insert=book.insertSheet;
  book.insertSheet=n=>{const sheet=insert(n);sheet.appendRow=row=>sheet.rows.push(row);return sheet;};
  const owner=auditLogin(c,'audit-test-password').token;
  const login=key=>c.authenticateAdmin('normal-test-password',true,{
    browserId:'staff-'+'0'.repeat(32),identityId:'staff-'+'0'.repeat(32),staffDevice:key.repeat(64)
  });
  const a=login('a'),b=login('b');
  const rpc=(token,operation,params={})=>c.staffOwnerDesk({operation,...params},token);
  const id=c.deskMemberId_(a.token);
  const save=(features,revision=0)=>rpc(owner,'save',{id,features,revision});
  return {...h,c,a,b,owner,login,rpc,id,save};
}
test('fresh admins can view links and reach the owner, no other shared admin APIs',()=>{
  const {c,a,rpc,owner,cache,props}=staffFixture(),t=a.token;
  assert.equal(a.links.length,1);
  assert.equal(a.staffAccess.features.length,0);
  assert.equal(rpc(t,'read').messages.length,0);
  assert.equal(rpc(owner,'list').people.length,2);
  assert.throws(()=>rpc(t,'list'));
  assert.throws(()=>rpc(t,'save',{features:['edit']}));
  assert.throws(()=>rpc(t,'broadcast',{action:'list'}));
  assert.throws(()=>rpc('', 'list'));
  assert.equal(c.getChatRealtimeSession(t).enabled,false);
  assert.equal(c.getLinks(t).staffAccess.features.length,0);
  assert.equal(JSON.stringify([...cache,...props]).includes('a'.repeat(64)),false);
  for(const fn of [
    ()=>c.getStaffChatMessages(t),()=>c.getStaffChatPresence(t),()=>c.sendStaffChatMessage('test',t),
    ()=>c.getChatMessages(t),()=>c.sendChatMessage('test',t),()=>c.visitorDirectChatProxy({operation:'list'},t),
    ()=>c.getVisitorDirectory({},t),()=>c.getLinkReports(t),()=>c.getClickLogs(t),()=>c.getTrash(t),
    ()=>c.saveLink({},t),()=>c.deleteLink('l1',t),()=>c.setVisitorBan('visitor01',true,t),
    ()=>c.logoutAllBrowsers(t),()=>c.getLogDashboard(t),()=>c.getVisitorLoginLogs(t),
    ()=>c.uploadBgmMp3('',t),()=>c.authenticateMemo('test',t),()=>c.getSecurityEvents(t),
    ()=>c.adminLoginSupport('visitor01','read','','',t),()=>c.authenticateVisitorFromAdmin('a','b',t)
  ])assert.throws(fn,/この機能は許可/);
});
test('same chat code and same name never mix owner conversations, unread state, or grants',()=>{
  const {c,a,b,owner,rpc,id,save,login}=staffFixture();
  const draft={requestId:crypto.randomUUID(),name:'同じ名前',message:'=1+1'};
  rpc(a.token,'send',draft);rpc(a.token,'send',draft);
  rpc(b.token,'send',{...draft,message:'another'});
  assert.equal(rpc(owner,'list').people.filter(p=>p.unread).length,2);
  assert.throws(()=>rpc(b.token,'read',{id}));
  const room=rpc(owner,'read',{id});
  assert.equal(room.messages.length,1);assert.equal(room.messages[0].body,draft.message);
  assert.equal(rpc(owner,'list').people.filter(p=>p.unread).length,1);
  rpc(owner,'send',{id,requestId:crypto.randomUUID(),message:'返信'});
  assert.ok(rpc(a.token,'status').unread);
  assert.ok(!rpc(b.token,'status').unread);
  assert.equal(rpc(a.token,'read').messages.at(-1).body,'返信');
  assert.equal(rpc(b.token,'read').messages.length,1);
  assert.throws(()=>save(['owner']));
  save(['edit','clicks']);
  assert.throws(()=>save(['staff'],0));
  assert.throws(()=>c.deskRequire_(a.token,['clicks','purge']));
  c.deskRequire_(a.token,'edit');
  assert.throws(()=>c.deskRequire_(a.token,'remove'));
  assert.throws(()=>c.deskRequire_(b.token,'edit'));
  const next=login('a');c.deskRequire_(next.token,'clicks');
  assert.equal(rpc(next.token,'read').messages.length,2);
  save([],1);
  assert.throws(()=>c.deskRequire_(a.token,'edit'));
  assert.throws(()=>c.deskRequire_(next.token,'clicks'));
  assert.equal(rpc(a.token,'status').features.length,0);
  c.logoutCurrentSession(a.token);
  assert.throws(()=>rpc(a.token,'read'));
});
test('grants for add and edit use the actual row, and partial grants never issue a broad chat credential',()=>{
  const {c,a,save,rpc,owner,id}=staffFixture();
  const t=a.token;
  c.ensureSheet_=()=>({getLastRow:()=>2,getLastColumn:()=>2,getRange:()=>({getDisplayValues:()=>[['l1']],getValues:()=>[['l1','']]})});
  c.getColumnMap_=()=>({ID:1});
  c.normalizeUrl_=v=>v;
  const input={title:'sample',url:'https://example.org',id:'l1'};
  save(['add']);
  assert.throws(()=>c.saveLink(input,t),/許可されていません/);
  save(['edit','staff'],1);
  assert.throws(()=>c.saveLink({...input,id:crypto.randomUUID()},t),/許可されていません/);
  assert.equal(c.getChatRealtimeSession(t).enabled,false);
  assert.throws(()=>rpc(owner,'save',{id,features:['__proto__'],revision:2}));
  const profile=c.deskProfile_({histories:{clicks:{},logins:{},reports:{}},warning:{},clickActivity:{}},t);
  assert.equal(Object.keys(profile.histories).length,0);
  assert.equal(profile.warning,undefined);
});


const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const code = fs.readFileSync(require('node:path').join(__dirname, '..', 'Code.gs'), 'utf8');
function functionSource(name) {
  const start = code.indexOf('function ' + name + '(');
  assert.ok(start >= 0, name);
  const end = code.indexOf('\n}', start);
  assert.ok(end > start, name);
  return code.slice(start, end + 2);
}

test('identity recovery needs a current code and administrator approval, then revokes old DM sessions', () => {
  const values = new Map(), properties = new Map(), calls = [];
  const browserId = 'browser-12345678';
  const oldInbox = 'dm_' + 'a'.repeat(64), newInbox = 'dm_' + 'b'.repeat(64);
  let savedInbox = oldInbox, admin = false;
  const context = {
    Date, JSON, CacheService:{getScriptCache:()=>({
      put:(key,value)=>values.set(key,value), get:key=>values.get(key)||null,
      remove:key=>values.delete(key)
    })},
    PropertiesService:{getScriptProperties:()=>({
      getProperty:key=>properties.get(key)||null,
      setProperty:(key,value)=>properties.set(key,value)
    })},
    Utilities:{getUuid:()=> '12345678-1234-1234-1234-123456789abc'},
    requireAdmin_:()=>{if(!admin)throw Error('管理者ログインが必要です。')},
    securityEvent_:()=>{},
    supabaseChatRequest_:(method,path,payload)=>{
      calls.push({method,path,payload});
      if(method==='get')return [{inbox:savedInbox}];
      if(method==='patch' && path.includes('inbox=eq.'+savedInbox)){
        savedInbox=payload.inbox;return [{inbox:savedInbox}];
      }
      return [];
    }
  };
  vm.createContext(context);
  for(const name of ['createVisitorIdentityRecovery_','visitorIdentityRecovery_',
    'getVisitorIdentityRecovery','approveVisitorIdentityRecovery','visitorDmSessionCurrent_']) {
    vm.runInContext(functionSource(name), context);
  }
  const code1=context.createVisitorIdentityRecovery_(browserId,newInbox);
  assert.match(code1,/^[0-9a-f]{32}$/);
  assert.throws(()=>context.getVisitorIdentityRecovery(code1),/管理者ログイン/);
  assert.throws(()=>context.approveVisitorIdentityRecovery(code1),/管理者ログイン/);
  assert.equal(savedInbox,oldInbox);
  admin=true;
  assert.equal(context.getVisitorIdentityRecovery(code1).browserId,browserId);
  values.set('LINK_CORE_VISITOR_DM_VERSION_old-token','initial');
  assert.equal(context.visitorDmSessionCurrent_(browserId,'old-token'),true);
  assert.equal(context.approveVisitorIdentityRecovery(code1).ok,true);
  assert.equal(savedInbox,newInbox);
  assert.equal(context.visitorDmSessionCurrent_(browserId,'old-token'),false);
  assert.equal(calls.at(-1).method,'patch');
  assert.throws(()=>context.approveVisitorIdentityRecovery(code1),/期限が切れました/);
  assert.throws(()=>context.getVisitorIdentityRecovery('x'.repeat(32)),/復旧コード/);
});

test('a mismatched identity denies login and emits only a short-lived recovery code', () => {
  const cache = new Map();
  const context = {
    Date, JSON,
    CacheService:{getScriptCache:()=>({put:(key,value)=>cache.set(key,value),get:key=>cache.get(key)})},
    Utilities:{getUuid:()=> '12345678-1234-1234-1234-123456789abc'},
    isVisitorBanned_:()=>false, requireVisitorTimeAllowed_:()=>{},
    supabaseChatMode_:()=> 'supabase', privateChatBrowserId_:()=> 'dm_'+'b'.repeat(64),
    supabaseChatRequest_:()=>false, securityEvent_:()=>{}, storeSession_:()=>{throw Error('login must be denied')}
  };
  vm.createContext(context);
  vm.runInContext(functionSource('createVisitorIdentityRecovery_'),context);
  vm.runInContext(functionSource('createVisitorSession_'),context);
  assert.throws(()=>context.createVisitorSession_('browser-12345678','new-secret'),
    /復旧コード: 12345678123412341234123456789abc/);
  const request=JSON.parse(cache.get('LINK_CORE_IDENTITY_RECOVERY_12345678123412341234123456789abc'));
  assert.equal(request.browserId,'browser-12345678');
  assert.equal(request.inbox,'dm_'+'b'.repeat(64));
});

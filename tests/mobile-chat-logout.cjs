const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const source = read('Code.gs');
const logout = source.match(/^function logoutAllBrowsers\([^]*?^}/m)[0];
const props = new Map([['gen','original'],['LINK_CORE_ADMIN_PASSWORD','test']]);
const device = {features:['staff'],revision:1};
const handles = new Map();
let seq = 0;
const ctx = {
  PropertiesService:{getScriptProperties:()=>({
    getProperty:k=>props.get(k), setProperty:(k,v)=>props.set(k,v), deleteProperty:k=>props.delete(k)
  })},
  Utilities:{
    getUuid:()=>String(++seq),
    computeHmacSha256Signature:(value,key)=>require('node:crypto').createHmac('sha256',key).update(value).digest(),
    base64EncodeWebSafe:buf=>buf.toString('base64url')
  },
  LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
  CacheService:{getScriptCache:()=>({removeAll(){}})},
  SESSION_GENERATION_PROPERTY:'gen', sessionGeneration_:()=>props.get('gen'),
  DESK_BINDING_:'staff', deskBinding_:()=>({staff:'device'}),deskMember_:()=>device,
  deskMemberId_:()=> 'device', validStaffBrowserId_:()=>true,
  activityActor_:()=>({identityId:'self',browserId:'app'}),reviewLock_:fn=>fn(),
  requireAdmin_:token=>assert.equal(token,props.get('gen')),
  storeSession_:(role,handle,generation)=>handles.set(handle,generation),
  getStaffChatMessages:(handle,id)=>{
    assert.equal(handles.get(handle),props.get('gen'));
    assert.equal(id,'self');
    return {ok:true};
  }
};
vm.runInNewContext(logout+'\n'+read('StaffMobile.gs'),ctx);
const call = op => ctx.staffMobileChat({op,token:props.get('gen'),proof:'a'.repeat(64),
  identityId:'self',browserId:'app',room:''});
for (let i=0;i<2;i++) {
  assert.ok(call('enroll').ok);
  for(let j=0;j<2;j++) {
    const previous = props.get('gen');
    ctx.logoutAllBrowsers(previous);
    assert.notEqual(previous,props.get('gen'));
    assert.ok(call('status').ok);
    assert.ok(call('read').ok);
  }
  call('logout');
  assert.throws(()=>call('status'),/再ログイン/);
}
call('enroll');
device.revision++;
assert.throws(()=>call('read'),/再ログイン/);
call('enroll');
props.set('LINK_CORE_ADMIN_PASSWORD','changed');
assert.throws(()=>call('read'),/再ログイン/);
console.log('PASS bulk browser logout preserves mobile chat only while approved');

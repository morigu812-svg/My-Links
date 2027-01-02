const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const read = f => fs.readFileSync(f,'utf8');
const gas = read('Code.gs'), js = read('admin-page.js');
const logs = [{browserId:'browser123',lastSeen:1},{browserId:'browser456',lastSeen:2}];
let checks = 0;
const c = {
  isSessionValid_:()=>true,
  CacheService:{getScriptCache:()=>({get:()=>logs[0].browserId})},
  visitorOnlineSnapshot_:(t,b,a,include)=>include?{count:2,logs}:{count:2},
  requireAdmin_:(token,method,feature)=>{assert.equal(feature,'directory');if(token!=='admin')throw Error('denied')},
  visitorAccessSpreadsheet_:()=>({}),
  getClickBrowserNames_:()=>new Map(logs.map(row=>[row.browserId,'同名'])),
  visitorDirectChatProxy:(params,token)=>{
    assert.equal(token,'admin');
    assert.equal(params.operation,'presence');
    assert.equal(params.browser,'browser456');
    checks++;
    return {online:true};
  }
};
vm.runInNewContext(gas.slice(gas.indexOf('function pulseVisitorOnline('),gas.indexOf('function visitorOnlineSnapshot_(')),c);
assert.deepEqual(c.pulseVisitorOnline(true,'visitor',true),{count:2});
assert.throws(()=>c.getOnlineVisitors({toolbar:true},'visitor'),/denied/);
assert(!read('index.html').includes('visitorPresencePanel'));
assert(read('admin.html').includes('visitorPresencePanel'));
let calls=0, menu, openId;
const node={},ui={
  adminSession:{getItem:()=>'admin'},ADMIN_TOKEN_KEY:'token',canUse:()=>true,$:()=>node,
  window:{createPresenceMenu:(prefix,make)=>result=>{menu=result.logs.map(make)},
    createVisitorDirectChat:request=>request},
  visitorProfileShortcut:(log,valid)=>({addEventListener(){},click(){if(valid())openId=log.browserId}}),
  serverCall:async(method,args)=>{calls++;return c[method](args,'admin')}
};
const start=js.indexOf('  const updateOnlineVisitors =');
vm.runInNewContext(js.slice(start,js.indexOf('    refreshOnlineList:',start))+'});this.send=adminVisitorDirectChat;',ui);
(async()=>{
  const response=await ui.send({operation:'presence',browser:'browser456'});
  assert.equal(response.online,true);
  assert.equal(calls,1);
  assert.equal(checks,1);
  assert.equal(node.textContent,'利用者 2人');
  menu[1].click();
  assert.equal(openId,'browser456');
  await ui.refreshOnlineVisitors();
  assert.equal(checks,1);
  console.log('PASS: admin-only roster, single DM request and profile shortcut by ID');
})();

const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const gas = fs.readFileSync('Code.gs','utf8');
const js = fs.readFileSync('index-page.js','utf8');
const logs = [{browserId:'browser123',lastSeen:'private'}, {browserId:'browser456'}];
let checks = 0;
const c = {
  isSessionValid_:()=>true,
  CacheService:{getScriptCache:()=>({get:()=>logs[0].browserId,getAll:()=>({}),putAll(){}})},
  visitorOnlineSnapshot_:()=>({count:2,logs}),
  visitorAccessSpreadsheet_:()=>({getSheetByName:()=>({getLastRow:()=>2,getRange:()=>({
    getDisplayValues:()=>[['browser123','school','filter','','','','Alice']]
  })})}),
  visitorDirectChatProxy:(params,token)=>{
    assert.equal(token,'session');
    assert.equal(params.operation,'presence');
    checks++;
    return {online:true};
  }
};
vm.runInNewContext(gas.slice(gas.indexOf('function pulseVisitorOnline('),gas.indexOf('function getOnlineVisitors(')),c);
const node = {};
let calls = 0, status, people;
const ui = {
  visitorToken:'session', visitorDowntimeDialog:{open:false}, $:()=>node,
  viewerDirectChat:{presenceTarget:()=>3, showPresence:(target,online)=>{status=[target,online]}},
  call:async(method,...args)=>{calls++;return c[method](...args)},
  updateVisitorMenu:result=>{people=result.people}
};
const start=js.indexOf('let visitorOnlineBusy');
vm.runInNewContext(js.slice(start,js.indexOf('setInterval(',start)),ui);
(async()=>{
  await ui.refreshVisitorOnline(true);
  assert.equal(calls,1);
  assert.equal(checks,1);
  assert.deepEqual(status,[3,true]);
  assert.deepEqual(JSON.parse(JSON.stringify(people)),[{name:'Alice',self:true},{name:'利用者',self:false}]);
  assert.match(node.textContent,/2人/);
  ui.viewerDirectChat.presenceTarget=()=>null;
  await ui.refreshVisitorOnline(true);
  assert.equal(checks,1);
  console.log('PASS: combined presence, public names only, no DM heartbeat outside chat');
})();

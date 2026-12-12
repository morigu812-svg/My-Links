const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const code=read('chat-device-notifications.js');
const flush=async()=>{for(let i=0;i<10;i++)await Promise.resolve()};
function harness(role='admin',permission='default',storage=new Map()){
 let context={token:'token-a',identity:'browser-123456'},viewing=false,refreshes=[],shown=[],opened=[],requests=0,closed=0;
 const events={},nodes=new Map();
 const node=id=>{if(!nodes.has(id))nodes.set(id,{checked:false,disabled:false,open:false,textContent:'',events:{},addEventListener(k,f){this.events[k]=f},showModal(){this.open=true},close(){this.open=false}});return nodes.get(id)};
 const document={getElementById:node,addEventListener(){}},window={addEventListener(k,f){events[k]=f}};
 const Notification={permission,async requestPermission(){requests++;return this.permission='granted'}};
 const serviceWorker={addEventListener(k,f){events[k]=f},async getRegistration(){return registration}};
 const registration={active:{},async showNotification(title,opts){shown.push({title,...opts})},async getNotifications(){return [{close(){closed++}}]}};
 const localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 new Function('window','document','navigator','Notification','localStorage','location','URL',code)(window,document,{serviceWorker},Notification,localStorage,{href:'https://lb.example/index.html'},URL);
 const api=window.LinkBaseChatDeviceNotifications.create({role,getContext:()=>context,refresh:c=>refreshes.push(c),viewing:()=>viewing,onOpen:c=>opened.push(c)});
 return {api,node,events,shown,opened,refreshes,Notification,serviceWorker,storage,requests:()=>requests,closed:()=>closed,setContext:c=>context=c,setViewing:v=>viewing=v,async toggle(c,on){const n=node('lbDeviceChat-'+c);n.checked=on;n.events.change();await flush()}};
}
async function run(){
 const a=harness();
 a.node('lbDeviceChatSettings').events.click();
 assert.equal(a.node('lbDeviceChat-staff').checked,false);
 assert.equal(a.node('lbDeviceChat-personal').checked,false);
 assert.equal(a.requests(),0,'no permission prompt on load/open');
 a.api.observe('staff','token-a',{count:10});assert.equal(a.shown.length,0);
 await a.toggle('staff',true);assert.equal(a.requests(),1);assert.equal(a.api.enabled('staff'),true);assert.equal(a.api.enabled('personal'),false);
 a.api.observe('staff','token-a',{count:10});await flush();assert.equal(a.shown.length,0,'old unread baseline');
 a.api.observe('staff','token-a',{count:11});await flush();assert.equal(a.shown.length,1);assert.equal(a.shown[0].data.channel,'staff');
 a.api.observe('staff','token-a',{count:11});a.api.observe('staff','token-a',{count:9});await flush();assert.equal(a.shown.length,1);
 a.setViewing(true);a.api.observe('staff','token-a',{count:10});await flush();assert.equal(a.shown.length,1);a.setViewing(false);
 a.api.observe('staff','token-a',{count:11});await flush();assert.equal(a.shown.length,2);
 await a.toggle('personal',true);assert.equal(a.requests(),1);
 a.api.observe('personal','token-a',{ids:['old']});a.api.observe('personal','token-a',{ids:['old','new-id']});await flush();
 assert.equal(a.shown.length,3);assert.equal(a.shown[2].data.role,'admin');assert.equal(a.shown[2].data.channel,'personal');assert.ok(!JSON.stringify(a.shown).includes('new-id'));
 const b=harness('admin','granted',a.storage);
 b.api.observe('personal','token-a',{ids:['old','new-id']});
 a.api.observe('personal','token-a',{ids:['third']});b.api.observe('personal','token-a',{ids:['third']});await flush();
 assert.equal(a.shown.length,4);assert.equal(b.shown.length,0,'shared metadata prevents repeat notification');
 a.api.observe('personal','token-a',{ids:['old']});await flush();assert.equal(a.shown.length,4);
 a.events.message({data:{kind:'lb-chat-device-open-v1',role:'admin',channel:'personal'}});assert.deepEqual(a.opened,['personal']);
 await a.toggle('personal',false);assert.equal(a.api.enabled('personal'),false);assert.ok(a.closed()>0);
 a.api.observe('personal','token-a',{ids:['never']});await flush();assert.equal(a.shown.length,4);
 // Async notification cannot be displayed for a stale session.
 a.api.observe('staff','token-a',{count:12});a.setContext({token:'new-token',identity:'browser-123456'});await flush();assert.equal(a.shown.length,4);
 a.api.observe('staff','new-token',{count:12});await flush();assert.equal(a.shown.length,4);
 a.setContext(null);a.events.message({data:{kind:'lb-chat-device-open-v1',role:'admin',channel:'staff'}});assert.equal(a.opened.length,1);
 const v=harness('visitor','granted',a.storage);
 assert.equal(v.api.enabled('personal'),false,'roles have separate defaults');await v.toggle('personal',true);
 v.api.observe('personal','token-a',{ids:[]});v.api.observe('personal','token-a',{ids:['a']});await flush();assert.equal(v.shown.length,1);assert.equal(v.shown[0].data.role,'visitor');
 const denied=harness('visitor','denied');denied.node('lbDeviceChatSettings').events.click();assert.equal(denied.node('lbDeviceChat-personal').disabled,true);assert.equal(denied.requests(),0);
 // Actual SW handler permits only fixed role paths, never arbitrary URLs.
 const sw=read('sw.js'),start=sw.indexOf("self.addEventListener('notificationclick'");
 assert.ok(start>=0);
 let click,nav=[],messages=[],wait;
 const self={registration:{scope:'https://lb.example/'},addEventListener:(k,f)=>click=f,clients:{matchAll:async()=>[],openWindow:async url=>nav.push(url)}};
 new Function('self','URL',sw.slice(start))(self,URL);
 const invoke=async data=>{wait=null;click({notification:{data,close(){}},waitUntil:p=>wait=p});if(wait)await wait};
 await invoke({kind:'lb-chat-device-v1',role:'visitor',channel:'personal',url:'https://evil.example/'});assert.deepEqual(nav,['https://lb.example/index.html']);
 await invoke({kind:'lb-chat-device-v1',role:'visitor',channel:'staff'});assert.equal(nav.length,1);
 self.clients.matchAll=async()=>[{url:'https://lb.example/admin.html',focus:async()=>{},postMessage:m=>messages.push(m)}];
 await invoke({kind:'lb-chat-device-v1',role:'admin',channel:'staff'});assert.equal(messages[0].channel,'staff');assert.equal(nav.length,1);
 for(const name of ['admin.html','index.html']){const html=read(name);assert.ok(html.includes('id="lbDeviceChatSettings"'));assert.ok(html.includes('chat-device-notifications.js?v=1'));assert.ok(!/<input[^>]+id="lbDeviceChat-[^"]+"[^>]+checked/.test(html));}
 const admin=read('admin-page.js'),visitor=read('index-page.js');
 assert.ok(admin.includes("document.hidden && !adminDeviceNotifications?.enabled('personal')"));
 assert.ok(admin.includes("if(!adminDeviceNotifications?.enabled('staff')||staffDeviceNoticeChecking)return;"));
 assert.ok(visitor.includes("document.hidden&&!visitorDeviceNotifications?.enabled('personal')"));
 assert.ok(sw.includes('link-base-device-chat21-main'));
 console.log('PASS: opt-in only, permission, initial baseline, unread counts/IDs, cross-tab dedupe, role and session isolation, opt-out, safe notification click');
}
run().catch(e=>{console.error(e);process.exitCode=1});

const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const code=read('chat-device-notifications.js');
const flush=async()=>{for(let i=0;i<50;i++)await Promise.resolve()};
async function run(){
 let c={token:'token',identity:'browser-123456'},storage=new Map(),calls=[],events={},nodes=new Map(),subscriptions=0,opened=[];
 const node=id=>{if(!nodes.has(id))nodes.set(id,{checked:false,disabled:false,open:false,textContent:'',events:{},addEventListener(k,f){this.events[k]=f},showModal(){this.open=true},close(){this.open=false}});return nodes.get(id)};
 const document={getElementById:node,hidden:false,addEventListener(){}},window={addEventListener(k,f){events[k]=f}};
 const Notification={permission:'default'};
 const sub={toJSON:()=>({endpoint:'https://fcm.googleapis.com/fcm/send/example',keys:{p256dh:'B'+'A'.repeat(86),auth:'A'.repeat(22)}})};
 const reg={active:{},pushManager:{subscribe(){subscriptions++;Notification.permission='granted';return Promise.resolve(sub)},getSubscription:async()=>sub},getNotifications:async()=>[]};
 const serviceWorker={getRegistration:async()=>reg,addEventListener(k,f){events[k]=f}};
 const localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 const fetch=async(url,opts)=>{const b=JSON.parse(opts.body);calls.push({url,b});return {ok:true,status:200,headers:{get:()=>'application/json'},json:async()=>b.action==='key'?{publicKey:'B'+'A'.repeat(86)}:b.action==='register'?{ok:true,expiresAt:Date.now()+1800000}:{ok:true}}};
 new Function('window','document','navigator','Notification','PushManager','localStorage','fetch','crypto','atob','AbortSignal','setInterval',code)(window,document,{serviceWorker},Notification,function(){},localStorage,fetch,{getRandomValues:a=>a.fill(4)},()=>String.fromCharCode(...Array(65).fill(4)),{timeout:()=>undefined},()=>{});
 const api=window.LinkBaseChatDeviceNotifications.create({role:'admin',getContext:()=>c,issueSession:async()=>({direct:true,url:'https://bskmgytpfhmjhrclcohf.supabase.co',key:'anon',token:'jwt'}),onOpen:k=>opened.push(k)});
 api.resume();await flush();assert.equal(calls.length,0);assert.equal(subscriptions,0);
 node('lbDeviceChatSettings').events.click();await flush();
 assert.equal(node('lbDeviceChat-staff').checked,false);assert.equal(node('lbDeviceChat-personal').checked,false);assert.equal(subscriptions,0);assert.equal(calls[0].b.action,'key');
 const staff=node('lbDeviceChat-staff');staff.checked=true;staff.events.change();assert.equal(subscriptions,1,'subscribe must occur inside gesture');await flush();
 assert.equal(JSON.parse(storage.get('linkBasePushV2:admin:staff')).state,'active');assert.equal(calls.filter(x=>x.b.action==='register').length,1);assert.ok(!JSON.stringify([...storage]).includes('jwt'));
 staff.checked=false;staff.events.change();await flush();assert.equal(storage.has('linkBasePushV2:admin:staff'),false);assert.equal(calls.at(-1).b.action,'revoke');
 const personal=node('lbDeviceChat-personal');personal.checked=true;personal.events.change();await flush();assert.ok(storage.has('linkBasePushV2:admin:personal'));await api.reset();assert.equal(storage.has('linkBasePushV2:admin:personal'),false);
 events.message({data:{kind:'lb-chat-device-open-v1',role:'admin',channel:'staff'}});assert.deepEqual(opened,['staff']);
 c=null;events.message({data:{kind:'lb-chat-device-open-v1',role:'admin',channel:'staff'}});assert.equal(opened.length,1);
 const sw=read('sw.js'),i=sw.indexOf("self.addEventListener('push'");let handler,shown=[],wait;
 const self={addEventListener:(k,f)=>handler=f,registration:{scope:'https://lb.example/',showNotification:async(t,o)=>shown.push({t,o})}};
 new Function('self','URL',sw.slice(i))(self,URL);
 const push=async data=>{handler({data:{json:()=>data},waitUntil:p=>wait=p});await wait};
 for(const [role,channel] of [['admin','staff'],['admin','personal'],['visitor','personal']])await push({kind:'lb-chat-device-v1',role,channel,body:'private'});
 assert.equal(shown.length,3);assert.ok(shown.every(n=>!n.o.body.includes('private')&&n.o.renotify));
 await push({kind:'lb-chat-device-v1',role:'visitor',channel:'staff'});assert.equal(shown.length,3);
 assert.ok(!sw.slice(i).includes('clients.matchAll'),'foreground never suppresses notification');
 for(const html of ['admin.html','index.html']){const s=read(html);assert.ok(s.includes('chat-device-notifications.js?v=2'));assert.ok(!/<input[^>]+id="lbDeviceChat-[^"]+"[^>]+checked/.test(s));}
 assert.ok(!read('admin-page.js').includes('checkStaffDeviceNotice'));assert.ok(!read('index-page.js').includes('visitorDeviceNotifications?.observe'));
 console.log('PASS: default off, direct gesture subscription, registration, revoke/logout, foreground and background push, role routing, no old polling');
}
run().catch(e=>{console.error(e);process.exitCode=1});

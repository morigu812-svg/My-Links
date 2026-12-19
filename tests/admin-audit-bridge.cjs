const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const source=fs.readFileSync(__dirname+'/../admin-audit.js','utf8');
function setup({immediateReady=false}={}){
 const handlers={},nodes=new Map(),requests=[],timers=new Map();let nextTimer=0;const root={},origin='https://sandbox-script.googleusercontent.com';let frame;
 class Element{constructor(){this.hidden=false;this.disabled=false;this.children=[];this.classList={toggle(){}};this.value='';this.textContent=''}append(...items){this.children.push(...items)}replaceChildren(...items){this.children=items}setAttribute(){}click(){this.onclick?.()} }
 const outer={parent:root,postMessage(){throw Error('RPC incorrectly sent to outer GAS frame')}};
 const inner={parent:outer,postMessage(message,target){requests.push({message,target,receiver:inner});const result=message.method==='checkAdminAuditSession'?{ok:true,role:'audit'}:message.method==='getAdminActivityLogs'?{logs:[],nextCursor:null,hasMore:false,total:0}:{total:0,sample:0,admins:[],counts:{}};queueMicrotask(()=>handlers.message({source:inner,origin,data:{type:'DAILY_CORE_RESPONSE',id:message.id,ok:true,result}}));}};
 const unrelated={parent:root,postMessage(){throw Error('unrelated frame used')}};
 const node=id=>{if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id)};
 const token=crypto.randomUUID()+crypto.randomUUID(),storage=new Map([['linkCoreAuditToken',token],['linkCoreAuditExpiresAt',String(Date.now()+1800000)]]);
 const body=new Element();body.append=(element)=>{frame=element;if(immediateReady)handlers.message({source:inner,origin,data:{type:'DAILY_CORE_BRIDGE_READY'}})};
 const c={window:root,document:{getElementById:node,createElement:tag=>{const el=new Element();if(tag==='iframe')el.contentWindow=outer;return el},body,querySelectorAll:()=>[],addEventListener(){}},sessionStorage:{getItem:k=>storage.get(k)||null,removeItem:k=>storage.delete(k)},location:{replace:url=>{c.redirect=url}},addEventListener:(type,fn)=>handlers[type]=fn,setTimeout:(fn,ms)=>{const id=++nextTimer;timers.set(id,{fn,ms});return id},clearTimeout:id=>timers.delete(id),crypto:{randomUUID:()=>crypto.randomUUID()},URL,Intl,Date,Number,Set,Map,Promise,Option:function(label,value){this.label=label;this.value=value;},console};
 vm.createContext(c);vm.runInContext(source,c);return {handlers,nodes,requests,inner,outer,unrelated,origin,frame,c};
}
async function settle(){for(let i=0;i<4;i++)await new Promise(setImmediate)}
test('nested GAS sandbox READY connects and RPC goes to the announcing inner frame',async()=>{const h=setup();h.handlers.message({source:h.inner,origin:h.origin,data:{type:'DAILY_CORE_BRIDGE_READY'}});await settle();assert(h.requests.some(r=>r.message.method==='checkAdminAuditSession'));assert(h.requests.some(r=>r.message.method==='getAdminActivityLogs'));assert(h.requests.every(r=>r.receiver===h.inner));assert.equal(h.nodes.get('auditTotal').textContent,'0');assert.equal(h.c.redirect,undefined)});
test('READY emitted while the iframe is appended is not lost',async()=>{const h=setup({immediateReady:true});await settle();assert(h.requests.some(r=>r.message.method==='getAdminActivityOverview'))});
test('an unrelated frame cannot claim the bridge even from a Google origin',async()=>{const h=setup();h.handlers.message({source:h.unrelated,origin:h.origin,data:{type:'DAILY_CORE_BRIDGE_READY'}});await settle();assert.equal(h.requests.length,0);h.handlers.message({source:h.inner,origin:h.origin,data:{type:'DAILY_CORE_BRIDGE_READY'}});await settle();assert(h.requests.length>0)});
test('non-Google origins and malformed messages are ignored',async()=>{const h=setup();h.handlers.message({source:h.inner,origin:'https://attacker.example',data:{type:'DAILY_CORE_BRIDGE_READY'}});h.handlers.message({source:h.inner,origin:h.origin,data:null});await settle();assert.equal(h.requests.length,0)});
test('GAS cannot be rebound to a different descendant after READY',async()=>{const h=setup();h.handlers.message({source:h.inner,origin:h.origin,data:{type:'DAILY_CORE_BRIDGE_READY'}});const second={parent:h.outer,postMessage(){throw Error('bridge rebound')}};h.handlers.message({source:second,origin:h.origin,data:{type:'DAILY_CORE_BRIDGE_READY'}});await settle();assert(h.requests.every(r=>r.receiver===h.inner))});

test('isolated delegation channel accepts only the delegation and staff desk operations from the admin site and replies to that site',async()=>{
  const code=fs.readFileSync(__dirname+'/../Code.gs','utf8'),site='https://link-base2.onrender.com';
  const calls=[],events={},replies=[];
  const runner={withSuccessHandler(fn){this.ok=fn;return this},withFailureHandler(){return this},
    adminAuditAccess(){calls.push('admin');this.ok({allowed:true})},manageAuditBrowsers(){calls.push('owner')},staffOwnerDesk(){calls.push('desk')},
    deleteLink(){throw Error('unexpected operation')}};
  const gas={HtmlService:{createHtmlOutput:html=>({setXFrameOptionsMode:()=>html}),XFrameOptionsMode:{ALLOWALL:1}}};
  vm.runInNewContext(code,gas);
  const html=gas.doGet({parameter:{mode:'auditBrowser'}});
  const top={postMessage:(response,target)=>replies.push({response,target})};
  vm.runInNewContext(html.split('<script>')[1].split('</script>')[0],{
    window:{top,addEventListener:(name,fn)=>events[name]=fn},google:{script:{run:runner}}
  });
  const data={id:'request',type:'LB_ACCESS_CALL',method:'adminAuditAccess',params:{},token:'x'.repeat(72)};
  for(const origin of ['https://link-base1.onrender.com','https://my-links-test.onrender.com','https://morigu812-svg.github.io']){
    events.message({source:top,origin,data});
  }
  events.message({source:{},origin:site,data});
  for(const method of ['adminAuditAccess','manageAuditBrowsers','staffOwnerDesk','deleteLink'])events.message({source:top,origin:site,data:{...data,method}});
  assert.deepEqual(calls,['admin','owner','desk']);
  assert.equal(replies.length,2);
  assert.ok(replies.every(reply=>reply.target===site));
  const client={},outer={},handlers={},sent=[];
  const document={createElement:()=>({contentWindow:outer}),body:{append(){}}};
  const window={addEventListener:(name,fn)=>handlers[name]=fn};
  window.top=window;
  const location={origin:site};
  vm.runInNewContext(fs.readFileSync(__dirname+'/../admin-browser-access.js','utf8'),{document,window,location,URL,crypto,setTimeout,clearTimeout});
  const request=window.linkBaseBrowserAccess('https://script.google.com/example','adminAuditAccess',{},data.token);
  const source={parent:outer,postMessage:(msg,target)=>sent.push({msg,target})};
  const origin='https://sandbox-script.googleusercontent.com';
  handlers.message({source:{parent:window,postMessage:()=>assert.fail()},origin,data:replies[0].response});
  handlers.message({source,origin,data:replies[0].response});
  await new Promise(setImmediate);
  assert.equal(sent.length,1);
  assert.equal(sent[0].target,origin);
  const reply={...replies[1].response,id:sent[0].msg.id};
  handlers.message({source:{},origin,data:{...reply,error:'wrong source'}});
  handlers.message({source,origin,data:reply});
  assert.ok((await request).allowed);
  location.origin='https://link-base1.onrender.com';
  await assert.rejects(window.linkBaseBrowserAccess('','adminAuditAccess',{},data.token));
});

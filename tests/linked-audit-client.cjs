const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const source=fs.readFileSync(__dirname+'/../admin-page.js','utf8');
function client({linked=true,allowed=false}={}) {
  class Element {
    constructor(){this.hidden=false;this.children=[];this.listeners={};this.textContent='';this.dataset={};}
    addEventListener(type,fn){this.listeners[type]=fn;}
    append(...items){this.children.push(...items);}
    replaceChildren(...items){this.children=[...items];}
    after(item){this.next=item;item.removed=false;}
    remove(){this.removed=true;}
  }
  const mainId='staff-'+'a'.repeat(32),subId='staff-'+'b'.repeat(32);
  const own=linked?subId:mainId,secret='d'.repeat(64),nodes=new Map(),storage=new Map([
    ['linkCoreStaffChatBrowser',own],['lb.admin.audit.device.v1',secret],
    ...(linked?[['linkCoreStaffChatLinkedBrowser',mainId]]:[])
  ]),session=new Map([['token','admin-token']]),calls=[],events={};
  const $=id=>{if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id);};
  $('staffLinkedAudit').hidden=true;
  const c={$,originalStaffBrowserId:own,linkedStaffBrowserId:linked?mainId:'',staffBrowserKey:'linkCoreStaffChatBrowser',
    staffBrowserLinkKey:'linkCoreStaffChatLinkedBrowser',ADMIN_TOKEN_KEY:'token',GAS_URL:'https://example.test/exec',
    localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},adminSession:{getItem:k=>session.get(k)},
    crypto:crypto.webcrypto,document:{createElement:()=>new Element()},Date,Uint8Array,
    addEventListener:(name,fn)=>events[name]=fn,confirm:()=>true,alert:message=>{throw Error(message);},
    handoffAdminAuditSession:()=>true,window:{linkBaseBrowserAccess:async(url,method,p,token)=>{
      calls.push({url,method,p,token});
      if(p.operation==='linkedList')return {pending:[{id:subId,serial:'serial',code:'12345678'}],approved:[]};
      if(p.operation==='request')return {allowed,linked,code:'12345678'};
      return {allowed};
    }}
  };
  const start=source.indexOf("  const auditAccessKey = 'lb.admin.audit.device.v1';");
  const end=source.indexOf("  const staffBrowserDialog = $('staffBrowserDialog');",start);
  assert(start>0&&end>start);vm.createContext(c);vm.runInContext(source.slice(start,end),c);
  const run=operation=>vm.runInContext('checkAuditAccess('+JSON.stringify(operation)+')',c);
  return {c,$,run,calls,storage,events,session,mainId,subId,secret};
}
test('linked browser requests approval with its own id and secret and displays the confirmation',async()=>{
  const h=client();await h.run('request');
  assert.equal(h.calls[0].p.id,h.subId);assert.equal(h.calls[0].p.secret,h.secret);
  assert.match(h.$('staffAuditInfo').textContent,/12345678/);
  assert.match(h.$('staffAuditInfo').textContent,/メインブラウザ/);
  assert.equal(h.$('staffBrowserSettings').next,undefined);
});
test('approved linked browser displays highest-admin entry but cannot manage other linked devices',async()=>{
  const h=client({allowed:true});await h.run('status');
  assert.equal(h.$('staffBrowserSettings').next.id,'openDelegatedAudit');
  assert.equal(h.$('staffLinkedAudit').hidden,true);
  assert.equal(h.calls.length,1);
});
test('main browser lists pending devices and grants the selected confirmation only',async()=>{
  const h=client({linked:false,allowed:true});await h.run('status');await new Promise(setImmediate);
  assert.equal(h.$('staffLinkedAudit').hidden,false);
  const row=h.$('staffLinkedAuditList').children[0];
  assert.match(row.children[0].textContent,/12345678/);
  await row.children[1].onclick();
  const grant=h.calls.find(r=>r.p.operation==='linkedGrant');
  assert.equal(grant.p.id,h.mainId);assert.equal(grant.p.target,h.subId);assert.equal(grant.p.serial,'serial');
});
test('approved main restores staff features after login without creating a new request',async()=>{
  const h=client({linked:false});
  let rights=[],reads=0;
  h.c.staffDesk={allowed:key=>rights.includes(key),init:data=>rights=data.features};
  h.c.scheduleAdminSecondaryReads=()=>reads++;
  h.c.window.linkBaseBrowserAccess=async(url,method,p)=>{
    assert.equal(p.operation,'status');assert.equal(p.id,h.mainId);assert.equal(p.secret,h.secret);
    return {allowed:true,staffAccess:{version:1,features:['edit','dashboard']}};
  };
  h.c.restoreMainAccess();await new Promise(setImmediate);
  assert.deepEqual(rights,['edit','dashboard']);assert.equal(reads,1);
  assert.equal(h.$('staffLinkedAudit').hidden,true);
});
test('stale permission responses and storage changes never leave an entry visible',async()=>{
  const h=client({allowed:true});let respond;
  h.c.window.linkBaseBrowserAccess=()=>new Promise(resolve=>{respond=resolve;});
  const pending=h.run('status');h.session.set('token','new-token');respond({allowed:true});await pending;
  assert.equal(h.$('staffBrowserSettings').next,undefined);
  h.$('staffLinkedAudit').hidden=false;
  h.events.storage({key:'linkCoreStaffChatLinkedBrowser'});
  assert.equal(h.$('staffLinkedAudit').hidden,true);
});
test('failed requests show an actionable error instead of a blank confirmation area',async()=>{
  const h=client();h.c.window.linkBaseBrowserAccess=async()=>{throw Error('GASを更新してください。');};
  await h.run('request');assert.match(h.$('staffAuditInfo').textContent,/GASを更新/);
});

test('password setup works on a linked browser and clears the input before transmission',async()=>{
  const h=client();
  let reloads=0;
  h.c.location={reload(){reloads++}};
  h.$('staffAuditPassword').value='fixture-owner-password';
  h.c.window.linkBaseBrowserAccess=async(url,method,p)=>{
    assert.equal(h.$('staffAuditPassword').value,'');
    assert.equal(p.operation,'selfGrant');assert.equal(p.password,'fixture-owner-password');
    assert.equal(p.id,h.subId);
    return {allowed:true,independent:true,fullAccess:true};
  };
  await h.$('staffAuditPasswordForm').listeners.submit({preventDefault(){}});
  assert.equal(h.$('staffBrowserSettings').next.id,'openDelegatedAudit');
  assert.equal(reloads,1);
  assert.equal(h.$('staffAuditPasswordSubmit').disabled,false);
});

test('unlinking revokes server access and clears cached identities and audit sessions before reload',async()=>{
  const h=client({allowed:true}),saved=new Map([
    ['linkCoreAuditToken','old-audit'],['linkCoreAuditExpiresAt','future'],['linkCoreStaffChatLinkedBrowser',h.mainId]
  ]);
  let reloaded=false,loggedOut=false;
  h.c.localStorage.removeItem=k=>h.storage.delete(k);
  h.c.adminSession.removeItem=k=>h.session.delete(k);
  h.c.sessionStorage={removeItem:k=>saved.delete(k)};
  h.c.serverCall=async(method,token)=>{
    assert.equal(method,'logoutCurrentSession');assert.equal(token,'admin-token');loggedOut=true;
    assert.equal(h.calls.at(-1).p.operation,'unlink');
  };
  h.c.location={reload:()=>{assert(loggedOut);reloaded=true;}};
  h.c.ADMIN_EXPIRY_KEY='expiry';h.c.AUTH_KEY='auth';
  const start=source.indexOf('  async function saveStaffBrowserLink(code) {');
  const end=source.indexOf("  $('staffBrowserForm').addEventListener",start);
  vm.runInContext(source.slice(start,end),h.c);
  await vm.runInContext("saveStaffBrowserLink('')",h.c);
  assert(reloaded);assert.equal(h.session.size,0);assert.equal(saved.size,0);
  assert(!h.storage.has('linkCoreStaffChatLinkedBrowser'));
});

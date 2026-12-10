import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const root=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const manifest=JSON.parse(root('oracle/deploy/legacy-bridge-contract.json'));
const gs=root('Code.gs'),bridge=root('bridge.html');

test('all methods in the pinned current main bridge exist in the migration branch',()=>{
  const block=bridge.match(/const ALLOWED_METHODS = new Set\(\[([\s\S]*?)\]\)/);
  assert.ok(block);
  const methods=[...block[1].matchAll(/'([A-Za-z_$][\w$]*)'/g)].map(m=>m[1]);
  assert.equal(new Set(methods).size,methods.length);
  assert.deepEqual(methods,manifest.methods);
  const names=new Set([...gs.matchAll(/^function\s+([A-Za-z_$][\w$]*)\s*\(/gm)].map(m=>m[1]));
  assert.deepEqual(methods.filter(name=>!names.has(name)),[]);
});

test('actual GAS sort settings preserve audit authorization, validation and locking',()=>{
  const props=new Map();
  let held=false,valid=true,revokeOnLock=false;
  const start=gs.indexOf('const LINK_SORT_MODES_ = '),end=gs.indexOf('function getLinkViewCounts(',start);
  assert.ok(start>=0&&end>start);
  const ctx=runInNewContext(gs.slice(start,end)+'\n({getLinkSortSettings,saveLinkSortSettings,readLinkSortMode_})',{
    requireAdminAudit_(token){if(token!=='audit'||!valid)throw Error('audit denied');},
    PropertiesService:{getScriptProperties:()=>({getProperty:key=>props.get(key),setProperty(key,value){assert.equal(held,true);props.set(key,value);}})},
    LockService:{getScriptLock:()=>({waitLock(){assert.equal(held,false);held=true;if(revokeOnLock)valid=false;},releaseLock(){assert.equal(held,true);held=false;}})}
  });
  assert.equal(ctx.getLinkSortSettings('audit').sortMode,'popular');
  for(const mode of ['popular','least','newest','oldest','title']){
    assert.equal(ctx.saveLinkSortSettings(mode,'audit').sortMode,mode);
    assert.equal(ctx.readLinkSortMode_(),mode);
    assert.equal(held,false);
  }
  assert.throws(()=>ctx.getLinkSortSettings('visitor'),/audit denied/);
  assert.throws(()=>ctx.saveLinkSortSettings('popular','admin'),/audit denied/);
  assert.throws(()=>ctx.saveLinkSortSettings('invalid','audit'),/不正/);
  assert.equal(ctx.readLinkSortMode_(),'title');
  revokeOnLock=true;
  assert.throws(()=>ctx.saveLinkSortSettings('popular','audit'),/audit denied/);
  assert.equal(held,false);
  assert.equal(ctx.readLinkSortMode_(),'title');
  props.set('LINK_CORE_LINK_SORT_MODE','unknown');
  assert.equal(ctx.readLinkSortMode_(),'popular');
});

test('sort preference extends but does not replace the current link visibility checks',()=>{
  const start=gs.indexOf('function getLinkViewCounts(viewerToken) {'),end=gs.indexOf('function setLinkViewVisibility(',start);
  assert.ok(start>=0&&end>start);
  const ctx=runInNewContext(gs.slice(start,end)+'\n({getLinkViewCounts})',{
    requireLinkViewer_(token){if(!['visitor','admin'].includes(token))throw Error('denied');},
    requireAdmin_(token){if(token!=='admin')throw Error('denied');},
    isSessionValid_:(role,token)=>role==='ADMIN'&&token==='admin',
    getLinksForToken_:()=>({links:[{id:'one',title:'Visible link'},{id:'two',title:'Hidden counter'}]}),
    linkViewsSnapshot_:()=>({entries:[{id:'one',count:3,public:true},{id:'two',count:8,public:false}]}),
    oracleCoreEngagementEnabled_:()=>true,
    readLinkSortMode_:()=>'newest',
  });
  const visitor=JSON.parse(JSON.stringify(ctx.getLinkViewCounts('visitor')));
  assert.deepEqual(visitor,{sortMode:'newest',links:[{id:'one',count:3},{id:'two'}]});
  const admin=JSON.parse(JSON.stringify(ctx.getLinkViewCounts('admin')));
  assert.equal(admin.links[1].count,8);
  assert.throws(()=>ctx.getLinkViewCounts('invalid'),/denied/);
});

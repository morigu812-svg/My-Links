const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../Code.gs'),'utf8');

// Each VM models one GAS execution. Only the services and wall clock are shared.
function server(){
  let now=Date.parse('2026-12-20T05:00:00Z'),gate=false,serial=0,flushes=0;
  const props=new Map(),cache=new Map(),warnings=[];
  const outside=()=>assert.equal(gate,false,'slow work ran under the project mutex');
  const execution=()=>{
    const ctx=vm.createContext({
      Date:class extends Date{static now(){return now}},
      console:{warn:msg=>warnings.push(msg)},
      LockService:{getScriptLock:()=>({
        tryLock(ms){assert.ok(ms>0);if(gate)return false;gate=true;return true},
        releaseLock(){assert.ok(gate);gate=false}
      })},
      PropertiesService:{getScriptProperties:()=>({
        getProperty:k=>props.get(k)??null,
        setProperty(k,v){assert.ok(gate);props.set(k,v)},
        deleteProperty:k=>props.delete(k)
      })},
      Utilities:{getUuid:()=>String(++serial),sleep(ms){outside();now+=ms}},
      SpreadsheetApp:{flush(){outside();flushes++}},
      CacheService:{getScriptCache:()=>({
        getAll(keys){assert.ok(gate);return Object.fromEntries(keys.map(k=>[k,cache.get(k)]))},
        putAll(values){assert.ok(gate);Object.entries(values).forEach(([k,v])=>cache.set(k,v))}
      })}
    });
    vm.runInContext(source,ctx);
    return ctx;
  };
  return {execution,props,cache,outside,warnings,advance:ms=>now+=ms,flushes:()=>flushes};
}
test('a stalled sidebar update does not block real HTML/CSS, audit or chat requests',()=>{
  const s=server(),a=s.execution(),b=s.execution();
  const slow=a.resourceLock_('sidebar');slow.acquire(100);
  b.requireAdmin_=b.deskMemberId_=s.outside;
  b.readPublicHtml_=page=>{s.outside();return page.url};
  b.UrlFetchApp={fetchAll:requests=>{s.outside();return requests.map(()=>({
    getResponseCode:()=>200,getHeaders:()=>({'Content-Type':'text/css'}),
    getContent:()=>[97,123,125],getContentText:()=>'a{}'
  }))}};
  assert.equal(b.fetchPublicHtml('https://example.org/','admin'),'https://example.org/');
  assert.equal(b.fetchPublicCss(['https://example.org/style.css'],'admin')[0].css,'a{}');
  for(const scope of ['activity','chat','views','logins']){
    const l=b.resourceLock_(scope);l.acquire(100);s.outside();l.releaseLock();
  }
  b.rightSidebarUsageRole_=()=> 'ADMIN';b.rightSidebarUsageDigest_=()=> 'id';
  const result=b.recordRightSidebarUsage([{id:'00000000-0000-0000-0000-000000000000',date:'2026-12-20',ms:10}],'abc');
  assert.equal(result.ok,false);assert.equal(result.busy,true);
  assert.equal(s.props.size,1);slow.releaseLock();assert.equal(s.props.size,0);s.outside();
});
test('nested claims, lost contention and a retry after release never overlap writes',()=>{
  const s=server(),a=s.execution(),b=s.execution();
  const first=a.resourceLock_('views'),nested=a.resourceLock_('views'),second=b.resourceLock_('views');
  first.acquire(100);nested.acquire(100);nested.releaseLock();
  assert.throws(()=>second.acquire(500),/同じデータ/);
  second.releaseLock();assert.equal(s.flushes(),0);assert.equal(s.props.size,1);
  b.Utilities.sleep=()=>first.releaseLock();
  second.acquire(900);assert.equal(s.flushes(),1);assert.equal(s.props.size,1);
  second.releaseLock();assert.equal(s.flushes(),2);assert.equal(s.props.size,0);s.outside();
});
test('an interrupted execution expires, and a late cleanup cannot delete the next owner',()=>{
  const s=server(),a=s.execution(),b=s.execution();
  const lost=a.resourceLock_('chat'),next=b.resourceLock_('chat');lost.acquire(100);
  s.advance(360000);assert.equal(next.tryLock(1),false);
  s.advance(60001);next.acquire(100);
  lost.releaseLock();assert.equal(s.props.size,1);
  next.releaseLock();assert.equal(s.props.size,0);s.outside();
});
test('storage and spreadsheet errors release the right mutex and never report success',()=>{
  const s=server(),a=s.execution(),b=s.execution();
  a.PropertiesService.getScriptProperties=()=>({getProperty:()=>null,setProperty(){throw Error('storage full')}});
  assert.throws(()=>a.resourceLock_('chat').acquire(100),/storage full/);s.outside();
  b.SpreadsheetApp.flush=()=>{s.outside();throw Error('sheet failed')};
  assert.throws(()=>b.reviewLock_(()=>true),/sheet failed/);assert.equal(s.props.size,0);s.outside();
});
test('quota counters stay atomic on overlapping requests and service failure',()=>{
  const s=server(),a=s.execution(),b=s.execution();
  for(let i=0;i<5;i++)for(let j=0;j<12;j++)(j%2?a:b).reservePublicFetch_('HTML','m'+i,1);
  const before=[...s.cache];
  assert.throws(()=>a.reservePublicFetch_('HTML','other',1),/集中/);
  assert.deepEqual([...s.cache],before);s.outside();
  const gate=a.LockService.getScriptLock();gate.tryLock(1);
  assert.throws(()=>b.reservePublicFetch_('CSS','other',3),/集中/);
  assert.deepEqual([...s.cache],before);gate.releaseLock();
  a.CacheService.getScriptCache=()=>({getAll(){throw Error('cache failed')}});
  assert.throws(()=>a.reservePublicFetch_('CSS','other',3),/cache failed/);s.outside();
  b.reservePublicFetch_('CSS','other',3);s.outside();
});
test('no web handler uses the throwing Apps Script waitLock',()=>assert.doesNotMatch(source,/\.waitLock\s*\(/));

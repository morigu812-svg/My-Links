const test=require('node:test'), assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(process.argv[2] || require('node:path').join(__dirname,'../Code.gs'),'utf8');
function fixture(){const ctx=vm.createContext({});vm.runInContext(source,ctx);return ctx;}
test('busy presence validates sessions without waiting, writing or releasing another request lock',()=>{
 const c=fixture(),now=Date.now();let writes=0,releases=0;
 const snapshot={good:{browserId:'browser123',lastSeen:now},revoked:{browserId:'browser456',lastSeen:now},banned:{browserId:'browser789',lastSeen:now},expired:{browserId:'browser000',lastSeen:now-100000}};
 c.visitorSessionGeneration_=()=> 'generation';
 c.LockService={getScriptLock:()=>({tryLock:()=>false,waitLock(){throw Error('must not wait')},releaseLock(){releases++}})};
 c.readChunkedJsonCache_=()=>structuredClone(snapshot);c.writeChunkedJsonCache_=()=>writes++;
 c.CacheService={getScriptCache:()=>({getAll:()=>Object.fromEntries(['good','banned','expired'].map(t=>['LINK_CORE_VISITOR_'+t,'generation:'+(now+60000)]))})};
 c.PropertiesService={getScriptProperties:()=>({getProperties:()=>({'LINK_CORE_BAN_browser789':'1'})})};
 assert.equal(c.visitorOnlineSnapshot_('','',false,false).count,1);
 assert.equal(writes,0);assert.equal(releases,0);
});
test('presence writes and releases acquired lock even if cache write fails',()=>{
 const c=fixture();let releases=0,writes=0;
 c.visitorSessionGeneration_=()=> 'generation';c.LockService={getScriptLock:()=>({tryLock:()=>true,releaseLock(){releases++}})};
 c.readChunkedJsonCache_=()=>({});c.writeChunkedJsonCache_=()=>{writes++;throw Error('cache failed')};
 c.PropertiesService={getScriptProperties:()=>({getProperties:()=>({})})};
 assert.throws(()=>c.visitorOnlineSnapshot_('','',false,false),/cache failed/);assert.equal(writes,1);assert.equal(releases,1);
});
function views(acquired,existing=true){const c=fixture();let releases=0,writes=0,waits=0,seeds=0;
 const sheet={getLastRow:()=>3,getRange:()=>({getValues:()=>[['a',12,true],['b',7,false]]})};
 c.LockService={getScriptLock:()=>({tryLock:()=>acquired,waitLock(){waits++},releaseLock(){releases++}})};
 c.readChunkedJsonCache_=()=>null;c.writeChunkedJsonCache_=()=>writes++;
 c.PropertiesService={getScriptProperties:()=>({getProperty:()=> 'sheet'})};
 c.SpreadsheetApp={openById:()=>({getSheetByName:()=>existing?sheet:null})};
 c.linkViewsSheet_=()=>{seeds++;return sheet};
 return {c,stats:()=>({releases,writes,waits,seeds})};
}
test('busy totals read returns counts and visibility without cache writes or lock release',()=>{
 const {c,stats}=views(false);assert.deepEqual(JSON.parse(JSON.stringify(c.linkViewsSnapshot_())),{entries:[{id:'a',count:12,public:true},{id:'b',count:7,public:false}]});
 assert.deepEqual(stats(),{releases:0,writes:0,waits:0,seeds:0});
});
test('first totals migration remains serialized',()=>{
 const {c,stats}=views(false,false);assert.equal(c.linkViewsSnapshot_().entries.length,2);assert.deepEqual(stats(),{releases:1,writes:1,waits:1,seeds:1});
});
test('totals cache is rechecked after acquisition',()=>{
 const {c,stats}=views(true);let reads=0;c.readChunkedJsonCache_=()=>++reads===1?null:{entries:[]};assert.equal(c.linkViewsSnapshot_().entries.length,0);assert.deepEqual(stats(),{releases:1,writes:0,waits:0,seeds:0});
});
test('failed totals read still releases acquired lock',()=>{
 const {c,stats}=views(true);c.linkViewsSheet_=()=>{throw Error('sheet failed')};assert.throws(()=>c.linkViewsSnapshot_(),/sheet failed/);assert.equal(stats().releases,1);
});

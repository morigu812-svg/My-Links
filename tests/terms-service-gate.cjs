const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const source=fs.readFileSync(path.join(__dirname,'../Code.gs'),'utf8');
const start=source.indexOf('function requireLinkViewer_('),end=source.indexOf('\n}',start)+2;
assert.ok(start>=0&&end>start);
let required=true,checked=0;
const context={isSessionValid_:(role,token)=>token===(role==='ADMIN'?'admin':'visitor'),
 CacheService:{getScriptCache:()=>({get:()=> 'browser123'})},
 visitorTermsStatusForBrowser_:browser=>{assert.equal(browser,'browser123');checked++;return {required};},
 isVisitorBanned_:()=>false,securityEvent_(){}};
const guard=new Function('context','with(context){'+source.slice(start,end)+';return requireLinkViewer_}')(context);
assert.throws(()=>guard('visitor'),/利用規約/,'chat, uploads and delegated credentials need accepted terms');
assert.doesNotThrow(()=>guard('visitor',true),'session check and logout still work before acceptance');
assert.doesNotThrow(()=>guard('admin'),'admin session is independent of visitor terms');
required=false;
assert.doesNotThrow(()=>guard('visitor'),'services work after acceptance');
assert.equal(checked,2,'only visitor operations check consent');
assert.throws(()=>guard('unknown'),/認証/);
console.log('PASS pending terms block sibling services while allowing consent recovery');

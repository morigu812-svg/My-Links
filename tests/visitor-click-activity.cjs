const assert=require('node:assert/strict'),fs=require('node:fs');
const source=fs.readFileSync(__dirname+'/../admin-page.js','utf8');
const start=source.indexOf('    loadClickActivity:async browserId=>{');
assert.ok(start>=0);
const end=source.indexOf('    loadNames:',start);
let token='old',resolve,calls=[];
const load=new Function('adminSession','ADMIN_TOKEN_KEY','serverCall','return ({'+source.slice(start,end)+'}).loadClickActivity')(
 {getItem:()=>token},'token',(method,options)=>{calls.push({method,options});return new Promise(r=>resolve=r);});
(async()=>{
 const request=load('browser_A');assert.deepEqual(calls,[{method:'getClickLogs',options:{browserId:'browser_A'}}]);
 token='new';resolve({logs:[]});await assert.rejects(request,/ログインが変更/);
 token='';await assert.rejects(load('browser_A'),/ログインが必要/);assert.equal(calls.length,1);
 token='new';const valid=load('browser_B'),result={pageSize:50,logs:[]};resolve(result);assert.equal(await valid,result);
 console.log('PASS click activity adapter: authenticated existing API, visitor filter, stale-session rejection and signed-out denial');
})().catch(e=>{console.error(e);process.exitCode=1;});

const assert=require('node:assert/strict'),fs=require('node:fs');
async function run(source){
 const start=source.indexOf('function bindLinkBaseMusicPageLifecycle('),end=source.indexOf('\n}',start)+2;
 assert.ok(start>=0,'missing lifecycle handler');
 const events={},calls=[];
 const bind=new Function('window',source.slice(start,end)+';return bindLinkBaseMusicPageLifecycle')({addEventListener:(name,fn)=>events[name]=fn});
 bind(()=>calls.push('pause'),()=>calls.push('dispose'),()=>calls.push('restore'));
 events.pagehide({persisted:true});events.pageshow({persisted:true});events.pageshow({persisted:false});events.pagehide({persisted:false});
 assert.deepEqual(calls,['pause','restore','dispose']);
 // Test the real admin save function, including the HEAD request race.
 const s=source.indexOf('async function persist(track,'),e=source.indexOf('\n async function refresh()',s);
 let resolve;const pending=new Promise(r=>resolve=r),name={value:'test',disabled:false},state={orderSaving:false,orderDirty:false,pendingSaves:new Set(),getToken:()=>state.token,token:'old',seq:1,savingCount:0,status:{},fetch:()=>pending,urlFor:p=>p,rpc:async()=>{throw Error('stale mutation must not run')},drafts:new Map(),paint(){}};
 const persist=new Function('ctx','with(ctx){'+source.slice(s,e)+';return persist}')(state);
 const track={path:'audio/bgm/upload-test.mp3',published:false};let rpcCalls=0;state.rpc=async()=>{rpcCalls++;return {}};
 const task=persist(track,name,true,false);state.token='new';state.seq=2;resolve({ok:true,headers:{get:()=> 'audio/mpeg'}});await task;
 assert.equal(rpcCalls,0);assert.equal(name.disabled,false);
}
if(require.main===module)run(fs.readFileSync(__dirname+'/../bgm.js','utf8')).then(()=>console.log('PASS music lifecycle and session race')).catch(e=>{console.error(e);process.exitCode=1});module.exports=run;

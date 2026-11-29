const assert=require('node:assert/strict'),fs=require('node:fs');
async function run(source){
 const nodes=new Map(),callbacks={},requests=[],memoListButtons=[{disabled:false}];let closed=0,opened=0,rendered=0;
 const $=id=>{if(!nodes.has(id))nodes.set(id,{value:'',disabled:false,readOnly:false,textContent:'',querySelectorAll:()=>memoListButtons,addEventListener:(event,fn)=>callbacks[id+'-'+event]=fn});return nodes.get(id);};
 const def=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return{promise,resolve,reject};};
 const ctx={$ ,memoToken:'m',adminToken:'a',memos:[{id:'x',title:'X'},{id:'y',title:'Y'}],call:(...args)=>{const d=def();requests.push({...d,args});return d.promise;},render:()=>rendered++,closeEditor:()=>closed++,openEditor:()=>opened++,confirm:()=>true,alert:()=>{},crypto:{randomUUID:()=> 'id'}};
 const start=source.indexOf('let memoOperation=null;'),end=source.indexOf('function esc(',start);
 const begin=source.indexOf("$('memoForm').addEventListener('submit'"),finish=source.indexOf('function watchSessionExpiry',begin);
 assert.ok(start>=0&&begin>=0);
 new Function('ctx','with(ctx){'+source.slice(start,end)+source.slice(begin,finish)+'}')(ctx);
 $('memoId').value='x';$('memoTitle').value='draft';$('memoBody').value='body';
 const submit=callbacks['memoForm-submit'],click=callbacks['memoList-click'];
 const event=(id,kind)=>({target:{closest:s=>s==='[data-'+kind+']'?{dataset:{[kind]:id}}:null}});
 const saving=submit({preventDefault(){}});assert.equal($('newButton').disabled,true);assert.equal($('memoTitle').readOnly,true);
 await click(event('y','edit'));await click(event('y','delete'));assert.equal(opened,0);assert.equal(requests.length,1);
 requests[0].reject(Error('network'));await saving;assert.equal($('memoTitle').value,'draft');assert.equal($('newButton').disabled,false);assert.equal(closed,0);
 const deleting=click(event('x','delete'));await click(event('y','delete'));assert.equal(requests.length,2);requests[1].resolve({memos:[{id:'y'}]});await deleting;assert.equal(closed,1);assert.equal(ctx.memos[0].id,'y');assert.equal($('newButton').disabled,false);
 const stale=submit({preventDefault(){}});ctx.adminToken='b';requests[2].resolve({memos:[{id:'old'}]});await stale;assert.equal(ctx.memos[0].id,'y');assert.equal(closed,1);
}
if(require.main===module)run(fs.readFileSync(__dirname+'/../memos-page.js','utf8')).then(()=>console.log('PASS memo mutation races')).catch(e=>{console.error(e);process.exitCode=1});module.exports=run;

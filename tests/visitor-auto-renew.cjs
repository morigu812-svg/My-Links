const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('index-page.js','utf8');
const mismatch='Error: ブラウザの識別情報が一致しません。管理者に復旧コードを伝えてください。復旧コード: '+'a'.repeat(32);
function setup(errors,failWrite=false){
 const original={browserId:'browser-123',secret:'1'.repeat(64)};
 const db=new Map([['ID',original.browserId],['linkCorePrivateChatSecretV1',original.secret],['linkBaseRegisteredBrowserV1','old'],['game','save']]);
 const calls=[];
 const ctx={crypto:require('node:crypto').webcrypto,NOTICE_BROWSER_KEY:'ID',noticeBrowserId:original.browserId,visitorLoginPreparation:null,
 localStorage:{setItem(k,v){if(failWrite&&k==='ID'){failWrite=false;throw Error('quota')}db.set(k,v)},removeItem:k=>db.delete(k)},
 readNoticeStorage:k=>db.get(k)??null,$:()=>({}),clearVisitorSession(){},isVisitorBanError:e=>e.message.includes('停止'),
 startParallelVisitorLogin(password,id){assert.equal(password,'pass');calls.push(id);const err=errors.shift();return {auth:err?Promise.reject(Error(err)):Promise.resolve({token:'test',browserId:id.browserId}),links:calls.length}}};
 vm.runInNewContext(source.slice(source.indexOf('async function loginWithIdentityFallback'),source.indexOf("$('loginForm').addEventListener('submit'")),ctx);
 return {run:()=>ctx.loginWithIdentityFallback('pass',original),calls,db,original,ctx};
}
test('only the new login supplies links, memory and persisted identity',async()=>{
 const {run,calls,db,original,ctx}=setup([mismatch]);const result=await run();
 assert.equal(calls.length,2);assert.equal(result.links,2);assert.notEqual(db.get('ID'),original.browserId);assert.notEqual(calls[1].secret,original.secret);
 assert.equal(db.get('ID'),result.auth.browserId);assert.equal(db.get('linkCorePrivateChatSecretV1'),calls[1].secret);
 assert.equal(ctx.noticeBrowserId,calls[1].browserId);assert.equal(await ctx.visitorLoginPreparation,calls[1]);
 assert.equal(db.get('game'),'save');assert.equal(db.has('linkBaseRegisteredBrowserV1'),false);
});
test('normal sign-in and unrelated errors never replace identity',async()=>{
 for(const error of [null,'サイトのパスワードが違います。','このブラウザは利用を停止されています。','通信エラー','復旧コード: '+'a'.repeat(32)]){
 const {run,calls,db,original}=setup([error]);if(error)await assert.rejects(run);else await run();
 assert.equal(calls.length,1);assert.equal(db.get('ID'),original.browserId);}
});
test('retry only once, rollback failed writes and preserve changes in another tab',async()=>{
 for(const mode of ['collision','quota','tab']){
 const {run,calls,db,original}=setup([mismatch,mode==='collision'?mismatch:null],mode==='quota');
 if(mode==='tab')db.set('ID','other-tab');
 await assert.rejects(run);assert.equal(calls.length,mode==='tab'?1:2);
 assert.equal(db.get('ID'),mode==='tab'?'other-tab':original.browserId);assert.equal(db.get('linkCorePrivateChatSecretV1'),original.secret);
 assert.equal(db.get('linkBaseRegisteredBrowserV1'),'old');}
});

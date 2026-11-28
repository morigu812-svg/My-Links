const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const script=[...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].map(m=>m[2]).find(s=>s.includes("let links=[],categories=[]"));
test('broadcast callbacks share the visitor session closure and observe token changes',async()=>{
 const marker=script.indexOf('/* Dismiss search focus');
 const owner=marker<0?script:script.slice(0,marker);
 const init=owner.match(/window\.setupLinkBaseBroadcasts\(\{getToken:[\s\S]*?\}\);/)?.[0];
 assert.ok(init,'Broadcast initialization must be in the visitor session closure, before the separate search handler');
 let callbacks;const calls=[];const context={window:{setupLinkBaseBroadcasts:config=>{callbacks=config;}},call:async(...args)=>{calls.push(args);return {enabled:true};},visitorIdentitySecret:async()=> 'test-identity'};
 vm.createContext(context);vm.runInContext("let visitorToken='';\n"+init,context);
 assert.equal(callbacks.getToken(),'');
 vm.runInContext("visitorToken='session-one'",context);assert.equal(callbacks.getToken(),'session-one');await callbacks.issueSession();assert.equal(calls[0][1],'session-one');
 vm.runInContext("visitorToken='session-two'",context);assert.equal(callbacks.getToken(),'session-two');await callbacks.issueSession();assert.equal(calls[1][1],'session-two');
 vm.runInContext("visitorToken=''",context);assert.equal(callbacks.getToken(),'');
});

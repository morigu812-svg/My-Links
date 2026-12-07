const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const script=fs.readFileSync(path.join(__dirname,'../index-page.js'),'utf8');
test('broadcast callbacks share the visitor session closure and observe token changes',async()=>{
 const marker=script.indexOf('/* Dismiss search focus');
 const owner=marker<0?script:script.slice(0,marker);
 const init=owner.match(/window\.setupLinkBaseBroadcasts\(\{getToken:[\s\S]*?\}\);/)?.[0];
 assert.ok(init,'Broadcast initialization must be in the visitor session closure, before the separate search handler');
 let callbacks;const calls=[];const context={window:{setupLinkBaseBroadcasts:config=>{callbacks=config;}},call:async(...args)=>{calls.push(args);return {enabled:true};},getNoticeBrowserId:()=> 'browser-one',visitorIdentitySecret:async()=> 'test-identity'};
 vm.createContext(context);vm.runInContext("let visitorToken='';\n"+init,context);
 assert.equal(callbacks.getToken(),'');assert.equal(callbacks.getIdentity(),'browser-one');
 vm.runInContext("visitorToken='session-one'",context);assert.equal(callbacks.getToken(),'session-one');await callbacks.issueSession();assert.equal(calls[0][1],'session-one');
 vm.runInContext("visitorToken='session-two'",context);assert.equal(callbacks.getToken(),'session-two');await callbacks.issueSession();assert.equal(calls[1][1],'session-two');
 vm.runInContext("visitorToken=''",context);assert.equal(callbacks.getToken(),'');
});

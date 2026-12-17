const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
class E {
 constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.classList={add(){}};this.value='';this.hidden=false;}
 append(...nodes){for(const node of nodes)node.parent=this;this.children.push(...nodes);}
 replaceChildren(...nodes){this.children=[];this.append(...nodes);}
 setAttribute(){} after(node){this.afterElement=node;} showModal(){this.open=true;}
 close(){this.open=false;} remove(){} focus(){this.focused=true;}
 scrollIntoView(){this.scrolled=true;} get isConnected(){return !!this.parent;}
}
const body=new E('body'),strip=new E('div'),intervals=[];
const doc={body,hidden:false,createElement:tag=>new E(tag),getElementById:()=>strip,querySelector:()=>null,addEventListener(){}};
let answered=false;
const items=[{id:'n',kind:'notice',created_at:'2026-11-28T00:00:00Z',title:'<img onerror=x>',body:'本文',active:true},{id:'old',kind:'notice',title:'以前のお知らせ',body:'過去の本文',active:true,created_at:'2026-11-27T00:00:00Z'},{id:'s',kind:'survey',title:'題名',active:true,questions:[{title:'質問',type:'text'}]}];
const ctx={window:{mountLinkBaseVisitorPanel:panel=>{body.append(panel);panel.showModal=()=>panel.hidden=false;panel.close=()=>panel.hidden=true;Object.defineProperty(panel,'open',{get:()=>!panel.hidden});panel.hidden=true;}},document:doc,location:{hostname:'example.test'},Date,AbortSignal,requestAnimationFrame:fn=>fn(),matchMedia:()=>({matches:true}),setInterval:fn=>intervals.push(fn),fetch:async(_url,options)=>{const req=JSON.parse(options.body);if(req.operation==='answer'){assert.deepEqual(req.payload.answers,['回答']);answered=true;items[2].answered=true;}return {ok:true,json:async()=>req.operation==='list'?items:true};}};
vm.runInNewContext(fs.readFileSync(__dirname+'/../broadcasts.js','utf8'),ctx);
ctx.window.setupLinkBaseBroadcasts({getToken:()=> 'token',issueSession:async()=>({enabled:true,expiresAt:Date.now()+120000})});
(async()=>{
 await new Promise(resolve=>setImmediate(resolve));
 const dialog=body.children[0],panel=body.children[1],notifications=body.children[2];
 assert.equal(notifications.children.length,2);
 assert.equal(notifications.children[0].textContent,'<img onerror=x>');
 assert.equal(strip.afterElement,undefined,'announcement must be in right-edge notification stack');
 await notifications.children[0].onclick();
 assert.equal(panel.children.filter(node=>node.tagName==='article').length,2);
 assert.equal(panel.children.find(node=>node.dataset?.noticeId==='n')?.focused,true);
 assert.equal(notifications.children[1].textContent,'管理者からアンケートが届いています［題名］');
 notifications.children[1].onclick();const form=dialog.children.at(-1);form.elements={q0:{value:'回答'}};
 await form.onsubmit({preventDefault(){}});
 assert(answered);assert.equal(notifications.children.length,1);assert.equal(notifications.children[0].textContent,'<img onerror=x>');assert.equal(dialog.children[1].textContent,'回答ありがとうございました');
 console.log('PASS placement, plain text, title notification, answers, notification cleared, latest only and history list');
})().catch(error=>{console.error(error);process.exitCode=1});

const vm=require('vm'),fs=require('fs'),assert=require('assert');
class E{constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.isConnected=true;this.open=false;this.classList={add(){}};this.value='';}append(...nodes){this.children.push(...nodes)}replaceChildren(...n){this.children=n}setAttribute(){}after(n){this.afterElement=n}showModal(){this.open=true}close(){this.open=false}remove(){}focus(){}scrollIntoView(){} }
const body=new E('body'),strip=new E('div'),intervals=[];const doc={body,hidden:false,createElement:t=>new E(t),getElementById:()=>null,querySelector:s=>s==='#linksPanel .workspace .section-heading'?strip:null,addEventListener(){}};
let answered=false;const items=[{id:'n',kind:'notice',created_at:'2026-11-28T00:00:00Z',title:'<img onerror=x>',body:'本文',active:true},{id:'old',kind:'notice',title:'以前のお知らせ',body:'過去の本文',active:true,created_at:'2026-11-27T00:00:00Z'},{id:'s',kind:'survey',title:'題名',active:true,questions:[{title:'質問',type:'text'}]}];
const ctx={window:{mountLinkBaseVisitorPanel:p=>body.append(p)},requestAnimationFrame:f=>f(),matchMedia:()=>({matches:true}),document:doc,location:{hostname:'example.test'},Date,AbortSignal,setInterval:f=>intervals.push(f),fetch:async(_url,o)=>{const p=JSON.parse(o.body);if(p.operation==='answer'){assert.deepEqual(p.payload.answers,['回答']);answered=true;items[2].answered=true}return {ok:true,json:async()=>p.operation==='list'?items:true}}};vm.runInNewContext(fs.readFileSync(__dirname+'/../broadcasts.js','utf8'),ctx);ctx.window.setupLinkBaseBroadcasts({getToken:()=>"token",issueSession:async()=>({enabled:true,expiresAt:Date.now()+120000})});
const tick=()=>new Promise(r=>setImmediate(r));
(async()=>{
 await tick();
 const region=strip.afterElement,[survey,notice]=region.children;
 const [dialog,panel]=body.children;
 assert.deepEqual(survey.children.map(n=>n.textContent),['アンケート','未回答1件']);
 assert.deepEqual(notice.children.map(n=>n.textContent),['お知らせ','未読2件']);
 await notice.onclick();
 const cards=panel.children.filter(n=>n.tagName==='details');
 assert.equal(cards.length,2);
 assert.equal(cards[0].children[0].children[0].textContent,'<img onerror=x>');
 assert.equal(cards[0].children[0].children[0].children.length,0);
 survey.onclick();
 const form=dialog.children.at(-1);form.elements={q0:{value:'回答'}};
 await form.onsubmit({preventDefault(){}});
 assert(answered);assert.equal(survey.hidden,true);
 assert.equal(notice.hidden,false);
 assert.equal(dialog.children[1].textContent,'回答ありがとうございました');
 console.log('PASS visitor notification counts, plain text, answer submission and history');
})();

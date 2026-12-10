const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
class E{
 constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.classList={add(){}};this.value='';this.hidden=false;this.open=false;this.disabled=false;this.textContent='';}
 append(...nodes){for(const n of nodes)n.parent=this;this.children.push(...nodes);}
 replaceChildren(...nodes){this.children=[];this.append(...nodes);}
 setAttribute(){} showModal(){this.open=true;} close(){this.open=false;} remove(){}
}
const source=fs.readFileSync(path.join(__dirname,'..','broadcasts.js'),'utf8');
const tick=()=>new Promise(r=>setImmediate(r));
async function setup({reviewer=false,installed=true,enabled=false,forms=false}={}){
 const body=new E('body'),sidebar=new E('aside'),calls=[],rows=[],intervals=[];let panel,token='fixture',failFirst=false,formsOpened=0,serial=0;
 const all=node=>[node,...node.children.flatMap(all)];
 const find=(text,tag='button')=>all(panel).find(n=>n.tagName===tag&&n.textContent===text);
 const ctx={window:{...(forms?{LinkBaseSurveyForms:{compose(){formsOpened++;}}}:{})},document:{body,hidden:false,createElement:t=>new E(t),querySelector:()=>sidebar,addEventListener(){}},
  location:{hostname:'example.test'},Date,AbortSignal,crypto:{randomUUID:()=> 'fixture-request-'+ ++serial},setInterval:f=>intervals.push(f),
  fetch:async(url,opts)=>{
   const endpoint=url.split('/').pop(),{operation,payload}=JSON.parse(opts.body);calls.push({endpoint,operation,payload});
   const good=data=>({ok:true,json:async()=>data});
   const bad=(code,message,status)=>({ok:false,status,json:async()=>({code,message})});
   if(endpoint==='link_base_forms_api'){assert.equal(operation,'list_all');return good({version:2,items:rows});}
   if(endpoint==='link_base_broadcast_api'){
    if(operation==='list')return good(rows);
    assert.equal(operation,'publish');rows.push({...payload,approval_status:'pending',active:false,created_at:'2026-12-10T00:00:00Z'});
    return good(rows.at(-1));
   }
   assert.equal(endpoint,'link_base_notice_publishing');
   if(!installed)return bad('PGRST202','missing',404);
   if(operation==='status')return good({enabled});
   if(operation==='history')return reviewer?good([]):bad('42501','denied',403);
   if(operation==='enable'||operation==='disable'){
    assert.equal(reviewer,true);enabled=operation==='enable';return good({enabled});
   }
   assert.equal(operation,'publish');if(!enabled)return bad('42501','直接公開は無効です',403);
   if(!rows.some(r=>r.id===payload.id))rows.push({...payload,kind:'notice',active:true,approval_status:'approved',created_at:'2026-12-10T00:00:00Z'});
   if(failFirst){failFirst=false;throw Error('response lost');}
   return good({published:true,id:payload.id});
  }
 };
 vm.runInNewContext(source,ctx);
 ctx.window.setupLinkBaseBroadcasts({admin:true,reviewer,getToken:()=>token,issueSession:async()=>({enabled:true,expiresAt:Date.now()+120000,key:'fixture',token:'fixture'}),mountPanel(p){panel=p;body.append(p);}});
 await tick();await all(sidebar).find(n=>n.id==='broadcastManagementTab').onclick();
 async function click(text){const b=find(text);assert.ok(b,'Missing: '+text);await b.onclick();return b;}
 function fillAndSubmit(){const form=all(panel).find(n=>n.tagName==='form');assert.ok(form);const fields=all(form).filter(n=>n.tagName==='input'||n.tagName==='textarea');fields[0].value='利用時間';fields[1].value='今日は17時まで';return form.onsubmit({preventDefault(){}});}
 return {calls,rows,find,click,fillAndSubmit,all:()=>all(panel),setEnabled:v=>enabled=v,setToken:v=>token=v,failNext:()=>failFirst=true,formsOpened:()=>formsOpened};
}
test('missing notice policy preserves approval-only behavior and never enables policy',async()=>{
 const s=await setup({installed:false});
 assert.equal(s.find('お知らせの公開設定・履歴'),undefined);
 await s.click('お知らせを作成');assert.ok(s.find('最高管理者に配信を申請'));
 await s.fillAndSubmit();assert.equal(s.rows[0].approval_status,'pending');
 assert.equal(s.calls.filter(c=>c.endpoint==='link_base_notice_publishing').length,1);
});
test('direct notice uses the same request ID on an uncertain response; revocation stays enforced',async()=>{
 const s=await setup({enabled:true});
 await s.click('お知らせを作成');assert.ok(s.find('お知らせを公開'));
 s.failNext();await s.fillAndSubmit();assert.equal(s.rows.length,1);
 await s.fillAndSubmit();assert.equal(s.rows.length,1);
 const sends=s.calls.filter(c=>c.endpoint==='link_base_notice_publishing'&&c.operation==='publish');
 assert.equal(sends.length,2);assert.equal(sends[0].payload.id,sends[1].payload.id);
 await s.click('お知らせを作成');s.setEnabled(false);await s.fillAndSubmit();
 assert.equal(s.rows.length,1);assert.ok(s.all().some(n=>n.textContent==='直接公開は無効です'));
});
test('reviewer alone has the settings UI; extended survey composer stays available',async()=>{
 const s=await setup({reviewer:true,forms:true});
 assert.ok(s.find('お知らせの公開設定・履歴'));
 await s.click('アンケートを作成');assert.equal(s.formsOpened(),1);
 await s.click('お知らせの公開設定・履歴');
 assert.ok(s.find('管理者全員にお知らせの直接公開を許可'));
 assert.ok(!s.calls.some(c=>c.operation==='enable'));
 assert.ok(s.calls.some(c=>c.endpoint==='link_base_forms_api'&&c.operation==='list_all'));
 assert.ok(s.calls.some(c=>c.operation==='history'));
});
test('a changed login cannot submit a notice drafted by the previous account',async()=>{
 const s=await setup({enabled:true});await s.click('お知らせを作成');s.setToken('different');
 await s.fillAndSubmit();assert.equal(s.rows.length,0);assert.ok(!s.calls.some(c=>c.operation==='publish'));
});

const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
async function run(read){
 let seq=0;const win={},mod={exports:{}};
 new Function('window','module','globalThis',read('survey-forms.js'))(win,mod,{crypto:{randomUUID:()=> 'id-'+(++seq)}});
 const {answerValue,submission,nextSection,validateDefinition,csv,summarize,newForm}=mod.exports;
 const q=(type,extra={})=>({id:'q-'+type,title:type,type,required:true,...extra});
 const options=['A','B','C'];
 const grid={rows:['one','two'],columns:options};
 const pairs=[
 [q('short',{validation:{minLength:2,maxLength:4}}),' AB ','AB'],
 [q('paragraph'),'line\nbreak','line\nbreak'],
 [q('choice',{options}),'B','B'],[q('dropdown',{options}),'A','A'],
 [q('checkbox',{options,validation:{minSelect:2,maxSelect:2}}),['C','A'],['A','C']],
 [q('scale',{min:0,max:10}),0,0],[q('rating',{min:1,max:5}),5,5],
 [q('grid',grid),{one:'A',two:'B'},{one:'A',two:'B'}],
 [q('checkboxgrid',grid),{one:['C','A'],two:['B']},{one:['A','C'],two:['B']}],
 [q('date'),'2028-02-29','2028-02-29'],[q('time'),'23:59','23:59'],[q('duration'),'100:05:00','100:05:00']
 ];
 const eq=(a,b)=>assert.deepEqual(JSON.parse(JSON.stringify(a)),b);
 for(const [question,value,expected] of pairs)eq(answerValue(question,value),expected);
 for(const [question,value] of [
 [q('short'),' '],[q('short'),'a\nb'],[q('short',{validation:{format:'email'}}),'not-email'],
 [q('short',{validation:{format:'number',minNumber:2,maxNumber:4}}),'1'],
 [q('short',{validation:{contains:'yes'}}),'no'],
 [q('choice',{options}),'D'],[q('checkbox',{options}),['A','A']],
 [q('checkbox',{options,validation:{maxSelect:1}}),['A','B']],
 [q('grid',{...grid,uniqueColumns:true}),{one:'A',two:'A'}],
 [q('grid',grid),{one:'A'}],[q('grid',grid),{one:'A',two:'B',extra:'C'}],
 [q('rating',{min:1,max:5}),6],[q('scale',{min:0,max:10}),0.5],
 [q('date'),'2026-02-29'],[q('time'),'24:00'],[q('duration'),'1:60:00']
 ])assert.throws(()=>answerValue(question,value));
 assert.equal(answerValue(q('short',{required:false}),''),null);
 const form=newForm();form.title='Sample';form.sections=[
 {id:'start',next:'next',questions:[q('choice',{id:'route',options:['finish','continue'],branches:{finish:'submit'}})]},
 {id:'end',next:'submit',questions:[q('short',{id:'required'})]}
 ];
 assert.equal(validateDefinition(form),true);
 assert.equal(nextSection(form,0,{route:'finish'}),-1);
 eq(submission(form,{route:'finish',required:'stale hidden value'}),{route:'finish'});
 assert.throws(()=>submission(form,{route:'continue'}));
 eq(submission(form,{route:'continue',required:'ok'}),{route:'continue',required:'ok'});
 form.sections[0].questions[0].branches.finish='start';assert.throws(()=>validateDefinition(form));form.sections[0].questions[0].branches.finish='submit';
 const special=q('grid',{rows:['__proto__'],columns:['A','B']});eq(answerValue(special,JSON.parse('{"__proto__":"A"}')),JSON.parse('{"__proto__":"A"}'));
 const rows=[{id:'a',created_at:'now',answers:{route:'finish',required:'=IMPORTXML("x")'}},{id:'b',answers:{route:'finish'}}];
 assert.ok(csv(form,rows).includes("'=IMPORTXML"));eq(summarize(form.sections[0].questions[0],rows),[['finish',2]]);
 // Exercise real broadcast integration with the advanced module installed and with
 // an old database. No credentials, external HTTP or real data are involved.
 class E{constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.style={setProperty(){}};this.classList={add(){}};this.open=false;this.isConnected=true;}append(...v){this.children.push(...v)}replaceChildren(...v){this.children=v}setAttribute(){}showModal(){this.open=true}close(){this.open=false}after(n){this.afterElement=n}querySelector(){return null}}
 const settle=async()=>{for(let i=0;i<30;i++)await Promise.resolve()};
 for(const enabled of [true,false]){
  const body=new E('body'),side=new E('aside'),calls=[],advancedCalls=[];
  const advanced={compose:ctx=>advancedCalls.push(ctx),review(){},results(){},answer(){}};
  const w={LinkBaseSurveyForms:advanced};
  const doc={body,hidden:false,createElement:t=>new E(t),getElementById:()=>null,querySelector:()=>side,addEventListener(){}};
  const fetch=async(url,o)=>{const data=JSON.parse(o.body);calls.push({url,operation:data.operation});
   if(data.operation==='list_all')return enabled?{ok:true,json:async()=>({version:2,items:[{id:'v2',kind:'survey',form_v2:true,title:'New',active:false,approval_status:'pending',created_at:'2026-12-05',response_count:0}]})}:{ok:false,status:404,json:async()=>({code:'PGRST202',message:'not installed'})};
   return {ok:true,json:async()=>data.operation==='list'?[]:true};
  };
  new Function('window','document','location','fetch','AbortSignal','setInterval',read('broadcasts.js'))(w,doc,{hostname:'example.test'},fetch,{timeout:()=>null},()=>{});
  w.setupLinkBaseBroadcasts({admin:true,reviewer:true,mountPanel:p=>{body.append(p)},getToken:()=> 't',issueSession:async()=>({enabled:true,key:'test',token:'test',expiresAt:Date.now()+60000})});
  await settle();await side.children[0].onclick();
  const panel=body.children[0],buttons=panel.children.flatMap(n=>n.children||[]).filter(n=>n.tagName==='button');
  assert.ok(calls.some(x=>x.operation==='list_all'&&x.url.endsWith('/link_base_forms_api')));
  if(enabled){buttons.find(b=>b.textContent==='アンケートを作成').onclick();assert.equal(advancedCalls.length,1);const approve=buttons.find(b=>b.textContent==='承認して配信');assert.ok(approve);await approve.onclick({currentTarget:approve});assert.ok(calls.some(c=>c.operation==='approve'&&c.url.endsWith('/link_base_forms_api')));}
  else{assert.ok(calls.some(c=>c.operation==='list'&&c.url.endsWith('/link_base_broadcast_api')));assert.equal(advancedCalls.length,0);}
 }
 const sql=read('sql/survey-forms-v2.sql');
 assert.ok(sql.includes('security definer set search_path=\'\'')&&sql.includes('security invoker set search_path=\'\''));
 assert.ok(sql.includes("auth.uid() is null")&&sql.includes("a.browser_id=browser")&&sql.includes("for update"));
 assert.ok(sql.includes("revoke all on all tables in schema link_base_forms_private"));
 return 'PASS: 12 answer types, validation, branching, CSV escaping, prototype-safe grid, advanced/legacy routing and approval';
}
module.exports=run;
if(require.main===module)run(p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8')).then(console.log).catch(e=>{console.error(e);process.exitCode=1});

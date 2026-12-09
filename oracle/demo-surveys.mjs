import { randomBytes } from 'node:crypto';

// Bounded, isolated survey demo. No production identities, Sheets or personal data.
const fail=(status,error)=>({status,error});
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&
  Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const validId=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
const clean=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max&&
  !/[\u0000-\u001f\u007f]/.test(v.trim())?v.trim():'';
function question(value){
  if(!exact(value,['type','title','required','options'])||
     !['single','multiple','text'].includes(value.type)||typeof value.required!=='boolean')return null;
  const title=clean(value.title,100);
  if(!title||!Array.isArray(value.options))return null;
  if(value.type==='text'){
    if(value.options.length)return null;
    return {type:value.type,title,required:value.required,options:[]};
  }
  if(value.options.length<2||value.options.length>5)return null;
  const options=value.options.map(o=>clean(o,60));
  if(options.some(o=>!o)||new Set(options).size!==options.length)return null;
  return {type:value.type,title,required:value.required,options};
}
function answersFor(questions,values){
  if(!Array.isArray(values)||values.length!==questions.length)return null;
  const result=[];
  for(let i=0;i<questions.length;i++){
    const q=questions[i],v=values[i];
    if(v===null){if(q.required)return null;result.push(null);continue;}
    if(q.type==='text'){
      const value=clean(v,160);if(!value)return null;result.push(value);
    }else if(q.type==='single'){
      if(!Number.isInteger(v)||v<0||v>=q.options.length)return null;
      result.push(v);
    }else{
      if(!Array.isArray(v)||!v.length||v.length>q.options.length||
         !v.every(n=>Number.isInteger(n)&&n>=0&&n<q.options.length)||new Set(v).size!==v.length)return null;
      result.push(v.slice().sort((a,b)=>a-b));
    }
  }
  return result;
}
export function validateDemoSurveys(records){
  if(!Array.isArray(records)||records.length>20)return false;
  const ids=new Set();
  return records.every(s=>{
    if(!exact(s,['id','title','status','createdAt','questions','answers'])||
       !validId(s.id)||ids.has(s.id)||!clean(s.title,80)||clean(s.title,80)!==s.title||
       !['draft','open','closed'].includes(s.status)||typeof s.createdAt!=='string'||
       !Number.isFinite(Date.parse(s.createdAt))||new Date(s.createdAt).toISOString()!==s.createdAt||
       !Array.isArray(s.questions)||s.questions.length<1||s.questions.length>5||
       !Array.isArray(s.answers)||s.answers.length>100||(s.status==='draft'&&s.answers.length))return false;
    for(const q of s.questions){
      const normalized=question(q);
      if(!normalized||JSON.stringify(normalized)!==JSON.stringify(q))return false;
    }
    for(const values of s.answers){
      const normalized=answersFor(s.questions,values);
      if(!normalized||JSON.stringify(normalized)!==JSON.stringify(values))return false;
    }
    ids.add(s.id);return true;
  });
}
export function createDemoSurveys({now=Date.now,store=null}={}){
  let records=[];
  const lastWrite=new WeakMap(),respondents=new WeakMap();
  const read=()=>store?store.snapshot():structuredClone(records);
  function update(change){
    if(store)return store.update(change);
    const result=change(structuredClone(records));
    if(result.status===200)records=result.records;
    return result;
  }
  function view(session,items){
    const admin=session.role==='admin';
    const result=[];
    for(const s of items){
      if(!admin&&s.status==='draft')continue;
      const item={id:s.id,title:s.title,status:s.status,createdAt:s.createdAt,
        questions:s.questions.map(q=>({...q,options:q.options.slice()})),
        answered:respondents.get(session)?.has(s.id)===true};
      if(admin){
        item.responseCount=s.answers.length;
        item.results=s.questions.map((q,i)=>{
          const values=s.answers.map(a=>a[i]).filter(v=>v!==null);
          if(q.type==='text')return {answered:values.length,texts:values};
          return {answered:values.length,counts:q.options.map((_,n)=>values.filter(v=>q.type==='single'?v===n:v.includes(n)).length)};
        });
      }
      result.push(item);
    }
    return {surveys:result};
  }
  function snapshot(session){return view(session,read());}
  function mutate(session,body){
    const admin=session.role==='admin',op=body?.operation;
    if(!['create','publish','close','delete','answer'].includes(op))return fail(400,'invalid_survey');
    if(op!=='answer'&&!admin)return fail(403,'forbidden');
    const updated=update(items=>{
      const result=()=>({status:200,records:items});
      if(op==='create'){
        if(!exact(body,['operation','title','questions'])||!Array.isArray(body.questions)||
           body.questions.length<1||body.questions.length>5)return fail(400,'invalid_survey');
        const title=clean(body.title,80),questions=body.questions.map(question);
        if(!title||questions.some(q=>!q))return fail(400,'invalid_survey');
        if(items.length>=20)return fail(409,'survey_capacity');
        items.push({id:randomBytes(16).toString('hex'),title,status:'draft',questions,
          createdAt:new Date(now()).toISOString(),answers:[]});
        return result();
      }
      if(!exact(body,op==='answer'?['operation','id','answers']:['operation','id'])||!validId(body.id))return fail(400,'invalid_survey');
      const index=items.findIndex(s=>s.id===body.id),s=items[index];
      if(!s||(!admin&&s.status==='draft'))return fail(404,'survey_not_found');
      if(op==='answer'){
        if(admin)return fail(403,'visitor_response_only');
        if(s.status!=='open'||respondents.get(session)?.has(s.id))return fail(409,'survey_not_accepting');
        if(s.answers.length>=100)return fail(409,'response_capacity');
        const values=answersFor(s.questions,body.answers);
        if(!values)return fail(400,'invalid_answers');
        if(now()-(lastWrite.get(session)??-Infinity)<1000)return fail(429,'too_many_answers');
        s.answers.push(values);return result();
      }
      if(op==='publish'&&s.status==='draft')s.status='open';
      else if(op==='close'&&s.status==='open')s.status='closed';
      else if(op==='delete'&&s.status==='draft')items.splice(index,1);
      else return fail(409,'invalid_survey_state');
      return result();
    });
    if(updated.status!==200)return updated;
    if(op==='answer'){
      lastWrite.set(session,now());
      const ids=respondents.get(session)||new Set();
      ids.add(body.id);respondents.set(session,ids);
    }
    return {status:200,...view(session,updated.records)};
  }
  return Object.freeze({snapshot,mutate,persistent:store?.persistent===true});
}

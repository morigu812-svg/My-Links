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
export function createDemoSurveys({now=Date.now}={}){
  const surveys=new Map();
  const lastWrite=new WeakMap();
  function snapshot(session){
    const admin=session.role==='admin';
    const result=[];
    for(const s of surveys.values()){
      if(!admin&&s.status==='draft')continue;
      const item={id:s.id,title:s.title,status:s.status,createdAt:s.createdAt,
        questions:s.questions.map(q=>({...q,options:q.options.slice()})),
        answered:s.respondents.has(session)};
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
  function mutate(session,body){
    const admin=session.role==='admin',op=body?.operation;
    if(!['create','publish','close','delete','answer'].includes(op))return fail(400,'invalid_survey');
    if(op!=='answer'&&!admin)return fail(403,'forbidden');
    const result=()=>({status:200,...snapshot(session)});
    if(op==='create'){
      if(!exact(body,['operation','title','questions'])||!Array.isArray(body.questions)||
         body.questions.length<1||body.questions.length>5)return fail(400,'invalid_survey');
      const title=clean(body.title,80),questions=body.questions.map(question);
      if(!title||questions.some(q=>!q))return fail(400,'invalid_survey');
      if(surveys.size>=20)return fail(409,'survey_capacity');
      const id=randomBytes(16).toString('hex');
      surveys.set(id,{id,title,status:'draft',questions,createdAt:new Date(now()).toISOString(),
        respondents:new WeakSet(),answers:[]});
      return result();
    }
    if(!exact(body,op==='answer'?['operation','id','answers']:['operation','id'])||!validId(body.id))return fail(400,'invalid_survey');
    const s=surveys.get(body.id);
    if(!s||(!admin&&s.status==='draft'))return fail(404,'survey_not_found');
    if(op==='answer'){
      if(admin)return fail(403,'visitor_response_only');
      if(s.status!=='open'||s.respondents.has(session))return fail(409,'survey_not_accepting');
      if(s.answers.length>=100)return fail(409,'response_capacity');
      const values=answersFor(s.questions,body.answers);
      if(!values)return fail(400,'invalid_answers');
      const time=now();
      if(time-(lastWrite.get(session)??-Infinity)<1000)return fail(429,'too_many_answers');
      lastWrite.set(session,time);
      s.respondents.add(session);s.answers.push(values);
      return result();
    }
    if(op==='publish'&&s.status==='draft')s.status='open';
    else if(op==='close'&&s.status==='open')s.status='closed';
    else if(op==='delete'&&s.status==='draft')surveys.delete(s.id);
    else return fail(409,'invalid_survey_state');
    return result();
  }
  return Object.freeze({snapshot,mutate});
}

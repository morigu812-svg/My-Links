import { randomBytes } from 'node:crypto';

// Synthetic communications only; no production chat, accounts, links or attachments.
const id = () => randomBytes(16).toString('hex');
const fail = (status,error) => ({status,error});
const validKeys = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value,key));
const validId = value => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
const emojis = ['👍','❤️','😂','🎉','😮'];
function text(value, limit, multiline = false) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  const controls = multiline ? /[\u0000-\u0009\u000b-\u001f\u007f]/ : /[\u0000-\u001f\u007f]/;
  return !trimmed || trimmed.length > limit || controls.test(trimmed) ? '' : trimmed;
}

export function validateDemoNotices(records){
  if(!Array.isArray(records)||records.length>20)return false;
  const ids=new Set();
  return records.every(item=>{
    if(!validKeys(item,['id','title','text','createdAt'])||!validId(item.id)||ids.has(item.id)||
       !text(item.title,80)||text(item.title,80)!==item.title||!text(item.text,400,true)||text(item.text,400,true)!==item.text||
       typeof item.createdAt!=='string'||!Number.isFinite(Date.parse(item.createdAt))||
       new Date(item.createdAt).toISOString()!==item.createdAt)return false;
    ids.add(item.id);return true;
  });
}
export function createDemoCommunications({now=Date.now,noticeStore=null}={}) {
  let notices = [], messages = [], direct = [];
  const readNotices=()=>noticeStore?noticeStore.snapshot():notices.slice();
  function updateNotices(change){
    if(noticeStore)return noticeStore.update(change);
    const result=change(notices.slice());
    if(result.status===200)notices=result.records;
    return result;
  }
  const rate = new WeakMap(), actors = new Map(), reactions = new Map();
  let globalWindow = now(), globalWrites = 0;
  const actor = session => actors.get(session);
  const peer = value => [...actors.values()].find(a => a.id === value);
  const allowed = (entry, a) => !!a && (entry.from === a.id || entry.to === a.id);
  function decorate(entry,session) {
    const votes = reactions.get(entry.id);
    if (!votes?.size) return entry;
    return {...entry,reactions:emojis.map(emoji=>({emoji,count:[...votes.values()].filter(v=>v===emoji).length})).filter(v=>v.count),
      myReaction:votes.get(session)||''};
  }
  function snapshot(kind, session) {
    if (kind === 'notices') return {notices:readNotices()};
    if (kind === 'chat') return {messages:messages.map(entry=>decorate(entry,session))};
    const a=actor(session);
    return {self:a?.id||null,peers:a?[...actors.values()].filter(p=>p.id!==a.id).map(p=>({...p})):[],
      messages:a?direct.filter(entry=>allowed(entry,a)).slice(-100).map(entry=>decorate(entry,session)):[]};
  }
  function removeEntries(entries) { for(const entry of entries)reactions.delete(entry.id); }
  function leave(session) {
    const a=actor(session);
    if(a){removeEntries(direct.filter(entry=>allowed(entry,a)));direct=direct.filter(entry=>!allowed(entry,a));actors.delete(session);}
  }
  function endSession(session){
    leave(session);
    for(const [key,votes] of reactions){votes.delete(session);if(!votes.size)reactions.delete(key);}
  }
  function takeRate(session) {
    const time=now();
    if(time-globalWindow>=60000){globalWindow=time;globalWrites=0;}
    if(time-(rate.get(session)??-Infinity)<2000||globalWrites>=60)return false;
    rate.set(session,time);globalWrites++;return true;
  }
  function mutate(kind,session,body) {
    if(!['notices','chat','direct'].includes(kind))return fail(404,'not_found');
    const admin=session.role==='admin', operation=body?.operation, dm=kind==='direct';
    const result=()=>({status:200,...snapshot(kind,session)});
    if(kind==='notices'){
      if(!admin)return fail(403,'forbidden');
      const updated=updateNotices(records=>{
        if(operation==='delete'){
          if(!validKeys(body,['operation','id'])||!validId(body.id))return fail(400,'invalid_message');
          if(!records.some(item=>item.id===body.id))return fail(404,'message_not_found');
          return {status:200,records:records.filter(item=>item.id!==body.id)};
        }
        if(operation!=='post'||!validKeys(body,['operation','title','text']))return fail(400,'invalid_message');
        const title=text(body.title,80),message=text(body.text,400,true);
        if(!title||!message)return fail(400,'invalid_message');
        if(records.length>=20)return fail(409,'notice_capacity');
        if(!takeRate(session))return fail(429,'too_many_messages');
        return {status:200,records:[Object.freeze({id:id(),title,text:message,createdAt:new Date(now()).toISOString()}),...records]};
      });
      return updated.status===200?{status:200,notices:updated.records}:updated;
    }
    if(dm&&(operation==='join'||operation==='leave')){
      if(!validKeys(body,['operation']))return fail(400,'invalid_message');
      if(operation==='leave'){leave(session);return result();}
      if(!actor(session)){
        if(actors.size>=64)return fail(409,'peer_capacity');
        if(!takeRate(session))return fail(429,'too_many_messages');
        actors.set(session,Object.freeze({id:id(),role:admin?'admin':'visitor'}));
      }
      return result();
    }
    const a=actor(session);
    if(dm&&!a)return fail(403,'direct_opt_in_required');
    const list=dm?direct:messages;
    if(operation==='delete'||operation==='react'){
      const keys=operation==='delete'?['operation','id']:['operation','id','emoji'];
      if(!validKeys(body,keys)||!validId(body.id))return fail(400,'invalid_message');
      if(operation==='react'&&!emojis.includes(body.emoji))return fail(400,'invalid_message');
      if(operation==='delete'&&!dm&&!admin)return fail(403,'forbidden');
      const entry=list.find(item=>item.id===body.id&&(!dm||allowed(item,a)));
      if(!entry)return fail(404,'message_not_found');
      if(operation==='delete'){
        if(dm&&entry.from!==a.id)return fail(403,'forbidden');
        removeEntries([entry]);
        if(dm)direct=direct.filter(item=>item.id!==entry.id);
        else messages=messages.filter(item=>item.id!==entry.id);
      }else{
        if(!takeRate(session))return fail(429,'too_many_messages');
        const votes=reactions.get(entry.id)||new Map();
        if(votes.get(session)===body.emoji)votes.delete(session);else votes.set(session,body.emoji);
        if(votes.size)reactions.set(entry.id,votes);else reactions.delete(entry.id);
      }
      return result();
    }
    const keys=['operation','text',...(dm?['peer']:[]),...(Object.hasOwn(body||{},'replyTo')?['replyTo']:[])];
    if(operation!=='post'||!validKeys(body,keys))return fail(400,'invalid_message');
    const message=text(body.text,400,true);
    if(!message)return fail(400,'invalid_message');
    const recipient=dm&&validId(body.peer)?peer(body.peer):null;
    if(dm&&(!recipient||recipient.id===a.id))return fail(404,'peer_not_found');
    if(Object.hasOwn(body,'replyTo')){
      if(!validId(body.replyTo))return fail(400,'invalid_message');
      if(!list.some(item=>item.id===body.replyTo&&(!dm||((item.from===a.id&&item.to===recipient.id)||(item.to===a.id&&item.from===recipient.id)))))return fail(404,'message_not_found');
    }
    if(!takeRate(session))return fail(429,'too_many_messages');
    const entry=Object.freeze({id:id(),text:message,createdAt:new Date(now()).toISOString(),
      role:admin?'admin':'visitor',
      ...(dm?{from:a.id,to:recipient.id}:{}),...(body.replyTo?{replyTo:body.replyTo}:{})});
    if(dm){direct=[...direct,entry];removeEntries(direct.slice(0,-200));direct=direct.slice(-200);}
    else{messages=[...messages,entry];removeEntries(messages.slice(0,-100));messages=messages.slice(-100);}
    return result();
  }
  return Object.freeze({snapshot,mutate,endSession,noticesPersistent:noticeStore?.persistent===true});
}

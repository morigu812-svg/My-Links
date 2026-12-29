const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const ids=Array.from({length:6},(_,i)=>'browser'+i);
const data={LINK_CORE_REQUIRED_REPLY_browser3:'["required"]'};
const props={getProperties:()=>({...data}),getProperty:k=>data[k],deleteProperty:k=>delete data[k],setProperty:(k,v)=>data[k]=v,setProperties:o=>Object.assign(data,o)};
const ctx={SpreadsheetApp:{flush(){}},PropertiesService:{getScriptProperties:()=>props},Utilities:{getUuid:()=>String(Math.random())},
  LockService:{getScriptLock:()=>({tryLock(){return true},releaseLock(){}})},
  CacheService:{getScriptCache:()=>({get:()=>ids[3]})}};
vm.runInNewContext(fs.readFileSync('Code.gs','utf8'),ctx);
let secret=false;
Object.assign(ctx,{
  isSessionValid_:(role,t)=>role==='ADMIN'?t==='admin'||t==='limited':role==='VISITOR'&&t==='user',
  deskFeatures_:t=>t==='admin'?['direct','directory']:['direct'],
  auditAdminOperation_(){},securityEvent_(){},visitorDmSessionCurrent_:id=>id===ids[3],
  reviewRoom_:id=>id===ids[3]&&secret?{active:true}:null,reviewConversation_:id=>({secret:id}),
  supabaseChatMode_:()=>'supabase',getClickBrowserNames_:()=>new Map(),readChunkedJsonCache_:()=>null,writeChunkedJsonCache_(){},
  supabaseChatRequest_:(method,q)=>{
    if(q.startsWith('link_core_visitor_chat_identity'))return ids.map(browser_id=>({browser_id}));
    if(q.includes('recipient=like.'))return ids.map(id=>({recipient:'vb_'+id,id}));
    assert.ok(q.includes('recipient=in.('+ids.slice(0,5).map(id=>'vb_'+id).join(',')+')'));
    return q.includes('&id=in.')?[{id:'required',seq:0}]:[{id:'new',seq:2},{id:'old',seq:1}];
  }
});
const merge=(groups,t='admin')=>ctx.visitorDirectChatProxy({operation:'merge',groups},t);
const groups=ids.map(id=>[id]);
for(const token of ['user','limited'])assert.throws(()=>merge(groups.slice(0,2),token));
for(const invalid of [groups,groups.slice(0,1),[groups[0],groups[0]],[groups[0],['invalidId']]])assert.throws(()=>merge(invalid));
merge(groups.slice(0,2));
assert.throws(()=>merge(groups.slice(1,3)));
merge([ids.slice(0,2),...groups.slice(2,5)]);
assert.throws(()=>merge([ids.slice(0,5),groups[5]]));
const rooms=ctx.visitorDirectChatProxy({operation:'list'},'admin').rooms;
assert.equal(rooms.length,2);
assert.equal(rooms[0].members.length,5);
assert.ok(ctx.visitorReplyGate_('user'));
const read=()=>ctx.visitorDirectChatProxy({operation:'read'},'user');
assert.equal(read().messages.map(m=>m.id).join(','),'required,old,new');
secret=true;
assert.equal(read().secret,ids[3]);
assert.throws(()=>ctx.visitorDirectChatProxy({operation:'read',browser:ids[0]},'user'));
console.log('PASS: merge groups, access, stale selection, replies, timeline and secret isolation');
secret=false;
const split=(members,t='admin')=>ctx.visitorDirectChatProxy({operation:'split',members},t);
const merged=ids.slice(0,5);
const oldRoute=read().route;
const backend=ctx.supabaseChatRequest_;
ctx.CacheService.getScriptCache=()=>({get:key=>key==='LINK_CORE_VISITOR_DM_user'?ids[3]:null,put(){}});
let delivered;
ctx.supabaseChatRequest_=(method,q,payload)=>{
  if(method==='post'){delivered=payload;return [];}
  if(q.startsWith('link_core_chat?id=eq.'))return [];
  return backend(method,q);
};
ctx.visitorDirectChatProxy({operation:'send',route:oldRoute,message:'test',message_id:'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'},'user');
assert.equal(delivered.recipient,'vb_browser3');
ctx.supabaseChatRequest_=backend;
for(const t of ['limited','user'])assert.throws(()=>split(merged,t));
for(const members of [ids,merged.slice(0,4),[ids[0],ids[0]],merged.slice().reverse()])assert.throws(()=>split(members));
assert.equal(ctx.visitorGroup_(ids[0]).length,5);
ctx.supabaseChatRequest_=(method,q)=>{
  if(q.includes('select=id,recipient'))return [{id:'required',recipient:'vb_browser3'}];
  assert.ok(q.includes('recipient=eq.vb_browser3&'));
  return [{id:'required',seq:0}];
};
assert.ok(split(merged).ok);
assert.throws(()=>split(merged));
assert.notEqual(oldRoute,read().route);
assert.equal(ctx.visitorRequiredReplies_(ids[0]).length,0);
assert.equal(ctx.visitorRequiredReplies_(ids[3])[0],'required');
for(const id of ids)assert.equal(ctx.visitorGroup_(id).join(','),id);
assert.throws(()=>ctx.visitorDirectChatProxy({operation:'send',route:oldRoute,message:'stale',message_id:'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'},'user'),/送信先/);
for(const id of merged)data['LB_DM_GROUP_'+id]=JSON.stringify(merged);
assert.ok(split(merged).ok);
console.log('PASS: split, legacy groups, permissions, routing and required replies');

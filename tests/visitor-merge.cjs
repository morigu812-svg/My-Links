const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const ids=Array.from({length:6},(_,i)=>'browser'+i);
const data={LINK_CORE_REQUIRED_REPLY_browser3:'["required"]'};
const props={getProperties:()=>({...data}),getProperty:k=>data[k],setProperties:o=>Object.assign(data,o)};
const ctx={PropertiesService:{getScriptProperties:()=>props},Utilities:{getUuid:()=>String(Math.random())},
  LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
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

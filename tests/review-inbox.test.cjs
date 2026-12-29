const {strict:assert}=require('node:assert');
const fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const source=fs.readFileSync('Code.gs','utf8');
const settings={},peer='visitor01',device='a'.repeat(64),rows=[],requests=[];
const props={getProperty:k=>settings[k]??null,setProperty:(k,v)=>settings[k]=v,deleteProperty:k=>delete settings[k],getProperties:()=>({...settings})};
const sheet={
 appendRow:r=>rows.push(r),getLastRow:()=>rows.length,
 getRange:(i,j,n=1,w=1)=>({
   getValues:()=>rows.slice(i-1,i-1+n).map(row=>row.slice(j-1,j-1+w)),
   setValue:v=>rows[i-1][j-1]=v,
   createTextFinder:id=>({matchEntireCell:()=>({findNext:()=>{
     const index=rows.findIndex(r=>r[0]===id);
     return index<0?null:{getRow:()=>index+1};
   }})})
 })
};
const ctx={
 PropertiesService:{getScriptProperties:()=>props},
 Utilities:{getUuid:crypto.randomUUID,computeDigest:(_,v)=>Array.from(crypto.createHash('sha256').update(v).digest()),DigestAlgorithm:{SHA_256:1},Charset:{UTF_8:1}},
 CacheService:{getScriptCache:()=>({get:k=>k==='LINK_CORE_VISITOR_DM_user'?peer:null,put(){}})},
 LockService:{getScriptLock:()=>({tryLock(){return true},releaseLock(){}})},
 SpreadsheetApp:{create:()=>({getId:()=>1}),openById:()=>({getSheetByName:()=>rows.length?sheet:null,insertSheet:()=>sheet}),flush(){}}
};
vm.runInNewContext(source,ctx);
Object.assign(ctx,{
 isSessionValid_:(role,t)=>role==='AUDIT'?t==='audit':role==='ADMIN'&&t==='admin',
 requireLinkViewer_:t=>assert.ok(['user','admin'].includes(t)),
 getAuthRateState_(){},checkAuthRateLimit_(){},recordAuthFailure_(){},clearAuthFailures_(){},
 supabaseChatMode_:()=>'supabase',loginSupportInbox_:()=>true,
 visitorRequiredReplies_:()=>[],getClickBrowserNames_:()=>new Map(),
 readChunkedJsonCache_:()=>null,writeChunkedJsonCache_(){},
 supabaseChatRequest_:(method,path,data)=>{requests.push({method,path,data});return [];},
 visitorDirectoryData_:()=>({logs:[{browserId:peer}]})
});
settings.LINK_CORE_SUPER_ADMIN_PASSWORD='test-only';
const audit=(operation,extra={})=>ctx.reviewAdmin({operation,device,peer,...extra},'audit');
const user=(operation,extra={})=>ctx.visitorDirectChatProxy({operation,...extra},'user');
const normal=operation=>ctx.visitorDirectChatProxy({operation,browser:peer},'admin');
const toggle={operation:'toggle',peer,device,enabled:true,route:''};
for(const token of ['user','admin'])assert.throws(()=>ctx.reviewAdmin(toggle,token));
assert.throws(()=>user('toggle'));
assert.throws(()=>audit('register',{password:'wrong'}));
assert.throws(()=>audit('list'));
audit('register',{password:'test-only'});
assert.throws(()=>audit('list',{device:'b'.repeat(64)}));
audit('toggle',toggle);
const route=user('read').route;
const send={message_id:crypto.randomUUID(),message:'=1+1',route};
assert.throws(()=>user('send',{...send,route:''}));
assert.throws(()=>user('send',{...send,upload_id:'file'}));
user('send',send);user('send',send);
assert.equal(requests.length,0);
assert.equal(audit('notice').unread,1);
assert.equal(audit('read').messages[0].message,send.message);
assert.equal(rows[1][3],JSON.stringify(send.message));
audit('markRead',{message_ids:[send.message_id]});
assert.equal(audit('notice').unread,0);
audit('send',{...send,message:'response',message_id:crypto.randomUUID(),reply_to:send.message_id});
assert.equal(user('read').messages[1].message,'response');
assert.equal(normal('read').messages.length,0);
assert.equal(normal('list').incoming.length,0);
assert.equal(requests.some(r=>r.method!=='get'),false);
audit('toggle',{enabled:false,route});
assert.throws(()=>user('send',send));
assert.equal(user('read').messages.length,0);
assert.equal(audit('read').messages.length,2);
audit('register',{password:'test-only',device:'b'.repeat(64)});
assert.throws(()=>audit('read'));
console.log('Review inbox access, routing, receipts, retry and revocation passed');

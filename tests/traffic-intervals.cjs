const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const gas=read('Code.gs'),admin=read('admin-page.js'),visitor=read('index-page.js');
const method=gas.slice(gas.indexOf('function getChatMessages('),gas.indexOf('function privateChatBrowserId_'));
for(const mode of ['supabase','sheet']){
 let authorized=false;
 const rows=[{id:'a',author:'利用者',message:'content'},{id:'b',author:'管理者'}];
 const run=new Function('requireAdmin_','supabaseChatMode_','supabaseChatRows_','CHAT_MAX_MESSAGES','getPublicChatMessages_','requireLinkViewer_',method+';return getChatMessages;')(
  (token,_,permission)=>{assert.equal(permission,'publicChat');if(token!=='valid')throw Error('denied');authorized=true},
  ()=>mode,q=>{assert.ok(authorized);assert.equal(q.select,'id,author');return rows},100,
  ()=>({messages:rows}),()=>{});
 assert.throws(()=>run('bad',{summary:true}),/denied/);
 assert.deepEqual(run('valid',{summary:true}),{incomingIds:['a']});
 assert.deepEqual(run('valid').messages,rows);
}
assert.match(admin,/refreshAdminChat\(\);\},180000\)/);
assert.match(visitor,/refreshVisitorOnline\(\);\s*\}, 60000\)/);
assert.match(admin,/adminViewCountsAt<300000/);
assert.match(visitor,/viewCountsFetchedAt<300000/);
assert.match(read('broadcasts.js'),/updateInterval=1800000/);
console.log('PASS read intervals, authorized inbox summary and full conversation');

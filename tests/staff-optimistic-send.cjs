const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const source=read('admin-page.js'),realtime=read('chat-realtime.js');
function extract(s,a,b){const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return s.slice(i,j)}
async function run(){
 let token='admin',seq=0,requests=[],renders=[],statuses=[],resolve,reject;
 const outgoing=new Map(),nodes=new Map();
 const $=id=>{if(!nodes.has(id))nodes.set(id,{disabled:false,value:'',files:[],focus(){}});return nodes.get(id)};
 const input=$('staffChatInput'),file=$('staffAttachmentInput');
 let target=null;const reply={get target(){return target},clear(){target=null},select(v){target=v}};
 const context={$,staffOutgoing:outgoing,staffActiveRoom:'',staffNickname:'Admin',staffChat:{classList:{contains:()=>true}},
  staffMessageCache:[],staffMessages:{closest:()=>({scrollHeight:100,scrollTop:0})},closeStaffMessageActions(){},
  staffInput:input,staffAttachmentInput:file,staffReply:reply,staffAttachmentClear:$('clear'),staffScreenshotChoose:$('photo'),
  staffTalkApiReady:true,staffOwnMailbox:'own',staffBrowserId:'browser',staffAuthPilot:false,adminSession:{getItem:()=>token},ADMIN_TOKEN_KEY:'token',
  staffPendingAttachmentRequestId:'',crypto:{randomUUID:()=> 'msg-'+(++seq)},refreshStaffFileSelection(){},refreshStaffChat:async()=>{},
  updateChatSendStatus:(id,label,error)=>statuses.push({label,error}),adminChatRealtime:{send:(...args)=>{requests.push(args);return new Promise((a,b)=>{resolve=a;reject=b})}}};
 const helpers=extract(source,'  function staffMessagesWithOutgoing(','  function renderStaffMessages(');
 const send=extract(source,'  async function sendStaffChatPost(','  const memoOverlay');
 const api=new Function('c','with(c){'+helpers+send+';return {sendStaffChatPost,staffMessagesWithOutgoing,restoreStaffOutgoing};}')(context);
 context.renderStaffMessages=(rows,t)=>renders.push(api.staffMessagesWithOutgoing(rows,t,context.staffActiveRoom).map(x=>({...x})));
 input.value='hello';let pending=api.sendStaffChatPost();
 assert.equal(requests.length,1);assert.equal(input.value,'');assert.equal(renders.at(-1)[0].message,'hello');
 const id=requests[0][5];assert.equal(renders.at(-1)[0].id,id);assert.equal(statuses.at(-1).label,'');
 assert.equal(api.staffMessagesWithOutgoing([],token,'other').length,0);
 assert.equal(api.staffMessagesWithOutgoing([],'other-token','').length,0);
 assert.equal(api.staffMessagesWithOutgoing([],token,'').length,1);
 // A realtime echo can arrive before the send response.
 const actual={id,message:'hello',own:true,readCount:0};context.staffMessageCache=[actual];
 const echoed=api.staffMessagesWithOutgoing([actual],token,'');assert.equal(echoed.length,1);assert.equal(echoed[0],actual);
 input.value='new draft';resolve({ok:true});await pending;assert.equal(input.value,'new draft');assert.equal(outgoing.size,0);
 // The send response can also arrive before the first authoritative read.
 target={id:'old',author:'Peer',message:'quoted'};input.value='reply';pending=api.sendStaffChatPost();
 assert.equal(renders.at(-1).at(-1).reply.message,'quoted');assert.equal(requests.at(-1)[4],'old');assert.equal(reply.target,null);
 const id2=requests.at(-1)[5];resolve({ok:true});await pending;assert.equal(api.staffMessagesWithOutgoing([actual],token,'').length,2);
 assert.equal(api.staffMessagesWithOutgoing([actual,{id:id2,message:'reply',own:true}],token,'').length,2);assert.equal(outgoing.size,0);
 // Failures preserve the text in a local bubble, and do not auto-resend.
 input.value='failed text';pending=api.sendStaffChatPost();const id3=requests.at(-1)[5];input.value='another draft';
 reject(Error('offline'));await pending;assert.equal(outgoing.get(id3).item._localState,'failed');assert.equal(input.value,'another draft');
 api.restoreStaffOutgoing(id3,token);assert.equal(input.value,'another draft');assert.equal(outgoing.size,1);
 input.value='';api.restoreStaffOutgoing(id3,token);assert.equal(input.value,'failed text');assert.equal(outgoing.size,0);
 assert.ok(statuses.every(s=>!s.label.includes('送信中')&&!s.label.includes('アップロード中')));
 const method=extract(realtime,'      send(chatType,','\n    };');
 const transport=new Function('chatRequest','crypto','return ({'+method+'});')((action,params)=>params,{randomUUID:()=> 'default-id'});
 assert.equal(transport.send('staff','x','',undefined,'reply-id','fixed-id').message_id,'fixed-id');
 assert.equal(transport.send('public','x','').message_id,'default-id');
 assert.ok(source.includes('staffOutgoing.clear();'));const script=read('admin.html').match(/chat-realtime[.]js[?]v=[a-zA-Z0-9_.-]+/);
 assert.ok(script && read('sw.js').includes("'./"+script[0]+"'"),'service worker must match the deployed staff chat transport');
 console.log('PASS: immediate silent text and reply display, exact UUID echo reconciliation, error recovery, draft and room isolation, transport compatibility');
}
run().catch(e=>{console.error(e);process.exitCode=1});

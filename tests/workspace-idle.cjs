const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const admin=read('admin-page.js'),visitor=read('index-page.js');
function extract(s,start,end){const a=s.indexOf(start),b=s.indexOf(end,a+start.length);assert.ok(a>=0&&b>a,start);return s.slice(a,b)}
async function run(){
 // The same response feeds the unread indicator even if the chat is closed.
 let open=false,hidden=false,token='session',revision=0,rendered=[],unreads=[],status={textContent:''},messages=[{id:'a'}];
 const context={canUse:key=>key==='publicChat',adminSession:{getItem:()=>token},ADMIN_TOKEN_KEY:'key',get visitorChatRevision(){return revision},
  chatLoading:false,document:{get hidden(){return hidden}},loadVisitorChatRead:async()=>{},serverCall:async()=>({messages}),
  adminChatRealtime:null,chatOverlay:{classList:{contains:()=>open}},lastVisitorChatMessages:[],
  renderChatMessages:m=>rendered.push(m),updateVisitorChatUnread:m=>unreads.push(m),$:()=>status};
 const refresh=new Function('c','with(c){'+extract(admin,'async function refreshAdminChat()','  function hideMainChats()')+';return refreshAdminChat;}')(context);
 await refresh();assert.equal(rendered.length,0);assert.equal(unreads.length,1);assert.deepEqual(context.lastVisitorChatMessages,[]);assert.deepEqual(unreads[0],messages);
 open=true;messages=[{id:'b'}];await refresh();assert.equal(rendered.length,1);assert.deepEqual(rendered[0],messages);
 let finish;context.serverCall=()=>new Promise(r=>finish=r);
 const inFlight=refresh();await Promise.resolve();open=false;finish({messages:[{id:'c'}]});await inFlight;
 assert.equal(rendered.length,1);assert.equal(unreads.length,3);assert.equal(context.lastVisitorChatMessages[0].id,'c');
 open=true;context.renderChatMessages(context.lastVisitorChatMessages);assert.equal(rendered.at(-1)[0].id,'c');
 assert.match(admin,/openMainChat\(chatOverlay, '利用者チャット'\);renderChatMessages\(lastVisitorChatMessages\)/);
 assert.match(admin,/lastVisitorChatMessages = lastVisitorChatMessages\.filter\(message=>message\.id!==item\.id\)/);
 // No redraw of unchanged counts, but changes and absent/added labels still work.
 for(const [source,name,end,key,cls] of [[visitor,'paintVisitorViewCounts','let viewCountsRequest','linkId','visitor-view-count'],[admin,'paintAdminCardViewCounts','  function fetchAdminViewCounts','id','admin-view-count']]){
  let writes=0,label='閲覧数 12回',node={get textContent(){return label},set textContent(v){writes++;label=v},remove(){present=false}},present=true;
  const card={dataset:{[key]:'item'},querySelector:s=>s==='.'+cls?(present?node:null):{append(n){node=n;present=true}}};
  const cards=[card],list={querySelectorAll:selector=>selector==='[data-folder-views]'?[]:cards};
  const counts=new Map([['item',12]]);
  const doc={querySelectorAll:()=>cards,createElement:()=>({textContent:''})};
  const paint=new Function('document','$','visitorViewCounts','adminViewCounts','visitorToken','view','state','syncAdminViewCountSession','visibleLinks','reorderLinkCards',extract(source,'function '+name+'()',end)+';return '+name+';')(doc,()=>list,counts,counts,'session','all',{view:'all'},()=> 'session',()=>[],()=>{});
  paint();assert.equal(writes,0);counts.set('item',13);paint();assert.equal(writes,1);paint();assert.equal(writes,1);
  counts.delete('item');paint();assert.equal(present,false);counts.set('item',7);paint();assert.equal(present,true);assert.equal(node.textContent,'閲覧数 7回');
 }
 let scans=0;const onChanges=new Function('paintVisitorViewCounts',extract(visitor,'function onVisitorCardChanges(','new MutationObserver(onVisitorCardChanges)')+';return onVisitorCardChanges;')(()=>scans++);
 const card={nodeType:1,matches:()=>true},other={nodeType:1,matches:()=>false},next={nodeType:1,matches:()=>true};
 onChanges([{addedNodes:[card],removedNodes:[card]}]);assert.equal(scans,0);
 onChanges([{addedNodes:[other],removedNodes:[]}]);assert.equal(scans,0);
 onChanges([{addedNodes:[next],removedNodes:[card]},{addedNodes:[card],removedNodes:[]}]);assert.equal(scans,1);
 console.log('PASS: closed chat keeps unread and cached messages, in-flight close, reopening, changed-only counts and reorder-only observer');
}
run().catch(e=>{console.error(e);process.exitCode=1;});

const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const source=read('admin-page.js');
function extract(a,b){const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert.ok(i>=0&&j>i,a);return source.slice(i,j)}
class Node {
 constructor(){this.children=[];this.classList={add(){}};this.parent=null;this.insertions=0;}
 append(...nodes){for(const node of nodes)this.insertBefore(node,null);}
 setAttribute(){}
 closest(){return null;}
 get firstChild(){return this.children[0]||null;}
 get nextSibling(){return this.parent?.children[this.parent.children.indexOf(this)+1]||null;}
 remove(){if(this.parent){const p=this.parent;p.children.splice(p.children.indexOf(this),1);this.parent=null;}}
 insertBefore(node,cursor){node.remove();const at=cursor?this.children.indexOf(cursor):this.children.length;assert.ok(at>=0);this.children.splice(at,0,node);node.parent=this;this.insertions++;}
}
const doc={createElement:()=>new Node()};
const build=new Function('document','window',extract('  function buildChatBubbles(','  const adminVisitorReply')+';return buildChatBubbles;')(doc,{LinkBaseChatLinks:{render(){}}});
const reconcile=new Function(extract('  function reconcileStaffMessageNodes(','  function renderStaffMessages(')+';return reconcileStaffMessageNodes;')();
const msg=(id,extra={})=>({id,message:'Message '+id,createdAt:'2026-12-12T08:00:00Z',own:false,author:'A',...extra});
let cache=new Map(),decorations=0;
function render(rows){const nextCache=new Map();const nodes=build(rows,()=>decorations++,{cache,nextCache});cache=nextCache;return nodes}
const list=new Node(),rows=[msg('a'),msg('b'),msg('c')];
const initial=render(rows);reconcile(list,initial);const first=list.children.slice();
assert.equal(decorations,3);
list.insertions=0;reconcile(list,render(rows));assert.equal(decorations,3);assert.equal(list.insertions,0);
reconcile(list,render([rows[0],{...rows[1],readCount:1},rows[2],msg('d')]));
assert.equal(decorations,5);assert.equal(list.children[1],first[1]);assert.equal(list.children[3],first[3]);
assert.equal(list.insertions,2);
reconcile(list,render([rows[0],rows[2]]));assert.equal(list.children.length,3);
assert.equal(list.children[2],first[3]);
async function testPaging(){
 let requests=[],renders=[],reads=[],data=Array.from({length:350},(_,i)=>msg(String(i+1),{unread:false})),token='admin',generation=1;
 const nodes=new Map(),$=id=>{if(!nodes.has(id))nodes.set(id,{hidden:true,disabled:false,textContent:'',addEventListener(k,fn){this[k]=fn}});return nodes.get(id)};
 const context={canUse:key=>key==="staff",$,document:{hidden:false},adminSession:{getItem:()=>token},ADMIN_TOKEN_KEY:'key',staffChat:{classList:{contains:()=>true}},staffActiveRoom:'',staffOpenGeneration:generation,staffChatLoading:false,STAFF_RECENT_BATCH:50,STAFF_HISTORY_BATCH:200,staffVisibleLimit:50,staffNextCursor:null,staffRefreshRequestedWhileLoading:false,staffMessageCache:[],staffTalkApiReady:false,staffStatus:$('status'),staffMailboxPattern:/^mbx-/,updateStaffChatHeader(){},updateStaffUnread(){},renderStaffTalks(){},showStaffMessageNotice(){},renderStaffMessages:items=>renders.push(items.map(x=>x.id)),markDisplayedStaffUnread:async rows=>{reads.push(rows.length);return false},mergeStaffMessagePages:(a,b)=>[...new Map([...a,...b].map(x=>[x.id,x])).values()],readStaffRoom:async(t,o)=>{requests.push({...o});const end=o.beforeRow??data.length,start=Math.max(0,end-o.limit);return {room:o.room,messages:data.slice(start,end),nextCursor:start||null}}};
 const run=new Function('c','with(c){'+extract('  function updateStaffOlderButton() {','  let staffPresencePending')+';return refreshStaffChat;}')(context);
 const enabled=context.canUse;context.canUse=()=>false;await run();assert.equal(requests.length,0);context.canUse=enabled;
 await run();assert.equal(requests.length,1);assert.equal(requests[0].limit,50);assert.equal(renders[0].length,50);assert.equal(renders[0][0],'301');assert.equal(context.staffNextCursor,300);
 context.staffVisibleLimit+=50;await run();assert.equal(requests.length,2);assert.equal(requests[1].limit,100);assert.equal(renders.at(-1).length,100);
 data=data.filter(row=>row.id!=='345');await run();assert.ok(!renders.at(-1).includes('345'));
 context.staffVisibleLimit=250;await run();assert.equal(requests.at(-2).limit,200);assert.equal(requests.at(-1).limit,50);assert.equal(renders.at(-1).length,250);assert.ok(reads.every(n=>n<=200));
 assert.ok(!source.includes('staffFullRefreshRequestedWhileLoading'));
 assert.ok(read('admin.html').includes('id="staffLoadOlder"'));assert.ok(read('sw.js').includes(read('admin.html').match(/admin-page\.js\?v=[a-zA-Z0-9_.-]+/)[0]));
 console.log('PASS: stable message nodes, updated receipts, deletions, bounded history reads and on-demand older messages');
}
testPaging().catch(e=>{console.error(e);process.exitCode=1});

const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const source=read('admin-page.js');
const block=source.slice(source.indexOf('  const VISITOR_DIRECTORY_PAGE_SIZE ='),source.indexOf('  function visitorClickHistory(log)'));
assert.ok(block.length>1000);
class Node{
 constructor(tag='div'){this.tag=tag;this.children=[];this.dataset={};this.hidden=false;this.disabled=false;this.value='';this.textContent='';this.open=false;this.isConnected=true;this.events={};this.classList={add(){},toggle(){}}}
 append(...nodes){this.children.push(...nodes)}
 insertCell(){const cell=new Node('td');this.append(cell);return cell}
 replaceChildren(...nodes){this.children.forEach(n=>n.isConnected=false);this.children=nodes}
 addEventListener(k,v){this.events[k]=v}
 setAttribute(){}
 querySelector(tag){for(const n of this.children){if(n.tag===tag)return n;const found=n.querySelector?.(tag);if(found)return found}return null}
 closest(){return wrap}
}
let created=0,token='admin',names=new Map(),requests=[],timeouts=new Map(),timer=0;
const nodes=new Map(),$=id=>{if(!nodes.has(id))nodes.set(id,new Node());return nodes.get(id)};
const wrap={scrollTop:120,scrollIntoView(){}};
const history={key:'visitorDirectory',columns:['a','b','c']};
const context={$,document:{createElement:tag=>{created++;return new Node(tag)},createTextNode:s=>({textContent:s})},activeHistory:history,adminSession:{getItem:()=>token},ADMIN_TOKEN_KEY:'key',clickLogPanel:{hidden:false},visitorBrowserNames:names,historyBrowserCell(){const cell=new Node('td');cell.append(new Node('div'));return cell},directoryDate:v=>v||'記録なし',visitorClickHistory:()=>new Node('button'),addHistoryBanButton(){},adminVisitorDirectChat:{open(){}},confirm:()=>true,serverCall:async(method,id)=>{requests.push({method,id});return {ok:true}},refreshOtherHistory:async()=>{},setTimeout:fn=>{timeouts.set(++timer,fn);return timer},clearTimeout:id=>timeouts.delete(id)};
const api=new Function('c','with(c){'+block+';return {setVisitorDirectoryLogs,filterVisitorDirectory,moveVisitorDirectoryPage,resetVisitorDirectory,visitorDirectoryPageData};}')(context);
const records=Array.from({length:3001},(_,i)=>({browserId:'browser-'+String(i).padStart(4,'0'),browserName:'名前'+i,school:'学校'+i,filter:'Filter',deviceInfo:{device:i===2999?'Special Tablet':'PC',browser:'Safari'},loginDays:3,loginStreak:3,loginCount:4,clickCount:9,banned:false}));
async function run(){
 api.setVisitorDirectoryLogs(records,token);
 const table=$('otherHistoryRows');
 assert.equal(table.children.length,30);assert.equal(table.children[0].dataset.browserId,'browser-0000');
 assert.equal(names.size,3001,'names remain available for other chat views');
 assert.ok(created<1500,'initial rendering is bounded even for 3001 users');
 assert.equal(table.children.filter(row=>row.querySelector('dl')).length,0,'no hidden details are built');
 assert.equal($('visitorDirectoryPageTop').textContent,'1 / 101ページ');assert.equal($('visitorDirectoryPrevTop').disabled,true);
 const first=table.children[0],details=first.querySelector('details');details.open=true;details.events.toggle();
 assert.ok(first.querySelector('dl'));const count=created;details.events.toggle();assert.equal(created,count,'details constructed only once');
 const correction=details.querySelector('div').children[0];await correction.events.click();
 assert.equal(records[0].schoolCorrectionRequired,true);assert.equal(correction.disabled,true);assert.equal(requests[0].id,'browser-0000');
 api.moveVisitorDirectoryPage(1);assert.equal(table.children[0].dataset.browserId,'browser-0030');assert.equal(wrap.scrollTop,0);
 api.moveVisitorDirectoryPage(99);assert.equal(table.children.length,1);assert.equal(table.children[0].dataset.browserId,'browser-3000');assert.equal($('visitorDirectoryNextBottom').disabled,true);
 api.setVisitorDirectoryLogs(records.slice(0,60),token);assert.equal($('visitorDirectoryPageTop').textContent,'2 / 2ページ','refresh clamps and preserves valid page');
 api.setVisitorDirectoryLogs(records,token);
 $('visitorDirectorySearch').value='SPECIAL TABLET';$('visitorDirectorySearch').events.input();assert.equal(timeouts.size,1);$('visitorDirectorySearch').events.input();assert.equal(timeouts.size,1);
 const callback=[...timeouts.values()][0];timeouts.clear();callback();
 assert.equal(table.children.length,1);assert.equal(table.children[0].dataset.browserId,'browser-2999');assert.ok($('visitorDirectoryPagerTop').hidden);
 $('visitorDirectorySearch').value='学校3000';api.filterVisitorDirectory();assert.equal(table.children[0].dataset.browserId,'browser-3000');
 $('visitorDirectorySearch').value='unmatched';api.filterVisitorDirectory();assert.ok(table.children[0].children[0].textContent.includes('一致'));
 $('visitorDirectorySearch').value='';api.filterVisitorDirectory();assert.equal(table.children.length,30);
 token='different';const n=created;api.moveVisitorDirectoryPage(1);assert.equal(created,n,'stale session cannot render previous data');
 api.resetVisitorDirectory();assert.equal($('visitorDirectoryPagerTop').hidden,true);
 assert.ok(source.includes('setVisitorDirectoryLogs(logs,token);'));assert.ok(!source.includes('data-visitor-search'));
 assert.ok(read('admin.html').includes('visitorDirectoryPagerTop'));assert.ok(read('sw.js').includes(read('admin.html').match(/admin-page\.js\?v=[a-zA-Z0-9_.-]+/)[0]));
 console.log('PASS: 3001-user directory, bounded rows, lazy details and correction, global search, page navigation, refresh clamping and auth isolation');
}
run().catch(e=>{console.error(e);process.exitCode=1});

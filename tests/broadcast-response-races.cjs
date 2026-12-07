const assert=require('node:assert/strict'),fs=require('node:fs');
async function run(source){
 class E{constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.classList={add(){}};this.open=false;this.isConnected=true;}append(...x){this.children.push(...x)}replaceChildren(...x){this.children=x}setAttribute(){}showModal(){this.open=true}close(){this.open=false}after(n){this.afterElement=n}querySelector(){return null}focus(){}scrollIntoView(){}}
 const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve}};
 const tick=async()=>{for(let i=0;i<15;i++)await Promise.resolve()};
 const make=(admin=true)=>{const body=new E('body'),side=new E('aside'),strip=new E('div'),queue=[];let token='a',issue;
 const doc={body,hidden:false,createElement:t=>new E(t),getElementById:()=>null,querySelector:s=>s==='#linksPanel .workspace .section-heading'?strip:side,addEventListener(){}};
 const win={mountLinkBaseVisitorPanel:p=>body.append(p)};
 const fetch=(_url,o)=>{const d=defer();queue.push({...d,auth:o.headers.Authorization});return d.promise};
 new Function('window','document','location','fetch','AbortSignal','setInterval','requestAnimationFrame','matchMedia',source)(win,doc,{hostname:'example.test'},fetch,{timeout:()=>null},()=>{},f=>f(),()=>({matches:true}));
 win.setupLinkBaseBroadcasts({admin,reviewer:true,mountPanel:p=>body.append(p),getToken:()=>token,issueSession:()=>issue?issue.promise:Promise.resolve({enabled:true,token,expiresAt:Date.now()+120000})});
 return {body,side,queue,setToken:t=>token=t,setIssue:d=>issue=d};};
 const response=(r,data)=>r.resolve({ok:true,json:async()=>data});
 const notice=id=>({id,kind:'notice',title:id,body:'text',active:true,created_at:'2026-11-29'});
 const articles=p=>p.children.filter(n=>n.tagName==='article');
 const a=make();await tick();response(a.queue.shift(),[]);await tick();const manage=a.side.children[0].onclick;
 const p1=manage(),p2=manage();await tick();const r1=a.queue.shift(),r2=a.queue.shift();response(r2,[notice('new')]);await p2;response(r1,[notice('old')]);await p1;
 const panel=a.body.children[0];assert.equal(articles(panel).length,1,'old response duplicates cards');assert.equal(articles(panel)[0].children[0].textContent,'new');
 const p3=manage();await tick();panel.children[0].onclick();response(a.queue.shift(),[notice('closed')]);await p3;assert.equal(articles(panel).length,0,'closed view repopulated');
 const v=make(false);await tick();response(v.queue.shift(),[]);await tick();const nav=v.side.children[0].onclick;const v1=nav(),v2=nav();await tick();const q1=v.queue.shift(),q2=v.queue.shift();response(q2,[notice('latest')]);await v2;response(q1,[notice('stale')]);await v1;
 const notices=v.body.children[1].children.filter(n=>n.tagName==='details');assert.equal(notices.length,1,'visitor duplicates');assert.equal(notices[0].dataset.noticeId,'latest');
 a.setToken('b');const old=defer();a.setIssue(old);const oldView=manage();await tick();a.setToken('c');a.setIssue(null);const newView=manage();await tick();const newest=a.queue.shift();assert.equal(newest.auth,'Bearer c');response(newest,[notice('c')]);await newView;old.resolve({enabled:true,token:'b',expiresAt:Date.now()+120000});await oldView;assert.equal(a.queue.length,0);assert.equal(articles(panel)[0].children[0].textContent,'c');
}
if(require.main===module)run(fs.readFileSync(__dirname+'/../broadcasts.js','utf8')).then(()=>console.log('PASS broadcast response races')).catch(e=>{console.error(e);process.exitCode=1});
module.exports=run;

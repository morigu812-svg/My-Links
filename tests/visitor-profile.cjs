const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const source=read('admin-page.js'),start=source.indexOf('  let visitorProfileDialog = null;'),end=source.indexOf('  function buildVisitorDirectoryRow(',start);
assert.ok(start>=0&&end>start);
class El {
 constructor(tag){this.classList={toggle(){}};this.tag=tag;this.children=[];this.events={};this.textContent='';this.open=false;this.removed=false;}
 append(...items){this.children.push(...items);}
 replaceChildren(...items){this.children=items;}
 setAttribute(k,v){this[k]=v;}
 addEventListener(k,v){this.events[k]=v;}
 showModal(){this.open=true;}
 close(){this.open=false;this.events.close?.();}
 remove(){this.removed=true;}
 get text(){return this.textContent+' '+this.children.map(c=>c.text).join(' ');}
 find(text){if(this.textContent===text)return this;for(const c of this.children){const found=c.find(text);if(found)return found;}return null;}
}
const history={key:'visitorDirectory'},log={browserId:'browser-123456',browserName:'<img src=x>',nickname:'本人の名前',school:'学校名',filter:'フィルター名',deviceInfo:{device:'iPad',browser:'Safari'},loginDays:5,loginCount:12,loginStreak:3,clickCount:19,loginDayNumber:6,reports:2,appeals:0,requiredReplies:1,banned:false,schoolCorrectionRequired:true,filterCorrectionRequired:false,lastSeen:'2026-12-14T01:00:00Z',firstLogin:'2026-12-10T01:00:00Z',lastLogin:'2026-12-14T01:00:00Z',lastClick:'2026-12-14T01:00:00Z',lastClickTitle:'公開リンク'};
let allowed=true,chatArgs=null,clicked=false;
const body=new El('body'),ctx={adminSession:{getItem:()=>allowed?'token':''},ADMIN_TOKEN_KEY:'admin',document:{createElement:t=>new El(t),body},activeHistory:history,visitorDirectoryEntries:[{log}],isVisitorDirectoryCurrent:()=>allowed,directoryDate:v=>v,serverCall:async()=>({browserId:log.browserId,histories:{}}),adminVisitorDirectChat:{open(...args){chatArgs=args}},visitorClickHistory:()=>({click(){clicked=true;}})};
const api=new Function('c','with(c){'+source.slice(start,end)+';return {openVisitorProfile,closeVisitorProfile,visitorProfileShortcut};}')(ctx);
api.openVisitorProfile(log,history);const dialog=body.children[0];assert.ok(dialog.open);
for(const value of ['利用者プロフィール','<img src=x>','本人の名前','学校名','フィルター名','iPad','Safari','5日','12回','19回','公開リンク','再入力待ち','0件'])assert.ok(dialog.text.includes(value),value);
assert.equal(dialog['aria-labelledby'],'visitorProfileTitle');
assert.equal(dialog.id,'visitorProfileDialog');
assert.ok(!source.slice(start,end).includes('innerHTML'));
dialog.find('個人トークを開く').events.click();assert.deepEqual(chatArgs,['browser-123456','<img src=x>']);assert.ok(dialog.removed);
api.openVisitorProfile(log,history);const next=body.children.at(-1);next.find('クリック履歴を開く').events.click();assert.ok(clicked&&next.removed);
api.openVisitorProfile(log,history);api.closeVisitorProfile();assert.ok(body.children.at(-1).removed);
const n=body.children.length;allowed=false;api.openVisitorProfile(log,history);assert.equal(body.children.length,n);
allowed=true;api.openVisitorProfile({...log},history);assert.equal(body.children.length,n,'stale snapshot must not open');
assert.ok(source.includes('function resetVisitorDirectory() {\n    closeVisitorProfile();'));
assert.ok(source.includes('profileButton.addEventListener(\'click\',()=>openVisitorProfile(log,history))'));
assert.ok(read('Code.gs').includes("nickname:profile?.nickname || ''"));
assert.ok(read('Code.gs').includes('setValue(safeCell_(name));\n    invalidateVisitorDirectory_();\n    return {nickname:name};'));
assert.match(read('admin.html'),/admin-page\.js\?v=[a-zA-Z0-9_.-]+/);
assert.ok(read('sw.js').includes(read('admin.html').match(/admin-page\.js\?v=[a-zA-Z0-9_.-]+/)[0]));
assert.ok(read('ui-admin-directory-history.css').includes('.visitor-profile-dialog .vp-metrics'));
const css=read('ui-admin-directory-history.css');
assert.ok(css.includes('#visitorProfileDialog#visitorProfileDialog'));
assert.ok(css.includes('--vp-surface:#111b2b'));
assert.ok(css.includes('data-lb-wallpaper-tone="light"'));
assert.ok(css.includes('background:var(--vp-surface)!important'));
assert.ok(css.includes('-webkit-text-fill-color:var(--vp-ink)!important'));
assert.ok(read('admin.html').includes('ui-admin-directory-history.css?v=profile5'));
assert.ok(read('sw.js').includes('ui-admin-directory-history.css?v=profile5'));
(async()=>{
 ctx.serverCall=async()=>({browserId:log.browserId,histories:{logins:{total:1,items:[{date:'2026-12-14T01:00:00Z'}],nextOffset:null}},registration:{nickname:'最新ニックネーム',school:'新しい学校',filter:'新しいフィルター',deviceInfo:{device:'iPad',browser:'Safari'},updatedAt:'2026/12/14'},terms:{version:'1.0',accepted:true,acceptedAt:'2026-12-14T01:00:00Z'},sidebar:{totalMs:123000,todayMs:123000,last30DaysMs:123000,activeDays:1}});
 api.openVisitorProfile(log,history);const dialog=body.children.at(-1);
 for(let i=0;i<8;i++)await Promise.resolve();
 assert.ok(dialog.text.includes('最新ニックネーム'));assert.ok(dialog.text.includes('同意済み'));assert.ok(dialog.text.includes('2分 3秒'));assert.ok(dialog.text.includes('ログイン履歴（1件）'));
 api.closeVisitorProfile();
 ctx.serverCall=async(method,options)=>options.profileLookupBrowserId?{logs:[{browserId:'other-browser'},log]}:{browserId:log.browserId,histories:{}};
 let visible=true;const shortcut=api.visitorProfileShortcut({browserId:log.browserId},()=>visible,()=>{});
 await shortcut.events.click();assert.ok(body.children.at(-1).open);assert.ok(body.children.at(-1).text.includes('本人の名前'));api.closeVisitorProfile();
 let resolveLookup;ctx.serverCall=()=>new Promise(resolve=>{resolveLookup=resolve;});
 const delayed=shortcut.events.click();visible=false;resolveLookup({logs:[log]});await delayed;assert.ok(!body.children.at(-1).open,'stale source must not open profile');
 assert.equal(api.visitorProfileShortcut({browserId:''},()=>true,()=>{}),null);
 const messageId='12345678-1234-1234-1234-123456789abc';let notice='';
 ctx.serverCall=async(method,options)=>options.profilePublicMessageId?{profileMessageId:messageId,profileBrowserId:log.browserId,logs:[{browserId:'wrong-browser'},log]}:{browserId:log.browserId,histories:{}};
 const publicButton=api.visitorProfileShortcut(null,()=>true,m=>{notice=m;},'プロフィール',messageId);
 await publicButton.events.click();assert.ok(body.children.at(-1).open);api.closeVisitorProfile();
 ctx.serverCall=async()=>({profileMessageId:messageId,profileBrowserId:'',logs:[]});await publicButton.events.click();assert.ok(notice.includes('識別情報が記録されていません'));assert.ok(!body.children.at(-1).open);
 ctx.serverCall=async()=>({logs:[log]});await publicButton.events.click();assert.ok(notice.includes('GASの更新'));assert.ok(!body.children.at(-1).open);
 console.log('PASS: visitor profile fields, async details, plain-text rendering, existing actions, close and authorization isolation');
})().catch(e=>{console.error(e);process.exitCode=1});

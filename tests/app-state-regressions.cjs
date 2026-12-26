const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const defer=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}};
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function bind(code,context){return new Function('ctx','with(ctx){'+code+'}')(context)}
test('visitor sidebar preferences initialize inside the browser identity scope',()=>{
 const source=read('index-page.js'),boundary=source.indexOf('/* Dismiss search focus');
 const call=source.indexOf("window.setupLinkBaseSidebarPreferences?.('visitor',getNoticeBrowserId)");
 assert(call>source.indexOf('function getNoticeBrowserId(')&&call<boundary);
 assert.match(source.slice(0,call),/visitorIdentityStartup\.then\(ready=>\{\s*if\(!ready\)return;\s*$/);
 let identity;new Function('window',"const getNoticeBrowserId=()=> 'browser-test';"+source.slice(call,source.indexOf('\n',call)))({setupLinkBaseSidebarPreferences:(role,getId)=>{assert.equal(role,'visitor');identity=getId()}});
 assert.equal(identity,'browser-test');
});
test('a delayed favorite save leaves a newly opened panel open',async()=>{
 const source=read('index-page.js'),start=source.indexOf("$('list').addEventListener('click',async event=>{"),end=source.indexOf('\n});',start)+4;
 let handler,panelOpen=false;const request=defer(),button={disabled:false,closest:()=>({dataset:{linkId:'link'}})},nodes={list:{addEventListener:(_,fn)=>handler=fn,querySelector:()=>button},favoriteStatus:{textContent:''}};
 const ctx={$:id=>nodes[id],visitorToken:'token',favoritesReady:true,pendingFavorites:new Set(),isVisitorFavorite:()=>false,visitorIdentitySecret:async()=> 'identity',call:()=>request.promise,favoriteIds:new Set(),document:{activeElement:null},render:options=>{if(!options?.preservePanels)panelOpen=false},isVisitorAuthError:()=>false,CSS:{escape:String}};
 bind(source.slice(start,end),ctx);const saving=handler({target:{closest:()=>button}});await flush();panelOpen=true;request.resolve({ok:true,favorite:true});await saving;
 assert(panelOpen);assert(ctx.favoriteIds.has('link'));assert.equal(button.disabled,false);
});
test('a delayed link refresh leaves the current panel open',async()=>{
 const source=read('index-page.js'),start=source.indexOf('async function refreshVisitorLinks()'),end=source.indexOf("addEventListener('click',refreshVisitorLinks);",start)+"addEventListener('click',refreshVisitorLinks);".length;
 let handler,panelOpen=false,applied=0;const request=defer(),nodes={refreshLinks:{disabled:false,addEventListener:(_,fn)=>handler=fn},loadStatus:{textContent:''}};
 const ctx={$:id=>nodes[id],visitorToken:'token',linkReadRevision:0,visitorReplyLocked:false,call:()=>request.promise,selectedCategory:'',links:[],applyVisitorLinks:()=>applied++,render:options=>{if(!options?.preservePanels)panelOpen=false},refreshLinkViewCounts(){},favoritesReady:true,isVisitorAuthError:()=>false};
 bind(source.slice(start,end),ctx);const refreshing=handler();panelOpen=true;request.resolve({links:[],categories:[]});await refreshing;
 assert(panelOpen);assert.equal(applied,1);assert.equal(nodes.refreshLinks.disabled,false);
});
function saveFixture(){
 const source=read('admin-page.js'),start=source.indexOf("  $('form').addEventListener('submit', async event => {"),end=source.indexOf('\n  });',start)+6;
 assert(start>=0&&end>start,'link-save handler not found');
 const prep=defer(),save=defer();let handler,token='old',calls=0,applied=0,closed=0;
 const nodes=new Map(),get=id=>{if(!nodes.has(id))nodes.set(id,{value:id==='fId'?'existing':'',checked:false,textContent:'',disabled:false,selectedOptions:[],addEventListener:(_,fn)=>handler=fn,querySelectorAll:()=>[],close:()=>closed++});return nodes.get(id)};
 const ctx={$:get,editingUpdatedAt:null,state:{busy:false,links:[],publicationRulesReady:false},adminSession:{getItem:()=>token},ADMIN_TOKEN_KEY:'token',thumbnailEditor:{prepare:()=>prep.promise,sync(){}},normalizeUrlForCompare:()=>'',setBusy:value=>ctx.state.busy=value,setStatus(){},syncPublicationControls(){},serverCall:()=>{calls++;return save.promise},apply:()=>applied++};
 bind(source.slice(start,end),ctx);return {submit:()=>handler({preventDefault(){}}),prep,save,setToken:value=>token=value,get calls(){return calls},get applied(){return applied},get closed(){return closed}};
}
test('link save stops before writing when the login changes during image preparation',async()=>{const f=saveFixture(),p=f.submit();f.setToken('new');f.prep.resolve('https://example.com/a.jpg');await flush();f.save.resolve({links:[]});await p;assert.equal(f.calls,0);assert.equal(f.applied,0);assert.equal(f.closed,0)});
test('an old save response cannot replace a new session or close its editor',async()=>{const f=saveFixture(),p=f.submit();f.prep.resolve('https://example.com/a.jpg');await flush();assert.equal(f.calls,1);f.setToken('new');f.save.resolve({links:[]});await p;assert.equal(f.applied,0);assert.equal(f.closed,0)});
test('invalid or empty thumbnail selection blocks saving until corrected',async()=>{
 const nodes=new Map(),get=id=>{if(!nodes.has(id))nodes.set(id,{value:'',files:[],events:{},addEventListener(type,fn){this.events[type]=fn},removeAttribute(k){delete this[k]},setCustomValidity(){}});return nodes.get(id)};
 const context={window:{},document:{getElementById:get},URL,Blob};vm.runInNewContext(read('thumbnail-editor.js'),context);const editor=context.window.createLinkBaseThumbnailEditor(()=>{throw Error('must not upload')});editor.open(null,true);
 for(const file of [{size:13*1024*1024,type:'image/png'},{size:100,type:'text/html'},{size:0,type:'image/png'}]){get('fThumbnailFile').files=[file];get('fThumbnailFile').events.change();await assert.rejects(editor.prepare(),/JPEG/)}
 get('fThumbnailUrl').value='https://example.com/valid.jpg';get('fThumbnailUrl').events.input();assert.equal(await editor.prepare(),'https://example.com/valid.jpg');get('removeThumbnail').events.click();assert.equal(await editor.prepare(),'');
});

test('a save in the current session still applies and closes the editor',async()=>{const f=saveFixture(),p=f.submit();f.prep.resolve('');await flush();f.save.resolve({links:[{id:'existing',updatedAt:'2026-12-14T12:00:00Z'}]});await p;assert.equal(f.calls,1);assert.equal(f.applied,1);assert.equal(f.closed,1)});

test('an unconfirmed save leaves the editor and its draft intact',async()=>{const f=saveFixture(),p=f.submit();f.prep.resolve('');await flush();f.save.resolve({links:[]});await p;assert.equal(f.calls,1);assert.equal(f.applied,0);assert.equal(f.closed,0)});

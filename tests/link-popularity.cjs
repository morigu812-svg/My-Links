const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const visitor=read('index-page.js'),admin=read('admin-page.js');
function extract(source,begin,end){
 const a=source.indexOf(begin),b=source.indexOf(end,a+begin.length);
 assert.ok(a>=0&&b>a,'Missing '+begin);
 return source.slice(a,b);
}
const data=[
 {id:'low',title:'Video low',category:'media',createdAt:'2026-12-03'},
 {id:'high',title:'Video high',category:'media',createdAt:'2026-12-01'},
 {id:'zero',title:'Zero',category:'media',createdAt:'2026-12-02'},
 {id:'private',title:'Private count',category:'media',createdAt:'2026-12-05'},
 {id:'other',title:'Other',category:'tools',createdAt:'2026-12-04'},
 {id:'tied',title:'Video tied',category:'media',createdAt:'2026-12-02'}
];
const reference=Date.now();data.forEach(item=>{item.visibleToVisitors=true;item.firstPublishedAt=new Date(reference-(6-Number(item.createdAt.slice(-2)))*86400000).toISOString();});
const counts=new Map([['low',3],['high',100],['zero',0],['other',200],['tied',100]]);
const ids=items=>items.map(x=>x.id);
const document={activeElement:null};
let query='';
const visitorSource=extract(visitor,'function recentPublishedLinks(','let renderedCategories,');
const vc=new Function('document','links','visitorViewCounts','browserBlockedLinks','isVisitorFavorite','openedLinks','folderPath','$',
 'let view="all",selectedCategory="media",visitorLinkSortMode="popular";\n'+visitorSource+'\nreturn {set(v,c){view=v;selectedCategory=c},setMode(mode){visitorLinkSortMode=mode},visibleLinks,reorderLinkCards};')
 (document,data,counts,new Set(['other']),id=>id==='high'||id==='low',items=>items.filter(x=>x.id==='low'||x.id==='high').reverse(),x=>x||'',()=>({value:query}));
assert.deepEqual(ids(vc.visibleLinks()),['tied','high','low','zero','private'],'visitor category order and private count handling');
query='video';assert.deepEqual(ids(vc.visibleLinks()),['tied','high','low'],'search ranked and blocked links excluded');
query='';vc.set('favorites','');assert.deepEqual(ids(vc.visibleLinks()),['high','low']);
vc.set('recent','');assert.deepEqual(ids(vc.visibleLinks()),['private','low','zero','tied','high']);
data[0].firstPublishedAt=new Date(reference-8*86400000).toISOString();assert.ok(!ids(vc.visibleLinks()).includes('low'),'after seven days not recent');data[0].firstPublishedAt=new Date(reference-3*86400000).toISOString();
vc.set('history','');assert.deepEqual(ids(vc.visibleLinks()),['high','low']);
vc.set('blocked','');assert.deepEqual(ids(vc.visibleLinks()),['other']);
const state={links:data,category:'media',query:'',view:'all'};
const ac=new Function('document','state','adminViewCounts','folderPath','syncAdminViewCountSession',
 'let adminLinkSortMode="popular";\n'+extract(admin,'function recentPublishedLinks(','let renderedLinks,')+'\nreturn {setMode(mode){adminLinkSortMode=mode},visibleLinks,reorderLinkCards};')
 (document,state,counts,x=>x||'',()=>{});
assert.deepEqual(ids(ac.visibleLinks()),['tied','high','low','zero','private'],'admin order matches visitors where counts are available');
state.query='video';assert.deepEqual(ids(ac.visibleLinks()),['tied','high','low']);
state.query='';state.view='recent';assert.deepEqual(ids(ac.visibleLinks()),['private','low','zero','tied','high']);
state.view='all';counts.set('low',150);assert.deepEqual(ids(ac.visibleLinks()),['low','tied','high','zero','private']);
function checkReorder(api,key){
 let moves=0;const list={children:[],contains:()=>false,insertBefore(card,next){moves++;this.children.splice(this.children.indexOf(card),1);const i=next===null?this.children.length:this.children.indexOf(next);assert.ok(i>=0);this.children.splice(i,0,card)}};
 function node(id){return {dataset:id?{[key]:id}:{},classList:{contains:()=>!!id},get nextSibling(){return list.children[list.children.indexOf(this)+1]||null}}}
 const folder=node(),low=node('low'),high=node('high'),zero=node('zero'),tail=node();
 list.children=[folder,low,high,zero,tail];const desired=[{id:'high'},{id:'zero'},{id:'low'}];
 api.reorderLinkCards(list,desired,key);assert.deepEqual(list.children,[folder,high,zero,low,tail]);assert.ok(moves>0);
 const previous=moves;api.reorderLinkCards(list,desired,key);assert.equal(moves,previous,'unchanged order must not modify DOM');
 api.reorderLinkCards(list,[{id:'unknown'},{id:'high'},{id:'low'}],key);assert.equal(moves,previous,'do not move cards if rendered results and state differ');
}
checkReorder(vc,'linkId');checkReorder(ac,'id');
vc.set('all','media');counts.set('low',3);
for(const [mode,expected] of [
 ['popular',['tied','high','low','zero','private']],
 ['least',['zero','low','tied','high','private']],
 ['newest',['private','low','tied','zero','high']],
 ['oldest',['high','tied','zero','low','private']],
 ['title',['private','high','low','tied','zero']]
]){
 vc.setMode(mode);ac.setMode(mode);
 assert.deepEqual(ids(vc.visibleLinks()),expected,'visitor '+mode);
 assert.deepEqual(ids(ac.visibleLinks()),expected,'admin '+mode);
}
assert.match(visitor,/if\(visitorToken&&view!=='history'&&view!=='recent'&&cards.length>1\)reorderLinkCards/);
assert.match(admin,/if\(token&&state.view!=='recent'&&cards.length>1\)reorderLinkCards/);
for(const [html,script] of [['index.html','index-page.js'],['admin.html','admin-page.js']]){
 const tag=read(html).match(new RegExp('src="\\./'+script.replace(/\./g,'\\.')+'\\?v=([a-zA-Z0-9_.-]+)"','g'));
 assert.equal(tag?.length,1,html+' should reference exactly one versioned '+script);
 const versioned=tag[0].slice(7,-1);
 assert.ok(read('sw.js').includes("'./"+versioned+"'"),'Service Worker must cache the exact deployed script version: '+versioned);
}
console.log('PASS: visitor/admin popularity order, search, favorites, blocked links, recent/history, count changes and stable DOM updates');

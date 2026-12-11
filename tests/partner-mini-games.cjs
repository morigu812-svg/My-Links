const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const base='virtual/arcade/';
const compile=s=>s.replace(/\bexport\s+/g,'').replace(/^import .*;\s*$/gm,'').replaceAll('import.meta.url',JSON.stringify('https://linkbase.example/virtual/arcade/app.mjs'));
const local=new Function(compile(read(base+'catalog.mjs'))+';return games;')();
const {partnerGames,partnerGameURL}=new Function('URL',compile(read(base+'partner-catalog.mjs'))+';return {partnerGames,partnerGameURL};')(URL);
const expected=['eight-ball','rope-rush','smart-ball','pin-bowling','homerun-sign','tricky-free-kick','block-nuki-volley','table-tennis','giri-slide','quarry-rush','crane-game','collapse-tower','sway-fruit'];
assert.deepEqual(partnerGames.map(g=>g.id),expected);
assert.equal(local.length,11);assert.equal(new Set([...local,...partnerGames].map(g=>g.id)).size,24);
for(const game of partnerGames){
 const url=partnerGameURL(game.id);
 assert.equal(url.href,'https://hibiki2026.github.io/Mini-games/#'+game.id);
 assert.equal(game.thumbnail,'https://hibiki2026.github.io/Mini-games/assets/arcade-covers/'+game.id+'.webp');
 assert.ok(game.name&&game.description&&game.partner);
}
assert.equal(partnerGameURL('../admin'),null);assert.equal(partnerGameURL('2048'),null);
const originalGameURL=new Function('games','URL',compile(read(base+'original-routes.mjs'))+';return originalGameURL;')(local,URL);
const ranking=new Function('games',compile(read(base+'world-ranking.mjs'))+';return rankingGames;')(local);
assert.equal(ranking.length,14);assert.ok(!ranking.some(g=>g.partner));
const source=compile(read(base+'app.mjs'));
function harness(search='',hash=''){
 const events={},elements=new Map(),navigation=[];
 function el(tag){return {tag,children:[],dataset:{},listeners:{},append(...n){this.children.push(...n)},addEventListener(k,v){this.listeners[k]=v}}}
 const document={hidden:false,createElement:el,getElementById(id){if(!elements.has(id))elements.set(id,el(id));return elements.get(id)}};
 const location={search,hash,replace:url=>navigation.push(url),assign:url=>navigation.push(url)};
 new Function('games','partnerGames','originalGameURL','partnerGameURL','document','location','URLSearchParams','matchMedia','addEventListener',source)(local,partnerGames,originalGameURL,partnerGameURL,document,location,URLSearchParams,()=>({matches:true,addEventListener(){}}),(type,fn)=>events[type]=fn);
 return {document,location,navigation,events};
}
const hub=harness('?back=admin'),cards=hub.document.getElementById('games').children;
assert.equal(cards.length,24);
assert.ok(cards.slice(0,11).every(c=>c.href.includes('back=admin')&&c.listeners.click));
for(const c of cards.slice(11)){
 assert.equal(c.dataset.source,'hibiki2026');assert.equal(c.rel,'noreferrer');assert.ok(!c.listeners.click);
 assert.equal(c.children[0].referrerPolicy,'no-referrer');c.children[0].listeners.error();assert.equal(c.children[0].src,'assets/partner-game.svg');
}
assert.equal(harness('?game=rope-rush').navigation[0],partnerGameURL('rope-rush').href);
assert.equal(harness('','#eight-ball').navigation[0],partnerGameURL('eight-ball').href);
hub.location.hash='#collapse-tower';hub.events.hashchange();assert.equal(hub.navigation[0],partnerGameURL('collapse-tower').href);
assert.ok(harness('?game=chess&back=admin').navigation[0].includes('game=chess'));
assert.ok(read(base+'index.html').includes('app.mjs?v=partner19'));
assert.ok(read('sw.js').includes('partner-catalog.mjs?v=1'));assert.ok(read('sw.js').includes('assets/partner-game.svg'));
console.log('PASS: all 24 catalog cards, 13 published-game routes, 11 unchanged local routes, ranking isolation, lazy cover fallback and cache wiring');

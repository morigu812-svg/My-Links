/* Source invariants for third UI pass. Run: node tests/ui-polish3.cjs */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
function run(read){
 const sw=read('sw.js');
 for(const [file,count] of [['index.html',17],['admin.html',44]]){
  const html=read(file),side=html.slice(html.indexOf('<aside class="sidebar"'),html.indexOf('</aside>'));
  assert.equal((side.match(/class="lb-side-icon" aria-hidden="true"/g)||[]).length,count,file);
  assert.equal((side.match(/class="lb-side-title"/g)||[]).length,file==='admin.html'?46:count,file);
  assert.equal((side.match(/<button\b[^>]*\bdata-site-refresh\b[^>]*>/g)||[]).length,1,file+' refresh button');
  assert.ok(side.includes('class="lb-side-title">サイト再読み込み</span>'),file+' refresh label');
  for(const asset of ['sidebar-layout.css?v=2','sidebar-customize.css?v=4','sidebar-customize.js?v=power2','visitor-direct-chat.css?v=click-activity1','broadcasts.css?v=5','chat-reply.css?v=2']){assert.ok(html.includes(asset),file+' '+asset);assert.ok(sw.includes(asset),'cache '+asset);}
 }
 assert.ok(read('sidebar-customize.js').includes("'linkBaseSidebarV1:' + role + ':' + identity"));
 const pages=['virtual/race/index.html','virtual/factory/index.html','virtual/factory/quarry.html','virtual/factory/flow-foundry.html',...['2048','block-blast','board-games','floppy-bird','floppy2048','garden-gnome','pacman','suika','tetris'].map(id=>'virtual/arcade/games/'+id+'/index.html')];
 for(const file of pages)assert.ok(read(file).includes('original-host.mjs?v=4'),file);
 assert.ok(sw.includes('original-host.mjs?v=4'));
 const host=read('virtual/arcade/original-host.mjs');
 const markup=host.slice(host.indexOf('shadow.innerHTML='),host.indexOf(' document.body.append(host)'));
 for(const id of ['launch','menu','title','close','back','full','reload','move','transfer','metric','name-form','name','mode','refresh','retry','status','rank-status','rank-scroll','rows','rank-policy','old-save','podium','rank-empty','rank-loading'])assert.equal(markup.split('id="'+id+'"').length,2,id);
 assert.ok(markup.includes('class="menu-scroll"'));assert.ok(markup.includes('class="game-tools"'));assert.ok(markup.includes('table-layout:fixed;color:inherit'));
 assert.ok(host.includes('if(id!==rankEpoch)return;'));assert.ok(host.includes('title.textContent=name;'));assert.ok(host.includes('formatRankingScore(game,row.score)'));
 return 'PASS: sidebar icons, stable preferences, 13 game documents, ranking controls and cache versions';
}
if(require.main===module)console.log(run(p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8')));
module.exports=run;

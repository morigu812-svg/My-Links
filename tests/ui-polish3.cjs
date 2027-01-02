/* Source invariants for third UI pass. Run: node tests/ui-polish3.cjs */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
function run(read){
 const sw=read('sw.js');
 for(const [file,count] of [['index.html',21],['admin.html',37]]){
  const html=read(file),side=html.slice(html.indexOf('<aside class="sidebar"'),html.indexOf('</aside>'));
  assert.equal((side.match(/class="lb-side-icon" aria-hidden="true"/g)||[]).length,count,file);
  assert.equal((side.match(/class="lb-side-title"/g)||[]).length,count,file);
  for(const asset of ['sidebar-layout.css?v=2','sidebar-customize.css?v=5',file==='admin.html'?'sidebar-customize.js?v=settings-pages1':'sidebar-customize.js?v=admin-groups1',html.match(/visitor-direct-chat\.css\?v=[a-zA-Z0-9_.-]+/)[0],'broadcasts.css?v=6','chat-reply.css?v=2']){assert.ok(html.includes(asset),file+' '+asset);assert.ok(sw.includes(asset),'cache '+asset);}
 }
 const adminSidebar=read('admin.html').split('<aside class="sidebar"')[1].split('</aside>')[0];
 assert.ok(!adminSidebar.includes('id="sideOverview"'));
 assert.doesNotMatch(adminSidebar,/sideBrowsing|browsePanel/);
 const content=adminSidebar.split('id="sidebarOperationsFolder"')[1].split('</details>')[0];
 assert.match(content,/<a [^>]*href="https:\/\/kazubrowser\.onrender\.com\/" target="_blank" rel="noopener noreferrer"[^>]*>.*ブラウジング<\/span><\/a>/);
 assert.match(adminSidebar,/class="lb-rail-label"/);assert.match(read('right-site-panel.css'),/--lb-left-preferred:76px/);
 for(const id of ['sidebarLinksFolder','sidebarChatFolder','sidebarManagementFolder','sidebarReportsFolder','sidebarLogsFolder','sidebarOperationsFolder','sidebarSettingsFolder'])assert.ok(adminSidebar.includes('id="'+id+'"'),id);
 assert.ok(read('sidebar-customize.js').includes("'linkBaseSidebarV1:' + role + ':' + identity"));
 const pages=['virtual/race/index.html','virtual/factory/index.html','virtual/factory/quarry.html','virtual/factory/flow-foundry.html',...['2048','block-blast','board-games','floppy-bird','floppy2048','garden-gnome','pacman','suika','tetris'].map(id=>'virtual/arcade/games/'+id+'/index.html')];
 for(const file of pages)assert.match(read(file),/original-host\.mjs\?v=8/,file);
 assert.ok(sw.includes('original-host.mjs?v=8'));
 const host=read('virtual/arcade/original-host.mjs');
 const markup=host.slice(host.indexOf('shadow.innerHTML='),host.indexOf(' document.body.append(host)'));
 for(const id of ['launch','menu','title','close','back','full','reload','move','transfer','metric','name-form','name','mode','refresh','retry','status','rank-status','rank-scroll','rows','rank-policy','old-save','podium','rank-empty','rank-loading'])assert.equal(markup.split('id="'+id+'"').length,2,id);
 assert.ok(markup.includes('class="menu-scroll"'));assert.ok(markup.includes('class="game-tools"'));assert.ok(markup.includes('table-layout:fixed;color:inherit'));
 assert.ok(host.includes('if(id!==rankEpoch)return;'));assert.ok(host.includes('title.textContent=name;'));assert.ok(host.includes('formatRankingScore(game,row.score)'));
 return 'PASS: 58 sidebar icons, stable preferences, 13 game documents, ranking controls and cache versions';
}
if(require.main===module)console.log(run(p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8')));
module.exports=run;

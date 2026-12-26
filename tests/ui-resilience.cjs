/* Re-run with node tests/ui-resilience.cjs. No credentials, network or npm packages. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
function run(read){
 const css=read('display-mode.css'),visitor=read('ui-visitor-glass-final.css'),interaction=read('ui-interaction.css');
 const ids=['ocean','aurora','amethyst','sunset','forest','ice','rose','midnight','lagoon','dune'];
 for(const id of ids)assert.ok(css.includes('html[data-lb-wallpaper="'+id+'"] { --lg-wallpaper-shade:'),id+' missing shade');
 assert.ok(css.includes('--lg-muted:#c6daee'));
 assert.ok(css.includes('linear-gradient(var(--lg-wallpaper-overlay),var(--lg-wallpaper-overlay))'));
 for(const s of [css,visitor]){assert.ok(s.includes('var(--lg-wallpaper-material) center/cover'));assert.ok(!s.includes('background:#0c2353 var(--lg-wallpaper-material)'));}
 assert.ok(interaction.includes('body.night-mode :is(#lbVisitorTerms#lbVisitorTerms,#lbTermsSimulation#lbTermsSimulation)'));
 assert.ok(interaction.includes('@layer linkbase-controls'));
 assert.ok(interaction.includes('button[hidden] {display:none!important;}'));
 const cases=[['index.html','ui-visitor-glass-final.css?v=combined-v89'],['admin.html','ui-interaction.css?v=scroll3'],['admin-audit.html','ui-interaction.css?v=scroll3'],['memos.html','ui-interaction.css?v=scroll3'],['virtual/index.html','display-mode.css?v=21'],['virtual/visitor.html','display-mode.css?v=21'],['virtual/arcade/migration.html','display-mode.css?v=21'],['virtual/login-required.html','display-mode.css?v=21'],['virtual/arcade/index.html','style.css?v=native2'],['virtual/factory/index.html','quarry-game.js?v=batch1'],['virtual/factory/quarry.html','quarry-game.js?v=5'],['virtual/factory/flow-foundry.html','style.css?v=2'],['virtual/race/index.html','style.css?v=13']];
 for(const [file,version] of cases)assert.ok(read(file).includes(version),file+' stale '+version);
 for(const version of ['display-mode.css?v=21','ui-interaction.css?v=scroll3','ui-visitor-glass-final.css?v=combined-v89','virtual/arcade/style.css?v=native2'])assert.ok(read('sw.js').includes(version),'missing cache '+version);
 const handlers={};let active=true;
 const document={body:{classList:{contains:()=>active}},addEventListener:(type,fn)=>handlers[type]=fn,createElement:()=>({}),head:{append(){}}};
 new Function('document',read('virtual/game-input.js'))(document);
 function prevented(key){let prevented=false;handlers.keydown({key,target:{closest:()=>null},preventDefault:()=>prevented=true});return prevented;}
 assert.equal(prevented('Tab'),false);assert.equal(prevented(' '),true);assert.equal(prevented('w'),true);active=false;assert.equal(prevented(' '),false);
 const quarry=read('virtual/factory/quarry-game.js');
 assert.ok(quarry.includes("globalThis.ArcadeInput?.ignoreKey(e)"));assert.ok(quarry.includes("if(!['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight','ShiftLeft','ShiftRight','Space'].includes(e.code))return;"));
 for(const file of ['virtual/race/style.css','virtual/factory/style.css','virtual/factory/quarry.css','virtual/arcade/style.css']){const s=read(file);assert.ok(s.includes('margin-block:auto'),file+' safe center');assert.ok(s.includes('overscroll-behavior:contain'),file+' scrolling');}
 return 'PASS: wallpaper contrast tokens, consent states, 13 HTML asset versions, cache, keyboard navigation and safe game panel geometry';
}
if(require.main===module)console.log(run(file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8')));
module.exports=run;

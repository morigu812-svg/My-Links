const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=n=>fs.readFileSync(path.join(__dirname,'..',n),'utf8');
const source=read('virtual/factory/quarry-state.js');
const api=new Function(source.replace(/\bexport\s+/g,'')+';return {createState,advance,isQuarryWalkable,safeQuarryPosition,resetQuarryState};')();
const {createState,advance,isQuarryWalkable,safeQuarryPosition,resetQuarryState}=api;
const s=createState(null,'quarry-test-12345');
Object.assign(s,{cash:320,sold:32,pick:3,refiners:2,loaders:1,miners:1,truck:2,raw:2,goods:3,claimed:2,trip:.03,manifest:8,paid:true});
const bay={x:13,z:1};
assert.equal(isQuarryWalkable(s,bay.x,bay.z),true);
advance(s,.05);
assert.equal(s.trip,0);assert.equal(isQuarryWalkable(s,bay.x,bay.z),false);
assert.deepEqual(safeQuarryPosition(s,bay),{x:8,z:2.7});
assert.deepEqual(safeQuarryPosition(s,{x:5,z:4}),{x:5,z:4});
assert.deepEqual(safeQuarryPosition(s,{x:NaN,z:0}),{x:-9,z:-1.8});
assert.deepEqual(safeQuarryPosition(s,{x:0,z:0}),{x:-9,z:-1.8});
const restored=createState(JSON.parse(JSON.stringify({...s,position:bay})),'new-id-12345');
assert.equal(restored.cash,s.cash);assert.equal(restored.pick,3);assert.deepEqual(safeQuarryPosition(restored,bay),{x:8,z:2.7});
const fresh=resetQuarryState(s);
assert.equal(fresh.id,s.id);assert.equal(fresh.claimed,2);
assert.deepEqual(fresh,{...createState(null,s.id),claimed:2,position:{x:-9,z:-1.8}});
assert.equal(s.cash,320,'restart preparation does not mutate existing state');
const game=read('virtual/factory/quarry-game.js');
function extract(a,b){const start=game.indexOf(a),end=game.indexOf(b,start+a.length);assert.ok(start>=0&&end>start);return game.slice(start,end);}
let canWrite=false,writes=[],reloads=0,stops=0;
const nodes=new Map(),$=id=>{if(!nodes.has(id))nodes.set(id,{open:true,textContent:'',disabled:false});return nodes.get(id)};
const harness=new Function('$','s','resetQuarryState','writeSave','rankProgress','location','pos',
 'let restartCommitted=false,mode="paused";'+extract('function save(){','function ping(')+extract('function confirmRestart(){',"$('returnToMine').onclick")+';return {save,confirmRestart};')
 ($,s,resetQuarryState,(name,value)=>{writes.push({name,value});return canWrite;},{tick(){},stop(){stops++}},{reload(){reloads++}},bay);
harness.confirmRestart();assert.equal(reloads,0);assert.equal(stops,0);assert.ok($('restartStatus').textContent.includes('保存できません'));
assert.equal(s.cash,320);canWrite=true;harness.confirmRestart();
assert.equal(reloads,1);assert.equal(stops,1);assert.equal(writes.at(-1).name,'quarry');assert.deepEqual(writes.at(-1).value,fresh);
const before=writes.length;harness.save();harness.confirmRestart();assert.equal(writes.length,before,'pagehide cannot overwrite the committed reset');assert.equal(reloads,1);
assert.ok(game.includes('handleEvents(advance(s,dt));recoverPlayer();'));
assert.ok(game.includes('safeQuarryPosition(s,old?.position)'));
for(const file of ['virtual/factory/index.html','virtual/factory/quarry.html']){
 const html=read(file);
 for(const id of ['restartFromStart','restartFromPause','returnToMine','restartDialog','restartConfirm','restartCancel'])assert.ok(html.includes('id="'+id+'"'),file+' '+id);
 assert.ok(html.includes(file.endsWith('index.html')?'quarry-game.js?v=batch1':'quarry-game.js?v=5'));assert.ok(html.includes('quarry.css?v=3'));
}
assert.ok(read('sw.js').includes('quarry-state.js?v=3'));
assert.ok(read('sw.js').includes('quarry-game.js?v=5'));
console.log('PASS: returning-truck collision recovery, saved position recovery, full reset, reward preservation, failed save, pagehide safety and menu wiring');

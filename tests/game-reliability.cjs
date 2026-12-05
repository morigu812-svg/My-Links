/* Regression tests use the currently routed game source, not the retired engines.
 * Run: node tests/game-reliability.cjs [group]. No network, credentials or browser dependencies. */
const fs=require('node:fs'),path=require('node:path');
function run(read,group='all'){
 const out=[];
 const check=(ok,msg)=>{if(!ok)throw Error(msg);};
 const eq=(a,b,msg)=>check(JSON.stringify(a)===JSON.stringify(b),msg+': '+JSON.stringify(a)+' != '+JSON.stringify(b));
 const test=(name,fn)=>{fn();out.push(name);};
 const chunk=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+a.length);check(i>=0&&j>i,'Missing source region '+a+' / '+b);return s.slice(i,j);};
 const game=id=>read('virtual/arcade/games/'+id+'/index.html').match(/<script>([\s\S]*?)<\/script>/)[1];
 const strip=s=>s.replace(/^export /gm,'');
 const node=()=>{const classes=new Set();return {hidden:false,textContent:'',disabled:false,style:{},classList:{contains:c=>classes.has(c),add:c=>classes.add(c),remove:c=>classes.delete(c),toggle(c,force){if(force===undefined)force=!classes.has(c);if(force)classes.add(c);else classes.delete(c);return force;}}};};
 if(group==='all'||group==='arcade'){
  test('2048: correct merges, modal input, invalid empty save and blocked storage',()=>{
   const nodes=new Map(),doc={body:node(),getElementById:id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);}};
   const storage={getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}},ctx={ArcadeInput:{paused:false}};
   const src=chunk(game('2048'),'const SIZE=4;',"window.addEventListener('pagehide'");
   const api=new Function('document','localStorage','globalThis',src+'\nrender=()=>{};celebrate=()=>{};addRandom=()=>{};return {valid,save,move,canMove,set(g){grid=g;score=0;over=false;},get(){return {grid,score,over}}};')(doc,storage,ctx);
   const grid=[[2,2,2,2],[4,4,8,0],[0,0,0,0],[0,0,0,0]];
   api.set(grid);api.move('left');eq(api.get().grid[0],[4,4,0,0],'merge once');eq(api.get().grid[1],[8,8,0,0],'merge only existing pair');eq(api.get().score,16,'score');
   check(api.save()===false,'storage failure should not break gameplay');
   check(!api.valid({grid:Array.from({length:4},()=>Array(4).fill(0)),score:0}),'empty saved board is invalid');
   const snapshot=JSON.stringify(api.get());doc.getElementById('overlay').classList.add('show');api.move('up');eq(JSON.stringify(api.get()),snapshot,'blocked overlay moves');
   doc.getElementById('overlay').classList.remove('show');ctx.ArcadeInput.paused=true;api.move('up');eq(JSON.stringify(api.get()),snapshot,'blocked ranking moves');
  });
  test('Floppy Bird: identical 60/120Hz physics and ranking pause',()=>{
   const source=chunk(game('floppy-bird'),'let previousTime=null,frameDebt=0;','function handleInput(e)');
   const make=()=>{const context={ArcadeInput:{paused:false}},doc={addEventListener(){},getElementById:()=>node()};const api=new Function('document','globalThis','requestAnimationFrame','performance','let bird={x:105,y:320,vy:-7.5,r:17,rotation:0},pipes=[],score=0,state="running",frame=0,animation;const autoPlay=false,ground=100000;function addPipe(){}function endGame(){state="over";}function draw(){}\n'+source+'\nreturn {update,read:()=>({frame,y:bird.y,vy:bird.vy})};')(doc,context,()=>1,{now:()=>0});return {api,context};};
   const sim=hz=>{const {api}=make();api.update(0);for(let i=1;i<=hz;i++)api.update(i*1000/hz);return api.read();};
   eq(sim(60),sim(120),'refresh rate independence');eq(sim(60).frame,60,'original physics rate');
   const {api,context}=make();api.update(0);api.update(100);const before=api.read();context.ArcadeInput.paused=true;api.update(200);eq(api.read(),before,'ranking stops simulation');
  });
  test('Floppy 2048: six obstacle slots remain visible during landscape and resize',()=>{
   const src=game('floppy2048'),resize=chunk(src,'function resize(){',"if(typeof ResizeObserver==='function')"),columns=chunk(src,'function makeColumn(x){','function colorFor(v)');
   let rect={width:640,height:240};const ctx={setTransform(){}},canvas={},wrap={getBoundingClientRect:()=>rect};
   const api=new Function('wrap','canvas','ctx','window','let W=600,H=700,dpr=1,running=false,player=null,blocks=[],nextColumnX=0;const BLOCK_SIZE=80,config=()=>({gap:0,extreme:true,minBlocks:6,maxBlocks:6});function draw(){}\n'+resize+columns+'\nreturn {resize,init(){player={value:2,x:W*.22,y:H/2,r:22};makeColumn(W+100);running=true;},read:()=>({W,H,blocks,player})};')(wrap,canvas,ctx,{devicePixelRatio:2});
   api.resize();api.init();let a=api.read();eq(a.blocks.length,6,'all slots generated');check(a.H>=600&&a.blocks.every(b=>b.y>=0&&b.y+b.h<=a.H),'short landscape slots');
   rect={width:320,height:500};api.resize();a=api.read();check(a.blocks.every(b=>b.y>=0&&b.y+b.h<=a.H),'resize slots');eq(a.blocks.map(b=>b.slot),[0,1,2,3,4,5],'slot identity');
  });
  test('Tetris: pause/resume never duplicates RAF and rankings stop gravity',()=>{
   const source=chunk(game('tetris'),'function togglePause(){','/* キーボード */');
   const callbacks=[],nodes=new Map(),doc={getElementById:id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);}};
   let now=0;const context={ArcadeInput:{paused:false}},raf=fn=>{callbacks.push(fn);return callbacks.length;};
   const api=new Function('document','performance','requestAnimationFrame','globalThis','let autoPlay=false,running=true,paused=false,gameOver=false,animationId=null,lastTime=0,elapsed=0,mode="normal",normalTimer=0,normalInterval=10,piece={y:0},particles=[];function normalCollides(){return false}function normalLock(){}function draw(){}\n'+source+'\nanimationId=requestAnimationFrame(loop);return {togglePause,read:()=>({y:piece.y,paused})};')(doc,{now:()=>now},raf,context);
   for(let i=0;i<6;i++)api.togglePause();eq(callbacks.length,1,'one scheduled frame after repeated pauses');
   now=17;callbacks.shift()(now);eq(callbacks.length,1,'one scheduled frame after tick');eq(api.read().y,1,'gravity advances');
   context.ArcadeInput.paused=true;now=34;callbacks.shift()(now);eq(api.read().y,1,'ranking pause');eq(callbacks.length,1,'one frame while ranking open');
  });
  test('Block Blast: gem restart resets stage and clears pending drag and effects',()=>{
   const src=chunk(game('block-blast'),'function restart(){','function startMode(mode)');
   let ranked=0;const ctx={ArcadeScore:{start(mode){eq(mode,'gems','mode preserved');ranked++;}}};
   const api=new Function('globalThis','clearTimeout','const blastAuto={running:false};let currentMode="gems",stage=8,collectedGems=20,gemGoal=15,gameVersion=2,turnTimer=1,drag={},selected={},state;const ghost={hidden:false},boardEl={classList:{remove(){}}};function emptyBoard(){return Array.from({length:8},()=>Array(8).fill(0));}function randomPiece(){return {shape:[[0,0]]};}function spawnGems(){}function render(){}function message(){}\n'+src+'\nrestart();return {stage,collectedGems,gemGoal,gameVersion,turnTimer,drag,selected,ghost,state};')(ctx,()=>{});
   eq([api.stage,api.collectedGems,api.gemGoal],[1,0,5],'gem progress reset');check(api.drag===null&&api.turnTimer===null&&api.ghost.hidden,'clear stale turn');eq(ranked,1,'new run once');
  });
  test('Shogi/Othello/Chess: undo restores a playable turn, rejects invalid undo',()=>{
   const src=chunk(game('board-games'),'function undoMove(){','function restartGame()');
   let invalidated=0;const context={ArcadeScore:{invalidate(){invalidated++;}},ArcadeInput:{menuOpen:false}},win={BoardCpu:{cancel(){}},clearBoardResult(){}};
   const api=new Function('globalThis','window','let currentGame="othello",game="human",history=["human","cpu","human"],spectating=false,thinking=false,othelloAnimating=false,runId=0,flipSquares={},selected="stale",legalTargets=[1],lastMove=1,scheduled=0;function restore(s){game=s;}function cpuTurn(){return game==="cpu";}function render(){}function endCheck(){}function boardOutcome(){return null;}function scheduleCpu(){scheduled++;}\n'+src+'\nreturn {undoMove,set(h){history=h;game=h[h.length-1]},read:()=>({game,history,legalTargets,scheduled})};')(context,win);
   api.undoMove();eq(api.read().history,['human'],'undo to human turn');eq(api.read().legalTargets,[],'no stale target');eq(invalidated,1,'invalidate only real undo');
   api.undoMove();eq(invalidated,1,'invalid undo not penalized');
   api.set(['cpu','human']);api.undoMove();eq(api.read().scheduled,1,'CPU first turn scheduled');
   const chess=new Function('globalThis','window','let currentGame="chess",moves=2,game={undo(){if(moves){moves--;return {}}return null;}},history=["initial","cpu","human"],spectating=false,thinking=false,othelloAnimating=false,runId=0,flipSquares={},selected=null,legalTargets=[],lastMove=null;function restore(){throw Error("chess history lost");}function cpuTurn(){return moves%2===1;}function render(){}function endCheck(){}function boardOutcome(){return null;}function scheduleCpu(){}\n'+src+'\nundoMove();return moves;')(context,win);
   eq(chess,0,'chess undo preserves move history');
  });
  test('Pacman: reversal does not eat a pellet before reaching it; save validation',()=>{
   const src=chunk(game('pacman'),'const N=25','const $=id=>document.getElementById(id),canvas=');
   const {Game,DIRS,open,key,validateSave}=new Function('globalThis',src+'\nreturn {Game,DIRS,open,key,validateSave};')({});
   const g=new Game(()=>.375);g.start();const d=DIRS.find(d=>open(g.map,1+d.x,1+d.y));check(d,'passable neighbor');
   const reverse=DIRS.find(r=>r.x===-d.x&&r.y===-d.y);
   g.player.tx=1;g.player.ty=1;g.player.dir={x:d.x,y:d.y};g.player.next={x:d.x,y:d.y};g.player.progress=.5;g.pellets=new Set([key(1+d.x,1+d.y)]);g.powerPellets.clear();g.ghosts=[];
   g.direction(reverse.name);g.update(.001);eq(g.score,0,'no early pellet');eq(g.pellets.size,1,'pellet remains');
   const saved=new Game(()=>.375);saved.start();const restored=validateSave(saved.snapshot());eq(restored.state,'paused','restore paused');eq(restored.life,3,'lives preserved');
  });
  test('Suika: rank begins on first real drop and imported play stays unranked',()=>{
   const src=chunk(game('suika'),'function dropFruit() {','Events.on(engine,');
   let starts=0;const ctx={ArcadeScore:{start(){starts++;}},ArcadeInput:{paused:false}};
   const api=new Function('globalThis','let gameOver=false,cooldown=0,rankingEligible=true,counted=false,plays=0,currentX=210,currentLevel=0,nextLevel=1,drops=0;const mode={value:"normal"},SPAWN=0,CENTER=210,DROP_DELAY=250,dropButton={disabled:false};function addFruit(){drops++;}function randomLevel(){return 2;}function readCounter(){return 0;}function saveCounters(){}function updateStats(){}\n'+src+'\nreturn {dropFruit,ready(eligible){rankingEligible=eligible;counted=false;cooldown=0;},resetCooldown(){cooldown=0;},read:()=>({drops,plays})};')(ctx);
   api.dropFruit();api.resetCooldown();api.dropFruit();eq(starts,1,'one ranking start');
   api.ready(false);api.dropFruit();eq(starts,1,'import cannot start ranked play');
   ctx.ArcadeInput.paused=true;api.resetCooldown();api.dropFruit();eq(api.read().drops,3,'no drop during ranking');
  });
  test('Garden Gnome: ranking pauses flight simulation without accumulating time',()=>{
   const s=game('garden-gnome'),i=s.indexOf('function loop(now){'),src=s.slice(i,s.indexOf('\n',i));check(i>=0,'gnome loop');
   const ctx={ArcadeInput:{paused:false}},api=new Function('globalThis','requestAnimationFrame','let mode="fly",last=0,acc=0,steps=0;function step(){steps++;}function refresh(){}function render(){}\n'+src+'\nreturn {loop,read:()=>steps};')(ctx,()=>1);
   api.loop(1);api.loop(101);const n=api.read();check(n>0,'physics active');ctx.ArcadeInput.paused=true;api.loop(201);api.loop(301);eq(api.read(),n,'no hidden flight');
  });
 }
 if(group==='all'||group==='world'){
  test('Quarry: full output does not consume ore, shipping remains exactly once',()=>{
   const api=new Function(strip(read('virtual/factory/quarry-state.js'))+'\nreturn {createState,advance,manual,ship,carryCapacity};')();
   const s=api.createState(null,'test-state-12345');s.refiners=100;s.oreBuffer=100;s.output=1000000;for(let i=0;i<20;i++)api.advance(s,.1);eq(s.oreBuffer,100,'full output protects ore');
   s.output=999999;api.advance(s,.1);eq(s.oreBuffer,99,'only available output capacity consumed');eq(s.output,1000000,'capacity respected');
   s.refiners=0;s.goods=api.carryCapacity(s);for(let i=0;i<20;i++)api.manual(s,'refine',.1);eq(s.oreBuffer,99,'manual refine at full capacity protects ore');
   s.cargo=8;check(api.ship(s),'shipment started');for(let i=0;i<31;i++)api.advance(s,.1);eq(s.sold,8,'sold once');
   const saved=api.createState(JSON.parse(JSON.stringify(s)),'other-test-12345');for(let i=0;i<60;i++)api.advance(saved,.1);eq(saved.sold,8,'no duplicate on reload');eq(saved.cash,80,'payment once');
  });
  test('FLOW FOUNDRY: district cap cannot reset a saved city',()=>{
   const api=new Function(strip(read('virtual/factory/state.js'))+'\nreturn {createState,nextDistrict,snapshot,level};')();
   const s=api.createState(null,'test-district-12345');s.districts=999;s.total=100000;s.bank=1234;const before=JSON.stringify(s);check(!api.nextDistrict(s),'cap');eq(JSON.stringify(s),before,'no city reset');
   s.districts=998;check(api.nextDistrict(s),'last valid district');eq(s.districts,999,'last valid district preserved');eq(api.createState(api.snapshot(s,10000),'new-id').districts,999,'reload');
  });
  test('Neon Race: rendering slowdown uses bounded substeps, retains elapsed simulation time',()=>{
   const s=read('virtual/race/game.js'),src=chunk(s,'function loop(now){',"addEventListener('resize'");
   function sim(hz,mobile){const api=new Function('document','requestAnimationFrame','let state="racing",mobileDevice='+mobile+',lastNow=0,graphicsLost=false,total=0,max=0;const renderer={render(){}},scene={},camera={};function update(dt){total+=dt;max=Math.max(max,dt);}\n'+src+'\nreturn {loop,read:()=>({total,max})};')({hidden:false},()=>1);for(let i=1;i<=hz;i++)api.loop(i*1000/hz);return api.read();}
   for(const [hz,mobile]of [[60,false],[30,true],[10,true]]){const a=sim(hz,mobile);check(Math.abs(a.total-1)<1e-7,'elapsed at '+hz+'Hz');check(a.max<=1/60+1e-9,'bounded substep');}
  });
 }
 if(group==='all'||group==='shared'){
  test('shared input: modal lifecycle, keyboard forms and modifiers',()=>{
   const s=read('virtual/arcade/original-score.js'),ctx={},listeners={};
   const doc={hidden:false,currentScript:{dataset:{game:'quarry'}},addEventListener:(n,f)=>listeners[n]=f};
   new Function('globalThis','document','location','crypto',s)(ctx,doc,{pathname:'/virtual/factory/index.html',search:''},{randomUUID:()=> 'run'});
   const api=ctx.ArcadeInput,evt={key:'w',target:{closest:()=>null}};
   check(!api.ignoreKey(evt),'normal game key');check(api.ignoreKey({...evt,ctrlKey:true}),'system shortcut');
   check(api.ignoreKey({...evt,target:{closest:s=>s.startsWith('input')?{}:null}}),'form input');
   check(api.ignoreKey({...evt,key:'Enter',target:{closest:s=>s.startsWith('button')?{}:null}}),'button activation');
   listeners['lb-ranking-open']();check(api.paused&&api.ignoreKey(evt),'modal blocks input');listeners['lb-ranking-close']();check(!api.paused&&!api.ignoreKey(evt),'modal closes');doc.hidden=true;check(api.paused,'background pause');
   const events=[];ctx.ArcadeScore.connect(e=>events.push(e));check(ctx.ArcadeScore.checkpoint(12),'continuous ranking works');eq(events[0].points,12,'checkpoint');
  });
  test('CPU worker: deadline, errors, cancel and stale response',()=>{
   const timers=new Map(),workers=[];let serial=0,results=[];
   class Worker{constructor(){workers.push(this);}postMessage(){}terminate(){this.terminated=true;}}
   const win={};new Function('window','Worker','setTimeout','clearTimeout',read('virtual/arcade/games/board-games/cpu-client.js'))(win,Worker,fn=>{timers.set(++serial,fn);return serial;},id=>timers.delete(id));
   const api=win.BoardCpu;api.choose({kind:'chess'}).then(x=>results.push(x));check(timers.size===1,'deadline scheduled');const first=workers[0];
   api.cancel();check(first.terminated&&timers.size===0,'cancel and clear timer');
   api.choose({kind:'othello'});const second=workers[1];first.onmessage({data:{result:{move:'stale'}}});check(!second.terminated,'stale worker cannot kill new one');
   [...timers.values()][0]();check(second.terminated&&timers.size===0,'hung worker terminated');
   api.choose({kind:'shogi'});workers[2].onmessageerror();check(workers[2].terminated&&timers.size===0,'message decode failure recovered');
  });
  test('progress restore: incompatible queued import cannot conceal valid local save',()=>{
   const store=new Map([['lb-import-code:suika','new-incompatible'],['lb-original-progress:suika','valid'],['lb-native-suika','native']]);const ctx={ArcadeScore:{invalidate(){}}},calls=[];
   const storage={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
   new Function('globalThis','localStorage','setInterval','addEventListener','document',read('virtual/arcade/original-progress.js'))(ctx,storage,()=>{},()=>{},{addEventListener(){}});
   ctx.ArcadeProgress.register('suika',{restore:code=>{calls.push(code);return code==='valid';},snapshot:()=>null,status(){}});
   eq(calls,['new-incompatible','valid'],'fallback to saved game');eq(store.get('lb-import-code:suika'),'new-incompatible','preserve queued code');eq(store.get('lb-native-suika'),'native','preserve previous format');
  });
 }
 return out;
}
if(require.main===module){const result=run(file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8'),process.argv[2]||'all');for(const name of result)console.log('PASS',name);}
module.exports=run;

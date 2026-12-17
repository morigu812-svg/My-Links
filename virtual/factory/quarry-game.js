import * as T from '../vendor/three.module.min.js';
import {readSave,writeSave} from '../save.js?v=3';
import {awardCredits} from '../wallet.js';
import {createProgressRanking} from '../arcade/world-ranking.mjs?v=1';
import {createState,carryCapacity,truckCapacity,mineDuration,minerRate,refineryRate,loaderRate,cost,unlocked,upgrade,deposit,take,ship,manual,advance,bottleneck,isQuarryWalkable,safeQuarryPosition,resetQuarryState} from './quarry-state.js?v=3';
const $=id=>document.getElementById(id),canvas=$('world'),coarse=matchMedia('(pointer:coarse)').matches,old=readSave('quarry'),s=createState(old,crypto.randomUUID());
const rankProgress=createProgressRanking(()=>s.sold);
let restartCommitted=false;
let mode='welcome',sound=false,audio=null,toastTime=0,held=null,workPointer=null,saveTime=0,clock=0,uiTime=0,navTarget=null,angle=.62,targetAngle=.62;
const keys=new Set(),pos=new T.Vector3(-9,0,-1.8),stick={x:0,z:0,pointer:null,x0:0,y0:0};const destinations={mine:{x:-9,z:-1.8,name:'採掘場'},refine:{x:0,z:1.6,name:'精製所'},load:{x:8,z:2.7,name:'トラック'}};
const initialPosition=safeQuarryPosition(s,old?.position);pos.set(initialPosition.x,0,initialPosition.z);
$('startNote').textContent=old?'保存した採掘ラインから再開します。':'手作業から始まる新しい採掘ラインです。以前の工場セーブは別に保持しています。';
let renderer;try{renderer=new T.WebGLRenderer({canvas,antialias:!coarse,powerPreference:'default'});}catch(e){$('error').textContent='3D表示を開始できません。WebGLを有効にしてください。';throw e;}
renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio,coarse?1:1.4));renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.3;
const scene=new T.Scene();scene.background=new T.Color('#102333');scene.fog=new T.Fog('#102333',55,120);const camera=new T.PerspectiveCamera(44,innerWidth/innerHeight,.1,160);scene.add(new T.HemisphereLight(0xd4f0ff,0x4f3b31,2.8));const sun=new T.DirectionalLight(0xffdec3,3);sun.position.set(-15,35,20);scene.add(sun);const rim=new T.DirectionalLight(0x7faaff,1.5);rim.position.set(20,15,-20);scene.add(rim);
const box=new T.BoxGeometry(1,1,1),cyl=new T.CylinderGeometry(1,1,1,10),rockGeo=new T.DodecahedronGeometry(1,0),materials=new Map(),machines=[],particles=[],flows=[];
function mat(color,glow=false){const k=color+':'+glow;if(!materials.has(k))materials.set(k,glow?new T.MeshBasicMaterial({color}):new T.MeshStandardMaterial({color,metalness:.35,roughness:.48}));return materials.get(k);}
function cube(parent,w,h,d,color,x,y,z,glow=false){const m=new T.Mesh(box,mat(color,glow));m.scale.set(w,h,d);m.position.set(x,y,z);parent.add(m);return m;}
function cylinder(parent,r,h,color,x,y,z){const m=new T.Mesh(cyl,mat(color));m.scale.set(r,h,r);m.position.set(x,y,z);parent.add(m);return m;}
function sign(text,x,y,z,color=0xeaf4f7,w=5){const c=document.createElement('canvas');c.width=512;c.height=128;const g=c.getContext('2d');g.fillStyle='#122e3e';g.fillRect(0,0,512,128);g.fillStyle='#'+new T.Color(color).getHexString();g.textAlign='center';g.font='bold 42px sans-serif';g.fillText(text,256,82);const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;const m=new T.Mesh(new T.PlaneGeometry(w,w/4),new T.MeshBasicMaterial({map:texture,side:T.DoubleSide}));m.position.set(x,y,z);scene.add(m);return m;}
cube(scene,39,1,29,0x283e46,0,-.65,0);cube(scene,38,.1,28,0x536765,0,-.1,0);const grid=new T.GridHelper(36,18,0x6a7b75,0x596b65);grid.position.y=-.04;scene.add(grid);cube(scene,6,.05,38,0x263947,13,0,2);for(const side of [-1,1])cube(scene,.07,.06,35,0xebd694,13+side*2.8,.04,2,true);for(let z=-15;z<20;z+=3)cube(scene,.1,.07,1.2,0xdde6df,13,.06,z,true);
// A real quarry face, layered strata and exposed bright ore veins.
const oreGeo=new T.OctahedronGeometry(.3);
const quarry=new T.Group();quarry.position.set(-10,0,-5);scene.add(quarry);cube(quarry,11,.3,9,0x34434a,0,0,0);for(let i=0;i<18;i++){const x=(i%6-2.5)*1.8,z=-Math.floor(i/6)*1.45,h=1.2+(i*7%5)*.5;const rock=new T.Mesh(rockGeo,mat(i%3===0?0x556d7c:0x737a7a));rock.scale.set(1.5,h,1.3);rock.position.set(x,h*.6,z);quarry.add(rock);if(i%2===0){const ore=new T.Mesh(oreGeo,mat(0x84efd5,true));ore.position.set(x,h+ .3,z+.55);quarry.add(ore);}}
for(const material of [mat(0x556d7c),mat(0x737a7a),mat(0x84efd5,true)]){
 batchMeshes(quarry.children.filter(m=>m.material===material));
}
for(let i=0;i<4;i++)cube(quarry,11,.16,1.1,i%2?0x9e8c72:0x5f727a,0,1+i*.65,-4.2);
sign('① 採掘場',-10,6,-5,0xa9ffe7,6);
// Workshop and manual refining bench. Automating adds visible parallel processing units.
cube(scene,8,.25,7,0x1c3b4d,0,0,-1.5);for(const x of [-3.6,3.6]){cube(scene,.22,5,.22,0xa8c1c9,x,2.5,-4.4);cube(scene,.22,5,.22,0xa8c1c9,x,2.5,.8);}cube(scene,8,.24,1.8,0x325266,0,5,-3.8);cube(scene,8,.05,.2,0x9eeedc,0,4.8,1,true);cube(scene,5.6,1.2,1.8,0xb1a58b,0,.7,-.4);cube(scene,5.8,.2,2,0xe1d5b8,0,1.4,-.4);for(const x of [-1.5,0,1.5])cube(scene,.8,.15,.8,0x465e6d,x,1.58,-.5);sign('② 精製所',0,5.8,1.1,0xffdb9f,6);
// Two conveyors form a visible production pipeline from quarry to workshop to loading bay.
function belt(x,z,w,d){cube(scene,w,.4,d,0x1a3448,x,.3,z);cube(scene,w,.08,d*.7,0x658792,x,.55,z);for(let i=0;i<10;i++){const mesh=cube(scene,.2,.2,.2,0x9be8ca,0,.8,0,true);flows.push({mesh,x,z,w,d,phase:i/10});}}
belt(-5,-5,7,1);belt(6,-3,8,1);cube(scene,4,.4,4,0x315565,8,.25,.2);sign('③ 卸売トラック',11,5,0,0xd9ebff,6);
const truck=new T.Group();truck.position.set(13,.2,0);scene.add(truck);cube(truck,2.8,.4,6.5,0x203547,0,.65,0);cube(truck,2.7,1.9,2.1,0xe7eff1,0,1.7,2);cube(truck,2.35,.8,.08,0x559eae,0,2.1,3.08);cube(truck,2.9,.25,2.2,0xf6c46d,0,2.8,2);for(const x of [-1,1])cube(truck,.45,.18,.1,0xfff0b5,x,1.15,3.12,true);cube(truck,2.7,.16,4.1,0xa8b7b5,0,1,-1.2);for(const x of [-1.4,1.4])for(const z of [-2.2,1.8]){const wheel=cylinder(truck,.5,.3,0x172634,x,.6,z);wheel.rotation.z=Math.PI/2;}
const cargoMeshes=[];for(let i=0;i<24;i++){const m=cube(truck,.65,.65,.65,0xe3be7e,(i%3-1)*.75,1.4+Math.floor(i/12)*.7,-2.5+Math.floor(i%12/3)*.8);cargoMeshes.push(m);}
const advancedPlant=new T.Group();scene.add(advancedPlant);const factoryGlass=new T.MeshStandardMaterial({color:0x73bacc,metalness:.6,roughness:.2,transparent:true,opacity:.65});for(const x of [-2.6,0,2.6]){const tower=new T.Group();tower.position.set(x,0,-7);advancedPlant.add(tower);const body=new T.Mesh(box,factoryGlass);body.scale.set(2,5.5,2.4);body.position.y=3;tower.add(body);for(let floor=0;floor<5;floor++){cube(tower,2.2,.1,2.6,0x9beedc,0,.6+floor*1.1,0,true);for(const side of [-1,1])cube(tower,.12,1,.12,0xe2f2f6,side,1+floor*1.1,1.2);}cylinder(tower,.65,1,0xe7c785,0,6,0);cube(tower,.12,2,.12,0xa7e0e8,0,7,0);}advancedPlant.visible=s.refiners>=3;
const cratesRaw=[],cratesGoods=[];for(let i=0;i<20;i++){cratesRaw.push(cube(scene,.38,.38,.38,0x8cdbc5,-3.2+(i%4)*.42,.3+Math.floor(i/8)*.4,-2.2+Math.floor(i%8/4)*.42));cratesGoods.push(cube(scene,.42,.42,.42,0xffcd80,2+(i%4)*.45,.3+Math.floor(i/8)*.45,-2.2+Math.floor(i%8/4)*.45));}
function batchMeshes(items){
 const first=items[0],parent=first.parent;
 const batch=new T.InstancedMesh(first.geometry,first.material,items.length);
 items.forEach((mesh,i)=>{mesh.updateMatrix();batch.setMatrixAt(i,mesh.matrix);parent.remove(mesh);});
 batch.computeBoundingSphere();
 parent.add(batch);
 return batch;
}
const cargoBatch=batchMeshes(cargoMeshes),rawBatch=batchMeshes(cratesRaw),goodsBatch=batchMeshes(cratesGoods);

const player=new T.Group();scene.add(player);cube(player,.64,.75,.42,0x6bc7b4,0,1.05,0);cube(player,.42,.43,.4,0xe2ba97,0,1.65,0);cube(player,.53,.13,.52,0xe9c989,0,1.92,.02);for(const x of [-.12,.12])cube(player,.05,.06,.02,0x172738,x,1.7,.21);const arms=[];for(const x of [-.43,.43]){const arm=new T.Group();arm.position.set(x,1.35,0);cube(arm,.2,.6,.23,0x7dc4b4,0,-.27,0);cube(arm,.2,.2,.22,0xe2ba97,0,-.6,0);player.add(arm);arms.push(arm);}const legs=[];for(const x of [-.18,.18]){const leg=new T.Group();leg.position.set(x,.75,0);cube(leg,.24,.65,.28,0x2b4b61,0,-.3,0);cube(leg,.27,.16,.42,0x172c3d,0,-.6,.08);player.add(leg);legs.push(leg);}const backpack=cube(player,.55,.6,.35,0xa17b4a,0,1.1,-.32);
const pickaxe=new T.Group();pickaxe.position.set(0,-.5,.12);cube(pickaxe,.07,.85,.07,0xb48b56,0,-.25,.05);cube(pickaxe,.65,.12,.13,0xc7e0e3,0,-.68,.05);cube(pickaxe,.1,.3,.12,0x9bb6c2,.27,-.8,.05);arms[1].add(pickaxe);
const carried=cube(player,.3,.3,.3,0xffcc82,0,1.35,.45);carried.visible=false;
const perimeterRocks=[];
for(let i=0;i<15;i++){const a=i/15*Math.PI*2,rock=new T.Mesh(rockGeo,mat(0x263b4c));rock.position.set(Math.sin(a)*40,3,Math.cos(a)*35);rock.scale.set(6,5+i%4,5);scene.add(rock);perimeterRocks.push(rock);}
batchMeshes(perimeterRocks);
let shown={refiners:0,loaders:0,miners:0};function refreshMachines(){for(const type of ['refiners','loaders','miners'])for(let i=shown[type];i<Math.min(6,s[type]);i++){const root=new T.Group();scene.add(root);if(type==='refiners'){root.position.set(-2.5+i*.95,0,-3.3);cube(root,.8,1.8,1.1,0x355d75,0,1,0);cylinder(root,.29,.7,0xf9c574,0,2.1,0);cube(root,.48,.65,.04,0xffdb92,0,1,.57,true);cube(root,.9,.12,1.2,0xadc8d1,0,1.9,0);}if(type==='loaders'){root.position.set(9.3+i%3*.55,0,-.6-Math.floor(i/3)*1.1);cube(root,.55,2,.55,0xc9a96a,0,1,0);cube(root,1.5,.2,.25,0xdfc393,.5,2,0);cube(root,.13,1.1,.13,0xacc3cc,1.1,1.5,0);}if(type==='miners'){root.position.set(-14+(i%3)*3,0,-8-Math.floor(i/3)*2);cube(root,2,1,2,0x28495e,0,.8,0);cube(root,.3,2.5,.3,0xb2c8cd,0,2,0);cube(root,2.2,.25,.25,0xf0c36e,1,3.1,0);const drill=new T.Mesh(new T.ConeGeometry(.4,1.8,8),mat(0xc0d9dd));drill.position.set(1.9,2.1,0);drill.rotation.z=Math.PI;root.add(drill);root.userData.drill=drill;}root.userData.type=type;machines.push(root);shown[type]++;}}
refreshMachines();
const ray=new T.Raycaster(),pointer=new T.Vector2(),groundPlane=new T.Plane(new T.Vector3(0,1,0),0),point=new T.Vector3(),drag=new Map();
function near(){let best=null,dist=Infinity;for(const [key,d]of Object.entries(destinations)){const n=Math.hypot(pos.x-d.x,pos.z-d.z);if(n<3&&n<dist){best=key;dist=n;}}return best;}
function stopWork(){held=null;workPointer=null;$('workButton').classList.remove('working');manual(s,null,0);}
function toast(text){$('toast').textContent=text;toastTime=3;}
function save(){if(restartCommitted)return true;rankProgress.tick();const ok=writeSave('quarry',{...s,mineProgress:0,refineProgress:0,loadProgress:0,position:{x:pos.x,z:pos.z}});$('saveState').textContent=ok?'ブラウザに保存済み':'保存できません';return ok;}
function ping(freq=350){if(!sound||mode!=='playing')return;try{audio??=new (window.AudioContext||window.webkitAudioContext)();audio.resume().catch(()=>{});const osc=audio.createOscillator(),gain=audio.createGain();osc.frequency.value=freq;gain.gain.setValueAtTime(.025,audio.currentTime);gain.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.09);osc.connect(gain);gain.connect(audio.destination);osc.start();osc.stop(audio.currentTime+.1);}catch{}}
const sparkGeometry=new T.OctahedronGeometry(.11);
function burst(x,z,color=0x9ff4d7){for(let i=0;i<8&&particles.length<100;i++){const mesh=new T.Mesh(sparkGeometry,mat(color,true));mesh.position.set(x,1.1,z);scene.add(mesh);particles.push({mesh,v:new T.Vector3((Math.random()-.5)*4,2+Math.random()*2,(Math.random()-.5)*4),life:1});}}
function start(enabled){sound=enabled;mode='playing';rankProgress.start();document.body.classList.add('in-game');$('startPanel').hidden=true;$('hud').hidden=false;$('sound').textContent=sound?'音 ON':'音 OFF';save();}
function pause(){if(mode!=='playing')return;mode='paused';rankProgress.stop();document.body.classList.remove('in-game');keys.clear();stopWork();resetStick();drag.clear();navTarget=null;$('pausePanel').hidden=false;save();audio?.suspend().catch(()=>{});}
$('startSound').onclick=()=>start(true);$('startSilent').onclick=()=>start(false);$('pause').onclick=pause;document.addEventListener('lb-ranking-open',pause);$('resume').onclick=resume;$('sound').onclick=()=>{sound=!sound;$('sound').textContent=sound?'音 ON':'音 OFF';};
function resume(){if(mode!=='paused'||restartCommitted)return;mode='playing';rankProgress.start();document.body.classList.add('in-game');$('pausePanel').hidden=true;if(sound)audio?.resume().catch(()=>{});}
function movePlayerTo(next){
 keys.clear();stopWork();resetStick();drag.clear();navTarget=null;
 pos.set(next.x,0,next.z);player.position.copy(pos);
}
function recoverPlayer(){
 if(isQuarryWalkable(s,pos.x,pos.z))return false;
 movePlayerTo(safeQuarryPosition(s,pos));
 toast('安全な作業場所へ移動しました。荷物・売上はそのままです。');save();return true;
}
function returnToMine(){
 if(mode!=='paused'||restartCommitted)return;
 movePlayerTo(destinations.mine);save();resume();toast('採掘場に戻りました。進行状況はそのままです。');
}
function requestRestart(){
 if(restartCommitted||!['welcome','paused'].includes(mode))return;
 $('restartStatus').textContent='';
 if(!$('restartDialog').open)$('restartDialog').showModal();
}
function confirmRestart(){
 if(restartCommitted||!$('restartDialog').open||!['welcome','paused'].includes(mode))return;
 const fresh=resetQuarryState(s);
 if(!writeSave('quarry',fresh)){
  $('restartStatus').textContent='保存できませんでした。現在の進行状況は残っています。保存設定を確認して、もう一度お試しください。';return;
 }
 // pagehide normally saves the current run. Never overwrite the new save
 // with the old run while navigating back to the welcome screen.
 restartCommitted=true;mode='restarting';$('restartConfirm').disabled=true;
 try{rankProgress.stop();}finally{location.reload();}
}
$('returnToMine').onclick=returnToMine;
$('restartFromStart').onclick=requestRestart;
$('restartFromPause').onclick=requestRestart;
$('restartCancel').onclick=()=>$('restartDialog').close();
$('restartConfirm').onclick=confirmRestart;
function beginWork(){if(mode!=='playing')return;const n=near();if(!n)return toast('作業場所へ移動してください');held=n;navTarget=null;$('workButton').classList.add('working');}
$('workButton').addEventListener('pointerdown',e=>{if(mode!=='playing'||e.button!==0||workPointer!==null)return;e.preventDefault();beginWork();if(!held)return;workPointer=e.pointerId;try{$('workButton').setPointerCapture(e.pointerId);}catch{}});for(const type of ['pointerup','pointercancel','lostpointercapture'])$('workButton').addEventListener(type,e=>{if(workPointer===e.pointerId)stopWork();});
$('deposit').onclick=()=>{if(mode!=='playing'||near()!=='refine')return;const n=deposit(s);toast(n?'鉱石 '+n+' 個を精製ラインへ投入':'持っている鉱石がありません');save();};$('take').onclick=()=>{if(mode!=='playing'||near()!=='refine')return;const n=take(s);toast(n?'精製品 '+n+' 個を受け取りました':'精製品がないか、バックパックが満杯です');save();};$('ship').onclick=()=>{if(mode!=='playing'||near()!=='load')return;if(ship(s)){toast('卸売会社へ出発！');save();}};
document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{if(mode!=='playing')return;stopWork();navTarget=destinations[b.dataset.go];});document.querySelectorAll('[data-upgrade]').forEach(b=>b.onclick=()=>{if(mode!=='playing')return;const type=b.dataset.upgrade;if(!upgrade(s,type))return toast(!unlocked(s,type)?'精製機と積載機を導入し、16個販売すると解放されます':'売上が足りません');refreshMachines();toast(({pick:'ピッケルの採掘速度アップ！',refiners:'精製機を増設！ 鉱石を投入すると自動精製',loaders:'精製品の自動積み込みが稼働！',miners:'専用採掘機が稼働！ 鉱石を自動搬送',truck:'トラックの積載量が増えました'})[type]);ping(700);save();});
const knob=$('stick').querySelector('i');function resetStick(){stick.x=stick.z=0;stick.pointer=null;knob.style.transform='translate(-50%,-50%)';}
function stickStart(e){if(mode!=='playing'||e.pointerType==='mouse'||stick.pointer!==null)return false;document.body.classList.add('touch-device');stick.pointer=e.pointerId;stick.x0=e.clientX;stick.y0=e.clientY;navTarget=null;return true;}
$('stick').style.pointerEvents='auto';$('stick').addEventListener('pointerdown',e=>{e.preventDefault();if(stickStart(e))try{$('stick').setPointerCapture(e.pointerId);}catch{}});
function pointerMove(e){if(stick.pointer===e.pointerId){const dx=e.clientX-stick.x0,dy=e.clientY-stick.y0,n=Math.max(40,Math.hypot(dx,dy));stick.x=Math.abs(dx)<4?0:dx/n;stick.z=Math.abs(dy)<4?0:dy/n;knob.style.transform='translate(calc(-50% + '+stick.x*40+'px),calc(-50% + '+stick.z*40+'px))';}}
addEventListener('pointermove',pointerMove);for(const type of ['pointerup','pointercancel'])addEventListener(type,e=>{if(stick.pointer===e.pointerId)resetStick();});
canvas.addEventListener('pointerdown',e=>{if(mode!=='playing'||e.button!==0)return;if(e.pointerType!=='mouse'&&e.clientX<innerWidth*.45){if(stickStart(e))try{canvas.setPointerCapture(e.pointerId);}catch{}return;}if(drag.size)return;drag.set(e.pointerId,{x:e.clientX,y:e.clientY,last:e.clientX,moved:false});try{canvas.setPointerCapture(e.pointerId);}catch{}});canvas.addEventListener('pointermove',e=>{const d=drag.get(e.pointerId);if(!d)return;if(Math.hypot(e.clientX-d.x,e.clientY-d.y)>9)d.moved=true;if(d.moved)targetAngle-=(e.clientX-d.last)*.006;d.last=e.clientX;});canvas.addEventListener('pointerup',e=>{const d=drag.get(e.pointerId);drag.delete(e.pointerId);if(!d||d.moved||mode!=='playing')return;pointer.set(e.clientX/innerWidth*2-1,-e.clientY/innerHeight*2+1);ray.setFromCamera(pointer,camera);if(ray.ray.intersectPlane(groundPlane,point)){navTarget={x:T.MathUtils.clamp(point.x,-17,17),z:T.MathUtils.clamp(point.z,-10,11)};stopWork();}});for(const type of ['pointercancel','lostpointercapture'])canvas.addEventListener(type,e=>{drag.delete(e.pointerId);if(stick.pointer===e.pointerId)resetStick();});
addEventListener('keydown',e=>{if(mode!=='playing'||globalThis.ArcadeInput?.ignoreKey(e)||e.target?.closest?.('[data-lb-ranking]'))return;if(e.code==='Escape'){if(!e.repeat)pause();return;}if(!['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight','ShiftLeft','ShiftRight','Space'].includes(e.code))return;e.preventDefault();keys.add(e.code);if(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight'].includes(e.code))navTarget=null;if(e.code==='Space'&&!e.repeat)beginWork();});addEventListener('keyup',e=>{keys.delete(e.code);if(e.code==='Space')stopWork();});addEventListener('blur',pause);document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});addEventListener('pagehide',save);
function canMove(x,z){return isQuarryWalkable(s,x,z);}
function handleEvents(events){for(const e of events){if(e==='mine'){burst(-9,-2,0x9ff5d7);ping(340);}if(e==='refine'){burst(0,1,0xffd17f);ping(500);}if(e==='load')ping(430);if(e==='depart')toast('荷台が満杯。卸売会社へ出発！');if(e==='sale'){toast('卸売会社に納品！ +¥'+(s.manifest*10).toLocaleString('ja-JP'));ping(850);save();}}}
function update(dt){if(mode!=='playing')return;let dx=stick.x+(keys.has('KeyD')||keys.has('ArrowRight')?1:0)-(keys.has('KeyA')||keys.has('ArrowLeft')?1:0),dz=stick.z+(keys.has('KeyS')||keys.has('ArrowDown')?1:0)-(keys.has('KeyW')||keys.has('ArrowUp')?1:0);if(navTarget){const x=navTarget.x-pos.x,z=navTarget.z-pos.z,n=Math.hypot(x,z);if(n<.15)navTarget=null;else{dx=x/n;dz=z/n;}}if(!navTarget){const x=dx,z=dz;dx=Math.cos(angle)*x+Math.sin(angle)*z;dz=-Math.sin(angle)*x+Math.cos(angle)*z;}const n=Math.max(1,Math.hypot(dx,dz)),speed=keys.has('ShiftLeft')||keys.has('ShiftRight')?7:5.5;dx=dx/n*speed*dt;dz=dz/n*speed*dt;const oldX=pos.x,oldZ=pos.z;if(canMove(pos.x+dx,pos.z))pos.x+=dx;if(canMove(pos.x,pos.z+dz))pos.z+=dz;const moving=Math.hypot(pos.x-oldX,pos.z-oldZ)>.001;if(navTarget&&!moving)navTarget=null;player.position.copy(pos);if(moving)player.rotation.y=Math.atan2(dx,dz);if(held&&held!==near())stopWork();if(held){const d=destinations[held];player.rotation.y=held==='mine'?Math.PI:held==='refine'?Math.PI:Math.PI/2;}
const wave=Math.sin(clock*(held==='mine'?Math.PI*2/mineDuration(s):8));legs.forEach((leg,i)=>leg.rotation.x=moving?Math.sin(clock*11)*(i?1:-1)*.5:0);arms.forEach((arm,i)=>arm.rotation.x=moving?Math.sin(clock*11)*(i?-1:1)*.4:0);if(held){arms[1].rotation.x=held==='mine'?-.7+wave*1.15:-.8+wave*.25;arms[0].rotation.x=held==='mine'?0:-.7;}pickaxe.visible=held==='mine'||near()==='mine';backpack.scale.y=.6+Math.min(1,s.raw/carryCapacity(s))*.5;carried.visible=s.goods>0;
handleEvents(manual(s,held,dt));handleEvents(advance(s,dt));recoverPlayer();const rewardTier=Math.floor(s.sold/16);if(rewardTier>s.claimed){const a=awardCredits('quarry:'+s.id+':'+(s.claimed+1),30);if(a.saved){s.claimed++;save();}}
saveTime+=dt;if(saveTime>3){saveTime=0;save();}}
function setLabel(el,value){if(el.textContent!==value)el.textContent=value;}
function ui(){const n=near();setLabel($('cash'),'¥'+Math.floor(s.cash).toLocaleString('ja-JP'));setLabel($('carry'),'鉱石 '+s.raw+' / 精製品 '+s.goods);setLabel($('capacity'),(s.raw+s.goods)+' / '+carryCapacity(s));setLabel($('buffers'),'鉱石 '+s.oreBuffer+' → 製品 '+s.output);setLabel($('truckState'),s.trip>0?(s.paid?'トラック帰還中 ':'卸売会社へ配送中 ')+s.trip.toFixed(1)+'秒':'荷台 '+s.cargo+' / '+truckCapacity(s)+(s.loaders>0&&s.cargo>0?' / 出発 '+Math.max(0,4-s.dispatch).toFixed(1)+'秒':''));setLabel($('guide'),bottleneck(s));setLabel($('station'),n?destinations[n].name:'行き先へ移動してください');setLabel($('workButton'),n==='mine'?'長押し：ピッケルで掘る':n==='refine'?'長押し：手作業で精製':n==='load'?'長押し：トラックに積む':'作業場所へ移動');$('workButton').disabled=!n||(n==='mine'&&s.raw+s.goods>=carryCapacity(s))||(n==='refine'&&s.raw+s.oreBuffer===0)||(n==='load'&&(s.goods===0||s.trip>0));setLabel($('workHint'),n==='mine'?'1振り '+mineDuration(s).toFixed(2)+'秒 / 専用機 '+minerRate(s).toFixed(1)+'個/秒':n==='refine'?'手作業は1個1.5秒 / 自動 '+refineryRate(s).toFixed(1)+'個/秒':n==='load'?'積載機は精製所の完成品を自動で積みます':'上の①②③で場所を選ぶと自動で歩きます');$('deposit').hidden=n!=='refine'||s.refiners===0;$('take').hidden=n!=='refine'||s.refiners===0;$('ship').hidden=n!=='load';$('ship').disabled=s.trip>0||s.cargo<1;const progress=held==='mine'?s.mineProgress/mineDuration(s):held==='refine'?s.refineProgress/1.5:held==='load'?s.loadProgress/.25:0;$('workProgress').style.width=Math.min(100,progress*100)+'%';for(const type of ['pick','refiners','loaders','miners','truck']){const b=document.querySelector('[data-upgrade='+type+']');b.disabled=s.cash<cost(s,type)||!unlocked(s,type)||s[type]>=100;setLabel($(type+'Cost'),s[type]>=100?'MAX':'¥'+cost(s,type).toLocaleString('ja-JP'));setLabel($(type+'Info'),type==='pick'?'Lv.'+s.pick+' / 採掘を高速化':type==='truck'?truckCapacity(s)+'個積み':type==='miners'&&!unlocked(s,type)?'精製・積載導入＋16個販売':s[type]+'台 / 増設で速度アップ');}}
let last=performance.now(),graphicsLost=false;canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();graphicsLost=true;pause();$('error').textContent='3D描画が中断しました。';});canvas.addEventListener('webglcontextrestored',()=>{graphicsLost=false;last=performance.now();$('error').textContent='3D描画が復旧しました。再開できます。';});function render(now){requestAnimationFrame(render);const fps=mode==='playing'?(coarse?30:60):24;if(now-last<1000/fps-1)return;const dt=Math.max(0,Math.min(.12,(now-last)/1000));last=now;if(graphicsLost||document.hidden)return;clock+=mode==='playing'?dt:0;for(let remaining=dt;remaining>1e-6;){const step=Math.min(.03,remaining);update(step);remaining-=step;}advancedPlant.visible=s.refiners>=3;advancedPlant.scale.y=1+Math.min(1.5,s.refiners*.025);truck.position.z=s.trip>4.5?(6-s.trip)*25:s.trip>1.5?38:s.trip>0?s.trip*25:0;truck.visible=s.trip===0||s.trip>4.5||s.trip<1.5;cargoBatch.count=Math.max(0,Math.min(24,Math.ceil(s.trip?s.manifest:s.cargo)));rawBatch.count=Math.max(0,Math.min(20,Math.ceil(s.oreBuffer)));goodsBatch.count=Math.max(0,Math.min(20,Math.ceil(s.output)));for(const m of machines){if(mode==='playing'&&m.userData.type==='loaders'&&s.output>0)m.children[1].rotation.z=Math.sin(clock*(3+s.loaders))*.18;if(m.userData.drill){m.userData.drill.rotation.y=clock*(5+s.miners);m.userData.drill.position.y=2.1+Math.sin(clock*12)*.18;}}for(const f of flows){const running=mode==='playing'&&(f.x<0?s.miners>0:s.loaders>0&&s.output>0);f.mesh.visible=running;if(running)f.mesh.position.set(f.x+(((clock*(.2+Math.min(2,s.miners*.08))+f.phase)%1)-.5)*f.w,.8,f.z);}
for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.life-=dt;p.mesh.position.addScaledVector(p.v,dt);p.v.y-=5*dt;p.mesh.scale.setScalar(Math.max(.01,p.life));if(p.life<=0){scene.remove(p.mesh);particles.splice(i,1);}}
angle=T.MathUtils.damp(angle,targetAngle,5,dt);camera.aspect=innerWidth/innerHeight;const portrait=innerWidth/innerHeight<.8;camera.fov=portrait?58:43;camera.position.set(Math.sin(angle)*(portrait?32:34),portrait?29:27,Math.cos(angle)*(portrait?32:34));camera.lookAt(0,portrait?-1.8:-.5,0);camera.updateProjectionMatrix();uiTime+=dt;if(uiTime>.07){uiTime=0;ui();}if(toastTime>0){toastTime-=dt;if(toastTime<=0)$('toast').textContent='';}renderer.render(scene,camera);}
player.position.copy(pos);ui();requestAnimationFrame(render);addEventListener('resize',()=>renderer.setSize(innerWidth,innerHeight));

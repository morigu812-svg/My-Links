import * as T from '../vendor/three.module.min.js';

const materials = new Map();
function material(color) {
  if (!materials.has(color)) materials.set(color, new T.MeshStandardMaterial({color, roughness:.8}));
  return materials.get(color);
}
const box = new T.BoxGeometry(1,1,1);
const sphere = new T.SphereGeometry(1,12,8);
const cylinder = new T.CylinderGeometry(1,1,1,14);
function mesh(parent, geometry, color, position, scale) {
  const object = new T.Mesh(geometry, material(color));
  object.position.set(...position);
  object.scale.set(...scale);
  object.castShadow = true;
  object.receiveShadow = true;
  parent.add(object);
  return object;
}
function person(zombie=false) {
  const root=new T.Group(), body=new T.Group();
  root.add(body);
  const skin=zombie?'#9b9d80':'#d9b48c';
  const cloth=zombie?'#5c6559':'#b9a273';
  const trousers=zombie?'#414943':'#536674';
  // Broad shoulders, fitted chest, pelvis, articulated limbs and equipment.
  mesh(body,sphere,cloth,[0,.88,0],[.27,.34,.17]);
  mesh(body,box,zombie?'#4d544a':'#6a735a',[0,.88,-.14],[.40,.38,.10]);
  mesh(body,sphere,trousers,[0,.57,0],[.23,.15,.15]);
  mesh(body,cylinder,skin,[0,1.19,0],[.075,.13,.075]);
  mesh(body,sphere,skin,[0,1.39,0],[.15,.20,.15]);
  mesh(body,box,skin,[0,1.36,-.155],[.07,.07,.065]);
  for(const side of [-1,1]){
    mesh(body,sphere,'#393e36',[side*.057,1.43,-.139],[.023,.015,.012]);
    mesh(body,sphere,skin,[side*.15,1.38,0],[.035,.065,.035]);
  }
  const legs=[],arms=[];
  for(const side of [-1,1]){
    const leg=new T.Group();leg.position.set(side*.12,.58,0);body.add(leg);
    mesh(leg,cylinder,trousers,[0,-.16,0],[.105,.32,.105]);
    mesh(leg,sphere,trousers,[0,-.32,0],[.10,.10,.10]);
    mesh(leg,cylinder,trousers,[0,-.43,0],[.085,.23,.085]);
    mesh(leg,box,'#3f3930',[0,-.53,-.055],[.18,.15,.28]);
    legs.push(leg);
    const arm=new T.Group();arm.position.set(side*.29,1.05,0);body.add(arm);
    mesh(arm,sphere,cloth,[0,-.05,0],[.13,.16,.13]);
    mesh(arm,cylinder,cloth,[0,-.16,0],[.095,.25,.095]);
    mesh(arm,sphere,skin,[0,-.29,0],[.085,.085,.085]);
    mesh(arm,cylinder,skin,[0,-.39,0],[.075,.22,.075]);
    mesh(arm,sphere,skin,[0,-.52,0],[.085,.10,.07]);
    arm.rotation.x=zombie?-.5:-.9;
    arms.push(arm);
  }
  if(!zombie){
    mesh(body,sphere,'#328bc0',[0,1.52,0],[.19,.13,.20]);
    mesh(body,cylinder,'#81b8cf',[0,1.47,0],[.20,.025,.21]);
    mesh(body,box,'#71806a',[0,.95,.18],[.34,.4,.13]);
    for(const side of [-1,1])mesh(body,box,'#87916e',[side*.12,.79,-.22],[.13,.16,.07]);
    mesh(body,box,'#354b44',[.20,.80,-.28],[.08,.11,.43]);
    mesh(body,box,'#263530',[.20,.82,-.55],[.035,.035,.20]);
    mesh(body,box,'#374537',[.20,.68,-.32],[.055,.18,.08]);
  }else{
    mesh(body,box,'#797b62',[.13,.97,-.16],[.08,.22,.03]);
    mesh(body,box,'#3c443b',[-.13,.73,-.16],[.12,.1,.03]);
    mesh(body,box,'#655b4e',[0,1.29,-.13],[.10,.025,.025]);
  }
  root.userData={legs,arms,body};
  return root;
}
function label(text,color='#ffffff'){
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=128;
  const ctx=canvas.getContext('2d');
  const texture=new T.CanvasTexture(canvas);
  const sprite=new T.Sprite(new T.SpriteMaterial({map:texture,depthTest:false}));
  sprite.scale.set(1.65,.82,1);
  sprite.userData.update=value=>{
    if(sprite.userData.text===value)return;
    sprite.userData.text=value;
    ctx.clearRect(0,0,256,128);
    ctx.font='900 76px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.lineWidth=12;ctx.strokeStyle='#3e372e';ctx.strokeText(value,128,66);
    ctx.fillStyle=color;ctx.fillText(value,128,66);texture.needsUpdate=true;
  };
  sprite.userData.update(text);
  return sprite;
}
function health(parent,width=0.64){
  const canvas=document.createElement('canvas');
  canvas.width=160;canvas.height=28;
  const ctx=canvas.getContext('2d');
  const texture=new T.CanvasTexture(canvas);
  const bar=new T.Sprite(new T.SpriteMaterial({map:texture,depthTest:false,depthWrite:false}));
  bar.scale.set(width*1.4,.16,1);
  bar.position.y=1.86;
  bar.renderOrder=20;
  let previous=-1;
  bar.userData.setHealth=value=>{
    const percent=Math.round(Math.max(0,Math.min(1,value))*100);
    if(previous===percent)return;
    previous=percent;
    ctx.clearRect(0,0,160,28);
    ctx.fillStyle='#101d16';ctx.fillRect(0,0,160,28);
    ctx.fillStyle='#ffffff';ctx.fillRect(2,2,156,24);
    ctx.fillStyle='#26372b';ctx.fillRect(5,5,150,18);
    ctx.fillStyle=percent>30?'#a5ff40':'#ff6046';
    ctx.fillRect(5,5,150*percent/100,18);
    texture.needsUpdate=true;
  };
  bar.userData.setHealth(1);
  parent.add(bar);
  return bar;
}
function barrel(){
  const root=new T.Group();
  mesh(root,cylinder,'#b57b35',[0,.42,0],[.47,.84,.47]);
  for(const y of [.12,.70])mesh(root,cylinder,'#657276',[0,y,0],[.49,.07,.49]);
  mesh(root,cylinder,'#e0b66c',[0,.85,0],[.45,.025,.45]);
  const text=label('0');text.position.set(0,.40,.52);root.add(text);
  root.userData.text=text;
  const reward=person();reward.scale.setScalar(.65);reward.position.y=.89;root.add(reward);
  root.userData.reward=reward;
  const gun=new T.Group();
  mesh(gun,box,'#39765d',[0,0,0],[.8,.12,.15]);
  mesh(gun,box,'#283f40',[.50,.01,0],[.3,.045,.045]);
  mesh(gun,box,'#719faf',[-.5,-.05,0],[.3,.22,.1]);
  mesh(gun,box,'#364f3f',[.05,-.18,0],[.12,.3,.1]);
  gun.position.y=1.25;gun.rotation.z=-.15;root.add(gun);
  root.userData.gun=gun;
  return root;
}

export function createScene(canvas) {
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false});
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.6));
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  renderer.setClearColor('#8ca7b0');
  const scene=new T.Scene();
  scene.fog=new T.Fog('#9ab2ba',29,65);
  const camera=new T.PerspectiveCamera(38,1,.1,100);
  camera.position.set(0,13,14);
  camera.lookAt(0,0,-10);
  scene.add(new T.HemisphereLight('#e5f4ff','#676d50',2.2));
  const sun=new T.DirectionalLight('#fff2ce',3);
  sun.position.set(-7,15,6);sun.castShadow=true;
  sun.shadow.mapSize.set(1024,1024);
  Object.assign(sun.shadow.camera,{left:-8,right:8,top:20,bottom:-20,far:55});
  sun.shadow.bias=-.001;scene.add(sun);
  mesh(scene,box,'#547c92',[0,-.85,-14],[100,.2,120]);
  mesh(scene,box,'#969e9b',[0,-.25,-15],[6.8,.4,70]);
  for(const x of [-3.35,3.35]){
    mesh(scene,box,'#c0c3b9',[x,.02,-15],[.22,.16,70]);
    mesh(scene,box,'#a3513a',[x,.52,-15],[.08,.07,70]);
    for(let z=-45;z<20;z+=1.2)mesh(scene,cylinder,'#7a7d75',[x,.29,z],[.025,.56,.025]);
  }
  const stripes=[];
  for(let i=0;i<24;i++)stripes.push(mesh(scene,box,'#e3e3d5',[0,-.038,-i*3],[.07,.012,1.4]));
  const towers=[];
  for(const z of [-32,-12,8]){
    const tower=new T.Group();
    for(const side of [-1,1]){
      mesh(tower,box,'#ae543e',[side*3.72,2.2,0],[.46,4.4,.6]);
      mesh(tower,box,'#dc8763',[side*3.58,2.2,.31],[.12,4.4,.025]);
    }
    mesh(tower,box,'#a94d39',[0,4.4,0],[7.8,.35,.5]);
    tower.position.z=z;scene.add(tower);towers.push(tower);
  }
  const troops=[];
  for(let i=0;i<40;i++){
    const soldier=person();scene.add(soldier);
    troops.push({root:soldier,bar:health(soldier)});
  }
  const enemies=new Map(), gates=new Map();
  const bolts=[];
  const coreMaterial=new T.MeshBasicMaterial({color:'#fff8da',toneMapped:false});
  const trailMaterial=new T.MeshBasicMaterial({
    color:'#ffd18a',transparent:true,opacity:.42,depthWrite:false,
    blending:T.AdditiveBlending,toneMapped:false
  });
  const flashCanvas=document.createElement('canvas');
  flashCanvas.width=flashCanvas.height=64;
  const flashContext=flashCanvas.getContext('2d');
  const glow=flashContext.createRadialGradient(32,32,0,32,32,32);
  glow.addColorStop(0,'#ffffff');glow.addColorStop(.2,'#fff3bd');
  glow.addColorStop(.5,'#ffb84d99');glow.addColorStop(1,'#ff8b0000');
  flashContext.fillStyle=glow;flashContext.fillRect(0,0,64,64);
  const flashMaterial=new T.SpriteMaterial({
    map:new T.CanvasTexture(flashCanvas),transparent:true,
    depthWrite:false,blending:T.AdditiveBlending,toneMapped:false
  });
  const flashes=[];
  for(let i=0;i<40;i++){
    const flash=new T.Sprite(flashMaterial);
    flash.scale.set(.38,.38,1);scene.add(flash);flashes.push(flash);
  }
  // Twelve volleys cover the entire 2.4-second lifetime at maximum fire rate.
  for(let i=0;i<480;i++){
    const bolt=new T.Group();
    const core=new T.Mesh(sphere,coreMaterial);core.scale.set(.035,.035,.19);bolt.add(core);
    const trail=new T.Mesh(sphere,trailMaterial);trail.scale.set(.075,.075,.48);
    trail.position.z=.26;bolt.add(trail);
    scene.add(bolt);bolts.push(bolt);
  }
  const feedbackSprites=Array.from({length:24},()=>{
    const sprite=label('');
    sprite.renderOrder=30;
    sprite.material.depthWrite=false;
    scene.add(sprite);
    return sprite;
  });
  const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
  function clearObjects(map,current){
    for(const [object,group] of map)if(!current.includes(object)){
      scene.remove(group);
      group.traverse(child=>{
        if(child.isSprite){child.material.map.dispose();child.material.dispose();}
      });
      map.delete(object);
    }
  }
  let lastWidth=0,lastHeight=0;
  const ray=new T.Raycaster(), ground=new T.Plane(new T.Vector3(0,1,0),0), hit=new T.Vector3();
  return {
    steering(fraction){
      ray.setFromCamera(new T.Vector2(fraction*2-1,-.48),camera);
      ray.ray.intersectPlane(ground,hit);
      return hit.x/2.6;
    },
    draw(run){
      const w=canvas.clientWidth,h=canvas.clientHeight;
      if(!w||!h)return;
      if(w!==lastWidth||h!==lastHeight){
        renderer.setSize(w,h,false);camera.aspect=w/h;camera.fov=w/h<.65?46:38;camera.updateProjectionMatrix();
        lastWidth=w;lastHeight=h;
      }
      stripes.forEach((stripe,i)=>stripe.position.z=((run.distance*.8+i*3)%72)-51);
      towers.forEach((tower,i)=>tower.position.z=((run.distance*.8+i*20)%60)-42);
      const count=Math.min(40,run.team),columns=Math.min(6,Math.ceil(Math.sqrt(count)));
      troops.forEach(({root,bar},i)=>{
        root.visible=i<count;if(!root.visible)return;
        const row=Math.floor(i/columns),cols=Math.min(columns,count-row*columns);
        root.position.set(run.x*2.6+(i%columns-(cols-1)/2)*.56,0,2+row*.56);
        root.userData.legs.forEach((leg,j)=>leg.rotation.x=Math.sin(run.distance*12+i+j*Math.PI)*.22);
        bar.userData.setHealth(run.hp/100);
      });
      clearObjects(enemies,run.enemies);
      for(const enemy of run.enemies){
        let group=enemies.get(enemy);
        if(!group){
          group=new T.Group();
          for(let i=0;i<1;i++){
            const zombie=person(true);
            const scale=enemy.boss?2.3:1;
            zombie.scale.setScalar(scale);
            zombie.position.set(0,0,0);
            group.add(zombie);
          }
          group.userData.bar=health(group,enemy.boss?1.6:.55);
          group.userData.bar.position.y=enemy.boss?4.2:2;
          scene.add(group);enemies.set(enemy,group);
        }
        group.position.set(enemy.x*2.6,0,2-(.855-enemy.z)*32);
        group.userData.bar.userData.setHealth(enemy.hp/enemy.maxHp);
        group.rotation.y=Math.PI + Math.atan2((enemy.x-run.x)*2.6,1.5);
        group.children.forEach((zombie,i)=>{
          if(!zombie.userData.body)return;
          const attack=enemy.attack||0;
          const swing=attack>0?Math.sin(Math.min(1,attack/.85)*Math.PI):0;
          zombie.userData.body.rotation.x=attack>0?-.22+Math.sin(attack/1.5*Math.PI*2)*.48:0;
          zombie.userData.body.rotation.z=attack>0?Math.sin(attack/1.5*Math.PI*2)*.25:Math.sin(run.distance*3+i)*.05;
          zombie.userData.arms.forEach((arm,j)=>arm.rotation.x=attack>0?-.4-swing*2.3:-.5+Math.sin(run.distance*3+i+j)*.15);
          zombie.userData.legs.forEach((leg,j)=>leg.rotation.x=attack>0?0:Math.sin(run.distance*3+i+j*Math.PI)*.3);
        });
      }
      clearObjects(gates,run.gates);
      for(const gate of run.gates){
        let group=gates.get(gate);
        if(!group){group=new T.Group();for(let i=0;i<2;i++){const supply=barrel();supply.position.x=(i?1:-1)*1.45;group.add(supply);}scene.add(group);gates.set(gate,group);}
        group.position.z=2-(.855-gate.z)*32;
        group.children.forEach((supply,i)=>{
          const option=gate.options[i];
          supply.userData.text.userData.update(gate.weapon?'Lv.'+(run.weapon+1):option.multiply?'×'+option.multiply:(option.add>=0?'+':'')+option.add);
          supply.userData.reward.visible=!gate.weapon&&option.add>0;
          supply.userData.gun.visible=gate.weapon;
          supply.userData.gun.rotation.y=run.distance*.8;
        });
      }
      const volleys=run.volleys||[];
      const latest=volleys[volleys.length-1];
      flashes.forEach((flash,i)=>{
        const soldier=troops[i].root;
        const age=latest?run.distance-latest.time:Infinity;
        flash.visible=i<count&&age>=0&&age<.075;
        flash.position.set(soldier.position.x+.2,.82,soldier.position.z-.65);
        const recoil=age<.12?Math.sin(age/.12*Math.PI)*.06:0;
        soldier.userData.body.position.z=recoil;
      });
      bolts.forEach((bolt,i)=>{
        const shot=volleys[Math.floor(i/40)];
        const index=i%40;
        const age=shot?run.distance-shot.time:Infinity;
        const shotCount=shot?Math.min(40,shot.team):0;
        bolt.visible=index<shotCount&&age>=0&&age<2.4;
        if(!bolt.visible)return;
        const shotColumns=Math.min(6,Math.ceil(Math.sqrt(shotCount)));
        const row=Math.floor(index/shotColumns);
        const rowCount=Math.min(shotColumns,shotCount-row*shotColumns);
        // Keep the muzzle position at firing time so airborne rounds never
        // follow subsequent player movement or disappear when troops are lost.
        const x=shot.x*2.6+(index%shotColumns-(rowCount-1)/2)*.56;
        bolt.position.set(x+.20,.82,2+row*.56-.65-age*10);
      });
      feedbackSprites.forEach((sprite,index)=>{
        const event=run.feedback?.[index];
        sprite.visible=!!event;
        if(!event)return;
        const age=run.distance-event.time;
        sprite.userData.update(event.text);
        const scale=event.kind==='upgrade'?2.6:event.kind==='score'?1.4:1.8;
        sprite.scale.set(scale,scale*.5,1);
        sprite.material.color.set(event.kind==='upgrade'?'#baff72':event.kind==='score'?'#ffda75':'#ffffff');
        sprite.material.opacity=Math.min(1,(1.1-age)*3);
        sprite.position.set(event.x*2.6+(event.kind==='score'?.35:-.2),
          2.15+(reduceMotion.matches?0:age*1.4)+(event.kind==='score'?.5:0),
          2-(.855-event.z)*32);
      });
      renderer.render(scene,camera);
    }
  };
}

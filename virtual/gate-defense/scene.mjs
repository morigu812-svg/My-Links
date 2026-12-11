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
  const root=new T.Group();
  const skin=zombie?'#a3aa77':'#e6c59b';
  const suit=zombie?'#6b7057':'#cfb66e';
  mesh(root,sphere,suit,[0,.64,0],[.22,.29,.15]);
  mesh(root,sphere,skin,[0,1.04,0],[.16,.19,.16]);
  const legs=[];
  for(const side of [-1,1]){
    const leg=mesh(root,cylinder,zombie?'#535344':'#56667b',[side*.105,.24,0],[.075,.39,.075]);
    legs.push(leg);
    mesh(root,box,'#554638',[side*.105,.06,-.045],[.15,.12,.24]);
    const arm=mesh(root,cylinder,skin,[side*.25,.69,zombie?-.16:-.08],[.06,.35,.06]);
    arm.rotation.x=zombie?1.2:.65;
  }
  if(!zombie){
    mesh(root,sphere,'#2c95d2',[0,1.16,0],[.205,.13,.20]);
    mesh(root,cylinder,'#8dcde4',[0,1.12,0],[.22,.035,.21]);
    mesh(root,box,'#39544e',[.20,.70,-.28],[.09,.10,.42]);
    mesh(root,cylinder,'#283b38',[.20,.70,-.56],[.025,.16,.025]).rotation.x=Math.PI/2;
    mesh(root,box,'#927544',[-.12,.68,-.15],[.09,.28,.05]);
  }else{
    for(const side of [-1,1])mesh(root,sphere,'#30382b',[side*.055,1.07,-.147],[.023,.022,.012]);
  }
  root.userData.legs=legs;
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
  const group=new T.Group();
  mesh(group,box,'#365231',[0,0,0],[width,.075,.035]);
  const fill=mesh(group,box,'#a0ee52',[0,0,-.025],[width-.035,.045,.035]);
  group.position.y=1.48;
  parent.add(group);
  return fill;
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
  const boltMaterial=new T.MeshBasicMaterial({color:'#8beaff'});
  for(let i=0;i<160;i++){
    const bolt=new T.Mesh(box,boltMaterial);bolt.scale.set(.035,.035,.48);
    scene.add(bolt);bolts.push(bolt);
  }
  function clearObjects(map,current){
    for(const [object,group] of map)if(!current.includes(object)){
      scene.remove(group);
      group.traverse(child=>{
        if(child.isSprite){child.material.map.dispose();child.material.dispose();}
      });
      map.delete(object);
    }
  }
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
      renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
      stripes.forEach((stripe,i)=>stripe.position.z=((run.distance*4+i*3)%72)-51);
      towers.forEach((tower,i)=>tower.position.z=((run.distance*2+i*20)%60)-42);
      const count=Math.min(40,run.team),columns=Math.min(6,Math.ceil(Math.sqrt(count)));
      troops.forEach(({root,bar},i)=>{
        root.visible=i<count;if(!root.visible)return;
        const row=Math.floor(i/columns),cols=Math.min(columns,count-row*columns);
        root.position.set(run.x*2.6+(i%columns-(cols-1)/2)*.43,0,2+row*.42);
        root.userData.legs.forEach((leg,j)=>leg.rotation.x=Math.sin(run.distance*12+i+j*Math.PI)*.22);
        bar.scale.x=Math.max(.001,run.hp/100);
      });
      clearObjects(enemies,run.enemies);
      for(const enemy of run.enemies){
        let group=enemies.get(enemy);
        if(!group){
          group=new T.Group();
          for(let i=0;i<(enemy.boss?1:7);i++){
            const zombie=person(true);
            const scale=enemy.boss?2.3:1;
            zombie.scale.setScalar(scale);
            zombie.position.set((i%3-1)*.43,0,Math.floor(i/3)*.45);
            group.add(zombie);
          }
          health(group,enemy.boss?1.6:1);
          scene.add(group);enemies.set(enemy,group);
        }
        group.position.set(enemy.x*2.6,0,2-(.855-enemy.z)*32);
        group.children.forEach((zombie,i)=>{
          zombie.userData.legs?.forEach((leg,j)=>leg.rotation.x=Math.sin(run.distance*10+i+j*Math.PI)*.45);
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
      bolts.forEach((bolt,i)=>{
        const soldier=troops[i%40].root;
        bolt.visible=i%40<count&&!run.intermission;
        const progress=(run.distance*(2+run.weapon*.2)+Math.floor(i/40)*.25)%1;
        bolt.position.set(soldier.position.x+.18,.70,soldier.position.z-.6-progress*22);
      });
      renderer.render(scene,camera);
    }
  };
}

import * as T from './vendor/three.module.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';

// Original asset links and CC BY credits: assets/models/ev/CREDITS.txt.
// Source meshes are converted to metres, +Z forward, by scripts/build-ev.py.
export const models={y:'Model Y',three:'Model 3',x:'Model X',truck:'Cybertruck'};
const pending=new Map(),assets=new Map();

export function loadEV(model,data){
 if(!Object.hasOwn(models,model))throw new Error('Unknown EV');
 if(pending.has(model))return pending.get(model);
 const loader=new GLTFLoader();
 const task=(data?loader.parseAsync(data,''):loader.loadAsync('assets/models/ev/'+model+'.glb'))
  .then(({scene})=>{
   const parts={};
   scene.traverse(o=>{if(o.isMesh)parts[o.name]=o.geometry});
   for(const key of ['paint','glass','trim','head','tail','rim','tire']){
    if(!parts[key])throw new Error('Missing EV part '+key);
   }
   // Each asset supplies one wheel. Center the source geometry on the axle
   // before mirroring it to the other side and attaching steering pivots.
   parts.tire.computeBoundingBox();
   const bounds=parts.tire.boundingBox,center=bounds.getCenter(new T.Vector3());
   const radius=(bounds.max.y-bounds.min.y)/2;
   for(const key of ['tire','rim','hub']){
    parts[key]?.translate(-center.x,-center.y,-center.z)
     .scale(1,1,2*radius/(bounds.max.z-bounds.min.z));
   }
   assets.set(model,{parts,center,radius});
  }).catch(error=>{pending.delete(model);throw error});
 pending.set(model,task);return task;
}

function makeFallback(city,quality,model){
 const root=new T.Group(),body=new T.Group(),truck=model==='truck';root.name='Tesla '+models[model];body.name='Body';city.scene.add(root);root.add(body);
 const metal=props=>new T.MeshStandardMaterial({side:T.DoubleSide,...props});
 const coat=props=>quality==='mobile'?metal(props):new T.MeshPhysicalMaterial({clearcoat:.83,clearcoatRoughness:.115,side:T.DoubleSide,...props});
 const paint=coat({name:'body',color:({y:0xe4e7ea,three:0xa41025,x:0x173756,truck:0x969da2})[model],metalness:truck?.74:.2,roughness:truck?.34:.215});
 const tail=metal({name:'rear_lights',color:0x910518,emissive:0xe70511,emissiveIntensity:.28});
 const glass=coat({color:0x0b1620,metalness:.32,roughness:.085}),trim=metal({color:0x161b21,roughness:.44}),head=metal({color:0xcae0ea,emissive:0xcceaff,emissiveIntensity:.32});
 const add=(geo,mat,x=0,y=0,z=0,parent=body)=>{const m=new T.Mesh(geo,mat);m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;parent.add(m);return m};
 const length=truck?4.95:4.7,width=truck?2.05:1.92,height=truck?1.14:1.02;
 add(new T.BoxGeometry(width,height,length),paint,0,.69,0);add(new T.BoxGeometry(width*.87,height*.48,length*.49),glass,0,1.22,.18);add(new T.BoxGeometry(width*.82,.055,.08),head,0,.72,length*.5);add(new T.BoxGeometry(width*.82,.055,.08),tail,0,.72,-length*.5);add(new T.BoxGeometry(width+.02,.045,length*.98),trim,0,.20,0);
 const wheels=[];for(const side of [-1,1])for(const z of [-length*.32,length*.32]){const pivot=new T.Group(),wheel=new T.Mesh(new T.CylinderGeometry(.34,.34,.19,12),metal({color:0x111318,roughness:.9}));pivot.position.set(side*(width*.52),.34,z);wheel.rotation.z=Math.PI/2;pivot.add(wheel);root.add(pivot);wheels.push({pivot,wheel,front:z>0});}
 const shadow=new T.Mesh(new T.PlaneGeometry(3.05,5.65),city.contactShadowMat);shadow.rotation.x=-Math.PI/2;shadow.position.y=.025;root.add(shadow);
 root.userData.updateWheels=(speed,steer,dt)=>{for(const w of wheels){w.wheel.rotation.x+=speed*dt/.34;w.pivot.rotation.y=w.front?steer:0}};
 root.userData.paint=paint;root.userData.tail=tail;root.userData.setBrake=a=>{tail.emissiveIntensity=.28+a*2.4};root.userData.setTilt=(pitch,roll)=>body.rotation.set(pitch,0,roll);
 root.userData.placeholder=true;return root;
}

export function makePlayerSuv(city,quality='high',model='y'){
 if(!assets.has(model))return makeFallback(city,quality,model);
 const {parts,center,radius}=assets.get(model);
 const root=new T.Group(),body=new T.Group();
 root.name='Tesla '+models[model];body.name='Body';
 city.scene.add(root);root.add(body);
 const shadow=new T.Mesh(new T.PlaneGeometry(3.05,5.65),city.contactShadowMat);
 shadow.rotation.x=-Math.PI/2;shadow.position.y=.025;root.add(shadow);
 const metal=props=>new T.MeshStandardMaterial({side:T.DoubleSide,...props});
 const coat=props=>quality==='mobile'?metal(props):new T.MeshPhysicalMaterial({
  clearcoat:.83,clearcoatRoughness:.115,side:T.DoubleSide,...props});
 const truck=model==='truck';
 const paint=coat({name:'body',color:({y:0xe4e7ea,three:0xa41025,x:0x173756,truck:0x969da2})[model],metalness:truck?.74:.2,roughness:truck?.34:.215});
 const tail=metal({name:'rear_lights',color:0x910518,emissive:0xe70511,emissiveIntensity:.28});
 const finishes={paint,tail,
  head:metal({name:'Headlights',color:0xcae0ea,emissive:0xcceaff,emissiveIntensity:.32}),
  glass:coat({color:0x0b1620,metalness:.32,roughness:.085,envMapIntensity:1.28}),
  trim:metal({color:0x161b21,roughness:.44}),
  chrome:metal({color:0xaab5bc,metalness:.83,roughness:.24}),
  rim:metal({color:truck?0x313940:0x9099a3,metalness:.72,roughness:.31}),
  hub:metal({color:0x24282f,roughness:.54}),
  tire:metal({color:0x121416,roughness:.9})};
 function attach(key,parent){
  const mesh=new T.Mesh(parts[key],finishes[key]);
  mesh.castShadow=mesh.receiveShadow=true;
  mesh.name=key;parent.add(mesh);
 }
 for(const key of ['paint','tail','head','glass','trim','chrome'])if(parts[key])attach(key,body);
 const wheels=[];
 const rear={y:-1.38,three:-1.35,x:-1.305,truck:-1.58}[model];
 for(const side of [-1,1])for(const z of [rear,center.z]){
  const pivot=new T.Group(),hub=new T.Group();pivot.name='Wheel';
  pivot.position.set(side*center.x,radius,z);root.add(pivot);pivot.add(hub);
  hub.scale.x=side;
  for(const key of ['tire','rim','hub'])if(parts[key])attach(key,hub);
  wheels.push({pivot,hub,front:z>0});
 }
 root.userData.updateWheels=(speed,steer,dt)=>{
  for(const w of wheels){w.hub.rotation.x+=speed*dt/radius;w.pivot.rotation.y=w.front?steer:0}
 };
 const pivot=new T.Vector3(0,.45,0),base=tail.emissiveIntensity;
 root.userData.paint=paint;root.userData.tail=tail;
 root.userData.setBrake=a=>{tail.emissiveIntensity=base+a*2.4};
 root.userData.setTilt=(pitch,roll)=>{
  body.rotation.set(pitch,0,roll);
  body.position.copy(pivot).applyEuler(body.rotation).negate().add(pivot);
 };
 return root;
}

/** Upgrade a placeholder in place so gameplay references and physics stay stable. */
export function upgradeEV(root,city,quality,model){
 if(!assets.has(model)||!root?.userData?.placeholder)return false;
 const detailed=makePlayerSuv(city,quality,model);
 const retired=new Set();
 root.traverse(o=>{
  if(!o.isMesh)return;
  retired.add(o.geometry);
  if(o.material!==city.contactShadowMat)retired.add(o.material);
 });
 root.clear();
 for(const resource of retired)resource.dispose();
 for(const child of [...detailed.children])root.add(child);
 root.name=detailed.name;root.userData=detailed.userData;root.userData.placeholder=false;
 detailed.removeFromParent();return true;
}

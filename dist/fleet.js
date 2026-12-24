import {trafficModels,installTrafficModel} from './traffic-models.js';
import {makeCar} from './city3d.js';
import {classes} from './vehicle-core.js';
import {mergeGeometries} from './vendor/BufferGeometryUtils.js';

const colors=['#cd573b','#254f62','#ecdfc8','#e9ae37','#506f57','#903535','#a2b3bf'];
// Bake rigid parts once per class. Keep wheels on the chassis, panels on
// the tilting body, and each car's paint and brake materials independent.
const shapes=new Map();
function batchParts(parent,cache,{paint,tail}){
 const parts=new Map();
 for(const m of parent.children){
  if(!m.isMesh||m.material.transparent)continue;
  if(!parts.has(m.material))parts.set(m.material,[]);
  parts.get(m.material).push(m);
 }
 for(const [mat,meshes] of parts){
  if(meshes.length<2)continue;
  const key=mat===paint?'paint':mat===tail?'tail':mat;
  if(!cache.has(key))cache.set(key,mergeGeometries(meshes.map(m=>{
   m.updateMatrix();
   const g=m.geometry.index?m.geometry.toNonIndexed():m.geometry.clone();
   return g.deleteAttribute('uv').applyMatrix4(m.matrix);
  })));
  const [first,...rest]=meshes;
  first.geometry=cache.get(key);first.position.set(0,0,0);first.rotation.set(0,0,0);first.scale.setScalar(1);
  parent.remove(...rest);
 }
}

export function makeCivilian(city,index){
 const spec=classes[index%classes.length],model=spec.name;
 const root=makeCar(city,colors[index%colors.length]);root.name=model;
 const {cabin,roof,paint}=root.userData;
 // Keep the wheel tracks and body inside the shared collision envelope.
 if(model==='Compact'){
  root.scale.z=.88;cabin.scale.set(1,1.1,1.15);cabin.position.y=-.1;roof.position.y+=.06;
 }else if(model==='Sports coupe'){
  cabin.scale.set(.98,.67,1.08);cabin.position.y=.33;roof.position.y=1.38;roof.scale.z=.85;
  root.scale.z=1.06;
 }else{
  const van=model==='Cargo van';
  root.scale.z=1.1;cabin.scale.set(1,van?1.9:1.35,.76);
  cabin.position.set(0,van?-.9:-.35,.63);roof.position.set(0,van?2.06:1.76,.51);roof.scale.z=.8;
  const panel=(x,y,z,w,h,d,mat=paint)=>{
   const mesh=roof.clone();mesh.material=mat;mesh.scale.set(w/1.31,h/.055,d/1.5);mesh.position.set(x,y,z);roof.parent.add(mesh);
  };
  if(van){
   panel(0,1.49,-1.05,1.7,1.16,2.02);
   panel(0,1.5,-2.07,.026,1.08,.03,cabin.material);
  }else{
   panel(0,1.03,-1.15,1.49,.06,1.7,cabin.material);
   for(const x of [-.8,.8])panel(x,1.12,-1.15,.13,.32,1.8);
   panel(0,1.12,-2,1.7,.32,.13);
  }
 }
 if(!shapes.has(model))shapes.set(model,new Map());
 const cache=shapes.get(model);
 batchParts(root,cache,root.userData);
 batchParts(cabin.parent,cache,root.userData);
 if(city.renderer){
  const options=trafficModels[model];
  const variant=options[Math.floor(index/classes.length)%options.length];
  root.userData.trafficReady=installTrafficModel(root,variant).catch(()=>null);
 }
 return {root,spec,model,health:100};
}

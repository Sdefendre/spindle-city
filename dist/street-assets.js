import {background} from './background-assets.js';
import * as T from './vendor/three.module.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';

// Keep the map, collision geometry and cheap distant silhouettes independent
// of the optional Poly Haven downloads. Each mesh part costs one draw call.
const cell=64;
export function spatialIndex(points){
 const buckets=new Map();
 for(const p of points){
  const key=Math.floor(p.x/cell)+','+Math.floor(p.z/cell);
  if(!buckets.has(key))buckets.set(key,[]);
  buckets.get(key).push(p);
 }
 return (x,z,radius,limit)=>{
  const found=[];
  for(let i=Math.floor((x-radius)/cell);i<=Math.floor((x+radius)/cell);i++){
   for(let j=Math.floor((z-radius)/cell);j<=Math.floor((z+radius)/cell);j++){
    const bucket=buckets.get(i+','+j);
    if(!bucket)continue;
    for(const p of bucket){
     const d=(p.x-x)**2+(p.z-z)**2;
     if(d<radius*radius)found.push({p,d});
    }
   }
  }
  return found.sort((a,b)=>a.d-b.d).slice(0,limit).map(v=>v.p);
 };
}

export function lampPosition(p,detailed=false){
 return detailed?{x:p.x,y:3.36,z:p.z}:{x:p.x+p.ax*2.05,y:5.83,z:p.z+p.az*2.05};
}

function setDetail(p,detailed){
 if(detailed)p.hide();
 else p.restore();
 if(p.emitter)Object.assign(p.emitter,lampPosition(p,detailed));
}

// A fallback stays visible until its site actually receives a detail slot.
export function swapFallbacks(previous,active){
 const next=new Set(active);
 for(const p of previous)if(!next.has(p))setDetail(p,false);
 for(const p of next)if(!previous.has(p))setDetail(p,true);
 return next;
}

export function addStreetAssets(scene,mobile,sites,lens){
 const loader=new GLTFLoader(),updates=[];
 function load(key,limits,radius,place){
  const points=sites[key];
  if(!points.length)return;
  const nearby=spatialIndex(points),limit=limits[2];
  background(()=>loader.loadAsync('assets/models/street/'+key+'.glb')).then(({scene:asset})=>{
   const parts=[];
   asset.traverse(o=>{
    if(!o.isMesh)return;
    const mat=o.material;
    if(key!=='lamp'&&mat.name.endsWith('_glass'))return; // retain lit city windows
    if(mat.name.endsWith('_branches')){mat.map.repeat.set(3,.6);mat.map.offset.y=.4}
    if(mat.name.endsWith('_leaves')){
     // Restore diffuse light lost to self-shadowing in the simplified crown.
     mat.color.setRGB(1.35,1.55,1.15);
     mat.emissiveMap=mat.map;
     mat.emissive.setRGB(.08,.105,.055);
    }
    if(mat.name.endsWith('_glass')||mat.name.endsWith('_bulb'))o.material=lens;
    const mesh=new T.InstancedMesh(o.geometry,o.material,limit);
    mesh.name='street-'+key;
    mesh.count=0;
    mesh.receiveShadow=true;
    mesh.castShadow=!mobile&&(key==='tree'||key==='lamp');
    // The active instance list already has a camera distance limit.
    mesh.frustumCulled=false;
    parts.push(mesh);
    scene.add(mesh);
   });
   let lastX=Infinity,lastZ=Infinity,lastTier,previous=key==='tree'||key==='lamp'?new Set():null;
   const obj=new T.Object3D();
   function update(x,z){
    const tier=mobile||scene.userData.streetTier==='mobile'?0:scene.userData.streetTier==='balanced'?1:2;
    if(lastTier===tier&&(lastX-x)**2+(lastZ-z)**2<9)return;
    lastTier=tier;
    lastX=x;lastZ=z;
    const active=nearby(x,z,radius*[.68,.86,1][tier],limits[tier]);
    if(previous)previous=swapFallbacks(previous,active);
    active.forEach((p,i)=>{
     place(obj,p);
     obj.updateMatrix();
     for(const mesh of parts)mesh.setMatrixAt(i,obj.matrix);
    });
    for(const mesh of parts){
     mesh.count=active.length;
     mesh.instanceMatrix.needsUpdate=true;
    }
   }
   updates.push(update);
  }).catch(()=>console.warn('Optional street model unavailable',key));
 }
 load('entry',[10,18,30],60,frame);
 load('apartment',[100,180,280],58,frame);
 load('mill',[36,72,110],58,frame);
 load('cover',[10,16,22],54,(o,p)=>o.position.set(p.x,.043,p.z));
 load('tree',[3,6,9],44,(o,p)=>{
  o.position.set(p.x,.04,p.z);o.rotation.y=p.x+p.z;o.scale.setScalar(1.48*p.s);
 });
 load('lamp',[28,56,84],210,(o,p)=>{
  o.position.set(p.x,.04,p.z);o.rotation.y=Math.atan2(p.az,-p.ax);
 });
 scene.onBeforeRender=(_renderer,_scene,camera)=>{
  for(const update of updates)update(camera.position.x,camera.position.z);
 };
}

function frame(o,p){
 o.position.set(p.x,p.y,p.z);
 o.rotation.y=p.angle;
 o.scale.set(p.w,p.h,1);
 o.translateX(1.5*p.w);
}

import {sceneryReady} from './background-assets.js';
import * as T from './vendor/three.module.js';
import {mergeGeometries} from './vendor/BufferGeometryUtils.js';

// Reuse one baked crown in three directions, with a trunk that stays solid
// from below. Shared upward-facing normals keep the cards equally lit.
export function canopyGeometry(){
 const planes=[0,1,2].map(i=>new T.PlaneGeometry(5.25,5.25).rotateY(i*Math.PI/3));
 const geo=mergeGeometries(planes);
 const normals=geo.attributes.normal;
 for(let i=0;i<normals.count;i++)normals.setXYZ(i,0,1,0);
 return geo;
}

// Keep the original coordinates and shared resources, but let each camera
// (including mirrors and the sun) skip whole blocks beyond its frustum.
function blocks(points){
 const byCell=new Map();
 for(const p of points){
  const key=Math.floor(p.x/480)+','+Math.floor(p.z/480);
  if(!byCell.has(key))byCell.set(key,[]);
  byCell.get(key).push(p);
 }
 return byCell.values();
}

export function streetTrees(instance,trees,loader){
 const bark=new T.MeshStandardMaterial({color:'#584639',roughness:.96});
 const leaves=new T.Texture();
 const upload=image=>{
  leaves.image=image;leaves.needsUpdate=true;
 };
 sceneryReady.then(()=>loader.load('assets/materials/maple.webp',upload,undefined,
  ()=>loader.load('assets/materials/maple.png',upload)));
 leaves.colorSpace=T.SRGBColorSpace;
 const crown=new T.MeshStandardMaterial({map:leaves,alphaTest:.42,side:T.DoubleSide,roughness:1});
 const wood=new T.CylinderGeometry(.105,.185,2.5,8),cards=canopyGeometry();
 for(const block of blocks(trees)){
  const trunks=instance(wood,bark,block,(o,p)=>{
   o.position.set(p.x,1.25*p.s,p.z);o.scale.setScalar(p.s);
  });
  const mesh=instance(cards,crown,block,(o,p)=>{
   o.position.set(p.x,4.42*p.s,p.z);
   o.rotation.y=p.x+p.z;
   o.scale.set(p.s,p.s*(1+.08*Math.sin(p.x)),p.s);
  });
  bindFallback(block,[trunks,mesh]);
  block.forEach((p,i)=>mesh.setColorAt(i,new T.Color().setHSL(.2+.04*Math.cos(p.z),.24,.72+.1*Math.sin(p.x))));
 }
}

// A continuous bent mast, flange, and rounded luminaire. The optical center
// matches the existing night lighting positions in city3d.
export function lampGeometry(){
 const path=new T.CatmullRomCurve3([
  [0,4.95,0],[0,5.35,.18],[0,5.74,.67],[0,5.94,1.27],[0,5.95,1.92]
 ].map(p=>new T.Vector3(...p)));
 return mergeGeometries([
  new T.CylinderGeometry(.047,.091,5.22,8).translate(0,2.61,0),
  new T.CylinderGeometry(.108,.16,.38,8).translate(0,.21,0),
  new T.TubeGeometry(path,8,.044,6,false),
  new T.SphereGeometry(1,10,6).scale(.245,.118,.463).translate(0,5.94,2.05)
 ]);
}

export function streetLamps(instance,poles,lens){
 const metal=new T.MeshStandardMaterial({color:'#717877',metalness:.55,roughness:.44});
 function place(o,p){
  o.position.set(p.x,0,p.z);o.rotation.y=Math.atan2(p.ax,p.az);
 }
 const mast=lampGeometry();
 const light=new T.SphereGeometry(1,8,4).scale(.19,.052,.335).translate(0,5.85,2.05);
 for(const block of blocks(poles)){
  const masts=instance(mast,metal,block,place);
  const bulbs=instance(light,lens,block,place);
  bindFallback(block,[masts,bulbs]);
 }
}

function bindFallback(points,meshes){
 // Bound the full set before detailed models can hide any instances.
 // Restoring one later must never leave it outside the cached sphere.
 for(const mesh of meshes)mesh.computeBoundingSphere();
 const hidden=new T.Matrix4().makeScale(.0001,.0001,.0001);
 points.forEach((p,i)=>{
  let original;
  p.hide=()=>{
   original??=meshes.map(m=>{const a=new T.Matrix4();m.getMatrixAt(i,a);return a});
   hidden.setPosition(p.x,-1,p.z);
   for(const m of meshes){m.setMatrixAt(i,hidden);m.instanceMatrix.needsUpdate=true}
  };
  p.restore=()=>meshes.forEach((m,j)=>{m.setMatrixAt(i,original[j]);m.instanceMatrix.needsUpdate=true});
 });
}

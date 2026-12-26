import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {surfaceTextures} from '../dist/surface-textures.js';
import {canopyGeometry,lampGeometry,streetLamps,streetTrees} from '../dist/streetscape.js';
import {fasciaPanel} from '../dist/shopfronts.js';

test('shop panels remain readable for either footprint winding and fit their atlas rows',()=>{
 for(const nz of [-1,1])for(let i=0;i<16;i++){
  const {left,right,lo,hi}=fasciaPanel({dx:1,dz:0,nx:0,nz,len:6},3,i);
  assert.ok(Math.min(left,right)>0&&Math.max(left,right)<6);
  assert.equal(Math.sign(right-left),nz);
  assert.ok(lo>0&&hi<1&&hi>lo);
  assert.equal(Math.floor(lo*8),Math.floor(hi*8));
 }
});

test('street hardware stays aligned with the lamp emitter and canopy stays batched',()=>{
 const mast=lampGeometry(),tree=canopyGeometry();
 mast.computeBoundingBox();
 const {min,max}=mast.boundingBox;
 assert.ok(min.y>=0&&max.y>5.94&&max.y<6.1);
 assert.ok(max.z>2.05&&max.z<2.55);
 assert.equal(tree.index.count,18);
 for(const mesh of [tree,mast]){
  const {normal,position}=mesh.attributes;
  assert.equal(normal.count,position.count);
  assert.ok(normal.array.every(Number.isFinite)&&position.array.every(Number.isFinite));
 }
});

test('tree and lamp blocks cull independently and restore only the upgraded site',()=>{
 for(const tree of [true,false]){
  const points=[12,1900,16].map(x=>({x,z:-20,s:1,ax:0,az:1}));
  const batches=[];
  function instance(geometry,material,block,place){
   const mesh=new T.InstancedMesh(geometry,material,block.length);
   block.forEach((p,i)=>{
    const o=new T.Object3D();
    place(o,p);o.updateMatrix();mesh.setMatrixAt(i,o.matrix);
   });
   batches.push(mesh);
   return mesh;
  }
  if(tree)streetTrees(instance,points,{load:()=>new T.Texture()});
  else streetLamps(instance,points,new T.MeshBasicMaterial());
  assert.deepEqual(batches.map(m=>m.count),[2,2,1,1]);
  const camera=new T.PerspectiveCamera(65,1,.1,900);
  camera.position.set(14,3,0);camera.updateMatrixWorld();
  const view=new T.Frustum().setFromProjectionMatrix(
   new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  assert.deepEqual(batches.map(m=>view.intersectsObject(m)),[true,true,false,false]);
  assert.equal(batches[0].geometry,batches[2].geometry);
  assert.equal(batches[1].material,batches[3].material);
  const matrices=()=>batches.map(m=>m.instanceMatrix.array.slice());
  const original=matrices();
  points[2].hide();
  for(const [i,values] of matrices().entries()){
   assert.deepEqual(values.slice(0,16),original[i].slice(0,16));
   if(i<2)assert.equal(values[29],-1);
  }
  points[2].restore();
  assert.deepEqual(matrices(),original);
 }
});

test('surface previews share a normal map and replace their GPU storage on image load',async t=>{
 const old=globalThis.ImageData;
 t.after(()=>{if(old===undefined)delete globalThis.ImageData;else globalThis.ImageData=old});
 globalThis.ImageData=class{constructor(data,width){this.data=data;this.width=width}};
 const calls=[];
 const tex=surfaceTextures({capabilities:{getMaxAnisotropy:()=>16}},
  {load:(url,ready)=>calls.push({url,ready})});
 const normal=tex('sidewalk-normal.jpg',false);
 assert.equal(normal,tex('sidewalk-normal.jpg',false));
 assert.equal(normal.image.width,1);
 assert.deepEqual([...normal.image.data],[128,128,255,255]);
 assert.equal(normal.colorSpace,T.NoColorSpace);
 const color=tex('asphalt-color.jpg');
 assert.equal(color.colorSpace,T.SRGBColorSpace);
 assert.equal(color.anisotropy,8);
 assert.equal(color.wrapS,T.RepeatWrapping);
 await Promise.resolve();
 assert.equal(calls.length,2);
 let disposed=false;
 normal.addEventListener('dispose',()=>{disposed=true});
 const full={width:1024,height:1024};
 const before=normal.version;
 calls[0].ready(full);
 assert.ok(disposed&&normal.version>before);
 assert.equal(normal.image,full);
});

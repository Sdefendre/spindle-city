import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {prepareNPCModel,removeWomanCasualCoveredSkin} from '../dist/npc-model.js';

test('casual-woman blouse masking removes only wholly covered torso skin triangles',()=>{
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute([
  -.1,.9,0, .1,.9,0, 0,1.1,0, // covered centre torso
  .25,.9,0, .3,.9,0, .25,1.1,0, // arm stays
  -.1,1.4,0, .1,1.4,0, 0,1.5,0, // neck/face region stays
 ],3));
 geometry.setIndex([0,1,2,3,4,5,6,7,8]);
 const skin=new T.Mesh(geometry,new T.MeshStandardMaterial());skin.material.name='Skin';
 const face=new T.Mesh(geometry.clone(),new T.MeshStandardMaterial());face.material.name='Face';
 const model=new T.Group();model.add(skin,face);
 assert.equal(removeWomanCasualCoveredSkin(model),1);
 assert.equal(skin.geometry.index.count,6);assert.equal(face.geometry.index.count,9);
});

test('NPC shadows keep cutout silhouettes without uploading opaque color maps',()=>{
 const skin=new T.Texture(),hair=new T.Texture(),normal=new T.Texture(),warmed=[];
 const materials=[new T.MeshStandardMaterial({map:skin,normalMap:normal}),new T.MeshStandardMaterial({map:hair,alphaTest:.5})];
 const model=new T.Mesh(new T.BoxGeometry(),materials);
 prepareNPCModel(model,1.8,(map,cutout)=>warmed.push([map,cutout]));
 assert.deepEqual(warmed,[[skin,false],[normal,false],[hair,true]]);
 // Three assigns the color map to its depth material before each shadow draw.
 const depth=new T.MeshDepthMaterial({map:skin});
 const shadow=()=>model.onBeforeShadow(null,model,null,null,model.geometry,depth);
 shadow();assert.equal(depth.map,null);
 depth.map=hair;depth.alphaTest=.5;shadow();assert.equal(depth.map,hair);
 depth.alphaTest=0;depth.alphaHash=true;shadow();assert.equal(depth.map,hair);
 assert.equal(materials[0].map,skin);assert.equal(materials[1].map,hair);
});

test('prepared licensed NPC keeps its authored PBR material and facing offset',()=>{
 const material=new T.MeshStandardMaterial({name:'Skin',roughness:.9,metalness:.3});
 const model=new T.Mesh(new T.BoxGeometry(1,2,1),material);
 prepareNPCModel(model,1.8,null,Math.PI*.5);
 assert.equal(model.rotation.y,Math.PI*.5);
 assert.equal(material.metalness,0);
 assert.ok(material.roughness<=.52);
 assert.ok(material.envMapIntensity>0);
});

test('skinned bounds follow the exact morphed pose on each scan',()=>{
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute([-.4,0,0,.4,1,0,0,2,-.3],3));
 geometry.setAttribute('skinIndex',new T.Uint16BufferAttribute([0,1,0,0,0,1,0,0,1,0,0,0],4));
 geometry.setAttribute('skinWeight',new T.Float32BufferAttribute([1,0,0,0,.4,.6,0,0,1,0,0,0],4));
 geometry.morphAttributes.position=[new T.Float32BufferAttribute([0,.1,0,0,0,.3,.2,0,0],3)];
 geometry.morphTargetsRelative=true;
 const mesh=new T.SkinnedMesh(geometry);
 const hip=new T.Bone(),shoulder=new T.Bone();
 shoulder.position.set(.2,1.1,-.1);
 hip.add(shoulder);
 mesh.add(hip);
 mesh.bind(new T.Skeleton([hip,shoulder]));
 mesh.morphTargetInfluences[0]=.27;

 const reference=new T.Vector3();
 const bounds=()=>{
  mesh.updateMatrixWorld(true);
  const box=new T.Box3(),sphere=new T.Sphere();
  for(let index=0;index<3;index++){
   mesh.getVertexPosition(index,reference);
   box.expandByPoint(reference);
   sphere.expandByPoint(reference);
  }
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
  assert.deepEqual(mesh.boundingBox,box);
  assert.deepEqual(mesh.boundingSphere,sphere);
 };
 bounds();
 const initial=mesh.boundingBox.clone();
 shoulder.rotation.z=.73;
 bounds();
 assert.notDeepEqual(mesh.boundingBox,initial);

 for(const [owner,key] of [
  [mesh,'applyBoneTransform'],
  [T.SkinnedMesh.prototype,'applyBoneTransform'],
  [T.SkinnedMesh.prototype,'getVertexPosition'],
  [T.Mesh.prototype,'getVertexPosition'],
 ]){
  const original=owner[key],own=Object.hasOwn(owner,key);
  owner[key]=function(index,target){
   return original.call(this,index,target).addScalar(index*.05);
  };
  try{bounds()}
  finally{if(own)owner[key]=original;else delete owner[key]}
 }
});

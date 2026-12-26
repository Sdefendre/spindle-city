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

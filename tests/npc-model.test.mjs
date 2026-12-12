import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {prepareNPCModel} from '../dist/npc-model.js';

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

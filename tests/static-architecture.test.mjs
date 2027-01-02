import test from 'node:test';
import assert from 'node:assert/strict';
import {Box3,Object3D,Scene,Texture,Vector3} from '../dist/vendor/three.module.js';
import {addArchitecture} from '../dist/architecture.js';

test('static architecture updates on the first and forced passes alongside moving objects',t=>{
 const previousDocument=globalThis.document,previousWindow=globalThis.window;
 globalThis.window={activeCity:{id:'boston'}};
 const context={fillRect(){},createLinearGradient:()=>({addColorStop(){}})};
 globalThis.document={createElement:()=>({getContext:()=>context})};
 t.after(()=>{
  if(previousDocument===undefined)delete globalThis.document;
  else globalThis.document=previousDocument;
  if(previousWindow===undefined)delete globalThis.window;
  else globalThis.window=previousWindow;
 });
 const scene=new Scene();
 scene.matrixAutoUpdate=false;
 const moving=new Object3D();
 const building={name:'Fixture',heightMeters:14,p:[[5,5],[30,5],[30,30],[5,30]]};
 const buildings=[building];
 const Geo={buildings,data:{buildings,upper:[]}};
 const renderer={capabilities:{getMaxAnisotropy:()=>4}};
 const {wallMeshes}=addArchitecture(scene,renderer,Geo,null,()=>new Texture());
 const [root]=scene.children;
 assert.equal(root.constructor,Object3D);
 assert.equal(root.parent,scene);
 assert.ok(wallMeshes.length>0&&wallMeshes.every(mesh=>mesh.parent===root));
 for(const wall of wallMeshes){
  const expected=new Box3().setFromBufferAttribute(wall.geometry.attributes.position);
  assert.ok(wall.geometry.boundingBox.equals(expected));
 }
 const mesh=wallMeshes[0],update=mesh.updateMatrixWorld;
 const passes=[];
 mesh.updateMatrixWorld=function(force){passes.push(force);update.call(this,force)};
 scene.add(moving);

 scene.updateMatrixWorld();
 assert.deepEqual(passes,[true]);
 const prior=mesh.matrixWorld.toArray();
 moving.position.x=4;
 scene.updateMatrixWorld();
 assert.equal(moving.matrixWorld.elements[12],4);
 assert.deepEqual(mesh.matrixWorld.toArray(),prior);
 assert.deepEqual(passes,[true]);

 scene.position.set(12,3,9);
 scene.updateMatrix();
 scene.updateMatrixWorld();
 assert.deepEqual(mesh.getWorldPosition(new Vector3()).toArray(),[12,3,9]);
 assert.deepEqual(passes,[true,true]);
 root.updateMatrixWorld(true);
 assert.deepEqual(passes,[true,true,true]);
 scene.updateMatrixWorld();
 assert.deepEqual(passes,[true,true,true]);
});

test('weathered surfaces never share a compiled program with a different finish',t=>{
 const previousDocument=globalThis.document,previousWindow=globalThis.window;
 globalThis.window={activeCity:{id:'fall-river'}};
 const context={fillRect(){},fillText(){},measureText:()=>({width:1}),createLinearGradient:()=>({addColorStop(){}})};
 globalThis.document={createElement:()=>({getContext:()=>context})};
 t.after(()=>{
  if(previousDocument===undefined)delete globalThis.document;
  else globalThis.document=previousDocument;
  if(previousWindow===undefined)delete globalThis.window;
  else globalThis.window=previousWindow;
 });
 const scene=new Scene();
 const box={x:5,y:5,r:30,b:30};
 const buildings=[{name:'Fixture',heightMeters:14,type:'building',box,p:[[5,5],[30,5],[30,30],[5,30]]}];
 // No `upper` layer: this is the Fall River path that builds every weathered surface.
 const Geo={buildings,W:4000,H:4000,data:{buildings}};
 const {materials}=addArchitecture(scene,{capabilities:{getMaxAnisotropy:()=>4}},Geo,null,()=>new Texture());

 // Fall River keeps every weathered variant; OpenCities skips some of them.
 const weathered=Object.entries(materials).filter(([,m])=>m&&/^arch-weather-/.test(m.customProgramCacheKey()));
 assert.ok(weathered.length>=5,'expected the weathered surfaces to be present');
 const keys=new Set(weathered.map(([,m])=>m.customProgramCacheKey()));
 assert.equal(keys.size,weathered.length,'two surfaces share one compiled program');

 // The shared key must also change whenever the emitted GLSL changes.
 const shader=m=>{
  const s={vertexShader:'#include <common>\n#include <worldpos_vertex>',
   fragmentShader:'#include <common>\n#include <map_fragment>\n#include <roughnessmap_fragment>'};
  m.onBeforeCompile(s);
  return s.fragmentShader;
 };
 assert.notEqual(shader(materials.stone),shader(materials.brick));
 assert.notEqual(materials.stone.customProgramCacheKey(),materials.brick.customProgramCacheKey());
 assert.notEqual(materials.granite.customProgramCacheKey(),materials.trim.customProgramCacheKey());
});

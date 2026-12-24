import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {loadEV,models,makePlayerSuv} from '../dist/vehicles.js';
import {replaceEV,savedEV} from '../dist/ev-selector.js';
import {readFile} from 'node:fs/promises';

for(const id of Object.keys(models)){
 const bytes=await readFile(new URL('../dist/assets/models/ev/'+id+'.glb',import.meta.url));
 await loadEV(id,bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
}

test('four EVs swap without losing driving state, changing yaw or leaking scene roots',()=>{
 const city={scene:new T.Scene(),contactShadowMat:new T.MeshBasicMaterial()};
 const car={root:makePlayerSuv(city),evId:'y',health:33,velocity:11,paint:2,drive:{braking:true}};
 car.root.position.set(4,.08,23);car.root.rotation.y=2.8;car.root.visible=false;
 const silhouettes=new Set();
 assert.deepEqual(Object.values(models),['Model Y','Model 3','Model X','Cybertruck']);
 for(const id of ['three','x','truck','y']){
  const previous=car.root;
  assert.ok(replaceEV(car,id,city,'mobile'));
  assert.equal(previous.parent,null);
  assert.equal(car.root.visible,false);
  assert.equal(city.scene.children.length,1);
  assert.equal(car.model,'Tesla '+models[id]);
  assert.equal(car.health,33);assert.equal(car.velocity,11);
  assert.ok(car.root.position.equals(previous.position));
  car.root.rotation.y=2.8;
  assert.ok(car.root.rotation.equals(previous.rotation));
  assert.equal(car.root.userData.tail.emissive.getHex(),0);
  assert.equal(car.root.children.filter(o=>o.name==='Wheel').length,4);
  const bounds=new T.Box3().setFromObject(car.root.getObjectByName('Body'),true);
  assert.ok(bounds.min.z>=-2.38&&bounds.max.z<=2.38);
  assert.ok(bounds.min.y>0&&bounds.max.y<2);
  silhouettes.add(bounds.max.y);
 }
 assert.equal(silhouettes.size,4);
 assert.equal(replaceEV(car,'constructor',city,'balanced'),false);
 assert.equal(replaceEV({...car,evId:null},'x',city,'high'),false);
});

test('the selector falls back to Model Y if storage is missing or corrupt',t=>{
 const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 t.after(()=>{if(previous)Object.defineProperty(globalThis,'localStorage',previous);else delete globalThis.localStorage});
 for(const [value,expected] of [['three','three'],['truck','truck'],['toString','y'],[null,'y']]){
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>value}});
  assert.equal(savedEV(),expected);
 }
 Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw Error('disabled')}});
 assert.equal(savedEV(),'y');
});

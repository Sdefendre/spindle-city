import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {loadEV,makePlayerSuv} from '../dist/vehicles.js';
import {finish} from '../dist/garage.js';
import {hit,repairCost,service} from '../dist/vehicle-core.js';
import {createPhotoCamera} from '../dist/photo.js';
import {readFile} from 'node:fs/promises';

for(const id of ['y']){
 const bytes=await readFile(new URL('../dist/assets/models/ev/'+id+'.glb',import.meta.url));
 await loadEV(id,bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
}

function build(quality){
 const city={scene:new T.Scene(),contactShadowMat:new T.MeshBasicMaterial()};
 const root=makePlayerSuv(city,quality);
 assert.equal(root.parent,city.scene);
 return root;
}

test('player SUV fits the driving footprint, with grounded wheels on every tier',()=>{
 for(const tier of ['high','balanced','mobile']){
  const car=build(tier),bounds=new T.Box3().setFromObject(car,true);
  assert.ok(bounds.min.y>=-.001&&bounds.min.y<=.001);
  assert.ok(bounds.max.y>1.5&&bounds.max.y<2);
  const shell=car.getObjectByName('Body');
  const body=new T.Box3().setFromObject(shell,true);
  assert.ok(body.min.z>=-2.38&&body.max.z<=2.38&&body.max.z-body.min.z>4.3);
  const paint=shell.children.find(m=>m.material===car.userData.paint);
  // The mirrors extend past the collision box. Measure below the window line.
  const points=paint.geometry.attributes.position;
  let halfWidth=0;
  for(let i=0;i<points.count;i++)if(points.getY(i)<1.15)halfWidth=Math.max(halfWidth,Math.abs(points.getX(i)));
  assert.ok(Math.abs(halfWidth-.96)<.001);
 }
});

test('front wheels steer, all wheels roll and reverse, and only the body tilts',()=>{
 const car=build('balanced'),wheels=car.children.filter(n=>n.name==='Wheel');
 assert.equal(wheels.length,4);
 const positions=wheels.map(w=>w.position.clone());
 car.userData.updateWheels(5,.23,.1);
 car.userData.setTilt(.02,-.03);
 assert.equal(car.getObjectByName('Body').rotation.z,-.03);
 wheels.forEach((w,i)=>{
  assert.deepEqual(w.position,positions[i]);
  assert.equal(w.rotation.y,w.position.z>0?.23:0);
  assert.ok(w.children[0].rotation.x>0);
 });
 car.userData.updateWheels(-5,0,.1);
 for(const w of wheels)assert.equal(w.children[0].rotation.x,0);
});

test('paint and brake hooks target the rendered materials and leave headlights alone',()=>{
 const car=build('mobile'),body=car.getObjectByName('Body');
 const {paint,tail,setBrake}=car.userData,base=tail.emissiveIntensity;
 const lamps=body.children.find(m=>m.material.name==='Headlights').material;
 const brightness=lamps.emissiveIntensity;
 assert.ok(brightness>0&&body.children.some(m=>m.material===tail));
 paint.color.set('#347089');
 assert.ok(body.children.some(m=>m.material.color.getHex()===0x347089));
 setBrake(1);assert.ok(tail.emissiveIntensity>base);
 setBrake(0);assert.equal(tail.emissiveIntensity,base);
 assert.equal(lamps.emissiveIntensity,brightness);
});

test('SUV damage dims paint and disables lamps until a garage respray',()=>{
 for(const tier of ['mobile','balanced','high']){
  const car={root:build(tier)}, {paint,tail,setBrake}=car.root.userData;
  const white=paint.color.clone(),glow=tail.emissive.clone();
  hit(car,22);finish(car);setBrake(1);
  assert.ok(paint.color.r<white.r);
  assert.equal(tail.emissive.getHex(),0);
  for(const color of [0x237995,0xbc4435,0xf4b843,white.getHex()]){
   service(car,repairCost,{stars:0},{});finish(car);
   assert.equal(paint.color.getHex(),color);
   assert.ok(tail.emissive.equals(glow));
  }
 }
});

test('photo mode reveals the SUV from the cockpit and restores the driving view',()=>{
 const car=build('mobile'),cockpit=new T.Group(),camera=new T.PerspectiveCamera();
 car.visible=false;car.position.set(18,.08,20);camera.position.set(18,1.25,20);
 const lens=createPhotoCamera(camera,car,cockpit);
 lens.look(.5,.1);
 assert.ok(car.visible&&!cockpit.visible);
 assert.ok(camera.position.distanceTo(car.position)>5);
 lens.restore();
 assert.ok(!car.visible&&cockpit.visible);
 assert.deepEqual(camera.position.toArray(),[18,1.25,20]);
});

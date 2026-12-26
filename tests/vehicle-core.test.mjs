import test from 'node:test';
import assert from 'node:assert/strict';
import {classes,hit,service,driveInput,speedLimit} from '../dist/vehicle-core.js';
import {stepDriving} from '../dist/driving.js';
import {Scene} from '../dist/vendor/three.module.js';

test('civilian batches share geometry by class, not brake, paint or tilt state',async()=>{
 globalThis.document={createElement:()=>({getContext:()=>({createRadialGradient:()=>({addColorStop(){}}),fillRect(){}})})};
 try{
  const {makeCivilian}=await import('../dist/fleet.js');
  const city={scene:new Scene()};
  for(let i=0;i<classes.length;i++){
   const a=makeCivilian(city,i).root,b=makeCivilian(city,i+classes.length).root;
   const meshes=root=>{const list=[];root.traverse(m=>{if(m.isMesh)list.push(m)});return list};
   const parts=meshes(a),other=meshes(b);
   assert.equal(parts.length,8);
   for(const [n,m] of parts.entries())if(!m.material.transparent)assert.equal(m.geometry,other[n].geometry);
   assert.notEqual(a.userData.paint,b.userData.paint);
   a.userData.setBrake(1);assert.ok(a.userData.tail.emissiveIntensity>b.userData.tail.emissiveIntensity);
   a.userData.setTilt(.02,.04);
   assert.equal(parts.find(m=>m.material===a.userData.paint).parent.rotation.z,.04);
   assert.equal(parts.filter(m=>m.parent===a&&!m.material.transparent).length,2);
  }
 }finally{delete globalThis.document}
});

test('each class has distinct acceleration, cornering, mass and speed',()=>{
 const states=classes.map(spec=>{
  const s={x:0,z:0,speed:0,heading:0};
  const input=driveInput({spec},{steer:.7,throttle:1,maxSpeed:27});
  stepDriving(s,input,.1,null);return {...s,...spec,top:speedLimit({spec},27,false,.05)};
 });
 for(const key of ['mass','top','speed','steer'])assert.equal(new Set(states.map(s=>s[key])).size,4);
});
test('speed caps taper down from boost without compounding each frame',()=>{
 for(const spec of classes){
  const car={spec,velocity:spec.top+6};
  for(let i=0;i<80;i++)car.velocity=speedLimit(car,27,false,.05);
  assert.equal(car.velocity,spec.top);
 }
});
test('scrapes cost nothing, severe impacts accumulate and wrecks cannot drive',()=>{
 const car={velocity:16};hit(car,2);assert.equal(car.health??100,100);
 hit(car,22);assert.ok(car.health<=35&&car.health>0);hit(car,19);
 assert.equal(car.health,0);assert.equal(car.destroyed,true);assert.equal(car.velocity,0);
 const s={x:0,z:0,heading:0,speed:0};stepDriving(s,driveInput(car,{throttle:-1,boost:true}),.1,null);assert.equal(s.speed,0);
});
test('free roadside repair restores a wreck without repainting',()=>{
 const wreck={health:0,destroyed:true,paint:2};
 assert.deepEqual(service(wreck,{respray:false}),{repaired:true,resprayed:false});
 assert.equal(wreck.health,100);assert.equal(wreck.destroyed,false);assert.equal(wreck.paint,2);
});
test('free garage service restores and resprays independently of game state',()=>{
 const car={health:15,paint:3};
 assert.deepEqual(service(car),{repaired:true,resprayed:true});
 assert.equal(car.health,100);assert.equal(car.paint,0);
 assert.equal(service(null),null);
});

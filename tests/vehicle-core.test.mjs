import test from 'node:test';
import assert from 'node:assert/strict';
import {classes,hit,service,driveInput,repairCost,speedLimit} from '../dist/vehicle-core.js';
import {stepDriving} from '../dist/driving.js';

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
test('service debits once, repairs a wreck and cools exactly one star',()=>{
 const car={health:0,destroyed:true};assert.equal(service(car,repairCost-1,3),null);assert.equal(car.health,0);
 assert.deepEqual(service(car,repairCost,3),{cost:repairCost,stars:2});assert.equal(car.health,100);assert.equal(car.destroyed,false);
 assert.equal(service(car,repairCost,0).stars,0);
});

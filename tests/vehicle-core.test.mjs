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
test('only one paid repair per garage visit can reduce heat, even after a car swap',()=>{
 const car={health:0,destroyed:true},wanted={stars:3,searching:true},visit={};
 assert.equal(service(car,repairCost-1,wanted,visit),null);assert.equal(car.health,0);
 assert.deepEqual(service(car,repairCost,wanted,visit),{cost:repairCost,stars:2});
 assert.equal(car.health,100);assert.equal(car.destroyed,false);
 wanted.stars=2;
 assert.equal(service({health:15},repairCost,wanted,visit).stars,2);
 visit.cooled=false; // Leave the shop, then come right back.
 assert.equal(service({health:15},repairCost,wanted,visit,null,11).stars,2);
 assert.equal(service({health:15},repairCost,wanted,visit,null,12).stars,1);
 assert.equal(service({health:15},repairCost,wanted,visit,null,30).stars,2);
});
test('respray alone, roadside repair, active pursuit and Getaway never clear heat',()=>{
 const wanted={stars:2,searching:true};
 for(const health of [undefined,100])assert.equal(service({health},75,wanted,{}).stars,2);
 const wreck={health:0,destroyed:true};
 assert.equal(service(wreck,75,wanted,null).stars,2);assert.equal(wreck.destroyed,false);
 assert.equal(service({health:10},75,{...wanted,searching:false},{}).stars,2);
 assert.equal(service({health:10},75,wanted,{},'escape').stars,2);
 assert.equal(service({health:10},75,{...wanted,stars:0},{}).stars,0);
});

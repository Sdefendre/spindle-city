import test from 'node:test';
import assert from 'node:assert/strict';
import {classes,hit,service,driveInput,speedLimit} from '../dist/vehicle-core.js';
import {stepDriving} from '../dist/driving.js';
import {makeCivilian,createFleetView} from '../dist/engine/fleet.js';
import {fakeRenderer} from './helpers/fake-renderer.mjs';

test('civilian batches share geometry by class, not brake, paint or tilt state',()=>{
 const r=fakeRenderer(),view=createFleetView(r),atmo={light:[0,1,0],day:1,night:0,cloud:0};
 for(let i=0;i<classes.length;i++){
  const a=Object.assign(makeCivilian(i),{x:0,y:0,heading:0}),b=Object.assign(makeCivilian(i+classes.length),{x:10,y:0,heading:0,paint:2});
  a.root.userData.setBrake(1);a.root.userData.setTilt(.02,.04);
  const drawn=view.draw([a,b],[0,2,0],.016,100,null,atmo).filter(x=>x.count);
  assert.equal(drawn.length,1);
  const [p,q]=drawn[0].items;
  assert.deepEqual(p.slice(8,11),[.02,.04,1]);assert.deepEqual(q.slice(8,11),[0,0,0]);
  assert.notDeepEqual(p.slice(4,7),q.slice(4,7));
 }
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

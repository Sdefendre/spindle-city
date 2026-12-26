import test from 'node:test';
import assert from 'node:assert/strict';
import {canSpotPlayer,updateSearchMemory,createSearchMemory} from '../dist/wanted-core.js';
import {carOccupiesPoint} from '../dist/pedestrians.js';
import {stepDriving} from '../dist/driving.js';

test('buildings block police sight and hidden movement leaves the last sighting intact',()=>{
 const cop={x:0,y:0,heading:0},player={x:0,y:105};
 assert.ok(canSpotPlayer(cop,player));
 assert.equal(canSpotPlayer(cop,player,{hasLos:false}),false);
 assert.equal(canSpotPlayer(cop,player,{visibility:.45}),false);
 const memory=createSearchMemory(player);
 updateSearchMemory(memory,{dt:1,player:{x:55,y:55}});
 assert.equal(memory.y,105);assert.equal(memory.age,1);
});
test('pedestrians avoid corners of rotated vehicle footprints',()=>{
 const car={x:0,y:0,heading:Math.PI/2};
 assert.ok(carOccupiesPoint(4.5,2.4,car,1));
 assert.equal(carOccupiesPoint(0,4,car,1),false);
});
test('reverse input brakes through a stop before backing up',()=>{
 const s={x:0,z:0,heading:0,speed:5},world={hits:()=>null};
 let stopped=0;
 for(let i=0;i<120;i++){
  stepDriving(s,{throttle:-1},1/60,world);
  if(Math.abs(s.speed)<.01)stopped++;
 }
 assert.ok(stopped>=5);assert.ok(s.speed<0);
});

import {cornerSpeed} from '../dist/traffic.js';
test('traffic slows before a turn and can cruise on a straight road',()=>{
 const east={dx:1,dy:0,cost:40},south={dx:0,dy:1,cost:40};
 const c={pos:0,path:[east,south]},approach=cornerSpeed(c);
 c.pos=38;
 assert.ok(approach>cornerSpeed(c));assert.equal(cornerSpeed(c),6.2);
 c.path=[east,east];assert.equal(cornerSpeed(c),Infinity);
});

import {createPlayerDriving} from '../dist/player-car.js';
import {collisionApproach,evaluateCollisionOffense} from '../dist/wanted-core.js';
test('a reversing car hits a cruiser behind it even though its final velocity is zero',()=>{
 const driving=createPlayerDriving({buildings:[],roads:[],blocked:()=>false},{});
 const car={x:0,y:0,heading:0,velocity:-6},cruiser={x:0,y:-7.16,heading:0,police:true};
 const hit=driving.step(car,{throttle:-1},1/60,[car,cruiser]);
 assert.equal(car.velocity,0);assert.equal(car.hitVehicle,cruiser);assert.equal(hit.impact,6);
 const approachDot=collisionApproach(car,car.hitVehicle,hit.impactDirection);
 assert.equal(approachDot,1);
 assert.equal(evaluateCollisionOffense({...hit,isPolice:true,approachDot}).type,'police');
 assert.equal(evaluateCollisionOffense({...hit,isPolice:true,approachDot:-approachDot}),null);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {cityBed,drivingSound} from '../dist/audio.js';

test('load and speed raise the rev; the SUV and ordinary cars have distinct idle and pitch',()=>{
 for(const electric of [false,true]){
  const idle=drivingSound(0,0,0,electric,false),roll=drivingSound(12,0,0,electric,false);
  const full=drivingSound(12,1,0,electric,false);
  assert.ok(idle.rev<roll.rev&&roll.rev<full.rev&&roll.level<full.level);
  assert.deepEqual(full,drivingSound(-12,-1,0,electric,false));
  assert.equal(idle.level===0,electric);
 }
 assert.notEqual(drivingSound(16,1,0,true,false).rev,drivingSound(16,1,0,false,false).rev);
});
test('tyres react to the surface and high lateral load, not parking manoeuvres',()=>{
 const road=drivingSound(12,1,5,true,false),rough=drivingSound(12,1,5,true,true);
 assert.equal(road.slip,0);assert.ok(rough.slip>road.slip&&rough.tyreHz>road.tyreHz);
 assert.equal(drivingSound(3,0,20,false,false).slip,0);
 assert.equal(drivingSound(20,0,-40,false,false).slip,1);
});
test('day, night and road class select the ambience',()=>{
 assert.deepEqual(cityBed(6,'residential'),{night:false,busy:false});
 assert.deepEqual(cityBed(18,'primary'),{night:true,busy:true});
 assert.ok(cityBed(0,'service').night);assert.ok(!cityBed(15,'trunk').night);
});

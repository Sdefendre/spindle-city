import test from 'node:test';
import assert from 'node:assert/strict';
import {Matrix4,Vector3,Vector4} from '../dist/vendor/three.module.js';
import {makeHeadlights} from '../dist/headlight-bounce.js';

function setup(){
 const vehicle={x:30,y:60,heading:0};
 const game={vehicle,cars:[vehicle],quality:'high',S:2/3,
  Geo:{blocked:()=>false},city:{vehicleLight:{pose:new Vector4(20,40,0,1)}}};
 const lights=makeHeadlights();
 return {game,lights,beam:lights.uniforms.headlight.value};
}

test('Mobile, daylight, walking and destroyed cars clear the effect without any probes',()=>{
 const {game,lights,beam}=setup();
 lights.update(game,1);
 assert.equal(beam.x,1);
 game.Geo.blocked=()=>assert.fail('inactive headlight queried the map');
 for(const [quality,vehicle,night] of [['mobile',game.vehicle,1],['high',game.vehicle,0],
  ['balanced',null,1],['high',{destroyed:true},1]]){
  Object.assign(game,{quality,vehicle});
  lights.update(game,night);
  assert.deepEqual(beam.toArray(),[0,0,0,0]);
 }
});

test('bounce fades toward dawn and Balanced uses one lower energy probe',()=>{
 const {game,lights,beam}=setup();
 const offsets=new Set();
 game.Geo.blocked=x=>{offsets.add(x);return false};
 lights.update(game,1);
 const full=beam.x;
 assert.equal(offsets.size,2);
 lights.update(game,.5);
 assert.ok(beam.x>0&&beam.x<full);
 game.quality='balanced';offsets.clear();
 lights.update(game,1);
 assert.ok(beam.x>0&&beam.x<full);
 assert.equal(offsets.size,1);
 assert.equal(beam.z,beam.w);
});

test('a wall shortens just the intercepted beam and a nearer parked car takes priority',()=>{
 const {game,lights,beam}=setup();
 game.Geo.blocked=(x,z)=>x<30&&z*game.S>=50.4;
 lights.update(game,1);
 assert.ok(Math.abs(beam.z-8.2)<.07);
 assert.equal(beam.w,13);
 game.cars.push({x:30,y:72,heading:0,parked:true});
 lights.update(game,1);
 assert.ok(Math.abs(beam.z-3.42)<1e-6);
 assert.equal(beam.w,beam.z);
 game.cars[1].heading=Math.PI/2;
 lights.update(game,1);
 assert.ok(Math.abs(beam.z-4.84)<1e-6);
});

test('beam coordinates track turns, camera motion and street height',()=>{
 const {game,lights}=setup();
 game.Geo.groundY=()=>3;
 game.city.vehicleLight.pose.set(20,40,1,0);
 lights.update(game,1);
 const camera={matrixWorld:new Matrix4().makeTranslation(19,4,41)};
 lights.project(camera);
 const point=new Vector3(5,-.08,0).applyMatrix4(lights.uniforms.viewToBeam.value);
 assert.ok(point.distanceTo(new Vector3(-1,0,1.8))<1e-6);
});

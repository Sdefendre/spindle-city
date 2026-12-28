import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {DirectionalLight,Matrix4,PerspectiveCamera,Scene,Vector3,Vector4} from '../dist/vendor/three.module.js';
import {initExtras} from '../dist/extras.js';
import {navOverlays} from '../dist/driving-view.js';
import {makeHeadlights} from '../dist/headlight-bounce.js';
import {makePresentation} from '../dist/presentation.js';
import {loadSettings,renderOptions} from '../dist/settings-core.js';

test('sky startup still works with a cached presentation missing setHeadlights',t=>{
 const hud={time:{},clockCity:{}};
 const browser={location:{search:'?weather=rain'},localStorage:{getItem:()=>null},
  document:{getElementById:id=>hud[id]},addEventListener(){}};
 for(const [key,value] of Object.entries(browser)){
  const old=Object.getOwnPropertyDescriptor(globalThis,key);
  Object.defineProperty(globalThis,key,{value,configurable:true});
  t.after(()=>old?Object.defineProperty(globalThis,key,old):delete globalThis[key]);
 }
 const overlays=new Set(navOverlays);
 t.after(()=>{for(const draw of navOverlays)if(!overlays.has(draw))navOverlays.delete(draw)});
 const scene=new Scene();
 scene.fog=new T.Fog(0,10,1000);
 const city={camera:new PerspectiveCamera(),glass:{},vehicleLight:{beam:new T.Vector2()},
  sky:{cover:{},sunPath:{value:new Vector3()},day:{},gold:{},horizon:{value:new T.Color()}}};
 const presentation={render(){}};
 const game={T,scene,city,presentation,sun:new DirectionalLight(),config:{id:'test',name:'Test'},
  crowd:{pedestrians:[]},settings:{},quality:'high'};
 const extras=initExtras(game);
 assert.equal(hud.time.textContent,'15:15');
 presentation.setHeadlights=t.mock.fn();
 extras.state.hour=22;
 presentation.render(0);
 const {calls}=presentation.setHeadlights.mock;
 assert.equal(calls.length,1);
 assert.equal(calls[0].arguments[0],game);
 assert.equal(calls[0].arguments[1],1);
});

const clear={rain:0,fog:0};
function setup(){
 const vehicle={x:30,y:60,heading:0};
 const game={vehicle,cars:[vehicle],quality:'high',S:2/3,
  Geo:{inBuilding:()=>false},city:{vehicleLight:{pose:new Vector4(20,40,0,1)}}};
 const lights=makeHeadlights();
 return {game,lights,beam:lights.uniforms.headlight.value};
}

test('Mobile, daylight, walking and destroyed cars clear the effect without any probes',()=>{
 const {game,lights,beam}=setup();
 lights.update(game,1,clear);
 assert.equal(beam.x,1);
 game.Geo.inBuilding=()=>assert.fail('inactive headlight queried the map');
 for(const [quality,vehicle,night] of [['mobile',game.vehicle,1],['high',game.vehicle,0],
  ['balanced',null,1],['high',{destroyed:true},1]]){
  Object.assign(game,{quality,vehicle});
  lights.update(game,night,{rain:1,fog:1});
  assert.deepEqual(beam.toArray(),[0,0,0,0]);
 }
});

test('bounce fades toward dawn and Balanced uses one lower energy probe',()=>{
 const {game,lights,beam}=setup();
 const offsets=new Set();
 game.Geo.inBuilding=x=>{offsets.add(x);return false};
 lights.update(game,1,clear);
 const full=beam.x;
 assert.equal(offsets.size,2);
 lights.update(game,.5,clear);
 assert.ok(beam.x>0&&beam.x<full);
 game.quality='balanced';offsets.clear();
 lights.update(game,1,clear);
 assert.ok(beam.x>0&&beam.x<full);
 assert.equal(offsets.size,1);
 assert.equal(beam.z,beam.w);
});

test('a wall shortens just the intercepted beam and a nearer parked car takes priority',()=>{
 const {game,lights,beam}=setup();
 game.Geo.inBuilding=(x,z)=>x<30&&z*game.S>=50.4;
 lights.update(game,1,clear);
 assert.ok(Math.abs(beam.z-8.4)<.07);
 assert.equal(beam.w,13);
 game.cars.push({x:30,y:72,heading:0,parked:true});
 lights.update(game,1,clear);
 assert.ok(Math.abs(beam.z-3.62)<1e-6);
 assert.equal(beam.w,beam.z);
 game.cars[1].heading=Math.PI/2;
 lights.update(game,1,clear);
 assert.ok(Math.abs(beam.z-5.04)<1e-6);
});

test('a cached geography without building probes still supports vehicle contacts',()=>{
 const {game,lights,beam}=setup();
 game.Geo={blocked:()=>true};
 game.cars.push({x:30,y:72,heading:0,parked:true});
 lights.update(game,1,clear);
 assert.ok(Math.abs(beam.z-3.62)<1e-6);
 assert.equal(beam.w,beam.z);
});

test('beam coordinates track turns, camera motion and street height',()=>{
 const {game,lights}=setup();
 game.Geo.groundY=()=>3;
 game.city.vehicleLight.pose.set(20,40,1,0);
 lights.update(game,1,clear);
 const camera={matrixWorld:new Matrix4().makeTranslation(19,4,41)};
 lights.project(camera);
 const point=new Vector3(5,-.15,0).applyMatrix4(lights.uniforms.viewToBeam.value);
 assert.ok(point.distanceTo(new Vector3(-1,0,2))<1e-6);
});

test('haze follows weather and darkness with reduced in-cabin scatter',()=>{
 const {game,lights,beam}=setup();
 lights.update(game,1,clear);
 const dry=beam.y;
 assert.ok(dry>0);
 lights.update(game,.5,clear);
 assert.ok(beam.y>0&&beam.y<dry);
 lights.update(game,1,{rain:1,fog:0});
 assert.ok(beam.y>dry);
 const fog={rain:0,fog:1};
 lights.update(game,1,fog);
 assert.ok(beam.y>dry);
 const outside=beam.clone();
 game.cockpit=true;
 lights.update(game,1,fog);
 assert.ok(beam.y>0&&beam.y<dry);
 assert.equal(beam.x,outside.x);
});

test('Auto uses the existing post pass and clears live beams on a drop to Mobile',t=>{
 const {game}=setup(),scene=new Scene(),camera=new PerspectiveCamera(),sun=new DirectionalLight();
 const calls=[];
 let power;
 const renderer={shadowMap:{},extensions:{has:()=>true},getPixelRatio:()=>1,
  getDrawingBufferSize:v=>v.set(1280,800),setRenderTarget(){},
  render(s){
   calls.push(s===scene?'scene':'post');
   if(s!==scene)power=s.children[0].material.uniforms.headlight.value.x;
  }};
 const previous=globalThis.addEventListener;
 globalThis.addEventListener=()=>{};
 t.after(()=>{if(previous)globalThis.addEventListener=previous;else delete globalThis.addEventListener});
 const post=makePresentation(renderer,scene,camera),prefs=loadSettings(null);
 function render(touch,drops){
  calls.length=0;
  const options=renderOptions(prefs,touch,drops,1);
  game.quality=options.tier;
  post.setQuality(options,sun);
  post.setHeadlights(game,1,clear);
  post.render(0);
 }
 render(false,0);
 assert.ok(power>0);
 assert.deepEqual(calls,['scene','post']);
 game.Geo.inBuilding=()=>assert.fail('direct or Mobile path queried the map');
 render(false,2);
 assert.equal(power,0);
 assert.deepEqual(calls,['scene','post']);
 render(true,0);
 assert.deepEqual(calls,['scene']);
 prefs.post='off';
 render(false,0);
 assert.deepEqual(calls,['scene']);
});

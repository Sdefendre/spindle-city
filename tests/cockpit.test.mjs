import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {models} from '../dist/vehicles.js';
import {classes} from '../dist/vehicle-core.js';
import {makeCockpit} from '../dist/cockpit.js';
import {driverView,steeringInput} from '../dist/cockpit-view.js';
import {makeRain} from '../dist/weather.js';
import {makeWheel} from '../dist/cockpit-wheel.js';

const vehicles=[...Object.keys(models).map(evId=>({evId})),...classes.map(spec=>({spec}))];

test('each body has an eye height and keeps its wheel in frame in portrait',()=>{
 const ids=new Set();
 for(const car of vehicles){
  const seat=driverView(car,1.6),mobile=driverView(car,390/844);
  assert.ok(seat.height>1&&seat.height<2);
  assert.equal(seat.id,mobile.id);
  ids.add(seat.id);
  assert.ok(mobile.back>seat.back);
  const camera=new T.PerspectiveCamera(68,390/844,.08,900);
  camera.rotation.x=-mobile.down;camera.updateMatrixWorld();
  const wheel=makeWheel(mobile.id).root;
  wheel.position.add(new T.Vector3(mobile.shift,-mobile.back*.18,-mobile.back));
  wheel.updateMatrixWorld();
  for(const x of [-.18,.18]){
   const point=new T.Vector3(x,0,0).applyMatrix4(wheel.matrixWorld).project(camera);
   assert.ok(Math.abs(point.x)<1,seat.id);
  }
 }
 assert.equal(ids.size,vehicles.length);
});

test('wheel turns in the commanded direction and eases back independently of frame rate',()=>{
 const a=makeWheel('y'),b=makeWheel('y');
 const right=steeringInput(-.42);
 assert.equal(steeringInput(.42),-right);
 assert.equal(steeringInput(-2),1);
 a.update(right,1/30);
 b.update(right,1/60);b.update(right,1/60);
 const rotor=a.root.children[0];
 assert.ok(rotor.rotation.z<0);
 assert.ok(Math.abs(rotor.rotation.z-b.root.children[0].rotation.z)<1e-9);
 a.update(0,1);
 assert.ok(Math.abs(rotor.rotation.z)<1e-8);
});

function setup(t){
 const texts=[];
 const context={
  fillRect(){},drawImage(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},
  createLinearGradient(){return {addColorStop(){}}},
  fillText(text){texts.push(String(text))}
 };
 const previous=globalThis.document;
 globalThis.document={createElement:()=>({getContext(){return {...context,canvas:this}}})};
 t.after(()=>{if(previous)globalThis.document=previous;else delete globalThis.document});
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(68,1.6,.08,900);
 const renderer={
  target:null,shadowMap:{autoUpdate:true},
  setRenderTarget(target){this.target=target},getRenderTarget(){return this.target},
  render(scene,rear){
   cockpit.root.traverseVisible(o=>assert.ok(!o.isMesh));
   assert.ok(rear.getWorldDirection(new T.Vector3()).z>.9);
  }
 };
 const cockpit=makeCockpit(scene,camera,renderer);
 const frame={heading:Math.PI,dt:.03,steer:0,time:'12:00',quality:'high',
  displayState:()=>({speed:-10,units:'km/h',road:'Park Street'}),reverse:true};
 return {scene,camera,cockpit,frame,renderer,texts};
}

test('one connected cabin survives repeated switches, looking around, and rear view',t=>{
 const {scene,camera,cockpit,frame,texts}=setup(t);
 assert.equal(cockpit.root.visible,false);
 for(const vehicle of [...vehicles,vehicles[0]]){
  const seat=driverView(vehicle,camera.aspect);
  cockpit.update({...frame,seat});
  assert.equal(cockpit.root.visible,true);
  assert.equal(scene.children.length,1);
  const installed=[];
  cockpit.root.traverse(o=>{
   if(o.name)installed.push(o.name);
   if(!o.geometry)return;
   for(const attribute of Object.values(o.geometry.attributes)){
    assert.ok(Number.isInteger(attribute.count));
    assert.ok(attribute.array.every(Number.isFinite));
   }
  });
  assert.deepEqual(installed.sort(),['cabin-'+seat.id,'cockpit-displays-'+seat.id,'cockpit-wheel-'+seat.id]);
 }
 assert.ok(texts.includes('36')&&texts.includes('KM/H')&&texts.includes('Park Street'));
 camera.rotation.y=.6;camera.position.set(100,1.25,70);
 cockpit.update({...frame,seat:driverView(vehicles[0],1.6)});
 assert.equal(cockpit.root.rotation.y,0);
 assert.deepEqual(cockpit.root.position,camera.position);
 cockpit.update(null);
 assert.equal(cockpit.root.visible,false);
});

test('a failed mirror pass restores the main target, shadows and cabin visibility',t=>{
 const {cockpit,renderer,frame}=setup(t);
 const target=renderer.target={};
 renderer.render=()=>{throw Error('mirror unavailable')};
 assert.throws(()=>cockpit.update({...frame,seat:driverView(vehicles[0],1.6)}),/mirror unavailable/);
 assert.equal(renderer.target,target);
 assert.equal(renderer.shadowMap.autoUpdate,true);
 let meshes=0;
 cockpit.root.traverseVisible(o=>{if(o.isMesh)meshes++});
 assert.ok(meshes>0);
});

test('rear camera cannot render windshield beads or consume the pending rain step',t=>{
 const {scene,camera,cockpit,renderer,frame}=setup(t);
 const rain=makeRain(scene),[streaks,beads]=scene.children.slice(-2);
 assert.ok(beads.layers.test(camera.layers));
 rain(.02,1,'high',true);scene.onBeforeRender(renderer,scene,camera);
 camera.position.x=.25;
 rain(.02,1,'high',true);
 let reflected=false;
 renderer.render=(s,rear)=>{
  reflected=true;
  assert.ok(!beads.layers.test(rear.layers));
  s.onBeforeRender(renderer,s,rear);
  streaks.onBeforeRender(renderer,s,rear);
  assert.equal(streaks.material.uniforms.uCamVel.value.x,0);
 };
 cockpit.update({...frame,seat:driverView(vehicles[0],1.6)});
 assert.ok(reflected);
 scene.onBeforeRender(renderer,scene,camera);
 assert.ok(streaks.material.uniforms.uCamVel.value.x>0);
});

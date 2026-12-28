import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {models} from '../dist/vehicles.js';
import {classes} from '../dist/vehicle-core.js';
import {makeCockpit} from '../dist/cockpit.js';
import {displayBuffers,makeDisplays} from '../dist/cockpit-displays.js';
import {driverView,steeringInput} from '../dist/cockpit-view.js';
import {makeRain} from '../dist/weather.js';
import {makeWheel} from '../dist/cockpit-wheel.js';
import {drawDrivingDisplay,drawNavigation} from '../dist/driving-view.js';
import {batchTrim} from '../dist/cockpit-trim.js';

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

test('the entire moving rim stays below the horizon and inside the driver view at full lock',()=>{
 const point=new T.Vector3();
 for(const aspect of [1280/800,390/844])for(const car of vehicles){
  const seat=driverView(car,aspect),camera=new T.PerspectiveCamera(68,aspect,.08,900);
  camera.rotation.x=-seat.down;camera.updateMatrixWorld();
  const wheel=makeWheel(seat.id);
  wheel.root.position.add(new T.Vector3(seat.shift,-seat.back*.18,-seat.back));
  for(const turn of [-1,-.75,-.5,-.25,0,.25,.5,.75,1]){
   wheel.update(turn,1);
   wheel.root.updateMatrixWorld();
   const bounds=new T.Box3();
   wheel.root.children[0].traverse(o=>{
    if(!o.isMesh)return;
    const p=o.geometry.attributes.position;
    for(let i=0;i<p.count;i++){
     bounds.expandByPoint(point.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld).project(camera));
    }
   });
   const label=seat.id+' aspect '+aspect+' steer '+turn;
   assert.ok(bounds.min.x>-1&&bounds.max.x<1,label);
   assert.ok(bounds.min.y>-1&&bounds.max.y<0,label);
  }
 }
});

test('dashboard marker scales about the actual player without moving or scaling the main map',()=>{
 const events=[];
 const c={
  fillRect(){},beginPath(){},moveTo(){},lineTo(){},closePath(){},stroke(){},fill(){},
  save(){events.push('save')},restore(){events.push('restore')},
  translate(x,y){events.push([x,y])},rotate(a){events.push(a)},scale(x,y){events.push([x,y])}
 };
 const state={Geo:{},player:{x:87,y:92,heading:.73}};
 drawNavigation(c,520,480,{...state,markerScale:3});
 drawNavigation(c,520,480,state);
 assert.deepEqual(events,['save',[260,240],-.73,[3,3],'restore','save',[260,240],-.73,'restore']);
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

test('night navigation cannot tint cached day tiles or reuse the day driving background',t=>{
 const previous=globalThis.document;
 globalThis.document={createElement:()=>({getContext(){
  return {canvas:this,fillRect(){this.canvas.background=this.fillStyle}};
 }})};
 t.after(()=>{if(previous)globalThis.document=previous;else delete globalThis.document});
 const Geo={roads:[],areas:[],buildings:[],waterAll:[]},player={x:0,y:0,heading:0};
 const tiles=[],gradients=[];
 const c={
  drawImage(canvas){tiles.push(canvas)},createLinearGradient(){
   const stops=[];gradients.push(stops);return {addColorStop(i,color){stops.push(color)}};
  },
  fillRect(){},beginPath(){},moveTo(){},lineTo(){},closePath(){},stroke(){},fill(){},
  save(){},restore(){},translate(){},rotate(){}
 };
 // This scale fits one tile, with the player exactly in the middle.
 player.x=player.y=260;
 for(const night of [false,true,false]){
  drawNavigation(c,256,256,{player,Geo,night});
  drawDrivingDisplay(c,256,256,{night,labels:false,compact:true});
 }
 assert.equal(tiles.length,3);
 assert.notEqual(tiles[0].background,tiles[1].background);
 assert.equal(tiles[0],tiles[2]);
 assert.notDeepEqual(gradients[0],gradients[1]);
 assert.deepEqual(gradients[0],gradients[2]);
});

test('driving display keeps the route line on straights longer than its view',()=>{
 let path=[],lines=[];
 const c={
  createLinearGradient(){return {addColorStop(){}}},fillRect(){},closePath(){},fill(){},
  save(){},restore(){},translate(){},rotate(){},scale(){},
  beginPath(){path=[]},moveTo(x,y){path.push(['M',x,y])},lineTo(x,y){path.push(['L',x,y])},
  stroke(){if(this.strokeStyle==='#147bf3')lines.push(path)}
 };
 const Geo={roads:[],areas:[],buildings:[],waterAll:[]},player={x:0,y:0,heading:0};
 const draw=points=>{
  lines=[];
  drawDrivingDisplay(c,400,400,{player,Geo,route:{points,index:1},assist:true,labels:false});
  return lines[0]||[];
 };
 const near=(a,b)=>assert.ok(a.length===b.length&&a.every((p,i)=>p[0]===b[i][0]&&Math.abs(p[1]-b[i][1])<.01&&Math.abs(p[2]-b[i][2])<.01),JSON.stringify(a));
 // The view covers 8 m behind to 120 m ahead, at 1.5 map units per metre.
 const full=draw([{x:0,y:-12},{x:0,y:180}]);
 assert.equal(full.length,2);
 near(draw([{x:0,y:-75},{x:0,y:600}]),full);
 // A bend stays joined to the long street after it.
 const bend=draw([{x:0,y:-75},{x:0,y:30},{x:300,y:330}]);
 assert.deepEqual(bend.map(p=>p[0]),['M','L','L']);
 // Leaving and re-entering the view must not draw a shortcut between streets.
 const loop=draw([{x:0,y:0},{x:0,y:300},{x:60,y:300},{x:60,y:0}]);
 assert.deepEqual(loop.map(p=>p[0]),['M','L','M','L']);
 assert.deepEqual(draw([{x:0,y:-300},{x:0,y:-75}]),[]);
});

test('rigid batches preserve local bounds and independent mirrored controls',()=>{
 const wheel=new T.Group(),wing=new T.Group(),mat=new T.MeshStandardMaterial();
 wing.scale.x=-1;wheel.add(wing);
 const cube=new T.BoxGeometry();
 for(const x of [1,3]){
  const part=new T.Mesh(x===1?cube:cube.toNonIndexed(),mat);
  part.position.x=x;part.rotation.z=.2;
  wing.add(part);
 }
 const column=new T.Mesh(cube,mat);wheel.add(column);
 const before=new T.Box3().setFromObject(wheel,true);
 batchTrim(wheel);
 const after=new T.Box3().setFromObject(wheel,true);
 assert.equal(wing.children.length,1);
 assert.equal(column.parent,wheel);
 assert.ok(before.min.distanceTo(after.min)<1e-6&&before.max.distanceTo(after.max)<1e-6);
 assert.equal(wing.children[0].geometry.attributes.uv.count,72);
 assert.equal(cube.attributes.position.count,24);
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

test('driver cluster uploads track visible inputs and shared canvas ownership',t=>{
 setup(t);
 let now=0,steer=0;
 t.mock.method(performance,'now',()=>now);
 const buffers=displayBuffers(),display=makeDisplays('x',buffers),other=makeDisplays('fallback',buffers);
 const state={speed:0,road:'Park Street',units:'mph',assist:false};
 const frame={displayState:()=>state,reverse:false,night:false,time:'12:00'};
 const textureFor=(displays,canvas)=>{
  let texture;
  displays.root.traverse(object=>{if(object.material?.map?.image===canvas)texture=object.material.map});
  return texture;
 };
 const cluster=textureFor(display,buffers.cluster.canvas),center=textureFor(display,buffers.center.canvas);
 function paint(displays=display){now+=130;displays.update(frame,steer)}
 paint();
 const first=cluster.version;
 const centerFirst=center.version;
 frame.night=true;frame.time='22:00';state.speed=.02;
 paint();
 assert.equal(cluster.version,first);
 assert.equal(center.version,centerFirst+1);
 for(const change of [{speed:.06},{speed:.4},{units:'km/h'},{road:'Beacon Street'},{assist:true}]){
  const previous=cluster.version;
  Object.assign(state,change);paint();
  assert.equal(cluster.version,previous+1);
 }
 const previous=cluster.version;
 steer=.1;paint();
 frame.reverse=true;paint();
 assert.equal(cluster.version,previous+2);
 paint(other);paint();
 assert.equal(cluster.version,previous+3);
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

test('interior bounce follows the car through a glance, a seat change and sunrise',t=>{
 const {camera,cockpit,frame}=setup(t);
 const seat=driverView({evId:'y'},1.6);
 cockpit.update({...frame,seat,darkness:1,night:true});
 const body=cockpit.root.children[0];
 let material;
 body.traverse(o=>{if(o.material?.isMeshStandardMaterial)material??=o.material});
 const shader={fragmentShader:T.ShaderLib.standard.fragmentShader,uniforms:{}};
 material.onBeforeCompile(shader);
 const {cabinFromView,cabinNight,cabinTint}=shader.uniforms;
 assert.equal(cabinNight.value,1);
 const first=cabinTint.value.getHex();
 camera.rotation.set(-.16,.88,0,'YXZ');
 camera.position.set(112,1.27,63);
 const narrow=driverView({evId:'three'},390/844);
 cockpit.update({...frame,seat:narrow,heading:2.35,darkness:.45});
 assert.equal(cabinNight.value,.45);
 assert.notEqual(cabinTint.value.getHex(),first);
 camera.updateMatrixWorld();cockpit.root.updateMatrixWorld();
 const tablet=new T.Vector3(.36,-.29,-.69);
 const eye=tablet.clone().applyMatrix4(body.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
 assert.ok(eye.applyMatrix4(cabinFromView.value).distanceTo(tablet)<1e-6);
 cockpit.update({...frame,seat,darkness:0});
 assert.equal(cabinNight.value,0);
 assert.equal(cabinTint.value.getHex(),first);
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

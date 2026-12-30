import test from 'node:test';
import assert from 'node:assert/strict';
import {BoxGeometry,DirectionalLight,Mesh,PerspectiveCamera,Scene,Vector3,Object3D} from '../dist/vendor/three.module.js';
import {makePresentation} from '../dist/presentation.js';
import {createDriveFeel,bindView,createWallProbe} from '../dist/drive-feel.js';
import {loadSettings,renderOptions} from '../dist/settings-core.js';

test('static camera wall probe reuses only an identical segment, including misses',()=>{
 const origin=new Vector3(),dir=new Vector3(0,0,1),wall=new Object3D();let queries=0;
 wall.raycast=(ray,hits)=>{queries++;if(ray.far>=4)hits.push({distance:4})};
 const distance=createWallProbe([wall]);
 assert.equal(distance(origin,dir,3),Infinity);
 assert.equal(distance(origin,dir,3),Infinity);assert.equal(queries,1);
 assert.equal(distance(origin,dir,6),4);
 assert.equal(distance(origin,dir,6),4);assert.equal(queries,2);
 origin.x=1;distance(origin,dir,6);assert.equal(queries,3);
 dir.set(1,0,0);distance(origin,dir,6);assert.equal(queries,4);
});

test('static wall bounds preserve ray hits at the segment end and after a parent moves',()=>{
 const parent=new Object3D(),geometry=new BoxGeometry(2,2,2);
 geometry.computeBoundingBox();
 const near=new Mesh(geometry),distant=new Mesh(geometry);
 for(const [wall,z] of [[near,5],[distant,15]]){
  // Bake the position into each geometry, as the architecture builder does.
  wall.geometry=geometry.clone().translate(0,0,z);
  wall.matrixAutoUpdate=false;
  parent.add(wall);
 }
 parent.updateMatrixWorld(true);
 const origin=new Vector3(1,0,0),direction=new Vector3(0,0,1);
 const walls=[distant,near],probe=createWallProbe(walls);
 const distance=createWallProbe(walls,{staticParent:parent});
 const raycast=distant.raycast;
 let distantQueries=0;
 distant.raycast=function(...args){distantQueries++;return raycast.apply(this,args)};
 assert.equal(distance(origin,direction,3.99),Infinity);
 assert.equal(distance(origin,direction,4),4);
 assert.equal(distantQueries,0);
 assert.equal(distance(origin,direction,14),probe(origin,direction,14));
 origin.x=3;
 assert.equal(distance(origin,direction,4),Infinity);
 parent.position.x=3;
 parent.updateMatrixWorld();
 assert.equal(distance(origin,direction,4),4);
 parent.position.x=0;
 parent.updateMatrixWorld();
 assert.equal(distance(origin,direction,4),Infinity);
});

test('tier changes update the same camera and bypass all post draws on mobile and off',t=>{
 const scene=new Scene(),camera=new PerspectiveCamera(),sun=new DirectionalLight(),calls=[];
 let ratio=1;
 const renderer={shadowMap:{},extensions:{has:()=>true},getPixelRatio:()=>ratio,setPixelRatio:v=>ratio=v,
  getDrawingBufferSize:v=>v.set(800*ratio,600*ratio),render:s=>calls.push(s===scene?'scene':'post'),setRenderTarget(){}};
 globalThis.addEventListener=()=>{};
 t.after(()=>{delete globalThis.addEventListener});
 const presentation=makePresentation(renderer,scene,camera),prefs=loadSettings(null);
 presentation.setAtmosphere({exposure:1.2});
 for(const quality of ['high','balanced','mobile','high']){
  calls.length=0;
  const opts=renderOptions({...prefs,quality},false,0,2);
  presentation.setQuality(opts,sun);presentation.render(0);
  assert.equal(camera.far,opts.far);assert.equal(ratio,opts.ratio);
  assert.equal(sun.castShadow,opts.shadows);assert.equal(renderer.shadowMap.enabled,opts.shadows);
  assert.deepEqual(calls,quality==='mobile'?['scene']:['scene','post']);
 }
 calls.length=0;
 presentation.setQuality(renderOptions({...prefs,post:'off'},false,0,1),sun);
 presentation.render(0);assert.deepEqual(calls,['scene']);assert.equal(renderer.toneMappingExposure,1.2);
});

test('leaving first person restores streetlight coverage on the same post pass',t=>{
 const scene=new Scene(),camera=new PerspectiveCamera(),sun=new DirectionalLight();
 let uniforms;
 const renderer={shadowMap:{},extensions:{has:()=>true},getPixelRatio:()=>1,setPixelRatio(){},
  getDrawingBufferSize:v=>v.set(1280,800),setRenderTarget(){},
  render(s){if(s!==scene)uniforms=s.children[0].material.uniforms}};
 const previous=globalThis.addEventListener;
 globalThis.addEventListener=()=>{};
 t.after(()=>{if(previous)globalThis.addEventListener=previous;else delete globalThis.addEventListener});
 const post=makePresentation(renderer,scene,camera);
 post.setQuality(renderOptions({...loadSettings(null),quality:'high'},false,0,1),sun);
 post.setLamps([{x:2,y:4,z:-3}]);
 post.setNight(1,true);post.render(0);
 assert.equal(uniforms.inCabin.value,true);
 assert.equal(uniforms.lampCount.value,1);
 post.setNight(1);post.render(.016);
 assert.equal(uniforms.inCabin.value,false);
 assert.equal(uniforms.lampCount.value,1);
 post.setNight(0,true);post.render(.032);
 assert.equal(uniforms.lampCount.value,0);
});

test('holding the view button looks back without switching cameras on release',()=>{
 let time=0,clicks=0;
 const button={setPointerCapture(){}},held=bindView(button,()=>clicks++,()=>true,()=>time);
 button.onpointerdown({button:0});time=100;assert.equal(held(),false);
 button.onpointerup();button.onclick({detail:1});assert.equal(clicks,1);
 button.onpointerdown({button:0});time=400;assert.equal(held(),true);
 button.onpointerup();button.onlostpointercapture();button.onclick({detail:1});
 assert.equal(held(),false);assert.equal(clicks,1);
 button.onpointerdown({button:0});button.onpointercancel();time=1000;assert.equal(held(),false);
 button.onclick({detail:0});assert.equal(clicks,2);
});
test('speed adds bounded chase lag; damping is stable across frame rates',()=>{
 const feel=createDriveFeel(new PerspectiveCamera());
 const idle=feel.follow(.02,true);
 assert.equal(feel.chase(.02,{driving:true,thirdPerson:true,speed:40,snap:true}),1.35);
 assert.ok(feel.follow(.02,true)<idle);
 for(const driving of [true,false]){
  const full=feel.follow(.02,driving),half=feel.follow(.01,driving);
  assert.ok(Math.abs(full-(1-(1-half)**2))<1e-8);
 }
});

test('body pitch follows weight transfer while reset clears lean and slide',()=>{
 const feel=createDriveFeel(new PerspectiveCamera());let pose;
 const car={drive:{acceleration:5,lateral:8},slip:.34,root:{userData:{setTilt:(p,r)=>pose=[p,r]}}};
 feel.updateCar(car,.1);assert.ok(pose[0]<0&&pose[1]>0);
 car.drive.acceleration=-10;feel.updateCar(car,.1);assert.ok(pose[0]>0);
 feel.resetCar(car);assert.equal(car.slip,0);assert.deepEqual(pose,[0,0]);
});

test('player FOV and camera shake settings survive chase updates',()=>{
 const camera=new PerspectiveCamera(),feel=createDriveFeel(camera);
 feel.configure({...loadSettings(null),fov:80,shake:'off'});
 feel.chase(.016,{driving:true,thirdPerson:true,speed:0,snap:true});
 assert.equal(camera.fov,80);
 feel.impact(18);feel.end(.016);assert.equal(camera.position.length(),0);
 feel.chase(.016,{driving:true,thirdPerson:true,speed:25,snap:true});assert.ok(camera.fov>80);
 feel.configure({...loadSettings(null),motion:'on',fov:68});
 feel.impact(15);feel.end(.016);assert.equal(camera.position.length(),0);
 feel.chase(.016,{driving:true,thirdPerson:true,speed:25,snap:true});assert.equal(camera.fov,68);
});

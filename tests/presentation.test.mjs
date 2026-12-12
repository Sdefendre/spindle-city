import test from 'node:test';
import assert from 'node:assert/strict';
import {DirectionalLight,PerspectiveCamera,Scene} from '../dist/vendor/three.module.js';
import {makePresentation} from '../dist/presentation.js';
import {createDriveFeel} from '../dist/drive-feel.js';
import {loadSettings,renderOptions} from '../dist/settings-core.js';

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

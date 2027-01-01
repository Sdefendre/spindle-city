import test from 'node:test';
import assert from 'node:assert/strict';
import {DirectionalLight,PerspectiveCamera,Scene} from '../dist/vendor/three.module.js';
import {adaptExposure,exposureTarget} from '../dist/eye-adaptation.js';
import {makePresentation} from '../dist/presentation.js';
import {loadSettings,renderOptions} from '../dist/settings-core.js';

test('the meter preserves typical afternoons and adjusts its neutral range at night',()=>{
 assert.equal(exposureTarget(.4,1),1);
 assert.equal(exposureTarget(.1,0),1);
 assert.ok(exposureTarget(.1,1)>1);
 assert.ok(exposureTarget(.4,0)<1);
 for(const day of [0,.25,.5,.75,1]){
  let previous=1.075;
  for(let i=0;i<=100;i++){
   const gain=exposureTarget(i/100,day);
   assert.ok(gain>=.88&&gain<=previous);
   previous=gain;
  }
 }
});

test('exposure closes quickly, recovers slowly and is independent of frame rate',()=>{
 const run=(target,fps)=>{
  let gain=1;
  for(let i=0;i<fps/2;i++)gain=adaptExposure(gain,target,1/fps);
  return gain;
 };
 assert.ok(run(.9,60)<.915);
 assert.ok(run(1.075,60)<1.03);
 for(const target of [.88,1.075]){
  assert.ok(Math.abs(run(target,30)-run(target,144))<1e-12);
 }
 assert.equal(adaptExposure(1,.88,-1),1);
 assert.equal(adaptExposure(1,.88,5),adaptExposure(1,.88,.1));
});

test('one outstanding read at most, no exposure feedback and no lingering gain on Mobile or post-off',async t=>{
 const scene=new Scene(),camera=new PerspectiveCamera(),sun=new DirectionalLight();
 globalThis.addEventListener=()=>{};
 t.after(()=>{delete globalThis.addEventListener});
 let reads=0,finish,exposure;
 const renderer={shadowMap:{},extensions:{has:()=>true},getPixelRatio:()=>1,
  getDrawingBufferSize:v=>v.set(800,600),setRenderTarget(){},
  render(s){if(s!==scene&&s.children[0].material.uniforms.exposure)exposure=s.children[0].material.uniforms.exposure.value},
  readRenderTargetPixelsAsync(target,x,y,w,h,pixels){
   reads++;
   return new Promise(resolve=>{finish=()=>resolve(pixels.fill(255))});
  }};
 const post=makePresentation(renderer,scene,camera),prefs=loadSettings(null);
 post.setAtmosphere({exposure:1.04,dayFactor:1});
 post.setQuality(renderOptions(prefs,false,0,1),sun);
 post.render(0);post.render(.25);
 assert.equal(reads,1);
 assert.equal(exposure,1.04);
 finish();await Promise.resolve();
 post.render(.3);post.render(.4);
 assert.equal(reads,2);
 assert.ok(exposure<1.04&&exposure>1.04*.88);
 finish();await Promise.resolve();
 post.render(.45);
 assert.equal(reads,2);
 post.setQuality(renderOptions(prefs,false,2,1),sun);
 post.render(1);
 assert.equal(exposure,1.04);
 post.setQuality(renderOptions({...prefs,post:'off'},false,0,1),sun);
 post.render(2);
 assert.equal(renderer.toneMappingExposure,1.04);
 assert.equal(reads,2);
});

test('a restored context can measure exposure while the lost readback is still pending',async t=>{
 const scene=new Scene(),camera=new PerspectiveCamera(),sun=new DirectionalLight();
 globalThis.addEventListener=()=>{};
 t.after(()=>{delete globalThis.addEventListener});
 const reads=[];
 const domElement=new EventTarget();
 const renderer={domElement,shadowMap:{},extensions:{has:()=>true},getPixelRatio:()=>1,
  getDrawingBufferSize:v=>v.set(800,600),setRenderTarget(){},render(){},
  readRenderTargetPixelsAsync(){
   return new Promise((resolve,reject)=>reads.push({resolve,reject}));
  }};
 const post=makePresentation(renderer,scene,camera);
 post.setQuality(renderOptions(loadSettings(null),false,0,1),sun);
 post.render(0,false);
 assert.equal(reads.length,0);
 post.render(.01);
 assert.equal(reads.length,1);

 domElement.dispatchEvent(new Event('webglcontextlost'));
 domElement.dispatchEvent(new Event('webglcontextrestored'));
 post.render(.1);
 assert.equal(reads.length,2);
 reads[0].reject(new Error('Lost GPU context'));
 reads[1].resolve();
 await Promise.resolve();
 post.render(.4);
 assert.equal(reads.length,3);
 reads[2].resolve();
});

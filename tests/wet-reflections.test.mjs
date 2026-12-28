import test from 'node:test';
import assert from 'node:assert/strict';
import {reflectionStrength} from '../dist/wet-reflections.js';
import {stepWeather} from '../dist/weather.js';
import {DirectionalLight,PerspectiveCamera,Scene} from '../dist/vendor/three.module.js';
import {makePresentation} from '../dist/presentation.js';
import {loadSettings,renderOptions} from '../dist/settings-core.js';

test('reflections fade continuously with standing water, including after rain stops',()=>{
 assert.equal(reflectionStrength(0),0);
 assert.equal(reflectionStrength(.08),0);
 assert.equal(reflectionStrength(.54),.5);
 assert.equal(reflectionStrength(1),1);
 const state=stepWeather(null,'rain');
 let previous=1;
 for(let i=1;i<=70;i++){
  stepWeather(state,'clear',1);
  const strength=reflectionStrength(state.wet);
  assert.ok(strength>=0&&strength<=previous);
  if(i===10){assert.ok(state.rain<.01);assert.ok(strength>.5)}
  previous=strength;
 }
 assert.equal(previous,0);
});

test('only wet High and Balanced HDR views trace reflections, even across Auto drops',t=>{
 const scene=new Scene(),camera=new PerspectiveCamera(),sun=new DirectionalLight();
 const prefs=loadSettings(null);
 globalThis.addEventListener=()=>{};
 t.after(()=>{delete globalThis.addEventListener});
 for(const hdr of [true,false]){
  let strength;
  const renderer={shadowMap:{},extensions:{has:()=>hdr},getPixelRatio:()=>1,
   getDrawingBufferSize:v=>v.set(800,600),setRenderTarget(){},
   render(s){if(s!==scene)strength=s.children[0].material.uniforms.wetStrength.value}};
  const post=makePresentation(renderer,scene,camera);
  post.setAtmosphere({wet:1});
  for(const drops of [0,1,2,1]){
   post.setQuality(renderOptions(prefs,false,drops,1),sun);
   post.render(0);
   assert.equal(strength,hdr&&drops<2?1:0);
  }
  post.setAtmosphere({wet:0});post.render(1);
  assert.equal(strength,0);
 }
});

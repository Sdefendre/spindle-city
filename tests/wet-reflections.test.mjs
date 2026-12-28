import test from 'node:test';
import assert from 'node:assert/strict';
import {reflectionStrength} from '../dist/wet-reflections.js';
import {makeRain,stepWeather} from '../dist/weather.js';
import {makeCharacter} from '../dist/character.js';
import {addStreetDetail} from '../dist/street-detail.js';
import {DirectionalLight,PerspectiveCamera,Scene,CustomBlending,SrcAlphaFactor,OneMinusSrcAlphaFactor,ZeroFactor,OneFactor} from '../dist/vendor/three.module.js';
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

test('contact shadows and rain blend their color without overwriting wet asphalt alpha',async t=>{
 globalThis.document={createElement:()=>({getContext:()=>({createRadialGradient:()=>({addColorStop(){}}),fillRect(){}})})};
 t.after(()=>{delete globalThis.document});
 const {makeCar}=await import('../dist/city3d.js');
 const scene=new Scene(),car=makeCar({scene}),person=makeCharacter(scene);
 makeRain(scene);
 const shadow=root=>root.children.find(o=>o.material?.transparent);
 for(const overlay of [shadow(car),shadow(person.root),scene.children.find(o=>o.isLineSegments),scene.children.find(o=>o.isPoints)]){
  const m=overlay.material;
  assert.ok(m.transparent&&!m.depthWrite);
  assert.equal(m.blending,CustomBlending);
  assert.deepEqual([m.blendSrc,m.blendDst],[SrcAlphaFactor,OneMinusSrcAlphaFactor]);
  assert.deepEqual([m.blendSrcAlpha,m.blendDstAlpha],[ZeroFactor,OneFactor]);
 }
});

test('translucent wires leave the depth and visible fraction of the road underneath',()=>{
 const scene=new Scene();
 const road={id:1,drive:true,name:'Main',type:'primary',width:18,p:[[0,0],[100,0]]};
 addStreetDetail(scene,{roads:[road],blocked:()=>false,nearestRoad:()=>({r:road,distance:0}),
  routePoint:(r,d)=>({x:d,y:0,angle:0})});
 const wire=scene.children.find(o=>o.isLineSegments).material;
 assert.ok(wire.transparent&&!wire.depthWrite);
 assert.equal(wire.blending,CustomBlending);
 assert.deepEqual([wire.blendSrcAlpha,wire.blendDstAlpha],[ZeroFactor,OneMinusSrcAlphaFactor]);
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

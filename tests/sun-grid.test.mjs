import test from 'node:test';
import assert from 'node:assert/strict';
import {Color,DirectionalLight,Fog,PerspectiveCamera,Scene,Vector2,Vector3} from '../dist/vendor/three.module.js';
import {initExtras} from '../dist/extras.js';
import {navOverlays} from '../dist/driving-view.js';
import {makePresentation} from '../dist/presentation.js';
import {solarCycle} from '../dist/sky.js';
import {makeSunGrid} from '../dist/sun-grid.js';

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);

// Run the game's sky and quality controls, then let Three build the actual shadow matrix.
function setup(t){
 const hud={time:{},clockCity:{}};
 const browser={location:{search:'?weather=clear'},localStorage:{getItem:()=>null},
  document:{getElementById:id=>hud[id]},addEventListener(){}};
 for(const [key,value] of Object.entries(browser)){
  const old=Object.getOwnPropertyDescriptor(globalThis,key);
  Object.defineProperty(globalThis,key,{value,configurable:true});
  t.after(()=>old?Object.defineProperty(globalThis,key,old):delete globalThis[key]);
 }
 const overlays=new Set(navOverlays);
 t.after(()=>{for(const draw of navOverlays)if(!overlays.has(draw))navOverlays.delete(draw)});
 const scene=new Scene(),sun=new DirectionalLight(),camera=new PerspectiveCamera();
 scene.fog=new Fog(0,10,1000);
 scene.add(sun,sun.target);
 const renderer={shadowMap:{},extensions:{has:()=>false},getPixelRatio:()=>1,render(){}};
 const presentation=makePresentation(renderer,scene,camera);
 const city={camera,glass:{},vehicleLight:{beam:new Vector2()},
  sky:{cover:{},sunPath:{value:new Vector3()},day:{},gold:{},horizon:{value:new Color()}}};
 const {state}=initExtras({scene,city,presentation,sun,config:{id:'test',name:'Test'},
  crowd:{pedestrians:[]},settings:{},quality:'high'});
 function quality(tier){
  presentation.setQuality({tier,ratio:1,far:900,shadows:true,post:false},sun);
 }
 quality('high');
 const {shadow}=sun,point=new Vector3(1308.34,0,1310.6);
 function render(position,hour=8.5){
  state.hour=hour;
  sun.target.position.copy(position);
  presentation.render(0);
  scene.updateMatrixWorld();
  shadow.updateMatrices(sun);
  const uv=point.clone().applyMatrix4(shadow.matrix);
  return new Vector2(uv.x,uv.y).multiply(shadow.mapSize);
 }
 return {sun,shadow,point,quality,render};
}

test('a fixed street point moves only by whole texels during a diagonal drive',t=>{
 const {point,render}=setup(t);
 const start=render(point);
 let moved=false;
 for(let i=1;i<=120;i++){
  const d=render(point.clone().addScaledVector(new Vector3(.0245,0,-.00345),i)).sub(start);
  close(d.x,Math.round(d.x));
  close(d.y,Math.round(d.y));
  if(d.length()>1)moved=true;
 }
 assert.ok(moved);
});

test('runtime tier, frustum, map aspect and zoom changes immediately use the new texel size',t=>{
 const {sun,point,shadow,quality,render}=setup(t);
 const c=shadow.camera;
 function checkStep(){
  render(point);
  const right=new Vector3().setFromMatrixColumn(c.matrixWorld,0);
  const up=new Vector3().setFromMatrixColumn(c.matrixWorld,1);
  const dx=(c.right-c.left)/c.zoom/shadow.mapSize.x,dy=(c.top-c.bottom)/c.zoom/shadow.mapSize.y;
  const centre=sun.target.position.clone();
  const start=render(centre);
  for(const [step,want] of [[.49,0],[.51,1],[-.51,-1]]){
   const d=render(centre.clone().addScaledVector(right,step*dx).addScaledVector(up,-step*dy)).sub(start);
   close(d.x,-want);
   close(d.y,want);
  }
 }
 for(const tier of ['high','balanced','mobile','high']){
  quality(tier);
  checkStep();
 }
 Object.assign(c,{left:-50,right:50,bottom:-30,top:30,zoom:1.25});
 c.updateProjectionMatrix();
 shadow.mapSize.set(1024,512);
 checkStep();
});

test('a vertical start and an exact reversal preserve a usable, upright grid',()=>{
 const sun=new DirectionalLight(),place=makeSunGrid(sun),up=sun.shadow.camera.up;
 const point=new Vector3(2000,0,3000);
 sun.target.position.copy(point);
 place(new Vector3(0,1,0));
 close(up.length(),1);
 const initial=up.clone();
 for(const y of [-1,1]){
  const direction=new Vector3(0,y,0);
  place(direction);
  close(up.dot(initial),1);
  close(up.dot(direction),0);
  close(sun.target.position.distanceTo(point),0);
 }
});

test('a slowly turning sun keeps the grid anchored near the player across town',t=>{
 const {sun,point,render}=setup(t);
 render(point);
 point.copy(sun.target.position);
 const start=render(point);
 for(let i=1;i<=120;i++){
  const d=render(point,8.5+i/3000).sub(start);
  close(d.length(),0);
  close(sun.target.position.distanceTo(point),0);
 }
});

test('sunrise and sunset reverse the light without rolling the map or displacing the player',t=>{
 const {sun,shadow,point,render}=setup(t);
 for(const horizon of [6,18]){
  let up,normal,centre;
  for(const hour of [horizon-.0001,horizon,horizon+.0001]){
   render(point,hour);
   const {x,y,z}=solarCycle(hour),dir=new Vector3(x,y,z);
   if(y<0)dir.negate();
   close(sun.position.clone().sub(sun.target.position).distanceTo(dir.multiplyScalar(125)),0);
   assert.ok(shadow.matrix.elements.every(Number.isFinite));
   const nextUp=new Vector3().setFromMatrixColumn(shadow.camera.matrixWorld,1);
   if(up)assert.ok(up.dot(nextUp)>.99999);
   if(centre)assert.ok(centre.distanceTo(sun.target.position)<.0001);
   else centre=sun.target.position.clone();
   up=nextUp;
   normal??=dir;
   if(hour>horizon)assert.ok(normal.dot(dir)<0);
  }
 }
});

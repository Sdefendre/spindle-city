import test from 'node:test';
import assert from 'node:assert/strict';
import {Color,DirectionalLight,Fog,PerspectiveCamera,Scene,Vector2,Vector3} from '../dist/vendor/three.module.js';
import {initExtras} from '../dist/extras.js';
import {navOverlays} from '../dist/driving-view.js';

// Four landmarks along one straight street, 300 map units apart.
const places=['North','Market','Harbor','Mill'].map((name,i)=>({name,x:i*300,y:0}));

function setup(t,player,list=places){
 const hud={time:{},clockCity:{}},listeners=[],toasts=[];
 const browser={location:{search:'?weather=clear'},localStorage:{getItem:()=>null,setItem(){}},
  document:{getElementById:id=>hud[id]},Element:class{},
  addEventListener(type,listener){if(type==='keydown')listeners.push(listener)}};
 for(const [key,value] of Object.entries(browser)){
  const old=Object.getOwnPropertyDescriptor(globalThis,key);
  Object.defineProperty(globalThis,key,{value,configurable:true});
  t.after(()=>old?Object.defineProperty(globalThis,key,old):delete globalThis[key]);
 }
 const overlays=new Set(navOverlays);
 t.after(()=>{for(const draw of navOverlays)if(!overlays.has(draw))navOverlays.delete(draw)});
 const scene=new Scene();
 scene.fog=new Fog(0,10,1000);
 const roads=[{drive:true,width:18,p:[[0,0],[300,0],[600,0],[900,0],[1200,0]]}];
 const game={scene,sun:new DirectionalLight(),config:{id:'test',name:'Test'},started:true,
  toast:message=>toasts.push(message),presentation:{render(){}},settings:{},quality:'high',
  crowd:{pedestrians:[]},S:2/3,player:{...player},places:list,
  city:{camera:new PerspectiveCamera(),glass:{},vehicleLight:{beam:new Vector2()},
   sky:{cover:{},sunPath:{value:new Vector3()},day:{},gold:{},horizon:{value:new Color()}}},
  Geo:{W:4000,H:4000,blocked:()=>false,roads,
   nearestRoad:x=>({r:roads[0],distance:0,x,y:0,angle:0})}};
 const extras=initExtras(game);
 // Press G and let the next frame run, as it does between two key presses.
 function next(){
  for(const listener of listeners)listener({key:'g',target:{}});
  extras.tick(.016);
  return extras.getTarget()?.label??'off';
 }
 return {game,extras,toasts,next};
}

test('G cycles through every landmark and then turns GPS off',t=>{
 const {next,toasts}=setup(t,{x:1200,y:0});
 assert.deepEqual([next(),next(),next(),next(),next(),next()],['North','Market','Harbor','Mill','off','North']);
 assert.equal(toasts[0],'GPS · North');
 assert.equal(toasts[4],'GPS off');
});

test('G moves past the landmark the player is standing at',t=>{
 const {next,toasts,extras}=setup(t,{x:605,y:0});
 assert.deepEqual([next(),next(),next()],['North','Market','Mill']);
 assert.ok(extras.getRoute()?.points.length>1,'the chosen landmark has a route');
 assert.equal(next(),'off');
 assert.ok(!toasts.some(message=>message.startsWith('Arrived')));
});

test('G skips the first and last landmarks when the player is already there',t=>{
 const {game,next}=setup(t,{x:0,y:0});
 assert.equal(next(),'Market');
 Object.assign(game.player,{x:900,y:0});
 assert.deepEqual([next(),next()],['Harbor','off']);
});

test('G turns GPS off when no other landmark is left to visit',t=>{
 const {next,toasts}=setup(t,{x:0,y:0},places.slice(0,1));
 assert.equal(next(),'off');
 assert.deepEqual(toasts,['GPS off']);
});

test('reaching the chosen landmark still announces arrival and restarts the cycle',t=>{
 const {game,extras,next,toasts}=setup(t,{x:1200,y:0});
 next();next();
 Object.assign(game.player,{x:310,y:0});
 extras.tick(.016);
 assert.equal(toasts.at(-1),'Arrived · Market');
 assert.equal(extras.getTarget(),null);
 assert.deepEqual([next(),next()],['North','Harbor']);
});

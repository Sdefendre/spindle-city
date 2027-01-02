import test from 'node:test';
import assert from 'node:assert/strict';
import {Color,DirectionalLight,Fog,PerspectiveCamera,Scene,Vector2,Vector3} from '../dist/vendor/three.module.js';
import {initExtras} from '../dist/extras.js';

// The GPS ribbon is rebuilt every two seconds while a route is active. Replacing
// the BufferAttribute each time makes Three allocate a fresh GPU buffer and only
// free the old one on geometry.dispose(), so a long drive leaked one buffer per
// refresh. The attribute must be reused instead.
function setup(t){
 const hud={time:{},clockCity:{}};
 const browser={location:{search:''},localStorage:{getItem:()=>null},addEventListener(){},
  document:{getElementById:id=>hud[id],addEventListener(){}}};
 for(const [key,value] of Object.entries(browser)){
  const old=Object.getOwnPropertyDescriptor(globalThis,key);
  Object.defineProperty(globalThis,key,{value,configurable:true});
  t.after(()=>old?Object.defineProperty(globalThis,key,old):delete globalThis[key]);
 }
 const scene=new Scene();
 scene.fog=new Fog(0,10,1000);
 // A single drivable street of many short segments so routes differ in length.
 const roads=[{drive:true,p:Array.from({length:21},(_,i)=>[i*30,0])}];
 const game={scene,sun:new DirectionalLight(),config:{id:'test',name:'Test'},
  presentation:{render(){}},settings:{},quality:'high',crowd:{pedestrians:[]},
  S:2/3,player:{x:0,y:0},places:[],
  city:{camera:new PerspectiveCamera(),glass:{},vehicleLight:{beam:new Vector2()},
   sky:{cover:{},sunPath:{value:new Vector3()},day:{},gold:{},horizon:{value:new Color()}}},
  Geo:{W:4000,H:4000,groundY:()=>0,inBuilding:()=>false,blocked:()=>false,roads,
   nearestRoad:()=>({r:roads[0],distance:0,x:0,y:0,angle:0,name:'Test'})}};
 const extras=initExtras(game);
 return {game,extras,scene};
}

test('an active GPS route reuses one position buffer across refreshes',t=>{
 const {extras,scene}=setup(t);
 const ribbon=scene.children.find(child=>child.isMesh&&child.renderOrder===2);
 assert.ok(ribbon,'the GPS ribbon mesh should exist');

 extras.setTarget({x:60,y:0,name:'Fixture'});
 const first=ribbon.geometry.getAttribute('position');
 assert.ok(first,'a route should create the position attribute');

 // Simulate the two-second rebuild the game performs while driving.
 const drawn=ribbon.geometry.drawRange.count;
 assert.ok(drawn>0,'the route should draw some vertices');
 for(let i=0;i<40;i++){
  extras.tick(0.1);
  const current=ribbon.geometry.getAttribute('position');
  assert.equal(current,first,'the same attribute must be reused, not replaced');
  assert.equal(ribbon.geometry.drawRange.count,drawn,'the drawn span must stay stable');
 }
 // The buffer is grown once and reused, so it can hold more than it draws.
 assert.ok(first.array.length>=drawn*3);
});

test('a longer route grows the buffer once and keeps drawing the whole ribbon',t=>{
 const {extras,scene}=setup(t);
 const ribbon=scene.children.find(child=>child.isMesh&&child.renderOrder===2);
 extras.setTarget({x:30,y:0,name:'Near'});
 const short=ribbon.geometry.getAttribute('position');
 const shortCount=ribbon.geometry.drawRange.count;
 assert.ok(shortCount>0);

 // A much longer route needs more vertices than the first allocation holds,
 // so the buffer grows instead of being reallocated on every refresh.
 extras.setTarget({x:600,y:0,name:'Far'});
 const grown=ribbon.geometry.getAttribute('position');
 const grownCount=ribbon.geometry.drawRange.count;
 assert.ok(grownCount>shortCount,'the longer route should draw more vertices');
 // And it is still one attribute, not one per refresh.
 for(let i=0;i<40;i++){
  extras.tick(0.1);
  assert.equal(ribbon.geometry.getAttribute('position'),grown);
 }
 assert.ok(grown.array.length>=short.array.length);
 assert.ok(grown.array.length>=grownCount*3);
});

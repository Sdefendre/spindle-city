import test from 'node:test';
import assert from 'node:assert/strict';
import {EVS} from '../dist/engine/fleet.js';
import {classes} from '../dist/vehicle-core.js';
import {driverView,steeringInput} from '../dist/cockpit-view.js';
import {wheelMatrix} from '../dist/engine/cockpit.js';
import {expandMesh} from '../dist/engine/modelfmt.js';
import {mat4,perspective,multiply,viewFromBasis,basis} from '../dist/engine/math.js';
import {drawDrivingDisplay,drawNavigation} from '../dist/driving-view.js';
import {pack} from './helpers/maps.mjs';

const vehicles=[...Object.keys(EVS).map(evId=>({evId})),...classes.map(spec=>({spec}))];
const apply=(m,[x,y,z])=>{const o=[0,1,2,3].map(r=>m[r]*x+m[4+r]*y+m[8+r]*z+m[12+r]);return o.slice(0,3).map(v=>v/o[3])};
function view(seat,aspect){
 const b=basis([0,0,0],[0,-Math.tan(seat.down),-1]);
 return multiply(mat4(),perspective(mat4(),68,aspect,.05,10),viewFromBasis(mat4(),[0,0,0],b.r,b.u,b.b));
}
const project=(vp,seat,wheel,p)=>{const q=apply(wheel,p);return apply(vp,[q[0]+seat.shift,q[1]-seat.back*.18,q[2]-seat.back])};

test('each body has an eye height and keeps its wheel in frame in portrait',()=>{
 const ids=new Set();
 for(const car of vehicles){
  const seat=driverView(car,1.6),mobile=driverView(car,390/844);
  assert.ok(seat.height>1&&seat.height<2);
  assert.equal(seat.id,mobile.id);
  ids.add(seat.id);
  assert.ok(mobile.back>seat.back);
  const vp=view(mobile,390/844),wheel=wheelMatrix(mat4(),pack('cabin-'+seat.id).wheel,0);
  for(const x of [-.18,.18])assert.ok(Math.abs(project(vp,mobile,wheel,[x,0,0])[0])<1,seat.id);
 }
 assert.equal(ids.size,vehicles.length);
});

test('the entire moving rim stays below the horizon and inside the driver view at full lock',()=>{
 for(const car of vehicles){
  const id=driverView(car,1.6).id,p=pack('cabin-'+id),mesh=expandMesh(p.views,'trim',p.mesh);
  const f=new Float32Array(mesh.vertices),u8=new Uint8Array(mesh.vertices),rim=[];
  for(let i=0;i<f.length/7;i++)if(u8[i*28+23]>0)rim.push([f[i*7],f[i*7+1],f[i*7+2]]);
  assert.ok(rim.length>50,id);
  for(const aspect of [1280/800,390/844]){
   const seat=driverView(car,aspect),vp=view(seat,aspect);
   for(const turn of [-1,-.5,0,.5,1]){
    const wheel=wheelMatrix(mat4(),p.wheel,-turn*1.08);
    for(const v of rim){
     const [x,y]=project(vp,seat,wheel,v);
     assert.ok(x>-1&&x<1&&y>-1&&y<0,`${id} aspect ${aspect} steer ${turn}`);
    }
   }
  }
 }
});

test('wheel turns in the commanded direction',()=>{
 const right=steeringInput(-.42);
 assert.equal(steeringInput(.42),-right);
 assert.equal(steeringInput(-2),1);
 // Steering right turns the rim clockwise as the driver sees it.
 const top=apply(wheelMatrix(mat4(),[0,0,0,0],-right),[0,.2,0]);
 assert.ok(top[0]>0);
});

test('the shared cabin has three mirrors and every trim has a screen',()=>{
 assert.equal(pack('cabin').mirrors.length,3);
 for(const car of vehicles)assert.ok(pack('cabin-'+driverView(car,1.6).id).screens.length>=1);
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


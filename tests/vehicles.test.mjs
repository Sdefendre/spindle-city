import test from 'node:test';
import assert from 'node:assert/strict';
import {EVS,savedEV,makeEV,makeCivilian,createFleetView} from '../dist/engine/fleet.js';
import {replaceEV} from '../dist/engine/features.js';
import {expandMesh} from '../dist/engine/modelfmt.js';
import {carModel} from '../dist/engine/models.js';
import {K} from '../dist/engine/layers.js';
import {hit,service,classes} from '../dist/vehicle-core.js';
import {fakeRenderer} from './helpers/fake-renderer.mjs';
import {pack,serveAssets} from './helpers/maps.mjs';

const atmo={light:[0,1,0],day:1,night:0,cloud:0};
const drawn=(view,cars,eye=[0,2,0])=>view.draw(cars,eye,.016,300,null,atmo).filter(b=>b.count);

test('every EV fits the driving footprint, with grounded wheels and lit lamps',()=>{
 for(const id of Object.keys(EVS)){
  const p=pack('ev-'+id),[x0,y0,z0,x1,y1,z1]=p.mesh.box;
  assert.ok(x1-x0<2.4&&z1-z0<5&&y1<2&&Math.abs(y0)<.02,id);
  const u8=new Uint8Array(expandMesh(p.views,'body',p.mesh).vertices),parts=new Set(),kinds=new Set();
  for(let i=0;i<u8.length;i+=28){parts.add(u8[i+23]);kinds.add(u8[i+27])}
  assert.deepEqual([...parts].sort(),[0,1,2,3,4],id);
  for(const k of [K.paint,K.tail,K.head])assert.ok(kinds.has(k),id);
  assert.ok(carModel(id).index.length>0);
 }
});

test('each civilian class has two models with a cheaper distant version',()=>{
 const {models}=pack('traffic');
 assert.equal(models.length,classes.length*2);
 for(const m of models){
  assert.ok(m.far.tris<m.near.tris/2,m.name);
  assert.ok(Math.abs(m.near.box[5]-m.near.box[2]-4.32)<.05,m.name);
 }
 assert.equal(new Set(Array.from({length:8},(_,i)=>makeCivilian(i).variant)).size,8);
});

test('the player EV draws at once and swaps to the baked body when it arrives',async t=>{
 const seen=serveAssets(t),view=createFleetView(fakeRenderer()),car=makeEV('y',{x:3,y:6,heading:1});
 const [stand]=drawn(view,[car]);
 assert.deepEqual(stand.items[0].slice(0,4),[2,.02,4,1]);
 assert.equal(seen.length,0,'nothing downloads before it is asked for');
 await Promise.all([view.loadEV('y'),view.loadEV('y')]);
 assert.equal(seen.length,1);
 const [real]=drawn(view,[car]);
 assert.notEqual(real,stand);assert.deepEqual(real.items[0].slice(0,4),[2,.02,4,1]);
 car.steer=.3;assert.equal(drawn(view,[car])[0].steer,.3,'front wheels follow the steering');
});

test('wheels roll forward and back, and damage dims paint until a garage respray',()=>{
 const view=createFleetView(fakeRenderer()),car=makeEV('y',{x:0,y:0,heading:0});
 const one=()=>drawn(view,[car])[0].items[0];
 const fresh=one();
 car.velocity=5;assert.ok(one()[11]>0);car.velocity=-10;assert.ok(one()[11]<0);car.velocity=0;
 car.root.userData.setBrake(1);assert.equal(one()[10],1);
 hit(car,22);assert.ok(one()[4]<fresh[4]);assert.equal(one()[10],0);
 service(car);assert.notDeepEqual(one().slice(4,7),fresh.slice(4,7));assert.equal(one()[10],1);
});

test('traffic uses distance LOD and shows garage changes',async t=>{
 serveAssets(t);
 const view=createFleetView(fakeRenderer()),car=Object.assign(makeCivilian(0),{x:0,y:0,heading:0});
 await view.loadTraffic();
 const [near]=drawn(view,[car]),[far]=drawn(view,[car],[0,2,150]);
 assert.ok(near.atlas&&far.mesh.index.length<near.mesh.index.length);
 assert.deepEqual(drawn(view,[car])[0].items[0].slice(4,7),[0,0,0]);
 car.paint=1;assert.notDeepEqual(drawn(view,[car])[0].items[0].slice(4,7),[0,0,0]);
 car.health=30;assert.ok(drawn(view,[car])[0].cond<1);
});

test('four EVs swap without losing driving state',()=>{
 const car=makeEV('y',{x:1,y:2,heading:3});car.velocity=7;
 for(const id of ['three','x','truck','y']){
  assert.ok(replaceEV(car,id));
  assert.deepEqual([car.evId,car.model,car.x,car.heading,car.velocity],[id,'Tesla '+EVS[id],1,3,7]);
 }
 assert.equal(replaceEV(car,'y'),false);assert.equal(replaceEV(car,'nope'),false);assert.equal(replaceEV(makeCivilian(0),'x'),false);
});

test('the selector falls back to Model Y if storage is missing or corrupt',t=>{
 const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 t.after(()=>{if(previous)Object.defineProperty(globalThis,'localStorage',previous);else delete globalThis.localStorage});
 for(const [value,expected] of [['three','three'],['truck','truck'],['toString','y'],[null,'y']]){
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>value}});
  assert.equal(savedEV(),expected);
 }
 Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw Error('disabled')}});
 assert.equal(savedEV(),'y');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BoxGeometry,Group,Vector3} from '../dist/vendor/three.module.js';
import {trafficModels,fitTrafficGeometry} from '../dist/traffic-models.js';
import {classes} from '../dist/vehicle-core.js';
import {assignWalkers,NPC_VARIANTS} from '../dist/npc-model.js';

function glb(path){
 const data=readFileSync(new URL('../dist/'+path,import.meta.url));
 assert.equal(data.readUInt32LE(8),data.length);
 const doc=JSON.parse(data.toString('utf8',20,20+data.readUInt32LE(12)));
 assert.ok(!doc.extensionsRequired?.length);
 assert.ok([...doc.buffers,...doc.images].every(obj=>!obj.uri));
 return doc;
}

test('each civilian class has two local single-mesh models that fit the chassis',()=>{
 for(const {name} of classes){
  assert.equal(trafficModels[name].length,2);
  for(const [key,w,h] of trafficModels[name]){
   const doc=glb('assets/models/traffic/'+key+'.glb');
   assert.equal(doc.meshes.length,1);
   const [part]=doc.meshes[0].primitives;
   assert.ok(doc.accessors[part.indices].count<=7500*3);
   const geo=fitTrafficGeometry(new BoxGeometry(4,2,8).translate(5,7,-1),w,h);
   const box=geo.boundingBox;
   assert.ok(box.getSize(new Vector3()).distanceTo(new Vector3(w,h,4.32))<.0001);
   assert.ok(box.getCenter(new Vector3()).distanceTo(new Vector3(0,h/2,0))<.0001);
  }
 }
 assert.throws(()=>fitTrafficGeometry(new BoxGeometry(0,1,2),2,1));
});

test('tevy pedestrians have independent skinning data and idle and walk tracks',()=>{
 for(const key of ['casualWalker','hiker','dogWalker','roadWorker']){
  const doc=glb(NPC_VARIANTS[key].src);
  assert.ok(doc.skins[0].joints.length>20);
  for(const name of ['idle','walk']){
   const clip=doc.animations.find(a=>a.name===name);
   assert.ok(clip.channels.some(c=>c.target.path==='rotation'&&doc.accessors[clip.samplers[c.sampler].input].count>1));
  }
 }
});

test('rig slots track nearby walkers, retain neighbors and restore displaced characters',()=>{
 const slots=[false,true,true].map(isRigged=>({rig:{root:new Group(),isRigged}}));
 const people=[0,10,100].map(x=>({x,y:0,scale:.95,c:{root:new Group()}}));
 const originals=people.map(p=>p.c);
 const sidewalk=new Group();
 sidewalk.add(...originals.map(c=>c.root));
 function update(x,limit){
  for(const p of people)p.c.root.visible=true;
  assignWalkers(slots,people,{x,y:0},limit);
 }
 update(0,2);
 const a=people[0].c,b=people[1].c;
 assert.equal(a,slots[1].rig);
 assert.equal(b,slots[2].rig);
 assert.equal(a.root.scale.x,.95);
 assert.deepEqual(originals.map(c=>c.root.parent),[null,null,sidewalk]);
 update(9,2);
 assert.equal(people[0].c,a);
 assert.equal(originals[0].root.parent,null);
 update(100,1);
 assert.equal(people[2].c,a);
 assert.equal(people[0].c,originals[0]);
 assert.equal(people[1].c,originals[1]);
 assert.deepEqual(originals.map(c=>c.root.parent),[sidewalk,sidewalk,null]);
 people[2].knocked=true;
 update(100,1);
 assert.equal(people[2].c,originals[2]);
 assert.equal(people[1].c,a);
 assignWalkers(slots,[],{x:0,y:0},0);
 assert.ok(people.every((p,i)=>p.c===originals[i]));
 assert.ok(originals.every(c=>c.root.parent===sidewalk));
});

test('garage changes reach textured traffic and reset when a car is recycled',async()=>{
 const {finish}=await import('../dist/garage.js');
 const {MeshStandardMaterial,Vector2}=await import('../dist/vendor/three.module.js');
 const paint=new MeshStandardMaterial(),tail=new MeshStandardMaterial({emissive:0xff0000});
 const state=new Vector2();
 paint.userData.trafficFinish={value:state};
 const car={root:{userData:{paint,tail}},health:30,paint:2};
 finish(car);
 assert.equal(state.x,1);
 assert.ok(state.y<.5);
 assert.equal(tail.emissive.r,0);
 car.health=100;car.paint=0;
 finish(car);
 assert.equal(state.x,0);
 assert.ok(Math.abs(state.y-1)<1e-12);
 assert.equal(tail.emissive.r,1);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {lampPosition,spatialIndex,swapFallbacks} from '../dist/street-assets.js';

test('nearby street instances follow the camera across cells and respect tier caps',()=>{
 const points=[-200,-64,-1,0,2,63,65,128,180].map(x=>({x,z:x/2}));
 const query=spatialIndex(points);
 for(const x of [-60,0,66,190,800]){
  const d=p=>(x-p.x)**2+p.z**2;
  const expected=points.filter(p=>d(p)<150**2).sort((a,b)=>d(a)-d(b)).slice(0,3);
  assert.deepEqual(query(x,0,150,3),expected);
 }
});

test('local street assets are self-contained and stay within triangle budgets',()=>{
 for(const [key,limit] of Object.entries({tree:16000,lamp:1100,cover:2300,entry:520,mill:1100,apartment:460})){
  const bytes=readFileSync(new URL('../dist/assets/models/street/'+key+'.glb',import.meta.url));
  assert.equal(bytes.toString('ascii',0,4),'glTF');
  assert.equal(bytes.readUInt32LE(8),bytes.length);
  const model=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
  assert.ok([...model.images,...model.buffers].every(a=>!a.uri));
  const triangles=model.meshes.flatMap(m=>m.primitives).reduce((n,p)=>n+model.accessors[p.indices].count/3,0);
  assert.ok(triangles>0&&triangles<=limit,key);
 }
});

test('historic lamps restore their distant meshes after cap, distance and tier changes',()=>{
 const sites=[0,20,200].map(x=>({x,z:0,visible:true,
  hide(){assert.equal(this.visible,true);this.visible=false},
  restore(){assert.equal(this.visible,false);this.visible=true}
 }));
 const nearby=spatialIndex(sites);
 let previous=new Set();
 for(const [x,radius,cap,expected] of [
  [0,142.8,1,[false,true,true]],
  [0,210,3,[false,false,false]],
  [200,142.8,1,[true,true,false]],
  [500,210,3,[true,true,true]]
 ]){
  previous=swapFallbacks(previous,nearby(x,0,radius,cap));
  assert.deepEqual(sites.map(s=>s.visible),expected);
 }
});

test('lamp emitters follow the visible fixture without replacing shared references',()=>{
 const site={x:10,z:5,ax:0,az:-1,hide(){},restore(){}};
 const light=site.emitter=lampPosition(site);
 const active=swapFallbacks(new Set(),[site]);
 assert.deepEqual(light,{x:10,y:3.36,z:5});
 swapFallbacks(active,[]);
 assert.deepEqual(light,{x:10,y:5.83,z:2.95});
});

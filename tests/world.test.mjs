import test from 'node:test';
import assert from 'node:assert/strict';
import {createHost,CORE_RADIUS} from '../dist/engine/worldhost.js';
import {createGeo,findPlaces,spawnPoint,S} from '../dist/engine/geo.js';
import {GROUND,PROPS} from '../dist/engine/layers.js';
import {STRIDE} from '../dist/engine/mesh.js';
import {asset,cities,coreMap} from './helpers/maps.mjs';

// Drives the worker-side host synchronously.
function host(){
 const queue=[],out=[];
 const send=createHost((msg,transfer)=>{
  assert.equal(new Set(transfer).size,transfer.length,'each buffer is transferred once');
  out.push(structuredClone(msg,{transfer}));
  if(msg.type==='chunk')queue.push(()=>send({type:'ack'}));
 },fn=>queue.push(fn));
 return {out,run(msg){send(msg);while(queue.length)queue.shift()();return out.splice(0)}};
}

function checkMesh(m){
 if(!m)return;
 const n=m.vertices.byteLength/STRIDE,f=new Float32Array(m.vertices);
 assert.ok(m.box.every(Number.isFinite));
 for(let i=0;i<n;i++)assert.ok(Number.isFinite(f[i*7]+f[i*7+1]+f[i*7+2]+f[i*7+3]+f[i*7+4]));
 assert.ok(m.index.every(i=>i<n));
}

for(const city of cities())test(city.name+' streams valid chunks nearest first and fills in the outer map',()=>{
 const geo=createGeo(coreMap(city.id)),spawn=spawnPoint(geo,city,findPlaces(geo,city)),h=host();
 const first=h.run({type:'init',bytes:asset('map-'+city.id),city:city.id,center:[spawn.x,spawn.y],radius:300});
 assert.equal(first[0].type,'layout');assert.equal(first.at(-1).type,'idle');
 const chunks=first.filter(m=>m.type==='chunk').map(m=>m.chunk);
 assert.ok(chunks.length>=4&&chunks.some(c=>c.shell));
 const d=c=>Math.hypot(c.x-spawn.x*S,c.z-spawn.y*S);
 assert.ok(d(chunks[0])<250);
 for(const c of chunks){
  [c.ground,c.shell,c.detail].forEach(checkMesh);
  assert.equal(c.ranges.length,GROUND.length*2);
  for(const k of Object.keys(c.props))assert.ok(PROPS.includes(k),k);
 }
 const inside=p=>Math.hypot(p.x/S-spawn.x,p.z/S-spawn.y)<CORE_RADIUS;
 assert.ok(first[0].colliders.length&&first[0].colliders.every(inside));
 const later=h.run({type:'outer',bytes:asset('map-'+city.id+'-outer'),city:city.id});
 assert.ok(later[0].outer&&!later[0].colliders.some(inside));
 const away=h.run({type:'focus',x:spawn.x*S+3000,z:spawn.y*S,radius:200,keep:800});
 assert.equal(away.filter(m=>m.type==='drop').length,chunks.length);
});

test('a corrupt map reports an init error',()=>{
 const [msg]=host().run({type:'init',bytes:new Uint8Array(20),city:'boston',center:[0,0],radius:100});
 assert.equal(msg.type,'error');assert.equal(msg.stage,'init');
});

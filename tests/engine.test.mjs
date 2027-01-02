import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,existsSync} from 'node:fs';
import {mat4,perspective,multiply,viewFromBasis,basis,frustum,boxVisible,sphereVisible,snapToTexels,cross,normalize} from '../dist/engine/math.js';
import {lighting,clockLabel,createClock} from '../dist/engine/atmosphere.js';
import {startScale,createScaler,BUDGETS} from '../dist/engine/quality.js';
import {createMesh,STRIDE} from '../dist/engine/mesh.js';
import {edgesOf,wall,addBuilding} from '../dist/engine/buildings.js';
import {readPack,gunzip} from '../dist/engine/pack.js';
import {loadAsset} from '../dist/engine/assets.js';
import {ASSETS} from '../dist/engine/manifest.js';
import {TIERS} from '../dist/engine/renderer.js';
import {SHADERS} from '../dist/engine/shaders.js';
import {K} from '../dist/engine/layers.js';
import {snapWaypoint} from '../dist/engine/features.js';
import {stepWeather} from '../dist/weather.js';
import {serveAssets,raw} from './helpers/maps.mjs';

const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];

test('a fixed street point moves only by whole shadow texels during a diagonal drive',()=>{
 const b=normalize([-.5,.6,.4]),r=normalize(cross([0,0,1],b)),u=cross(b,r);
 for(const size of [1024,1536,2048]){
  const texel=160/size,start=snapToTexels([1300,0,2700],r,u,texel);
  let moved=false;
  for(let i=1;i<=120;i++){
   const c=snapToTexels([1300+i*.0245,0,2700-i*.00345],r,u,texel);
   for(const axis of [r,u]){
    const d=(dot(c,axis)-dot(start,axis))/texel;
    assert.ok(Math.abs(d-Math.round(d))<1e-6);
    if(Math.abs(d)>=1)moved=true;
   }
  }
  assert.ok(moved);
 }
});

test('frustum culling keeps what is ahead and drops what is behind',()=>{
 const eye=[0,2,0],b=basis(eye,[0,2,-10]);
 const f=frustum(multiply(mat4(),perspective(mat4(),68,1.6,.15,500),viewFromBasis(mat4(),eye,b.r,b.u,b.b)));
 assert.ok(sphereVisible(f,0,2,-50,1));assert.ok(!sphereVisible(f,0,2,50,1));
 assert.ok(boxVisible(f,[-5,0,-100,5,10,-90]));assert.ok(!boxVisible(f,[-5,0,-900,5,10,-800]));
});

test('the clock resumes, migrates the legacy save and advances one hour per 50 seconds',()=>{
 const store=new Map([['spindle-extras-v1:boston',JSON.stringify({hour:9})]]);
 const storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
 const clock=createClock('boston',storage);
 assert.equal(clock.state.hour,9);assert.ok(store.has('spindle-clock-v1:boston'));
 clock.tick(50);assert.equal(clock.state.hour,10);
 clock.skip();assert.equal(clock.state.hour,13);
 assert.equal(createClock('x',null).state.hour,15.25);
 const atmo=lighting(15.25,stepWeather(null,'clear'),900);
 assert.deepEqual(clockLabel(15.25,'Fall River',atmo,'clear'),{time:'15:15',label:'FALL RIVER · DAYLIGHT · CLEAR'});
});

test('lighting stays finite all day in every weather',()=>{
 for(const w of ['clear','overcast','rain','fog'])for(let h=0;h<24;h+=.25){
  const a=lighting(h,stepWeather(null,w),700);
  assert.ok(Object.values(a).flat().every(Number.isFinite));
  assert.ok(a.light[1]>0&&a.far<=700);
 }
});

test('auto resolution drops quickly under heavy load and recovers slowly',()=>{
 assert.equal(startScale({software:false,width:1280,height:800,ratio:1}),1);
 assert.equal(startScale({software:true,width:1280,height:800,ratio:1}),.6,'starts at the floor instead of resizing at once');
 const s=createScaler(1,{min:.6});
 for(let i=0;i<60;i++)s.sample(16.7);
 assert.equal(s.scale,1);
 for(let i=0;i<10;i++)s.sample(100);
 assert.ok(s.scale<1);
 for(let i=0;i<100;i++)s.sample(200);
 assert.equal(s.scale,.6);
 for(let i=0;i<60;i++)s.sample(16);
 assert.equal(s.scale,.6);
 for(let i=0;i<20000;i++)s.sample(16);
 assert.equal(s.scale,1);
});

test('every rendering budget shrinks on lower presets',()=>{
 for(const table of [TIERS,BUDGETS])for(const k of Object.keys(table.high)){
  if(typeof table.high[k]!=='number')continue;
  const sign=['mirror','screen'].includes(k)?-1:1;
  assert.ok(sign*(table.high[k]-table.balanced[k])>=0&&sign*(table.balanced[k]-table.mobile[k])>=0,k);
 }
});

test('mesh buffers grow and keep valid indices',()=>{
 const m=createMesh(2);
 for(let i=0;i<50;i++)m.box(i,0,0,1,1,1);
 const out=m.finish(),n=out.vertices.byteLength/STRIDE;
 assert.equal(n,1000);assert.ok(out.index.every(i=>i<n));
 assert.deepEqual(out.box,[-.5,0,-.5,49.5,1,.5]);
});

test('wall textures read left to right for either footprint winding',()=>{
 const square=[[0,0],[10,0],[10,10],[0,10]];
 for(const p of [square,[...square].reverse()])for(const e of edgesOf(p)){
  assert.ok((e.a[0]-5)*e.nx+(e.a[1]-5)*e.nz>0,'normal points outward');
  const m=createMesh(4);wall(m,e,0,3,0,0,1,1);
  const f=new Float32Array(m.finish().vertices);
  const right=cross([-e.nx,0,-e.nz],[0,1,0]);
  const along=dot([f[7]-f[0],0,f[9]-f[2]],right);
  assert.ok(along*(f[10]-f[3])>0);
 }
});

test('shop signs are upright and read left to right',()=>{
 assert.match(SHADERS.build(['DETAIL'])[0],/vec4\(aUv\.x,1\.-aUv\.y,/);
 const p=[[1900,4000],[1940,4000],[1940,4030],[1900,4030]];
 for(const ring of [p,[...p].reverse()]){
  const d=createMesh(64);
  addBuilding(createMesh(64),d,{index:3,p:ring,box:{x:1900,y:4000,r:1940,b:4030}},{W:5000,H:6000},'fall-river',[]);
  const buf=d.finish().vertices,f=new Float32Array(buf),u8=new Uint8Array(buf),i8=new Int8Array(buf);
  let found=0;
  for(let i=0;i<buf.byteLength/STRIDE;i++){
   if(u8[i*STRIDE+27]!==K.sign)continue;
   const o=i*7,b=i*STRIDE;found++;
   assert.ok(f[o+15]>f[o+1]);
   assert.ok(1-f[o+18]<1-f[o+11],'the top of the sign samples the top of its text row');
   const right=cross([-i8[b+20],0,-i8[b+22]],[0,1,0]);
   assert.ok(dot([f[o+7]-f[o],0,f[o+9]-f[o+2]],right)*(f[o+10]-f[o+3])>0);
   i+=3;
  }
  assert.ok(found>=4);
 }
});

test('every manifest entry exists and no stale packs ship',()=>{
 const files=readdirSync(new URL('../dist/assets/pack/',import.meta.url)).map(f=>'assets/pack/'+f).sort();
 assert.deepEqual(Object.values(ASSETS).sort(),files);
});

test('asset packs reject corrupt data and plain bytes pass through gunzip',async()=>{
 assert.throws(()=>readPack(new Uint8Array(16)));
 const b=new Uint8Array([1,2,3]);assert.equal(await gunzip(b),b);
});

test('background downloads run two at a time and urgent ones jump the queue',async t=>{
 const seen=serveAssets(t);
 const names=['cabin-x','cabin-van','cabin-coupe','cabin-pickup'];
 const jobs=names.map(n=>loadAsset(n));
 assert.equal(seen.length,2);
 loadAsset('cabin-pickup',true);
 await Promise.all(jobs);
 assert.equal(seen[2],ASSETS['cabin-pickup']);
});

test('waypoints snap to a nearby road',()=>{
 const geo={nearestRoad:()=>({x:5,y:6,distance:10}),blocked:()=>false,safePoint:(x,y)=>({x,y})};
 assert.deepEqual(snapWaypoint(geo,{x:0,y:0}),{x:5,y:6});
 geo.nearestRoad=()=>({x:500,y:6,distance:400});
 assert.deepEqual(snapWaypoint(geo,{x:1,y:2}),{x:1,y:2});
});

test('shader sources build for every variant',()=>{
 for(const make of Object.values(SHADERS))for(const flags of [[],['NOSHADOW'],['LITE','WET','LAMPS']]){
  for(const src of make(flags)){assert.ok(src.startsWith('#version 300 es'));assert.doesNotMatch(src,/undefined|NaN/)}
 }
});

test('every relative import in the shipped game resolves',()=>{
 const root=new URL('../dist/',import.meta.url);
 for(const dir of ['','engine/'])for(const f of readdirSync(new URL(dir,root)).filter(f=>f.endsWith('.js'))){
  for(const [,dep] of raw(dir+f).toString().matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)){
   assert.ok(existsSync(new URL(dep,new URL(dir+f,root))),dir+f+' -> '+dep);
  }
 }
});

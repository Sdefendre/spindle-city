import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {gzipSync} from 'node:zlib';
import {compactBoston} from '../scripts/release/boston.mjs';
import {loadMap} from '../dist/load-map.js';

function decoded(script){
 const window={};
 runInNewContext(script,{window},{timeout:5000});
 return JSON.stringify(window.BOSTON_DATA);
}

test('Pages preserves every Boston field, path, vertex and ordering',()=>{
 const raw=readFileSync(new URL('../dist/assets/boston-map.js',import.meta.url),'utf8');
 const packed=compactBoston(raw);
 const original=decoded(raw),restored=decoded(packed);
 assert.ok(original&&original===restored,'decoded map differs from the generated source');
 assert.ok(gzipSync(packed).length<gzipSync(raw).length*.7);
});

test('the publisher rejects off-grid points instead of rounding a street',()=>{
 const small={roads:[{p:[[1.1,2.04]]}],buildings:[],areas:[],water:[],upper:[]};
 assert.throws(()=>compactBoston('window.BOSTON_DATA='+JSON.stringify(small)+';'),/grid/);
});

const fixture={city:'boston',width:123,height:456,roads:[],buildings:[]};
const city={id:'boston',name:'Boston',mapKey:'BOSTON_DATA',compactMap:'compact.js',mapAsset:'raw.js'};
test('preloaded, compact and local maps each initialize only once',async()=>{
 for(const variant of ['preloaded','compact','local']){
  const map={...fixture},globals={},requests=[];
  if(variant==='preloaded')globals.BOSTON_DATA=map;
  const target=variant==='local'?{...city,compactMap:undefined}:city;
  const load=async src=>{requests.push(src);globals.BOSTON_DATA=map};
  assert.equal(await loadMap(target,globals,load),map);
  assert.equal(await loadMap(target,globals,load),map);
  assert.deepEqual(requests,variant==='preloaded'?[]:[variant==='local'?'raw.js':'compact.js']);
 }
});

test('a stale or empty compact response falls back to the original',async()=>{
 for(const empty of [true,false]){
  const globals={},requests=[];
  const map=await loadMap(city,globals,async src=>{
   requests.push(src);
   if(src==='raw.js')globals.BOSTON_DATA={...fixture};
   else if(!empty)throw Error('404');
  });
  assert.deepEqual(requests,['compact.js','raw.js']);
  assert.equal(map.city,'boston');
 }
 await assert.rejects(loadMap(city,{},async()=>{}),/Missing map data/);
});

test('wrong-city or incomplete scripts cannot replace the Boston map',async()=>{
 for(const bad of [{...fixture,city:'new-bedford'},{city:'boston'}]){
  const globals={};
  const map=await loadMap(city,globals,async src=>{
   globals.BOSTON_DATA=src==='raw.js'?fixture:bad;
  });
  assert.equal(map,fixture);
 }
});

test('the original unlabelled Fall River map remains usable',async()=>{
 const data={...fixture,city:undefined};
 assert.equal(await loadMap({id:'fall-river',mapKey:'CITY_DATA'},{CITY_DATA:data}),data);
});

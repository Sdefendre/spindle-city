import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {gzipSync} from 'node:zlib';
import {compactCityMap} from '../scripts/release/compact-map.mjs';
import {loadMap,prepareCity} from '../dist/load-map.js';

function decoded(script,mapKey='BOSTON_DATA'){
 const window={};
 runInNewContext(script,{window},{timeout:5000});
 return JSON.stringify(window[mapKey]);
}

for(const [asset,mapKey] of [['boston-map.js','BOSTON_DATA'],['city-map.js','CITY_DATA'],['new-bedford-map.js','NEW_BEDFORD_DATA']]){
 test('Pages preserves every field, path, vertex and ordering in '+asset,()=>{
  const raw=readFileSync(new URL('../dist/assets/'+asset,import.meta.url),'utf8');
  const packed=compactCityMap(raw);
  const original=decoded(raw,mapKey);
  assert.ok(original&&original===decoded(packed,mapKey),'decoded map differs from the generated source');
  assert.ok(gzipSync(packed).length<gzipSync(raw).length*.7);
 });
}

test('the publisher rejects off-grid points instead of rounding a street',()=>{
 const small={roads:[{p:[[1.1,2.04]]}],buildings:[],areas:[],water:[],upper:[]};
 assert.throws(()=>compactCityMap('window.BOSTON_DATA='+JSON.stringify(small)+';'),/grid/);
});

test('Boston road IDs preserve original order, suffixes, types and literal exceptions',()=>{
 const roads=[
  {type:'primary',id:'42',p:[[.1,2]]},
  {p:[],id:'75-1',type:'trunk'},
  {id:'075',p:[[1,2]]},
  {id:'75-02',p:[]},
  {name:'Unmapped',p:[]},
  {id:'75-ramp',p:[]},
  {id:75,p:[]},
  {id:'9007199254740993',p:[]},
  {id:'536870986',p:[]},
  {id:'2147483648',p:[]},
  {id:'74',p:[]},
  {id:'',p:[]},
  {id:null,p:[]},
  {id:'0',p:[]},
 ];
 const map={roads,buildings:[],areas:[],water:[]};
 const packed=compactCityMap('window.BOSTON_DATA='+JSON.stringify(map)+';');
 assert.match(packed,/function restoreRoadIds/);
 assert.equal(decoded(packed),JSON.stringify(map));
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

function retryFixture(){
 const entries=new Map();
 const sessionStorage={
  getItem:key=>entries.get(key)??null,
  setItem:(key,value)=>entries.set(key,value),
  removeItem:key=>entries.delete(key),
 };
 const location={href:'https://game.example/?city=boston&weather=rain#park'};
 return {entries,sessionStorage,location};
}

test('a retry during a pending compact map takes the raw path once in the next document',async()=>{
 const {entries,sessionStorage,location}=retryFixture();
 const old={sessionStorage,location},compact=Promise.withResolvers();
 const first=loadMap(city,old,()=>compact.promise);
 old.useRawMapOnRetry();
 assert.equal(entries.size,1);
 const requests=[];
 async function open(){
  const globals={sessionStorage,location};
  const result=await loadMap(city,globals,async src=>{requests.push(src);globals.BOSTON_DATA=fixture});
  assert.equal(result,fixture);
 }
 await open();
 assert.equal(entries.size,0);
 await open();
 assert.deepEqual(requests,[city.mapAsset,city.compactMap]);
 old.BOSTON_DATA=fixture;
 compact.resolve();
 assert.equal(await first,fixture);
 assert.equal(old.useRawMapOnRetry,undefined);
});

test('a second retry during the raw map stays raw instead of returning to the stalled compact map',async()=>{
 const {entries,sessionStorage,location}=retryFixture();
 const first={sessionStorage,location};
 loadMap(city,first,()=>new Promise(()=>{}));
 await Promise.resolve();
 first.useRawMapOnRetry();
 assert.equal(entries.size,1);

 // The raw map is still loading when the player presses Retry again.
 const requests=[],raw=Promise.withResolvers();
 const second={sessionStorage,location};
 const pending=loadMap(city,second,src=>{requests.push(src);return raw.promise});
 await Promise.resolve();
 assert.deepEqual(requests,[city.mapAsset]);
 assert.equal(typeof second.useRawMapOnRetry,'function');
 second.useRawMapOnRetry();
 assert.equal(entries.size,1);

 // The next document must also skip the stalled compact URL.
 const again=[];
 const third={sessionStorage,location};
 const result=loadMap(city,third,async src=>{again.push(src);third.BOSTON_DATA=fixture});
 assert.deepEqual(again,[city.mapAsset]);
 assert.equal(await result,fixture);
 assert.equal(entries.size,0);

 raw.resolve();
 second.BOSTON_DATA=fixture;
 assert.equal(await pending,fixture);
});

test('a retry marker cannot skip a changed city, address, or compact hash',async()=>{
 for(const [target,changedLocation] of [
  [{...city,id:'new-bedford'},null],
  [city,{href:'https://game.example/?city=boston&weather=clear'}],
  [{...city,compactMap:'new-compact.js'},null],
 ]){
  const {entries,sessionStorage,location}=retryFixture();
  const old={sessionStorage,location};
  const first=loadMap(city,old,async()=>{old.BOSTON_DATA=fixture});
  old.useRawMapOnRetry();
  assert.equal(await first,fixture);
  const globals={sessionStorage,location:changedLocation??location};
  const requests=[];
  const result=await loadMap(target,globals,async src=>{
   requests.push(src);globals.BOSTON_DATA={...fixture,city:target.id};
  });
  assert.equal(result.city,target.id);
  assert.deepEqual(requests,[target.compactMap]);
  assert.equal(entries.size,0);
 }
});

test('a compact failure clears the retry hint before the ordinary raw fallback',async()=>{
 const globals={get sessionStorage(){throw Error('Storage denied')}};
 const compact=Promise.withResolvers(),raw=Promise.withResolvers();
 const first=loadMap(city,globals,src=>src===city.compactMap?compact.promise:raw.promise);
 assert.doesNotThrow(globals.useRawMapOnRetry);
 compact.reject(Error('Missing compact file'));
 await Promise.resolve();
 assert.equal(globals.useRawMapOnRetry,undefined);
 globals.BOSTON_DATA=fixture;
 raw.resolve();
 assert.equal(await first,fixture);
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

test('interleaved map shapes preserve field order, empty layers and scaled trees',()=>{
 const map={roads:[{name:'A',p:[[1,3]]},{p:[],oneway:'no'},{name:'B',p:[[.1,0]]}],
  buildings:[],upper:[],areas:[],water:[],trees:[[1.1,4,2.27],[3.2,1,1.84]]};
 const pack=()=>compactCityMap('window.BOSTON_DATA='+JSON.stringify(map)+';');
 assert.equal(decoded(pack()),JSON.stringify(map));
 map.trees[1].push(4);
 assert.throws(pack,/scaled tree/);
 map.trees=[[3.14,2,1]];
 assert.throws(pack,/grid/);
});

test('closing points and predicted fourth corners preserve exact coordinate streams',()=>{
 const map={
  roads:[{p:[[4.5,3],[4.1,3.2],[4.5,3]]}],
  buildings:[
   {p:[[-.1,7.2],[3.3,7.2],[3.3,7.2],[-.1,7.2],[-.1,7.2]],detail:true},
   {p:[[12.3,-1.2],[18.4,-2.6],[19.1,4.4],[11.5,3.1]],detail:false},
   {p:[]},
   {p:[[4,2],[1.5,2],[3.7,2.5]]},
  ],
  upper:[{p:[[6.3,1.1],[6.3,1.1]]},{p:[[.1,1.3],[3.2,1.4],[3.3,6],[.4,6.1]]}],
  areas:[{p:[[.3,.7],[1.1,4],[.3,.7]]}],water:[{p:[[0,4]]}],trees:[[1.1,4,2.27],[.9,4.5,1.4]],
 };
 const pack=()=>compactCityMap('window.CITY_DATA='+JSON.stringify(map)+';');
 const window={};
 runInNewContext(pack(),{window},{timeout:5000});
 assert.equal(JSON.stringify(window.CITY_DATA),JSON.stringify(map));
 const ring=window.CITY_DATA.buildings[0].p;
 assert.notStrictEqual(ring[0],ring.at(-1));
 map.areas[0].p[2].push(4);
 assert.throws(pack,/2D map path/);
});

test('early city preparation and local boot reuse the selected map and geography',async()=>{
 const requests=[],indexed=[];
 const globals={createGeography:data=>{indexed.push(data);return {data}}};
 const load=async src=>{
  requests.push(src);
  if(src===city.compactMap)throw Error('retired script');
  globals.BOSTON_DATA=fixture;
 };
 await prepareCity(city,globals,load);
 await prepareCity(city,globals,load);
 assert.deepEqual(requests,[city.compactMap,city.mapAsset]);
 assert.deepEqual(indexed,[fixture]);
 assert.equal(globals.CITY_DATA,fixture);
 assert.equal(globals.Geo.data,fixture);
});

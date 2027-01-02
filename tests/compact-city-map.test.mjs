import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {loadMap,prepareCity} from '../dist/load-map.js';
import {encodeMap,decodeMap,splitMap,splitIndices} from '../dist/engine/mapcodec.js';
import {ASSETS} from '../dist/engine/manifest.js';
import {loadCity,loadOuter} from '../dist/engine/citymap.js';
import {createGeo,findPlaces,spawnPoint} from '../dist/engine/geo.js';
import {cities,coreMap,outerMap,sourceMap,bytes,raw} from './helpers/maps.mjs';

const roundTrip=map=>decodeMap(encodeMap(map));
const plain=v=>JSON.parse(JSON.stringify(v));

for(const city of cities()){
 test('the baked '+city.name+' map preserves every road, footprint and landmark',()=>{
  const source=sourceMap(city),core=coreMap(city.id),outer=outerMap(city.id),ids=splitIndices(core.split);
  for(const key of ['roads','upper','areas','water','streams','coast','trees'])assert.deepEqual(plain(core[key]??null),plain(source[key]??null),key);
  const merged=[];
  core.buildings.forEach((b,i)=>merged[ids.core[i]]=b);outer.buildings.forEach((b,i)=>merged[ids.outer[i]]=b);
  assert.equal(merged.length,source.buildings.length);
  assert.deepEqual(plain(merged),plain(source.buildings));
  // Startup needs only the core, and it is much smaller than the source script.
  assert.ok(raw(ASSETS['map-'+city.id]).length<gzipSync(raw(city.mapAsset)).length*.6);
  const full=createGeo(source),part=createGeo(core,ids.core);
  const a=findPlaces(full,city),b=findPlaces(part,city);
  assert.equal(a.length,city.places.length);
  assert.deepEqual(b,a);
  assert.deepEqual(spawnPoint(part,city,b),spawnPoint(full,city,a));
  for(const name of city.tours)if(full.buildings.some(x=>x.name===name))assert.ok(part.buildings.some(x=>x.name===name),name);
 });
}

test('the encoder rejects off-grid points instead of rounding a street',()=>{
 assert.throws(()=>encodeMap({roads:[{p:[[1.1,2.04]]}],buildings:[]}),/decimal/);
});

test('road IDs preserve original order, suffixes, types and literal exceptions',()=>{
 const roads=[
  {type:'primary',id:'42',p:[[.1,2]]},
  {p:[],id:'75-1',type:'trunk'},
  {id:'075',p:[[1,2]]},
  {id:'75-02',p:[]},
  {name:'Unmapped',p:[]},
  {id:75,p:[]},
  {id:'9007199254740993',p:[]},
  {id:'',p:[]},
  {id:null,p:[]},
 ];
 assert.deepEqual(roundTrip({roads,buildings:[]}),{roads,buildings:[]});
 const numeric=[{id:'42',p:[]},{id:'2147483648',p:[]},{id:'7',p:[]}];
 assert.deepEqual(roundTrip({roads:numeric,buildings:[]}).roads,numeric);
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

test('interleaved map shapes preserve fields, empty layers and scaled trees',()=>{
 const map={roads:[{name:'A',p:[[1,3]]},{p:[],oneway:'no'},{name:'B',p:[[.1,0]]}],
  buildings:[],upper:[],areas:[],water:[],trees:[[1.1,4,2.27],[3.2,1,1.84]]};
 assert.deepEqual(roundTrip(map),map);
});

test('closing points and predicted fourth corners preserve exact coordinate streams',()=>{
 const map={
  roads:[{p:[[4.5,3],[4.1,3.2],[4.5,3],[9,9],[12.5,1]]}],
  buildings:[
   {p:[[-.1,7.2],[3.3,7.2],[3.3,7.2],[-.1,7.2],[-.1,7.2]],detail:true},
   {p:[[12.3,-1.2],[18.4,-2.6],[19.1,4.4],[11.5,3.1]],detail:false},
   {p:[]},
   {p:[[4,2],[1.5,2],[3.7,2.5]]},
  ],
  upper:[{p:[[6.3,1.1],[6.3,1.1]]},{p:[[.1,1.3],[3.2,1.4],[3.3,6],[.4,6.1]]}],
  areas:[{p:[[.3,.7],[1.1,4],[.3,.7]]}],water:[{p:[[0,4]]}],coast:[[[1,2],[3,4]]],
 };
 const out=roundTrip(map);
 assert.deepEqual(out,map);
 const ring=out.buildings[0].p;
 assert.notStrictEqual(ring[0],ring.at(-1));
});

test('truncated or foreign map bytes are rejected',()=>{
 const good=encodeMap({width:1,height:1,roads:[{id:'1',p:[[1,2],[3,4],[5,6]]}],buildings:[]});
 assert.throws(()=>decodeMap(good.subarray(0,good.length-6)));
 assert.throws(()=>decodeMap(new TextEncoder().encode('<html>not found</html>')));
});

test('splitting keeps named landmarks in the core and remembers original order',()=>{
 const b=(x,name)=>({p:[[x,0]],...(name?{name}:{})});
 const {core,outer}=splitMap({city:'boston',width:9,height:9,roads:[],buildings:[b(500),b(5),b(900,'Hall'),b(800)]},[0,0],100,['Hall']);
 assert.equal(core.buildings.length,2);assert.equal(outer.buildings.length,2);
 assert.deepEqual(splitIndices(core.split),{core:[1,2],outer:[0,3]});
});

test('the game loads the baked core, streams the rest, and falls back to the source map',async()=>{
 const city=cities().find(c=>c.id==='new-bedford'),get=async f=>bytes(f);
 const {geo}=await loadCity({...city},{},get);
 const core=geo.buildings.length;
 assert.ok(await loadOuter(city,geo,get));
 assert.ok(geo.buildings.length>core);
 const requests=[];
 const fallback=await loadCity({...city},{},async f=>{requests.push(f);if(f.endsWith('.bin'))throw Error('404');return bytes(f)});
 assert.deepEqual(requests,[ASSETS['map-new-bedford'],city.mapAsset]);
 assert.equal(fallback.geo.buildings.length,geo.buildings.length);
 assert.equal(await loadOuter(city,fallback.geo,get),null);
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

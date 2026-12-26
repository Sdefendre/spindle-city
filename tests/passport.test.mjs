import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {discoveryKey,discoveries,discoveryNotice,progress} from '../dist/passport.js';
import {terrainSampler} from '../dist/navigation-terrain.js';

globalThis.window={};
await import('../dist/cities.js');
await import('../dist/assets/boston-map.js');
const {fallRiver,newBedford,boston}=window.CITY_CONFIGS,data=window.BOSTON_DATA;
delete globalThis.window;

test('a passport respects existing city saves and ignores duplicates, unknown places and invalid data',()=>{
 const records=new Map();
 const storage={getItem:key=>records.get(key)};
 records.set('spindle-city-real-map-v2',JSON.stringify({found:['Battleship Cove','Battleship Cove','Faneuil Hall']}));
 records.set('spindle-city-real-map-v3:new-bedford',JSON.stringify({found:["Seamen's Bethel"]}));
 assert.deepEqual([...discoveries(fallRiver,storage)],['Battleship Cove']);
 assert.deepEqual([...discoveries(newBedford,storage)],["Seamen's Bethel"]);
 assert.equal(discoveries(boston,storage).size,0);
 records.set(discoveryKey(boston),'{');
 assert.equal(discoveries(boston,storage).size,0);
 records.set(discoveryKey(boston),'{"found":true}');
 assert.equal(discoveries(boston,storage).size,0);
 assert.equal(discoveries(boston,{getItem(){throw Error()}}).size,0);
});

test('a stamp requires the five tour stops, even with both bonus discoveries',()=>{
 for(const city of [fallRiver,newBedford,boston]){
  const names=city.places.map(([name])=>name),found=new Set(names.slice(1));
  assert.equal(progress(city,found).count,4);
  assert.equal(progress(city,found).stamped,false);
  found.add(names[0]);
  assert.equal(progress(city,found).stamped,true);
  assert.match(discoveryNotice(city,found,names[0]),/stamp earned/);
  assert.doesNotMatch(discoveryNotice(city,found,names[6]),/stamp earned/);
  found.clear();
  assert.equal(progress(city,found).count,0);
 }
});

test('Boston matches the OpenCities tour, with elevated sections outside the collision layer',()=>{
 const source=JSON.parse(readFileSync(new URL('../dist/assets/boston-map-source.json',import.meta.url)));
 assert.deepEqual(progress(boston,new Set()).tour,source.tour);
 assert.equal(data.city,boston.id);
 assert.ok(data.buildings.some(b=>b.heightMeters>150));
 assert.ok(data.buildings.some(b=>b.name==='Massachusetts State House'&&b.roof===2));
 assert.ok(data.upper.length&&data.upper.every(b=>b.base>=3&&b.heightMeters>b.base));
 assert.ok(data.buildings.every(b=>!b.base&&b.p.length>=3));
 assert.ok(data.trees.length&&data.trees.every(([x,z,s])=>x>0&&z>0&&x*1.5<data.width&&z*1.5<data.height&&s>0));
 const sample=terrainSampler(data.elevation,data.width,data.height);
 assert.equal(typeof sample,'function');
 assert.ok(sample(...data.pois.find(p=>p.name==='Massachusetts State House').p)>sample(...data.pois.find(p=>p.name==='USS Constitution').p));
});

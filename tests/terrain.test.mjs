import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {terrainSampler,routeProfile,updateTerrainPanel} from '../dist/navigation-terrain.js';

test('northwest origin, bilinear interpolation, edge clamping and unavailable grids',()=>{
 const g={cols:2,rows:2,values:[0,10,20,30]};
 const h=terrainSampler(g,100,200);
 assert.equal(h(-3,-1),0);
 assert.equal(h(50,100),15);
 assert.equal(h(110,210),30);
 assert.equal(h(0,200),20);
 for(const bad of [null,{}, {...g,values:[1]}, {...g,values:[0,1,2,NaN]}]){
  assert.equal(terrainSampler(bad,100,200),null);
 }
});

test('both city grids match their declared coverage and elevation ranges',()=>{
 const grids=JSON.parse(readFileSync(new URL('../dist/assets/navigation-elevation.json',import.meta.url)));
 for(const name of ['fall-river','new-bedford']){
  const g=grids[name], h=terrainSampler(g,100,100);
  assert.equal(h(0,0),g.values[0]);
  assert.equal(h(100,100),g.values.at(-1));
  assert.equal(Math.min(...g.values),g.min);
  assert.equal(Math.max(...g.values),g.max);
 }
});

test('route distances include ends and tolerate repeated points',()=>{
 const p=[0,0,1,10,10].map(x=>({x,y:0}));
 assert.deepEqual(routeProfile(p,x=>x,3),[0,5,10]);
 assert.deepEqual(routeProfile(p.slice(0,2),x=>x),[]);
 assert.deepEqual(routeProfile(null,x=>x),[]);
});

test('profile shows remaining route, includes player elevation and clears on cancel',()=>{
 const nodes={strong:{},span:{},svg:{style:{},querySelector:()=>({setAttribute(){}})}};
 const panel={querySelector:key=>nodes[key]},geo={elevation:x=>x},player={x:10,y:0};
 const route={points:[{x:100,y:0},{x:0,y:0}],index:1};
 updateTerrainPanel(panel,geo,player,route,'km/h');
 assert.equal(nodes.span.textContent,'Route peak 10 m');
 updateTerrainPanel(panel,geo,player,null,'mph');
 assert.equal(nodes.strong.textContent,'33 ft');
 assert.equal(nodes.svg.style.display,'none');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {network} from '../dist/traffic-core.js';
import {createFleet} from '../dist/lanes.js';
import {updateTraffic} from '../dist/traffic.js';

// Same drivable widths as geography.js, without the canvas / building queries.
globalThis.window={};
await import('../dist/assets/city-map.js');
const widths={motorway:29,motorway_link:18,trunk:28,trunk_link:18,primary:26,secondary:23,tertiary:21,residential:18,unclassified:18,living_street:15,service:12};
const roads=window.CITY_DATA.roads.filter(r=>widths[r.type]).map(r=>({...r,drive:true,width:widths[r.type]}));
delete globalThis.window;
const Geo={roads,blocked:()=>false},signals=network(Geo).junctions.filter(j=>j.signal);
for(const seed of [1,2,3,4,5,6])test(`Fall River: no 30s gridlock over two minutes, seed ${seed}`,t=>{
 let state=seed*7919+13;
 const rand=()=>((state=(state*1664525+1013904223)>>>0)/4294967296);
 const j=signals[Math.floor(rand()*signals.length)],player={x:j.x+30,y:j.y+30};
 const cars=[],fleet=createFleet(Geo,cars,()=>({root:{userData:{}}}),rand);
 fleet(player,'high',0);assert.equal(cars.length,45);
 const dt=1/60;let longest=0,time=0;
 for(let i=1;i<=120*60;i++){
  time+=dt;fleet(player,'high',dt);updateTraffic(Geo,cars,player,null,dt,[],time);
  for(const c of cars){
   if(!Number.isFinite(c.x+c.y+c.v))assert.fail('non-finite car state');
   if(c.waiting<=longest||(c.x-player.x)**2+(c.y-player.y)**2>=220**2)continue;
   longest=c.waiting;
   if(longest>30)assert.fail(`stuck at ${i*dt}s on ${c.route.name}, blocker ${typeof c.blocker==='string'?c.blocker:'car'}, pass ${!!c.pass}`);
  }
 }
 assert.ok(longest>0);t.diagnostic(`Longest nearby wait ${longest.toFixed(2)}s`);
});

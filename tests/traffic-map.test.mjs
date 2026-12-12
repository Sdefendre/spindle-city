import test from 'node:test';
import assert from 'node:assert/strict';
import {network} from '../dist/traffic-core.js';
import {createFleet} from '../dist/lanes.js';
import {updateTraffic} from '../dist/traffic.js';

// Same drivable widths as geography.js, without the canvas / building queries.
globalThis.window={};
await import('../dist/assets/city-map.js');
await import('../dist/assets/new-bedford-map.js');
const cities={'Fall River':window.CITY_DATA,'New Bedford':window.NEW_BEDFORD_DATA};
delete globalThis.window;
const widths={motorway:29,motorway_link:18,trunk:28,trunk_link:18,primary:26,secondary:23,tertiary:21,residential:18,unclassified:18,living_street:15,service:12};
for(const [city,data] of Object.entries(cities)){
 const roads=data.roads.filter(r=>widths[r.type]).map(r=>({...r,drive:true,width:widths[r.type]}));
 const Geo={roads,blocked:()=>false},junctions=network(Geo).junctions,signals=junctions.filter(j=>j.signal);
 for(const seed of [1,2,3,4,5,6])simulate(seed);
 simulate(1,'distant');simulate(2,'offscreen');simulate(1,'visible');
 // Run both the reviewer's (+30,+30) repro and the exact junction center.
 for(const offset of [30,0]){
  if(city==='Fall River'){
   simulate(34,null,'signal',offset);
   simulate(15,null,'stop',offset);
  }else simulate(9,null,'stop',offset);
 }
 function simulate(seed,wreck,kind,offset=30){
  const seconds=kind?300:120;
  const location=kind?` at ${kind} +${offset},+${offset}`:'';
  test(`${city}: no 30s gridlock in ${seconds}s, seed ${seed}${location}${wreck?` with ${wreck} wreck in box`:''}`,t=>{
   let state=kind?seed*104729+7:seed*7919+13;
   const rand=()=>((state=(state*1664525+1013904223)>>>0)/4294967296);
   const pool=kind==='stop'?junctions.filter(j=>!j.signal):signals;
   const j=pool[Math.floor(rand()*pool.length)],player={x:j.x+(wreck==='distant'?90:offset),y:j.y+offset};
   // Face east only for the offscreen case. The other queues remain in view.
   const offscreen=c=>wreck==='offscreen'&&c.x<player.x-10;
   const obstacle={x:j.x,y:j.y,v:0,parked:true,destroyed:true},cars=wreck?[obstacle]:[];
   const fleet=createFleet(Geo,cars,()=>({root:{userData:{}}}),rand);
   fleet(player,'high',0);assert.equal(cars.length,wreck?46:45);
   const dt=1/60;let longest=0,time=0,blocked=false;
   for(let i=1;i<=seconds*60;i++){
    time+=dt;fleet(player,'high',dt,null,offscreen);updateTraffic(Geo,cars,player,null,dt,[],time);
    for(const c of cars){
     if(c.parked)continue;
     if(!Number.isFinite(c.x+c.y+c.v))assert.fail('non-finite car state');
     if(c.blocker===obstacle&&c.waiting>3)blocked=true;
     // The visible lane must still yield to its physical obstacle. Count
     // every other wait, including any cross traffic held by the box.
     if(wreck==='visible'){
      let front=c;
      for(let n=0;n<cars.length&&typeof front.blocker==='object'&&front.blocker;n++)front=front.blocker;
      if(front===obstacle)continue;
     }
     if(c.waiting<=longest||(c.x-player.x)**2+(c.y-player.y)**2>=220**2)continue;
     longest=c.waiting;
     if(longest>30)assert.fail(`stuck at ${time.toFixed(1)}s on ${c.route.name}, blocker ${c.blocker===obstacle?'wreck':typeof c.blocker==='string'?c.blocker:'car'}, pass ${!!c.pass}`);
    }
   }
   if(wreck)assert.ok(blocked&&cars.includes(obstacle),'traffic encountered the stationary wreck');
   assert.ok(longest>0);t.diagnostic(`Longest nearby wait ${longest.toFixed(2)}s`);
  });
 }
}

import test from 'node:test';
import assert from 'node:assert/strict';
import {routeCue,formatDistance} from '../dist/route-guide.js';

test('route cues skip straight nodes and use the actual next turn in screen coordinates',()=>{
 const player={x:0,y:0};
 const points=[player,{x:30,y:0},{x:150,y:0},{x:150,y:150}];
 assert.equal(routeCue({points,index:1},player,'km/h'),'Right in 100 m');
 points[3].y=-150;
 assert.equal(routeCue({points,index:2},{x:149,y:0},'mph'),'Left now');
 assert.equal(routeCue({points,index:3},points[2],'mph'),'330 ft to go');
 assert.equal(routeCue({points,index:4},points[3],'mph'),'Arriving');
 assert.equal(formatDistance(1609.344,'mph'),'1.0 mi');
 assert.equal(formatDistance(2400,'km/h'),'2.4 km');
});

import {assistedMotion} from '../dist/route-guide.js';
test('assistance accelerates gradually, anticipates a corner and stops without overshoot',()=>{
 const points=[{x:0,y:0},{x:80,y:0},{x:80,y:60}];
 for(const fps of [20,60,120]){
  const route={points,index:1},p={x:0,y:0};let speed=0,braking=false;
  for(let i=0;i<fps*30&&route.index<3;i++){
   const goal=points[route.index];
   if(Math.hypot(p.x-goal.x,p.y-goal.y)<.35){
    if(route.index===1)assert.ok(speed<4);
    route.index++;continue;
   }
   const v=assistedMotion(route,p,speed,1/fps);
   assert.ok(v.velocity<=speed+2.601/fps);
   braking||=v.braking;
   p.x+=v.x;p.y+=v.y;speed=v.velocity;
   assert.ok(p.x<=80.001&&p.y<=60.001);
  }
  assert.equal(route.index,3);assert.ok(braking&&speed<1.5);
 }
});

import {planRoadRoute} from '../dist/route-planner.js';
test('landmark approach stops on a reachable street while precise missions reject disconnected roads',()=>{
 const roads=[[[0,0],[120,0]],[[120,90],[210,90]]].map(p=>({p,width:10,drive:true,type:'residential'}));
 const geo={roads,nearestRoad:(x,y)=>({r:roads[y?1:0],distance:0})};
 const start={x:1,y:0},end={x:120,y:90};
 assert.equal(planRoadRoute(geo,start,end),null);
 const route=planRoadRoute(geo,start,end,{approach:true});
 assert.deepEqual(route.points.at(-1),{x:120,y:0});
 assert.equal(route.walk,60);
});

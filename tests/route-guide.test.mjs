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

import {planRoadRoute,roadGraph} from '../dist/route-planner.js';
test('landmark approach stops on a reachable street while precise missions reject disconnected roads',()=>{
 const roads=[[[0,0],[120,0]],[[120,90],[210,90]]].map(p=>({p,width:10,drive:true,type:'residential'}));
 const geo={roads,nearestRoad:(x,y)=>({r:roads[y?1:0],distance:0})};
 const start={x:1,y:0},end={x:120,y:90};
 assert.equal(planRoadRoute(geo,start,end),null);
 const route=planRoadRoute(geo,start,end,{approach:true});
 assert.deepEqual(route.points.at(-1),{x:120,y:0});
 assert.equal(route.walk,60);
});

import {bypassObstacle} from '../dist/route-guide.js';

test('landmark navigation routes around a building and preserves the shared directed graph',()=>{
 const roads=[[[0,0],[10,0],[40,0],[50,0]],[[10,0],[10,20],[40,20],[40,0]]]
  .map(p=>({p,width:10,drive:true,oneway:'yes',type:'residential'}));
 const geo={roads,nearestRoad:()=>({r:roads[0],distance:0}),blocked:(x,y)=>x>18&&x<32&&y<5};
 const start={x:2,y:0},end={x:48,y:0};
 const route=planRoadRoute(geo,start,end,{approach:true});
 assert.equal(route.distance,86);
 assert.equal(route.points.at(-1).x,48);
 assert.equal(planRoadRoute(geo,start,end).distance,46);
});

test('a waterfront stop ends on dry ground before the first blocked segment',()=>{
 const road={p:[[0,0],[40,0],[100,0]],width:10,drive:true,type:'residential'};
 const geo={roads:[road],nearestRoad:()=>({r:road,distance:0}),blocked:x=>x>=30};
 const route=planRoadRoute(geo,{x:0,y:0},{x:95,y:0},{approach:true});
 const stop=route.points.at(-1);
 assert.ok(stop.x>20&&stop.x<29);
 assert.equal(route.distance,stop.x);
 assert.equal(route.walk,(95-stop.x)/1.5);
});

test('local bypass rejoins beyond a post and refuses a full road closure',()=>{
 const player={x:0,y:0},end={x:35,y:0},route={points:[player,end],index:1};
 const roadAt=(x,y)=>({r:{width:12},distance:Math.abs(y)});
 assert.equal(bypassObstacle(route,player,x=>x>=2&&x<=5,roadAt),false);
 assert.deepEqual(route.points,[player,end]);
 assert.equal(bypassObstacle(route,player,(x,y)=>Math.hypot(x-3,y)<2,roadAt),true);
 assert.equal(route.points.at(-1),end);
 assert.ok(route.points[1].y!==0);
});

test('a blocked first connection can be avoided via the opposite endpoint of a two-way road',()=>{
 const roads=[[[0,0],[20,0],[100,0],[600,0]],[[0,0],[0,20],[20,20],[20,0]]]
  .map(p=>({p,width:10,drive:true,type:'residential'}));
 const geo={roads,nearestRoad:()=>({r:roads[0],distance:0}),blocked:(x,y)=>Math.hypot(x-10,y)<2};
 const route=planRoadRoute(geo,{x:2,y:0},{x:590,y:0},{approach:true});
 assert.deepEqual(route.points.slice(0,3),[{x:2,y:0},{x:0,y:0},{x:0,y:20}]);
 assert.equal(route.distance,632);
});

test('equal-cost forks keep their tie order across retries and later independent searches',()=>{
 const roads=[[[0,0],[10,0]],[[10,0],[20,10],[30,0]],[[10,0],[20,-10],[30,0]],[[30,0],[40,0]]]
  .map(p=>({p,width:10,drive:true,oneway:'yes',type:'residential'}));
 let blocked=false,lookups=0;
 const geo={roads,nearestRoad:x=>{lookups++;return {r:x<10?roads[0]:roads[3],distance:0}},
  blocked:(x,y)=>blocked&&Math.hypot(x-16,y-6)<1};
 const start={x:2,y:0},end={x:38,y:0},options={approach:true};
 const first=planRoadRoute(geo,start,end,options);
 assert.deepEqual(first.points[2],{x:20,y:10});
 blocked=true;lookups=0;
 const detour=planRoadRoute(geo,start,end,options);
 assert.deepEqual(detour.points[2],{x:20,y:-10});
 assert.equal(detour.distance,first.distance);
 assert.equal(lookups,2);
 assert.equal(planRoadRoute(geo,end,start),null);
 blocked=false;
 assert.deepEqual(planRoadRoute(geo,start,end,options),first);
});

test('fallback uses discovery order and cannot inherit a previous destination or predecessor',()=>{
 const roads=[[[0,0],[20,0]],[[10,100],[30,100]]].map(p=>({p,width:10,drive:true,type:'residential'}));
 const geo={roads,nearestRoad:(x,y)=>({r:roads[y?1:0],distance:0})};
 const a={x:10,y:0},b={x:10,y:100};
 assert.equal(planRoadRoute(geo,a,b),null);
 const first=planRoadRoute(geo,a,b,{approach:true});
 assert.deepEqual(first.points,[a,{x:20,y:0}]);
 assert.equal(first.distance,10);
 assert.deepEqual(planRoadRoute(geo,b,a,{approach:true}).points,[b]);
 assert.deepEqual(planRoadRoute(geo,a,b,{approach:true}),first);
});

test('vertex zero remains usable and routing leaves live traffic edges intact',()=>{
 const roads=[[[0,0],[30,0]],[[-30,0],[0,0]],[[50,0],[60,0]]]
  .map(p=>({p,width:10,drive:true,type:'residential',oneway:'yes'}));
 const geo={roads,nearestRoad:x=>({r:roads[x<0?1:x<40?0:2],distance:0})};
 const a={x:-15,y:0},zero={x:0,y:0},b={x:10,y:0},c={x:55,y:0};
 const graph=roadGraph(geo),nodes=[...graph.values()],edge=nodes[0].edges[0];
 nodes.forEach((node,i)=>assert.equal(node.index,i));
 edge.junction={signal:true};
 assert.deepEqual(planRoadRoute(geo,a,b),{distance:25,points:[a,zero,b]});
 assert.deepEqual(planRoadRoute(geo,a,zero),{distance:15,points:[a,zero]});
 assert.equal(planRoadRoute(geo,zero,c),null);
 assert.deepEqual(planRoadRoute(geo,a,b),{distance:25,points:[a,zero,b]});
 assert.equal(roadGraph(geo),graph);
 assert.equal(nodes[0].edges[0],edge);
 assert.equal(edge.junction.signal,true);
});

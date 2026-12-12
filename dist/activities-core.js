import {sampleRoute,trimRoute,deliveryTime,checkpointTime} from './mission-data.js';

// The two-way sprint runs with the mapped direction; the fare heads back.
// Cargo gets a separate one-way street. Trim both ends clear of intersections.
const streets={'fall-river':['9102437','9101542'],'new-bedford':['312240453','9082681']};
function course(road){
 const points=road.p.map(([x,y])=>({x,y}));
 const path=trimRoute(trimRoute(points,25).reverse(),25).reverse();
 const length=path.slice(1).reduce((n,p,i)=>n+Math.hypot(p.x-path[i].x,p.y-path[i].y),0);
 return {path,length,start:path[0],end:path.at(-1),name:road.name};
}
export function buildActivities(city,roads,shop){
 const pair=streets[city]?.map(id=>roads.find(r=>r.id===id));
 if(!pair?.every(Boolean))return [];
 const [run,cargo]=pair.map(course),car={mode:'vehicle',radius:14,failOnExitVehicle:0};
 const defs=[
  {id:'taxi',title:'Last Bus Home',kind:'Taxi fare',intro:'Missed my ride. A quick, smooth trip earns a tip.',passText:'Passenger dropped off.',
   distance:run.length,objectives:[{...car,type:'deliver',pickup:run.end,drop:run.start,stop:true,timeLimit:deliveryTime(run.length),
    pickupText:`Stop for the rider on ${run.name}`,dropText:'Stop at the destination'}]},
  {id:'trial',title:run.name+' Sprint',kind:'Time trial',intro:'The clock starts at the first gate.',passText:'Finish line crossed.',
   objectives:[{...car,type:'goto',target:run.start,text:'Drive into the start gate'},
    {...car,type:'checkpoints',points:sampleRoute(run.path,105,10),text:'Clear the gates in order',timeLimit:checkpointTime(run.length)}]},
  {id:'fragile',title:'Kiln to Counter',kind:'Fragile freight',intro:'Fresh ceramics. Every five points of damage cost a second.',passText:'The order arrived in one piece.',
   objectives:[{...car,type:'deliver',pickup:cargo.start,drop:cargo.end,timeLimit:checkpointTime(cargo.length),penalty:.2,
    pickupText:`Collect ceramics on ${cargo.name}`,dropText:'Deliver ceramics · hits cost time'}]},
  {id:'escape',title:'Quiet Return',kind:'Getaway',intro:'Lose the tail, then head for the garage.',passText:'Back under cover.',
   objectives:[{...car,type:'escape',target:shop,timeLimit:180,text:'Lose the heat and reach the garage'}]}
 ];
 return defs.map(d=>({...d,activity:true}));
}
export function score(d,r){
 const tip=d.id==='taxi'?Math.max(0,Math.round((d.objectives[0].timeLimit-r.split)*1.5-r.damage*2)):0;
 return {tip,reward:d.id==='taxi'?Math.round(35+d.distance*.09)+tip:({trial:90,fragile:145,escape:180})[d.id]};
}
export function leaderboard(raw,time){
 let list;try{list=JSON.parse(raw)}catch{}
 if(!Array.isArray(list))list=[];
 return [...list,time].filter(t=>Number.isFinite(t)&&t>0).sort((a,b)=>a-b).slice(0,5);
}

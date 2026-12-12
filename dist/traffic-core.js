import {roadGraph} from './route-planner.js';

export const density={mobile:{cars:16,people:10,heads:12},balanced:{cars:28,people:16,heads:24},high:{cars:45,people:24,heads:40}};
const cache=new WeakMap();
// Map units, not metres. Arms point out of the junction, including on one-way streets.
export function network(Geo){
 if(cache.has(Geo))return cache.get(Geo);
 const edges=[],junctions=[],crossings=new Map(),arms=new Map();
 const add=(a,b,road,incoming)=>{
  if(!arms.has(a))arms.set(a,new Map());
  const list=arms.get(a);
  if(!list.has(b))list.set(b,{road,angle:Math.atan2(b.x-a.x,b.y-a.y)});
  if(incoming)list.get(b).incoming=incoming;
 };
 for(const a of roadGraph(Geo).values())for(const e of a.edges){
  if(/motorway|service/.test(e.road.type))continue;
  e.dx=(e.to.x-a.x)/e.cost;e.dy=(e.to.y-a.y)/e.cost;edges.push(e);
  add(a,e.to,e.road);add(e.to,a,e.road,e);
 }
 for(const [node,list] of arms){
  if(list.size<3)continue;
  const entries=[...list.values()].sort((a,b)=>b.road.width-a.road.width);
  const j={x:node.x,y:node.y,arms:entries,offset:Math.floor(Math.abs(node.x+node.y))%22,
   signal:entries[0].road.width>=21,half:entries[0].road.width/2};
  junctions.push(j);
  for(const arm of entries){
   arm.axis=Number(Math.abs(Math.cos(arm.angle-entries[0].angle))<.707);
   if(arm.incoming){arm.incoming.junction=j;arm.incoming.axis=arm.axis}
   if(!crossings.has(arm.road))crossings.set(arm.road,new Map());
   crossings.get(arm.road).set(node.key,j);
  }
 }
 const result={edges,junctions,crossings};cache.set(Geo,result);return result;
}

export function chooseExit(edge,roll){
 const ways=edge.to.edges.filter(e=>e.dx!=null&&e.to!==edge.from);
 if(!ways.length)return edge.to.edges.find(e=>e.to===edge.from&&e.dx!=null);
 const dot=e=>e.dx*edge.dx+e.dy*edge.dy;
 ways.sort((a,b)=>dot(b)-dot(a));
 return ways.length===1||roll<.65?ways[0]:ways[1+Math.floor((roll-.65)/.35*(ways.length-1))];
}

// Nine seconds of green, one amber, one all-red before the other axis releases.
export function aspect(j,axis,seconds){
 if(!j.signal)return 'stop';
 const t=(seconds+j.offset+axis*11)%22;
 return t<9?'green':t<10?'amber':'red';
}
export const mayEnter=(color,occupied,stopped)=>!occupied&&(color==='green'||color==='stop'&&stopped>=.75);
// A walker already in the road should finish crossing, never freeze in a lane.
export function curbWait(person,crossings,cars,time){
 if(!crossings)return false;
 for(const {j,pos,axis} of crossings){
  const distance=(pos-person.pos)*person.direction-j.half;
  if(distance<.6||distance>2)continue;
  if(j.signal&&aspect(j,axis,time)!=='green')return true;
  for(const c of cars){
   const speed=c.velocity??c.v??0;if(Math.abs(speed)<2)continue;
   const dx=j.x-c.x,dy=j.y-c.y;
   if(dx*dx+dy*dy<(j.half+Math.abs(speed)*2.4)**2&&(dx*Math.sin(c.heading)+dy*Math.cos(c.heading))*speed>0)return true;
  }
 }
 return false;
}
export const walkReaction=(metres,speed,stars)=>metres<32&&stars>=2||metres<14&&Math.abs(speed)>9;

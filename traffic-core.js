import {roadGraph} from './route-planner.js';

export const density={mobile:{cars:16,people:10,heads:12,signs:42},balanced:{cars:28,people:16,heads:24,signs:84},high:{cars:45,people:24,heads:40,signs:140}};
export function nearestFirst(actors,player){
 const distance=a=>(a.x-player.x)**2+(a.y-player.y)**2;
 return actors.sort((a,b)=>distance(a)-distance(b));
}
const cache=new WeakMap();
const usable=e=>e.dx!=null&&!e.deadEnd;
// Map units beyond the box: 5.2 m stopping gap + 1.45 setback, and rear clearance.
export const stopOffset=5.2*1.5+1.45,exitOffset=5;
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
   if(arm.incoming)arm.incoming.junction=j;
   if(!crossings.has(arm.road))crossings.set(arm.road,new Map());
   crossings.get(arm.road).set(node.key,j);
  }
 }
 // A driver needs room to clear one box before stopping for the next.
 // Trace short connecting roads (including intervening shape points) once.
 for(const j of junctions)j.group=[j];
 for(const j of junctions){
  const node=j.arms.find(a=>a.incoming)?.incoming.to;if(!node)continue;
  for(let next of node.edges){
   if(next.dx==null)continue;
   let distance=next.cost;
   while(!next.junction&&distance<j.half+30){
    const onward=next.to.edges.find(e=>e.dx!=null&&e.to!==next.from);
    if(!onward)break;
    next=onward;distance+=next.cost;
   }
   const other=next.junction;
   if(!other||j.group===other.group||distance>=j.half+other.half+stopOffset+exitOffset)continue;
   for(const member of other.group){member.group=j.group;j.group.push(member)}
  }
 }
 for(const j of junctions){
  const anchor=j.group[0];j.offset=anchor.offset;
  for(const arm of j.arms){
   arm.axis=Number(Math.abs(Math.cos(arm.angle-anchor.arms[0].angle))<.707);
   if(arm.incoming)arm.incoming.axis=arm.axis;
  }
 }
 // Propagate one-way sinks back through shape points once per map. Keep
 // the graph intact for player routes, crossings and legal U-turns.
 let changed;
 do{
  changed=false;
  for(const e of edges)if(!e.deadEnd&&!e.to.edges.some(usable)){
   e.deadEnd=true;changed=true;
  }
 }while(changed);
 const result={edges:edges.filter(usable),junctions,crossings};cache.set(Geo,result);return result;
}

export function chooseExit(edge,roll){
 const ways=edge.to.edges.filter(e=>usable(e)&&e.to!==edge.from);
 if(!ways.length)return edge.to.edges.find(e=>e.to===edge.from&&usable(e));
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

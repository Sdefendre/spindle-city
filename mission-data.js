// The three starter missions, written as data. buildMissions() turns them into concrete
// objectives for the current city using its mapped landmarks (places) and a road
// route planner, so every start point and target sits on a reachable road.
// Pure: the caller passes places, a snap-to-road function and a route planner.

export const STARTERS=[
 {id:'morning-edition',title:'Morning Edition',kind:'Timed delivery',reward:250,unlocked:true,unlocks:['harbor-lights'],
  intro:'The print shop ran late. Grab today’s bundle and get it across downtown before the café opens.',
  passText:'Papers on the counter, coffee on the house.',
  places:{'fall-river':['Fall River City Hall','Lizzie Borden House','Battleship Cove'],'new-bedford':['New Bedford City Hall','U.S. Custom House','State Pier']}},
 {id:'harbor-lights',title:'Harbor Lights',kind:'Checkpoint drive',reward:400,unlocks:['field-notes'],
  intro:'A photographer wants the waterfront lit by headlights. Hit every checkpoint before the light changes.',
  passText:'Every frame in focus. The waterfront never looked better.',
  places:{'fall-river':['Fall River Heritage State Park','Battleship Cove'],'new-bedford':['New Bedford Fishing Heritage Center','State Pier','New Bedford Whaling Museum']}},
 {id:'field-notes',title:'Field Notes',kind:'On-foot scouting',reward:300,unlocks:[],
  intro:'The city guide needs fresh notes. Walk to two landmarks, hold still for a clean shot, then find a ride.',
  passText:'Notes filed. The guide goes to print next week.',
  places:{'fall-river':['Lizzie Borden House','Fall River City Hall'],'new-bedford':["Seamen's Bethel",'New Bedford Whaling Museum','Custom House Square Park']}}
];

const M=1.5; // map units per metre
// Timers: a fair pace with slack, so keyboard and touch players both make it.
export const deliveryTime=units=>Math.round(units/M/6.5+30);
export const checkpointTime=units=>Math.round(units/M/8.5+25);

// Pick named places for this city, falling back to other places so any city config works.
export function pickPlaces(places,names,count){
 const byName=new Map(places.map(p=>[p.name,p])),out=[];
 for(const n of names||[]){const p=byName.get(n);if(p&&!out.includes(p))out.push(p)}
 for(const p of places){if(out.length>=count)break;if(!out.includes(p))out.push(p)}
 return out.slice(0,count);
}

// Evenly spaced points along a polyline (route.points), skipping the very start.
export function sampleRoute(points,spacing,max){
 const out=[];if(!points?.length)return out;let acc=0;
 for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],len=Math.hypot(b.x-a.x,b.y-a.y);let t=spacing-acc;
  while(t<=len){out.push({x:a.x+(b.x-a.x)*t/len,y:a.y+(b.y-a.y)*t/len});t+=spacing}acc=(acc+len)%spacing}
 const end=points[points.length-1];
 if(!out.length||Math.hypot(out[out.length-1].x-end.x,out[out.length-1].y-end.y)>spacing*.4)out.push({x:end.x,y:end.y});
 else out[out.length-1]={x:end.x,y:end.y};
 if(out.length<=max)return out;
 const step=(out.length-1)/(max-1);return Array.from({length:max},(_,i)=>out[Math.round(i*step)]);
}

// Cut `back` map units off the end of a route, so finish lines sit on the approach road
// instead of the very end of a mapped street (often a dead end, plaza or pier gate).
export function trimRoute(points,back){
 if(!points?.length||back<=0)return points||[];let left=back;
 for(let i=points.length-1;i>0;i--){const a=points[i-1],b=points[i],len=Math.hypot(b.x-a.x,b.y-a.y);
  if(len>=left){const t=(len-left)/len;return [...points.slice(0,i),{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t}]}left-=len}
 return [points[0]];
}
const APPROACH=120;

// snap(place) -> {x,y} on a drivable road; plan(a,b) -> {points,distance}|null
export function buildMissions(cityId,places,snap,plan){
 const at=p=>({...snap(p),name:p.name}),out=[];
 for(const s of STARTERS){
  const need=s.places[cityId]?.length||3,ps=pickPlaces(places,s.places[cityId],need);if(ps.length<2)continue;
  const base={id:s.id,title:s.title,kind:s.kind,reward:s.reward,unlocked:!!s.unlocked,unlocks:s.unlocks,intro:s.intro,passText:s.passText};
  if(s.id==='morning-edition'){
   const [start,pick,drop]=ps.map(at);if(!drop)continue;
   const leg=plan(pick,drop),units=leg?.distance??Math.hypot(drop.x-pick.x,drop.y-pick.y)*1.4;
   if(leg?.points?.length>1&&leg.distance>APPROACH*3){const end=trimRoute(leg.points,APPROACH).at(-1);Object.assign(drop,{x:end.x,y:end.y})}
   out.push({...base,start,objectives:[
    {type:'enterVehicle',text:'Get in a car'},
    {type:'deliver',pickup:pick,drop,radius:20,mode:'vehicle',pickupText:`Collect the bundle at ${pick.name}`,dropText:`Deliver to ${drop.name}`,timeLimit:deliveryTime(units),failOnExitVehicle:12}
   ]});
  }else if(s.id==='harbor-lights'){
   const [start,...via]=ps.map(at);const pts=[];let units=0;let from=start;
   for(const v of via){const leg=plan(from,v);if(!leg)continue;pts.push(...(pts.length?leg.points.slice(1):leg.points));units+=leg.distance;from=v}
   if(pts.length<2)continue;
   const points=sampleRoute(units>APPROACH*3?trimRoute(pts,APPROACH):pts,170,10);
   out.push({...base,start,objectives:[
    {type:'enterVehicle',text:'Get in a car'},
    {type:'goto',target:start,radius:24,mode:'vehicle',text:'Line up at the start'},
    {type:'checkpoints',points,radius:24,text:'Drive through every checkpoint',timeLimit:checkpointTime(units),failOnExitVehicle:8}
   ]});
  }else if(s.id==='field-notes'){
   const [start,a,b]=ps.map(at);
   const spots=[a,b].filter(Boolean).filter(p=>Math.hypot(p.x-start.x,p.y-start.y)>30);
   if(!spots.length)continue;
   out.push({...base,start,objectives:[
    ...spots.map(p=>({type:'goto',target:p,radius:16,mode:'foot',hold:1.5,text:`Photograph ${p.name} on foot`})),
    {type:'enterVehicle',text:'Find a ride: get into any car'}
   ]});
  }
 }
 // A mission that could not be built here (no route) passes its unlocks on, so the chain never dead-ends.
 const built=new Set(out.map(m=>m.id)),byId=new Map(STARTERS.map(s=>[s.id,s]));
 const resolve=(ids,seen=new Set())=>ids.flatMap(id=>built.has(id)?[id]:seen.has(id)?[]:(seen.add(id),resolve(byId.get(id)?.unlocks||[],seen)));
 for(const m of out)m.unlocks=[...new Set(resolve(m.unlocks))];
 if(out.length&&!out.some(m=>m.unlocked))out[0].unlocked=true;
 return out;
}

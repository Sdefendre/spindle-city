import test from 'node:test';
import assert from 'node:assert/strict';
import {startRun,stepRun,objectiveInfo,createProgress,completeMission,serializeProgress,parseProgress,isUnlocked,SAVE_VERSION} from '../dist/mission-core.js';
import {buildMissions,STARTERS} from '../dist/mission-data.js';
import {planRoadRoute} from '../dist/route-planner.js';

const foot=(x,y)=>({pos:{x,y},inVehicle:false,vehicleDestroyed:false});
const car=(x,y,speed=0)=>({pos:{x,y},inVehicle:true,speed,vehicleDestroyed:false});
const run=(def,r,ctx,seconds,dt=.1)=>{const ev=[];for(let t=0;t<seconds-1e-9;t+=dt)ev.push(...stepRun(def,r,ctx,dt));return ev};

// Pure geometry helper matching dist/geography.js + dist/play3d.js + dist/missions.js
// so we verify the real shipped city map extracts without a DOM.
function pointInPoly(poly,x,y){
 let inside=false;
 for(let i=0,j=poly.length-1;i<poly.length;j=i++){
  const [xi,yi]=poly[i],[xj,yj]=poly[j];
  if(((yi>y)!==(yj>y))&&(x<(xj-xi)*(y-yi)/(yj-yi)+xi))inside=!inside;
 }
 return inside;
}
const WIDTHS={motorway:29,motorway_link:18,trunk:28,trunk_link:18,primary:26,secondary:23,tertiary:21,residential:18,unclassified:18,living_street:15,service:12,pedestrian:12,footway:6,path:5,cycleway:7,steps:5};
function buildCityGeo(d){
 const W=d.width,H=d.height;
 const bounds=p=>({x:Math.min(...p.map(v=>v[0])),y:Math.min(...p.map(v=>v[1])),r:Math.max(...p.map(v=>v[0])),b:Math.max(...p.map(v=>v[1]))});
 const prepare=a=>a.map(o=>({...o,box:bounds(o.p)}));
 const roads=prepare(d.roads.filter(r=>WIDTHS[r.type])).map(r=>({...r,width:WIDTHS[r.type],drive:!['footway','path','cycleway','steps','pedestrian'].includes(r.type)})).sort((a,b)=>Number(a.layer)-Number(b.layer));
 const buildings=prepare(d.buildings),water=prepare(d.water);
 const coast=d.coast.map(p=>p.slice());
 while(coast.length>1){let joined=false;outer:for(let i=0;i<coast.length;i++)for(let j=i+1;j<coast.length;j++){let a=coast[i],b=coast[j];const eq=(u,v)=>Math.hypot(u[0]-v[0],u[1]-v[1])<1;if(eq(a.at(-1),b[0]))a=a.concat(b.slice(1));else if(eq(b.at(-1),a[0]))a=b.concat(a.slice(1));else if(eq(a.at(-1),b.at(-1)))a=a.concat(b.reverse().slice(1));else if(eq(a[0],b[0]))a=b.reverse().concat(a.slice(1));else continue;coast[i]=a;coast.splice(j,1);joined=true;break outer}if(!joined)break}
 const coastWater=coast.map(p=>{const a=p.slice();if(a[0][1]>a.at(-1)[1])a.reverse();a.push([-7000,a.at(-1)[1]],[-7000,a[0][1]]);return{p:a,box:bounds(a)}});
 const waterAll=[...water,...coastWater];
 const buckets=new Map();for(const b of buildings)for(let x=Math.floor(b.box.x/128);x<=Math.floor(b.box.r/128);x++)for(let y=Math.floor(b.box.y/128);y<=Math.floor(b.box.b/128);y++){const k=x+','+y;if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push(b)}
 function distance(x,y,r){let best={distance:Infinity};for(let i=1;i<r.p.length;i++){const a=r.p[i-1],b=r.p[i],dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1))),px=a[0]+dx*t,py=a[1]+dy*t,dist=Math.hypot(px-x,py-y);if(dist<best.distance)best={distance:dist,x:px,y:py,angle:Math.atan2(dy,dx),r}}return best}
 function nearestRoad(x,y,drive=false,named=false){let best={distance:Infinity};for(const r of roads){if(drive&&!r.drive||named&&!r.name)continue;if(x<r.box.x-best.distance||x>r.box.r+best.distance||y<r.box.y-best.distance||y>r.box.b+best.distance)continue;const v=distance(x,y,r);if(v.distance<best.distance)best=v}return best}
 function blocked(x,y){if(x<20||y<20||x>W-20||y>H-20)return true;const bs=buckets.get(Math.floor(x/128)+','+Math.floor(y/128))||[];if(bs.some(b=>pointInPoly(b.p,x,y))&&!roads.some(r=>r.tunnel!=='no'&&distance(x,y,r).distance<r.width/2))return true;if(waterAll.some(w=>x>=w.box.x&&x<=w.box.r&&y>=w.box.y&&y<=w.box.b&&pointInPoly(w.p,x,y)))return !roads.some(r=>r.bridge!=='no'&&x>r.box.x-30&&x<r.box.r+30&&y>r.box.y-30&&y<r.box.b+30&&distance(x,y,r).distance<r.width/2+3);return false}
 function safePoint(x,y){if(!blocked(x,y))return{x,y};const r=nearestRoad(x,y);if(!blocked(r.x,r.y))return{x:r.x,y:r.y};for(let rad=10;rad<200;rad+=10)for(let a=0;a<6.3;a+=.4){const px=x+Math.cos(a)*rad,py=y+Math.sin(a)*rad;if(!blocked(px,py))return{x:px,y:py}}return{x,y}}
 return {W,H,roads,buildings,data:d,nearestRoad,blocked,safePoint};
}
function extractPlaces(Geo,cfg){
 const sourceFor=name=>{const opts=Geo.data.pois.filter(p=>p.name===name&&p.p[0]>0&&p.p[0]<Geo.W&&p.p[1]>0&&p.p[1]<Geo.H),p=opts.find(o=>o.tags.tourism)||opts[0];if(p)return p;const b=Geo.buildings.find(o=>o.name===name);if(b)return{p:[(b.box.x+b.box.r)/2,(b.box.y+b.box.b)/2]};const r=Geo.roads.find(o=>o.name===name);return r?{p:r.p[Math.floor(r.p.length/2)]}:null};
 return cfg.places.map(([name,desc])=>{const s=sourceFor(name);if(!s)return null;const safe=Geo.safePoint(...s.p);return{name,desc,x:safe.x,y:safe.y}}).filter(Boolean);
}
let shippedCities;
async function loadShippedCities(){
 if(shippedCities)return shippedCities;
 globalThis.window={};
 try{
  await import('../dist/cities.js');
  await import('../dist/assets/city-map.js');
  await import('../dist/assets/new-bedford-map.js');
  await import('../dist/assets/boston-map.js');
  shippedCities=Object.values(window.CITY_CONFIGS).map(cfg=>{
   const Geo=buildCityGeo(window[cfg.mapKey]);
   const places=extractPlaces(Geo,cfg);
   const snap=p=>{const r=Geo.nearestRoad(p.x,p.y,true);return r&&Number.isFinite(r.distance)&&r.distance<120&&!Geo.blocked(r.x,r.y)?{x:r.x,y:r.y}:Geo.safePoint(p.x,p.y)};
   const defs=buildMissions(cfg.id,places,snap,(a,b,options)=>planRoadRoute(Geo,a,b,options));
   return {cfg,Geo,places,defs};
  });
  return shippedCities;
 }finally{
  delete globalThis.window;
 }
}

test('all shipped cities preserve the first three missions and add an optional flavored fourth mission',async()=>{
 const cities=await loadShippedCities();
 assert.deepEqual(cities.map(c=>c.cfg.id),['fall-river','new-bedford','boston']);
 const fourths={};
 for(const {cfg,Geo,defs} of cities){
  assert.deepEqual(defs.map(d=>d.id),['morning-edition','harbor-lights','field-notes','heritage-relay']);
  // First three missions keep their exact starter contract and unlock chain.
  const [m1,m2,m3,m4]=defs;
  assert.equal(m1.unlocked,true);assert.deepEqual(m1.unlocks,['harbor-lights']);assert.equal(m1.reward,250);
  assert.equal(m2.unlocked,false);assert.deepEqual(m2.unlocks,['field-notes']);assert.equal(m2.reward,400);
  assert.equal(m3.unlocked,false);assert.deepEqual(m3.unlocks,[]);assert.equal(m3.reward,300);
  assert.equal('optional' in m1,false);assert.equal('optional' in m2,false);assert.equal('optional' in m3,false);
  // Fourth mission is optional, immediately available, unlocks nothing, and has a distinct beacon.
  assert.equal(m4.optional,true);assert.equal(m4.unlocked,true);assert.deepEqual(m4.unlocks,[]);
  assert.equal(m4.reward,450);
  for(const other of [m1,m2,m3]){
   const gap=Math.hypot(m4.start.x-other.start.x,m4.start.y-other.start.y);
   assert.ok(gap>40,`${cfg.id}: fourth mission start too close to ${other.id} (${gap.toFixed(1)})`);
  }
  // Varied 5-step sequence: enter car -> timed checkpoints -> on-foot hold survey -> re-enter car -> stop-and-deliver.
  assert.deepEqual(m4.objectives.map(o=>o.type),['enterVehicle','checkpoints','goto','enterVehicle','deliver']);
  const [,cps,survey,,deliver]=m4.objectives;
  assert.ok(cps.points.length>=4&&cps.points.length<=6);
  assert.ok(cps.timeLimit>30&&cps.failOnExitVehicle>0);
  assert.equal(survey.mode,'foot');assert.ok(survey.hold>=1);
  assert.deepEqual({x:survey.target.x,y:survey.target.y},cps.points.at(-1),'survey target sits at the final checkpoint');
  assert.equal(deliver.mode,'vehicle');assert.equal(deliver.stop,true);assert.ok(deliver.timeLimit>30&&deliver.failOnExitVehicle>0);
  // Every waypoint is in bounds and unblocked on the real city map.
  const coords=[m4.start,...cps.points,survey.target,deliver.pickup,deliver.drop];
  for(const pt of coords){
   assert.ok(Number.isFinite(pt.x)&&Number.isFinite(pt.y));
   assert.ok(pt.x>20&&pt.x<Geo.W-20&&pt.y>20&&pt.y<Geo.H-20,`${cfg.id}: out-of-bounds target`);
   assert.equal(Geo.blocked(pt.x,pt.y),false,`${cfg.id}: target blocked at ${pt.x},${pt.y}`);
  }
  // Inter-phase driving legs are routable on the real directed road graph.
  assert.ok(planRoadRoute(Geo,survey.target,deliver.pickup),'survey spot routes to pickup');
  assert.ok(planRoadRoute(Geo,deliver.pickup,deliver.drop),'pickup routes to drop');
  fourths[cfg.id]=m4;
 }
 // Distinct local flavor and landmarks between Fall River and New Bedford.
 assert.equal(fourths.boston.title,'Back Bay Dispatch');
 assert.equal(fourths.boston.start.name,'Trinity Church');
 assert.equal(fourths.boston.objectives[4].drop.name,'Old North Church');
 const fr=fourths['fall-river'],nb=fourths['new-bedford'];
 assert.notEqual(fr.title,nb.title);
 assert.notEqual(fr.intro,nb.intro);
 assert.notEqual(fr.passText,nb.passText);
 assert.notEqual(fr.objectives[1].text,nb.objectives[1].text);
 assert.notEqual(fr.objectives[2].text,nb.objectives[2].text);
 assert.equal(fr.start.name,'Bicentennial Park');
 assert.equal(fr.objectives[4].drop.name,'Kennedy Park');
 assert.equal(nb.start.name,'New Bedford Whaling Museum');
 assert.equal(nb.objectives[4].drop.name,'New Bedford Fishing Heritage Center');
});

test('fourth mission plays end-to-end through driving checkpoints, on-foot survey and stop-to-deliver',async()=>{
 const cities=await loadShippedCities();
 for(const {defs} of cities){
  const m4=defs.find(d=>d.id==='heritage-relay');
  const r=startRun(m4);
  const [,cps,survey,,deliver]=m4.objectives;
  // Step 1: must enter a vehicle.
  assert.deepEqual(stepRun(m4,r,foot(m4.start.x,m4.start.y),.1),[]);
  assert.deepEqual(stepRun(m4,r,car(m4.start.x,m4.start.y),.1),[{type:'objective',index:1}]);
  // Step 2: ordered checkpoints with HUD count & timer.
  const hudCp=objectiveInfo(m4,r,car(m4.start.x,m4.start.y));
  assert.equal(hudCp.count,`0/${cps.points.length}`);assert.ok(hudCp.timeLeft>30);
  // Skipping to the final checkpoint does not advance stage 0.
  assert.deepEqual(stepRun(m4,r,car(cps.points.at(-1).x,cps.points.at(-1).y),.1),[]);
  assert.equal(r.stage,0);
  for(let i=0;i<cps.points.length;i++){
   const ev=stepRun(m4,r,car(cps.points[i].x,cps.points[i].y),.5);
   assert.equal(ev[0].type,'checkpoint');assert.equal(ev[0].n,i+1);
   if(i===cps.points.length-1)assert.deepEqual(ev[1],{type:'objective',index:2});
  }
  // Step 3: on-foot hold survey (in car hints exit; moving resets hold; standing still completes).
  assert.equal(objectiveInfo(m4,r,car(survey.target.x,survey.target.y)).hint,'Step out of the vehicle');
  run(m4,r,car(survey.target.x,survey.target.y),2);assert.equal(r.index,2);
  stepRun(m4,r,foot(survey.target.x,survey.target.y),1);assert.equal(r.index,2);
  stepRun(m4,r,foot(survey.target.x+2,survey.target.y),.1);assert.equal(r.hold,.1,'moving >0.75 units restarts hold');
  const surveyEv=run(m4,r,foot(survey.target.x+2,survey.target.y),1.5);
  assert.deepEqual(surveyEv,[{type:'objective',index:3}]);
  // Step 4: calmly re-enter a car (no abandon failure while walking back to the car).
  run(m4,r,foot(survey.target.x+2,survey.target.y),15);assert.equal(r.status,'active');
  assert.deepEqual(stepRun(m4,r,car(survey.target.x,survey.target.y),.1),[{type:'objective',index:4}]);
  // Step 5: stop-to-pickup, then timed stop-to-deliver.
  assert.equal(objectiveInfo(m4,r,car(deliver.pickup.x,deliver.pickup.y)).timeLeft,null);
  assert.deepEqual(stepRun(m4,r,car(deliver.pickup.x,deliver.pickup.y,8),.1),[],'rolling past pickup does not collect');
  assert.deepEqual(stepRun(m4,r,car(deliver.pickup.x,deliver.pickup.y,0),.1),[{type:'pickup'}]);
  assert.equal(objectiveInfo(m4,r,car(deliver.pickup.x,deliver.pickup.y)).timeLeft,deliver.timeLimit);
  assert.deepEqual(stepRun(m4,r,car(deliver.drop.x,deliver.drop.y,6),.1),[],'rolling past drop does not deliver');
  assert.deepEqual(stepRun(m4,r,car(deliver.drop.x,deliver.drop.y,0),.1),[{type:'passed'}]);
  assert.equal(r.status,'passed');
 }
});

test('fourth mission enforces vehicle abandon, wreck and delivery timer failures',()=>{
 const places=['Bicentennial Park','Fall River Heritage State Park','Lizzie Borden House','Kennedy Park'].map((name,i)=>({name,x:i*500,y:100}));
 const snap=p=>({x:p.x,y:p.y}),plan=(a,b)=>({points:[{x:a.x,y:a.y},{x:b.x,y:b.y}],distance:Math.hypot(a.x-b.x,a.y-b.y)});
 const m4=buildMissions('fall-river',places,snap,plan).find(d=>d.id==='heritage-relay');
 const [,cps,survey,,deliver]=m4.objectives;

 // Abandoning the vehicle during checkpoints fails after grace period.
 const rAbandon=startRun(m4);
 stepRun(m4,rAbandon,car(m4.start.x,m4.start.y),.1);
 const evAb=run(m4,rAbandon,foot(m4.start.x,m4.start.y),cps.failOnExitVehicle+1);
 assert.deepEqual(evAb.at(-1),{type:'failed',reason:'abandoned'});

 // Wrecking the vehicle during checkpoints fails immediately.
 const rWreck=startRun(m4);
 stepRun(m4,rWreck,car(m4.start.x,m4.start.y),.1);
 assert.deepEqual(stepRun(m4,rWreck,{...car(m4.start.x,m4.start.y),vehicleDestroyed:true},.1),[{type:'failed',reason:'vehicle'}]);

 // Letting the delivery timer expire after pickup fails with timer.
 const rTimer=startRun(m4);
 stepRun(m4,rTimer,car(m4.start.x,m4.start.y),.1);
 for(const pt of cps.points)stepRun(m4,rTimer,car(pt.x,pt.y),.1);
 run(m4,rTimer,foot(survey.target.x,survey.target.y),1.6);
 stepRun(m4,rTimer,car(survey.target.x,survey.target.y),.1);
 stepRun(m4,rTimer,car(deliver.pickup.x,deliver.pickup.y,0),.1);
 const evTime=run(m4,rTimer,car(deliver.pickup.x,deliver.pickup.y,0),deliver.timeLimit+1,1);
 assert.deepEqual(evTime.at(-1),{type:'failed',reason:'timer'});
});

test('save compatibility with v1 saves, single reward payout and isolated optional unlocks',()=>{
 const places=['Bicentennial Park','Fall River Heritage State Park','Lizzie Borden House','Kennedy Park','Fall River City Hall','Battleship Cove'].map((name,i)=>({name,x:i*500,y:100}));
 const snap=p=>({x:p.x,y:p.y}),plan=(a,b)=>({points:[{x:a.x,y:a.y},{x:b.x,y:b.y}],distance:Math.hypot(a.x-b.x,a.y-b.y)});
 const defs=buildMissions('fall-river',places,snap,plan);
 const m4=defs.find(d=>d.id==='heritage-relay');

 // Legacy v1 save from before mission 4 existed (only mission 1 passed, mission 2 unlocked).
 const legacyRaw=JSON.stringify({
  v:SAVE_VERSION,
  unlocked:['morning-edition','harbor-lights'],
  passed:{'morning-edition':1},
  best:{'morning-edition':42.5},
  rewarded:{'morning-edition':true}
 });
 const progress=parseProgress(legacyRaw,defs);
 assert.ok(isUnlocked(progress,'morning-edition'));
 assert.ok(isUnlocked(progress,'harbor-lights'));
 assert.equal(isUnlocked(progress,'field-notes'),false);
 assert.ok(isUnlocked(progress,'heritage-relay'),'optional mission unlocks cleanly on existing v1 saves');
 assert.equal(progress.passed['morning-edition'],1);
 assert.equal(progress.best['morning-edition'],42.5);

 // Completing mission 4 pays once, leaves starter unlock chain intact, and round-trips through v1 save.
 const passOnce=()=>{
  const r=startRun(m4),[,cps,survey,,deliver]=m4.objectives;
  stepRun(m4,r,car(m4.start.x,m4.start.y),.1);
  for(const pt of cps.points)stepRun(m4,r,car(pt.x,pt.y),.1);
  run(m4,r,foot(survey.target.x,survey.target.y),1.6);
  stepRun(m4,r,car(survey.target.x,survey.target.y),.1);
  stepRun(m4,r,car(deliver.pickup.x,deliver.pickup.y,0),.1);
  stepRun(m4,r,car(deliver.drop.x,deliver.drop.y,0),.1);
  return r;
 };
 const first=completeMission(progress,m4,passOnce());
 assert.equal(first.reward,450);assert.equal(first.firstTime,true);assert.deepEqual(first.unlocked,[]);
 assert.equal(isUnlocked(progress,'field-notes'),false,'passing optional mission never alters starter unlocks');
 const replay=completeMission(progress,m4,passOnce());
 assert.equal(replay.reward,0);assert.equal(replay.firstTime,false);assert.equal(progress.passed['heritage-relay'],2);

 const savedText=serializeProgress(progress);
 assert.deepEqual(parseProgress(savedText,defs),progress);
 // Older 3-mission defs safely drop the unknown mission id without wiping v1 progress.
 const legacyDefs=defs.slice(0,3);
 const downgraded=parseProgress(savedText,legacyDefs);
 assert.equal(downgraded.passed['morning-edition'],1);
 assert.equal(downgraded.passed['heritage-relay'],undefined);
 assert.deepEqual(downgraded.unlocked,['morning-edition','harbor-lights']);
});

test('fourth mission degrades cleanly when routes or places are unavailable without affecting starters',()=>{
 const places=['Bicentennial Park','Fall River Heritage State Park','Lizzie Borden House','Kennedy Park','Fall River City Hall','Battleship Cove'].map((name,i)=>({name,x:i*500,y:0}));
 const snap=p=>({x:p.x,y:p.y}),plan=(a,b)=>({points:[{x:a.x,y:a.y},{x:b.x,y:b.y}],distance:Math.hypot(a.x-b.x,a.y-b.y)});

 // Fewer than 4 places: skips mission 4 cleanly while keeping the 3 starters.
 const three=buildMissions('fall-river',places.slice(0,3),snap,plan);
 assert.deepEqual(three.map(d=>d.id),['morning-edition','harbor-lights','field-notes']);

 // Unroutable delivery leg: skips mission 4 cleanly while keeping all 3 starters.
 const blockLastLeg=(a,b)=>b.name==='Kennedy Park'?null:plan(a,b);
 const noDrop=buildMissions('fall-river',places,snap,blockLastLeg);
 assert.deepEqual(noDrop.map(d=>d.id),['morning-edition','harbor-lights','field-notes']);
 assert.deepEqual(noDrop[0].unlocks,['harbor-lights']);
 assert.deepEqual(noDrop[1].unlocks,['field-notes']);

 // Unknown city only gets the 3 generic starters, never a mismatched city-flavored mission 4.
 const unknown=buildMissions('providence',places,snap,plan);
 assert.deepEqual(unknown.map(d=>d.id),['morning-edition','harbor-lights','field-notes']);
 assert.equal(STARTERS.length,4);
});

test('starter missions use dry checkpoints and allow onward navigation after waterfront finishes',async()=>{
 for(const {cfg,Geo,defs} of await loadShippedCities()){
  const [paper,race,notes]=defs;
  const delivery=paper.objectives[1],gates=race.objectives[2].points;
  for(const point of [delivery.pickup,delivery.drop,race.start,...gates]){
   assert.equal(Geo.blocked(point.x,point.y),false,cfg.id+' '+JSON.stringify(point));
  }
  for(const [from,to] of [[delivery.drop,race.start],[gates.at(-1),notes.start]]){
   const route=planRoadRoute(Geo,from,to,{approach:true});
   assert.ok(route,cfg.id+' needs a way out from the waterfront');
   const end=route.points.at(-1);
   assert.ok(Math.hypot(to.x-end.x,to.y-end.y)<26);
  }
 }
});

test('every Boston tour stop has a two-way connection to every other stop through drivable streets',async()=>{
 const {cfg,Geo,places}=(await loadShippedCities()).find(({cfg})=>cfg.id==='boston');
 assert.equal(places.length,7);
 assert.deepEqual(places.map(p=>p.name),cfg.tours);
 assert.ok(Geo.roads.some(r=>r.id===cfg.highwayRoadId&&r.name==='Storrow Drive'));
 for(const a of places){
  const poi=Geo.data.pois.find(p=>p.name===a.name);
  assert.deepEqual([a.x,a.y],poi.p);
  assert.ok(Geo.buildings.some(b=>b.name===a.name));
  assert.equal(Geo.blocked(a.x,a.y),false);
  for(const b of places){
   if(a===b)continue;
   const route=planRoadRoute(Geo,a,b,{approach:true});
   const label=a.name+' to '+b.name;
   assert.ok(route?.distance>0,label);
   const end=route.points.at(-1);
   assert.ok(Math.hypot(end.x-b.x,end.y-b.y)<2,label);
  }
 }
});

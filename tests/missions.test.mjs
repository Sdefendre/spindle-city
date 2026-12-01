import test from 'node:test';
import assert from 'node:assert/strict';
import {startRun,stepRun,objectiveInfo,createProgress,completeMission,serializeProgress,parseProgress,isUnlocked,saveKey,SAVE_VERSION,formatTime} from '../dist/mission-core.js';
import {buildMissions,sampleRoute,pickPlaces,trimRoute,STARTERS} from '../dist/mission-data.js';

const foot=(x,y)=>({pos:{x,y},inVehicle:false,vehicleDestroyed:false});
const car=(x,y)=>({pos:{x,y},inVehicle:true,vehicleDestroyed:false});
const run=(def,run,ctx,seconds,dt=.1)=>{const ev=[];for(let t=0;t<seconds-1e-9;t+=dt)ev.push(...stepRun(def,run,ctx,dt));return ev};

const delivery={id:'d',title:'D',reward:100,unlocked:true,unlocks:['c'],objectives:[
 {type:'enterVehicle',text:'Get in'},
 {type:'deliver',pickup:{x:100,y:0},drop:{x:500,y:0},radius:10,mode:'vehicle',timeLimit:30,failOnExitVehicle:5}
]};
const checkpoint={id:'c',title:'C',reward:50,unlocks:[],objectives:[
 {type:'checkpoints',points:[{x:0,y:100},{x:0,y:200}],radius:10,timeLimit:20}
]};
const scout={id:'s',title:'S',reward:10,unlocks:[],objectives:[
 {type:'goto',target:{x:50,y:0},radius:8,mode:'foot',hold:1.5,text:'Photo'},
 {type:'enterVehicle',text:'Ride'}
]};

test('objectives progress in order: enter vehicle → pickup → drop-off → passed',()=>{
 const r=startRun(delivery);
 assert.equal(r.status,'active');assert.equal(objectiveInfo(delivery,r).text,'Get in');
 assert.deepEqual(stepRun(delivery,r,foot(0,0),.1),[]);
 assert.deepEqual(stepRun(delivery,r,car(0,0),.1),[{type:'objective',index:1}]);
 assert.equal(objectiveInfo(delivery,r).timeLeft,null,'delivery clock waits for pickup');
 assert.deepEqual(objectiveInfo(delivery,r,car(0,0)).target,{x:100,y:0});
 // the drop-off does nothing before the pickup
 assert.deepEqual(stepRun(delivery,r,car(500,0),.1),[]);
 assert.deepEqual(stepRun(delivery,r,car(100,3),.1),[{type:'pickup'}]);
 assert.deepEqual(objectiveInfo(delivery,r,car(100,0)).target,{x:500,y:0});
 assert.equal(objectiveInfo(delivery,r).timeLeft,30);
 assert.deepEqual(stepRun(delivery,r,car(495,0),.1),[{type:'passed'}]);
 assert.equal(r.status,'passed');assert.equal(objectiveInfo(delivery,r),null);
});

test('timer runs out → failed with reason timer, and further steps are ignored',()=>{
 const r=startRun(checkpoint);
 assert.deepEqual(stepRun(checkpoint,r,car(0,100),1),[{type:'checkpoint',n:1,total:2}]);
 const ev=run(checkpoint,r,car(0,150),20);
 assert.deepEqual(ev.at(-1),{type:'failed',reason:'timer'});
 assert.equal(r.status,'failed');assert.equal(r.reason,'timer');
 assert.deepEqual(stepRun(checkpoint,r,car(0,200),.1),[]);
});

test('finishing on the last frame of the timer still passes',()=>{
 const r=startRun(checkpoint);stepRun(checkpoint,r,car(0,100),1);run(checkpoint,r,car(0,150),18.9);
 assert.equal(r.status,'active');
 assert.deepEqual(stepRun(checkpoint,r,car(0,200),.5),[{type:'checkpoint',n:2,total:2},{type:'passed'}]);
});

test('abandoning the vehicle fails after the grace period, returning in time does not',()=>{
 const r=startRun(delivery);stepRun(delivery,r,car(0,0),.1);
 run(delivery,r,foot(0,0),4);stepRun(delivery,r,car(0,0),.1);
 assert.equal(r.status,'active');assert.equal(r.offVehicle,0);
 assert.match(objectiveInfo(delivery,r,foot(0,0)).hint,/Get back in a vehicle/);
 const ev=run(delivery,r,foot(0,0),6);
 assert.deepEqual(ev.at(-1),{type:'failed',reason:'abandoned'});
});

test('a destroyed vehicle fails vehicle objectives',()=>{
 const r=startRun(checkpoint);
 assert.deepEqual(stepRun(checkpoint,r,{...car(0,0),vehicleDestroyed:true},.1),[{type:'failed',reason:'vehicle'}]);
});

test('on-foot go-to needs the player on foot and holding still for the photo',()=>{
 const r=startRun(scout);
 run(scout,r,car(50,0),3);assert.equal(r.index,0,'driving into the spot does not count');
 assert.equal(objectiveInfo(scout,r,car(50,0)).hint,'Step out of the vehicle');
 stepRun(scout,r,foot(50,0),1);assert.equal(r.index,0);
 stepRun(scout,r,foot(70,0),.1);assert.equal(r.hold,0,'leaving the spot resets the shot');
 const ev=run(scout,r,foot(51,1),1.6);assert.deepEqual(ev,[{type:'objective',index:1}]);
 assert.deepEqual(stepRun(scout,r,car(51,1),.1),[{type:'passed'}]);
});

test('mission-level time limit',()=>{
 const def={...scout,timeLimit:5};const r=startRun(def);
 assert.deepEqual(run(def,r,foot(0,0),6).at(-1),{type:'failed',reason:'timer'});
});

test('reward is paid once: first pass pays and unlocks, replays and double claims do not',()=>{
 const defs=[delivery,checkpoint],p=createProgress(defs);
 assert.ok(isUnlocked(p,'d'));assert.ok(!isUnlocked(p,'c'));
 const r=startRun(delivery);stepRun(delivery,r,car(0,0),.1);stepRun(delivery,r,car(100,0),.1);stepRun(delivery,r,car(500,0),2);
 const first=completeMission(p,delivery,r);
 assert.equal(first.reward,100);assert.ok(first.firstTime);assert.deepEqual(first.unlocked,['c']);assert.ok(isUnlocked(p,'c'));
 assert.equal(completeMission(p,delivery,r).reward,0,'same run cannot be claimed twice');
 assert.equal(p.passed.d,1);
 const again=startRun(delivery);stepRun(delivery,again,car(0,0),.1);stepRun(delivery,again,car(100,0),.1);stepRun(delivery,again,car(500,0),.1);
 const replay=completeMission(p,delivery,again);
 assert.equal(replay.reward,0);assert.equal(replay.firstTime,false);assert.equal(p.passed.d,2);
 assert.ok(replay.best,'faster replay is a new best time');assert.ok(p.best.d<first.best+3);
 assert.throws(()=>completeMission(p,delivery,startRun(delivery)));
});

test('save/load round trip, versioning and sanitising',()=>{
 const defs=[delivery,checkpoint],p=createProgress(defs);
 const r=startRun(checkpoint);stepRun(checkpoint,r,car(0,100),1);stepRun(checkpoint,r,car(0,200),1);
 completeMission(p,checkpoint,r);
 const back=parseProgress(serializeProgress(p),defs);
 assert.deepEqual(back,p);
 assert.equal(saveKey('new-bedford'),`spindle-missions-v${SAVE_VERSION}:new-bedford`);
 assert.deepEqual(parseProgress('not json',defs),createProgress(defs));
 assert.deepEqual(parseProgress(JSON.stringify({...p,v:SAVE_VERSION+1}),defs),createProgress(defs));
 const dirty=parseProgress(JSON.stringify({v:SAVE_VERSION,unlocked:['ghost','c'],passed:{c:1,ghost:3},best:{c:-1},rewarded:{c:true,d:'yes'}}),defs);
 assert.deepEqual(dirty,{v:SAVE_VERSION,unlocked:['d','c'],passed:{c:1},best:{},rewarded:{c:true}});
});

test('sampleRoute spaces checkpoints and always ends at the finish',()=>{
 const pts=[{x:0,y:0},{x:100,y:0},{x:100,y:250}];
 const s=sampleRoute(pts,100,10);
 assert.deepEqual(s.at(-1),{x:100,y:250});
 for(let i=1;i<s.length;i++)assert.ok(Math.hypot(s[i].x-s[i-1].x,s[i].y-s[i-1].y)<=100.0001);
 assert.equal(sampleRoute(pts,10,5).length,5);
});

test('buildMissions uses named landmarks per city and falls back for unknown cities',()=>{
 const names=['Fall River City Hall','Lizzie Borden House','Fall River Heritage State Park','Battleship Cove','Bicentennial Park'];
 const places=names.map((name,i)=>({name,x:i*400,y:100+i*50}));
 const snap=p=>({x:p.x+1,y:p.y});
 const plan=(a,b)=>({points:[{x:a.x,y:a.y},{x:b.x,y:b.y}],distance:Math.hypot(a.x-b.x,a.y-b.y)});
 const ms=buildMissions('fall-river',places,snap,plan);
 assert.deepEqual(ms.map(m=>m.id),STARTERS.map(s=>s.id));
 const me=ms[0];assert.equal(me.start.name,'Fall River City Hall');assert.equal(me.objectives[1].drop.name,'Battleship Cove');
 assert.ok(me.objectives[1].timeLimit>30);
 const hl=ms[1];assert.ok(hl.objectives[2].points.length>=2&&hl.objectives[2].points.length<=10);
 for(const m of ms){assert.ok(m.objectives.length>=2);assert.ok(Number.isFinite(m.start.x));const r=startRun(m);assert.ok(objectiveInfo(m,r))}
 // an unknown city still gets missions built from whatever places exist
 assert.equal(buildMissions('elsewhere',places,snap,plan).length,3);
 assert.deepEqual(pickPlaces(places,['Bicentennial Park','nope'],2).map(p=>p.name),['Bicentennial Park','Fall River City Hall']);
 assert.equal(formatTime(61.2),'1:02');
});

test('a mission that cannot be routed is skipped and its unlock passes along the chain',()=>{
 const places=['A','B','C','D'].map((name,i)=>({name,x:i*500,y:0}));
 const snap=p=>({x:p.x,y:p.y});
 const noRoutes=()=>null;
 const ms=buildMissions('elsewhere',places,snap,noRoutes);
 assert.ok(!ms.some(m=>m.id==='harbor-lights'));
 assert.deepEqual(ms.find(m=>m.id==='morning-edition').unlocks,['field-notes']);
 assert.ok(ms.find(m=>m.id==='morning-edition').unlocked);
});

test('trimRoute moves the finish back along the road',()=>{
 const pts=[{x:0,y:0},{x:100,y:0},{x:100,y:100}];
 assert.deepEqual(trimRoute(pts,40).at(-1),{x:100,y:60});
 assert.deepEqual(trimRoute(pts,150).at(-1),{x:50,y:0});
 assert.deepEqual(trimRoute(pts,999),[{x:0,y:0}]);
 assert.equal(trimRoute(pts,0),pts);
});

test('walking through a photo spot without stopping does not take the photo',()=>{
 const r=startRun(scout);
 // move 1 unit per 0.1 s through the 8-unit radius for 3 s: never still long enough
 for(let i=0;i<30;i++)stepRun(scout,r,foot(44+i*.5,0),.1);
 assert.equal(r.index,0);
 run(scout,r,foot(50,0),1.6);assert.equal(r.index,1,'standing still then completes it');
});

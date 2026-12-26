import test from 'node:test';
import assert from 'node:assert/strict';
import {startRun,stepRun,objectiveInfo} from '../dist/mission-core.js';
import {buildActivities,leaderboard,score} from '../dist/activities-core.js';

const line={id:'9102437',name:'South Main Street',p:[[0,0],[100,0],[600,0]]};
const detail={id:'9101542',name:'Spring Street',p:[[0,100],[600,100]]};
const [taxi,trial,fragile,escape]=buildActivities('fall-river',[line,detail],{x:8,y:12});
const driver=(pos,speed=0,damage=0)=>({pos,speed,inVehicle:true,damage,stars:0});
test('taxi: stop to board, time from pickup, speed and damage affect only the tip',()=>{
 const r=startRun(taxi),o=taxi.objectives[0];
 stepRun(taxi,r,driver(o.pickup,9),80);assert.equal(r.stage,0);
 assert.equal(stepRun(taxi,r,driver(o.pickup),1)[0].type,'pickup');
 assert.equal(objectiveInfo(taxi,r).timeLeft,o.timeLimit);
 stepRun(taxi,r,driver(o.drop,7),3);assert.equal(r.status,'active');
 stepRun(taxi,r,driver(o.drop),2);assert.equal(r.status,'passed');
 const fare=score(taxi,r);assert.ok(fare.tip>0);
 assert.ok(score(taxi,{...r,split:r.split+12}).tip<fare.tip);
 assert.equal(score(taxi,{...r,damage:100}).tip,0);
});
test('trial ignores time getting to the grid and requires ordered gates',()=>{
 const r=startRun(trial),[grid,race]=trial.objectives;
 stepRun(trial,r,driver(grid.target),100);stepRun(trial,r,driver(race.points.at(-1)),.5);
 assert.equal(r.stage,0);for(const p of race.points)stepRun(trial,r,driver(p),1);
 assert.equal(r.status,'passed');assert.equal(r.split,race.points.length+.5);
});
test('timed cargo subtracts damage once, including a hit on the finish frame',()=>{
 const r=startRun(fragile),o=fragile.objectives[0];
 stepRun(fragile,r,driver(o.pickup),1);
 stepRun(fragile,r,driver(o.pickup,0,20),1);const left=objectiveInfo(fragile,r).timeLeft;
 assert.ok(left<o.timeLimit-1);stepRun(fragile,r,driver(o.pickup,0,20),1);assert.equal(objectiveInfo(fragile,r).timeLeft,left-1);
 stepRun(fragile,r,driver(o.drop,0,50),left-2);assert.equal(r.reason,'timer');
});
test('getaway needs a clean arrival and fails when busted',()=>{
 const r=startRun(escape),ctx=driver(escape.objectives[0].target);
 stepRun(escape,r,{...ctx,stars:1},10);assert.equal(r.status,'active');
 stepRun(escape,r,ctx,1);assert.equal(r.status,'passed');
 const busted=startRun(escape);stepRun(escape,busted,{...ctx,busted:true},.5);assert.equal(busted.reason,'busted');
});
test('a shortcut or wreck ends the trial without awarding a time',()=>{
 for(const [flag,reason] of [['jumped','jump'],['vehicleDestroyed','vehicle']]){
  const r=startRun(trial);stepRun(trial,r,{...driver(trial.objectives[0].target),[flag]:true},.05);
  assert.equal(r.status,'failed');assert.equal(r.reason,reason);
 }
});
test('records are sorted, bounded, and reject corrupt local storage',()=>{
 assert.deepEqual(leaderboard('bad'),[]);assert.deepEqual(leaderboard('{}'),[]);
 assert.deepEqual(leaderboard('[null,"2",-1,8,3,6,5,9]',4),[3,4,5,6,8]);
});
test('shipped maps supply all four activities with distinct, in-bounds gates',async()=>{
 globalThis.window={};await import('../dist/assets/city-map.js');await import('../dist/assets/new-bedford-map.js');
 await import('../dist/assets/boston-map.js');
 for(const [id,data] of [['boston',window.BOSTON_DATA],['fall-river',window.CITY_DATA],['new-bedford',window.NEW_BEDFORD_DATA]]){
  const defs=buildActivities(id,data.roads,{x:100,y:100});assert.equal(defs.length,4);
  const pts=defs[1].objectives[1].points;assert.ok(pts.length>=4);
  for(const p of pts)assert.ok(p.x>20&&p.x<data.width-20&&p.y>20&&p.y<data.height-20);
 }
 delete globalThis.window;
});

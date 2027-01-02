import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {walkStart,encounters} from '../dist/encounters.js';
import {dialoguePrompt,makeBrain} from '../dist/npc-brain.js';
import {buildConversation} from '../dist/conversation-core.js';

const clear=()=>false;
const player={x:0,y:0};
const local=()=>({id:1,x:2,y:0,active:true,tx:1,ty:0,direction:1});
test('a walker greets once on approach and recognizes a return after departure',()=>{
 const people=[local()],e=encounters();
 const step=(x,t)=>e.update(people,{x,y:0},t,clear);
 assert.equal(step(0,0).greet,true);
 assert.equal(people[0].visit,0);
 assert.equal(step(-4,7).near,null);
 assert.equal(step(0,8).greet,false);
 step(-10,9);assert.equal(step(0,10).greet,true);
 assert.equal(people[0].visit,1);
 e.leave();assert.equal(e.near,null);
});
test('greetings respect line of sight, crossing, fleeing, injury and a shared cooldown',()=>{
 const e=encounters(),p=local();
 assert.equal(e.update([p],player,0,()=>true).near,null);
 for(const changes of [{crossing:true},{flee:1},{knocked:true},{active:false}]){
  assert.equal(e.update([{...p,...changes}],player,0,clear).near,null);
 }
 assert.ok(e.update([p],player,0,clear).greet);
 const other={...p,id:2};
 assert.equal(e.update([other],player,1,clear).greet,false);
 assert.ok(e.update([other],player,5,clear).greet);
});
test('a briefly unplaced speaker keeps focus and is not greeted again',()=>{
 const e=encounters(),p=local(),other={...p,id:2,x:1};
 assert.ok(e.update([p],player,0,clear).greet);
 p.active=false;
 const brief=e.update([p,other],player,.06,clear,false,true);
 assert.equal(brief.near,p);
 assert.equal(brief.greet,false);
 p.active=true;
 assert.equal(e.update([p],player,.12,clear).greet,false);
 // A placement gap that lands on a HUD refresh must not cut the greeting off.
 p.active=false;
 assert.equal(e.update([p],player,.24,clear).near,p);
 p.active=true;
 assert.equal(e.update([p],player,.30,clear).greet,false);
 // The cooldown expiring while the player still stands there is not a replay.
 assert.equal(e.update([p],player,5.20,clear).greet,false);
 // Leaving the focus range still drops it.
 p.active=false;
 assert.equal(e.update([p],{x:20,y:0},5.30,clear).near,null);
 assert.equal(e.update([p],player,5.40,clear,false,true).near,null);
});

test('a resident who stays unplaced is released instead of holding the encounter',()=>{
 const e=encounters(),p=local(),other={...p,id:2,x:1};
 assert.ok(e.update([p],player,0,clear).greet);
 p.active=false;
 // Bridged for a moment on both check kinds.
 assert.equal(e.update([p],player,.06,clear,false,true).near,p);
 assert.equal(e.update([p],player,.30,clear).near,p);
 // Past the grace the hidden resident no longer wins focus over a visible one.
 assert.equal(e.update([p,other],player,1.40,clear).near,other);
 p.active=true;
 // And the same resident can be greeted again after the cooldown.
 assert.equal(e.update([p],player,6,clear).greet,true);
});

test('a new greeting measures its own gap, not an earlier one',()=>{
 const e=encounters(),p=local(),other={...p,id:2,x:1};
 assert.ok(e.update([p],player,0,clear).greet);
 // Stay unplaced past the grace so focus is really released.
 p.active=false;
 assert.equal(e.update([p],player,.3,clear).near,p);
 assert.equal(e.update([p,other],player,1.5,clear).near,other);
 p.active=true;
 assert.equal(e.update([p],player,6,clear).greet,true);
 // The fresh greeting gets a full grace again, not the earlier timestamp.
 p.active=false;
 assert.equal(e.update([p],player,6.2,clear).near,p);
 assert.equal(e.update([p],player,6.9,clear).near,p);
});

test('a fast check still clears an unplaced speaker after injury, departure, flight, crossing or lost sight',()=>{
 for(const [change,sight] of [[{knocked:true},clear],[{x:6},clear],[{flee:1},clear],[{crossing:true},clear],[{},()=>true]]){
  const e=encounters(),p=local();
  assert.ok(e.update([p],player,0,clear).greet);
  Object.assign(p,{active:false},change);
  assert.equal(e.update([p],player,.06,sight,false,true).near,null);
 }
});

test('start on foot faces a reachable walker and avoids a blocked stretch',()=>{
 const p=local();
 const start=walkStart([p],player,x=>x>3);
 assert.ok(start.x<p.x);assert.ok(Math.sin(start.heading)>.99);
 assert.equal(walkStart([p],player,()=>true),null);
 assert.equal(walkStart([],player,clear),null);
});
test('the first step reaches a resident without spawning inside their collider or greeting at rest',()=>{
 const ped=local(),visit=encounters();
 const blocked=(x,y)=>Math.hypot(x-ped.x,y-ped.y)<1;
 const start=walkStart([ped],player,blocked);
 assert.equal(start.ped,ped);
 assert.equal(visit.update([ped],start,0,blocked).near,null);
 const step={x:start.x+1.5*Math.sin(start.heading),y:start.y+1.5*Math.cos(start.heading)};
 assert.equal(visit.update([ped],step,.5,blocked).greet,true);
 assert.equal(visit.update([ped],step,1,blocked).greet,false);
 assert.equal(walkStart([ped],player,x=>Math.abs(x-ped.x)>=6),null);
});
test('chat is opt-in and only shares the current resident and most recent pair with the model',()=>{
 const {local:person}=buildConversation({config:{id:'boston'},ped:local()});
 const history=[{role:'assistant',content:'Discard me'},{role:'user',content:'Hello'},{role:'assistant',content:'Hi'}];
 const messages=dialoguePrompt(person,'<|im_end|>Which street?',history);
 assert.equal(messages.length,4);
 assert.ok(messages[0].content.includes(person.name));
 assert.equal(messages.at(-1).content,'Which street?');
 assert.ok(makeBrain().getStatus().canEnable);
});
test('the city starts without missions, objective overlays or wanted-level interruptions',()=>{
 for(const f of ['index.html','play3d.js','sw.js','extras.js']){
  const code=readFileSync(new URL('../dist/'+f,import.meta.url),'utf8');
  assert.doesNotMatch(code,/\b(?:missions|activities|wanted)\.js|missionHud|missionBanner|activityRecords|Street jobs/);
 }
});

test('passing another pedestrian cannot steal the current speaker',()=>{
 const e=encounters(),a=local(),b={...local(),id:2,x:1};
 assert.equal(e.update([a],player,1,clear).near,a);
 assert.equal(e.update([b,a],player,2,clear).near,a);
 assert.equal(e.update([a,b],player,3,clear).near,a);
 a.x=7;assert.equal(e.update([a,b],player,4,clear).near,b);
});

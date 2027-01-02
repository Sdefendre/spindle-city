import test from 'node:test';
import assert from 'node:assert/strict';
import {density} from '../dist/traffic-core.js';
import {stepWeather} from '../dist/weather.js';
import {umbrellaColor,umbrellaOpen,createCrowdView,createKnockdowns} from '../dist/engine/crowd.js';
import {createCast,PLAYER_LOOK} from '../dist/engine/actors.js';
import {fakeRenderer} from './helpers/fake-renderer.mjs';

test('most pedestrians carry umbrellas, with stable colors across crowd reordering',()=>{
 for(const {people} of Object.values(density)){
  const ids=Array.from({length:people},(_,id)=>id);
  const colors=ids.map(umbrellaColor),carriers=colors.filter(c=>c!==null);
  assert.ok(carriers.length>people/2&&carriers.length<people);
  assert.equal(new Set(carriers).size,5);
  assert.deepEqual(ids.reverse().map(umbrellaColor).reverse(),colors);
 }
});

test('walkers open at different times and follow the smoothed front back down',()=>{
 const weather=stepWeather(null,'clear');
 const ids=Array.from({length:density.high.people},(_,id)=>id).filter(id=>umbrellaColor(id)!==null);
 const amounts=()=>ids.map(id=>umbrellaOpen(id,weather.rain));
 assert.ok(amounts().every(v=>v===0));
 assert.ok(new Set(ids.map(id=>umbrellaOpen(id,.3))).size>1);
 for(const name of ['rain','overcast']){
  let previous=amounts();
  for(let frame=0;frame<240;frame++){
   stepWeather(weather,name,1/30);
   const next=amounts();
   for(const [i,v] of next.entries()){
    assert.ok(v>=0&&v<=1);
    assert.ok(name==='rain'?v>=previous[i]:v<=previous[i]);
    assert.ok(Math.abs(v-previous[i])<.05);
   }
   previous=next;
  }
  assert.ok(previous.every(v=>v===(name==='rain'?1:0)));
 }
 assert.ok(weather.wet>.5,'umbrellas close before the streets dry');
});

test('the umbrella batch follows the current actor and knock-down state',()=>{
 const r=fakeRenderer(),view=createCrowdView(r,createCast(r),'fall-river');
 const people=[0,1,2].map((id,i)=>({id,x:0,y:[5,38,80][i]*1.5,scale:1,variant:PLAYER_LOOK,c:{root:{visible:true,rotation:{y:0}}}}));
 const draw=rain=>{view.draw([],people,[0,2,0],.016,{limit:4,range:120,rain});return view.umbrellas.count};
 assert.equal(draw(0),0);
 assert.equal(draw(1),2);
 createKnockdowns({blocked:()=>false}).knock(people[0],0,1,6);
 assert.equal(draw(1),1);
 people[1].x=12;
 draw(1);
 const [x,,,,red,g,b]=view.umbrellas.items[0],c=umbrellaColor(1);
 assert.ok(Math.abs(x-8)<.2);
 assert.deepEqual([red,g,b].map(v=>Math.round(v*255)),[c>>16,(c>>8)&255,c&255]);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {TIERS} from '../dist/engine/renderer.js';
import {weatherAt,stepWeather,visibility} from '../dist/weather.js';
import {stepDriving} from '../dist/driving.js';

test('weather schedule covers all fronts, including time skips and validated overrides',()=>{
 assert.deepEqual([6,9,15,18,21,0].map(h=>weatherAt(h)),['fog','overcast','clear','rain','clear','clear']);
 assert.equal(weatherAt(15,'rain'),'rain');assert.equal(weatherAt(18,'clear'),'clear');
 assert.equal(weatherAt(17.5),'clear');assert.equal(weatherAt(17.9),'overcast');
 assert.equal(weatherAt(18,'constructor'),'rain');
});
test('fronts ease in independently of frame rate; wet grip lingers after rain',()=>{
 const dry=stepWeather(null,'clear'),first=stepWeather({...dry},'rain',1/60);
 assert.ok(first.rain>0&&first.rain<.01);assert.equal(stepWeather(dry,'clear',1),dry);
 const wet=stepWeather({...dry},'rain',10);let many={...dry};
 for(let i=0;i<600;i++)many=stepWeather(many,'rain',1/60);
 for(const k of ['rain','cloud','fog','wet'])assert.ok(Math.abs(wet[k]-many[k])<1e-8);
 const after=stepWeather({...wet},'clear',10);
 assert.ok(after.rain<.01&&after.wet>.5&&after.wet<wet.wet);
 assert.ok(stepWeather(after,'clear',150).wet<.01);
});
test('fog fades before the draw limit even on the shortest night setting',()=>{
 for(const day of [0,1])for(const far of [350,900,1200]){
  let last=Infinity;const v={};
  for(const fog of [0,.1,.32,1]){
   assert.equal(visibility(v,far,day,fog),v);
   assert.ok(v.near>0&&v.near<v.far&&v.far<=far&&v.far<last);last=v.far;
  }
 }
});
test('rain lengthens stops for both pedal and reverse-key braking without adding speed',()=>{
 for(const input of [{brake:1},{throttle:-1}]){
  const stop=wet=>{
   const state={x:0,z:0,heading:0,speed:18};
   // One physics substep per sample catches the stop before held S starts reversing.
   for(let i=0;i<800&&state.speed>0;i++)stepDriving(state,{...input,wet},.005);
   assert.equal(state.speed,0);return state.z;
  };
  assert.ok(stop(1)>stop(.5)&&stop(.5)>stop(0));
 }
});
test('rain is cheaper on mobile',()=>{
 assert.ok(TIERS.mobile.rain<TIERS.high.rain/2&&TIERS.balanced.rain<TIERS.high.rain);
});

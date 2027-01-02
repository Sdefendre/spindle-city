import test from 'node:test';
import assert from 'node:assert/strict';
import {solarCycle} from '../dist/sky.js';
import {lighting} from '../dist/engine/atmosphere.js';
import {stepWeather} from '../dist/weather.js';

test('solar cycle fills the same output object across lighting changes',()=>{
 const output={};
 for(const hour of [12,18,0,6]){
  assert.equal(solarCycle(hour,output),output);
  assert.deepEqual(output,solarCycle(hour));
 }
});

test('solar arc runs east to west and joins at midnight without a lighting cut',()=>{
 assert.ok(solarCycle(6).x>.99);assert.ok(solarCycle(18).x<-.99);
 for(let i=0;i<24*60;i++){
  const a=solarCycle(i/60),b=solarCycle(((i+1)/60)%24);
  assert.ok(Math.abs(Math.hypot(a.x,a.y,a.z)-1)<1e-8);
  assert.ok(a.day>=0&&a.day<=1&&a.low>=0&&a.low<=1);
  for(const key of Object.keys(a))assert.ok(Math.abs(a[key]-b[key])<.06,key);
 }
});
test('noon, sunset and moonlight have distinct intensity and exposure',()=>{
 const noon=solarCycle(12),dusk=solarCycle(18),night=solarCycle(0);
 assert.equal(noon.day,1);assert.equal(night.day,0);
 assert.ok(noon.intensity>night.intensity&&night.intensity>dusk.intensity);
 assert.ok(night.exposure>noon.exposure);assert.ok(dusk.low>.99);
 const clear=stepWeather(null,'clear'),a=lighting(12,clear,900),b=lighting(0,clear,900);
 assert.ok(a.sun[0]>b.sun[0]&&a.ambSky[1]>b.ambSky[1]);assert.equal(a.beam,0);assert.equal(b.beam,1);
});

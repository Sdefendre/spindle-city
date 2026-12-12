import test from 'node:test';
import assert from 'node:assert/strict';
import {audioSettings,createRadio,nextStation,stations} from '../dist/radio.js';
import {createDrivingAudio} from '../dist/audio.js';

test('radio wraps in either direction, including off; volume is clamped, invalid data ignored',()=>{
 assert.equal(nextStation(0,-1),stations.length-1);
 assert.equal(nextStation(stations.length-1,1),0);
 assert.deepEqual(audioSettings({station:0,master:0,music:2,sfx:-1}),{station:0,master:0,music:1,sfx:0});
 for(const station of [null,'0',1.5,-1,99])assert.deepEqual(audioSettings({station,master:NaN}),audioSettings());
});

test('selection, independent radio off and master/music/effects levels survive a reload',t=>{
 let value='bad json';
 const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 t.after(()=>{if(original)Object.defineProperty(globalThis,'localStorage',original);else delete globalThis.localStorage});
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>value,setItem:(k,v)=>value=v}});
 const notices=[],engine=createDrivingAudio(s=>notices.push(s));
 engine.update({driving:true});engine.update({driving:true});assert.equal(notices.length,1);
 engine.tune(-1);assert.equal(notices.at(-1),'Radio off');assert.equal(engine.muted,false);
 engine.setMix({master:.7,music:0,sfx:.4});
 assert.deepEqual(createDrivingAudio().mix,{station:0,master:.7,music:0,sfx:.4});
 engine.setMuted(true);engine.update({driving:false});engine.update({driving:true});assert.equal(notices.length,2);
});

// Instrument the scheduler, not a claim about audio output or browser performance.
function score(quality){
 const notes=[],levels=[];
 const param={setValueAtTime(){},exponentialRampToValueAtTime(){},linearRampToValueAtTime(){},setTargetAtTime:v=>levels.push(v)};
 const ctx={currentTime:0,createGain:()=>({context:ctx,gain:param,connect(){}}),
  createOscillator(){const note={frequency:param,connect:b=>b,start(t){this.from=t},stop(t){this.to=t}};notes.push(note);return note}};
 const radio=createRadio(ctx.createGain());
 for(let id=1;id<stations.length;id++){
  const start=notes.length;
  for(let i=0;i<1200;i++){radio(id,quality);ctx.currentTime+=1/30}
  assert.ok(notes.length>start);
  const before=notes.length;ctx.currentTime+=600;radio(id,quality);
  assert.ok(notes.length-before<=8,'no catch-up burst');
  radio(0,quality);assert.equal(levels.at(-1),0);
  const count=notes.length;ctx.currentTime+=2;radio(0,quality);assert.equal(notes.length,count);
 }
 assert.ok(notes.every(n=>n.to>n.from&&n.to-n.from<5.1),'all sources stop');
 return notes.length;
}
test('all scores stop on exit and schedule fewer voices on lower presets',()=>{
 const high=score('high'),balanced=score('balanced'),mobile=score('mobile');
 assert.ok(mobile<balanced&&balanced<high);
});

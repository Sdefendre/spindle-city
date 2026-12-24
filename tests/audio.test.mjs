import test from 'node:test';
import assert from 'node:assert/strict';
import {evSound,shoreLevel,cityBed,drivingSound,createDrivingAudio} from '../dist/audio.js';

test('unlock, mute, master and effects levels share one graph; interrupted audio waits for a gesture',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const fetch=globalThis.fetch,oscillators=[];let created=0,notes=0,targets=0;
 const param=()=>({setTargetAtTime(v){targets++;this.value=v},setValueAtTime(){},exponentialRampToValueAtTime(){},linearRampToValueAtTime(){}});
 globalThis.AudioContext=class {
  constructor(){created++;this.state='suspended';this.currentTime=0;this.sampleRate=8000}
  async resume(){if(this.denied)throw new Error('gesture required');this.state='running'}
  async suspend(){this.state='suspended'}
  createGain(){return {context:this,gain:param(),connect(to){this.to=to;return to}}}
  createBuffer(){return {getChannelData:()=>new Float32Array(1)}}
  createDynamicsCompressor(){return {...this.createGain(),threshold:{},knee:{},ratio:{}}}
  createBiquadFilter(){return {...this.createGain(),frequency:param()}}
  createBufferSource(){return {...this.createGain(),start(){}}}
  createOscillator(){return {...this.createGain(),frequency:param(),start(){notes++;oscillators.push(this)},stop(){}}}
 };
 globalThis.fetch=async()=>{throw new Error('recordings offline')};
 t.after(()=>{delete globalThis.AudioContext;globalThis.fetch=fetch});
 const audio=createDrivingAudio();audio.setActive(true);assert.equal(created,0);
 await audio.unlock();const bus=audio.effects,ctx=bus.context;
 audio.setMix({master:.5,music:.4,sfx:.2});assert.equal(bus.gain.value,.2);assert.equal(bus.to.gain.value,.325);
 const start=oscillators.length;audio.event('horn');
 const horn=oscillators.slice(start);
 assert.deepEqual(horn.map(o=>o.frequency.value),[345,432]);
 assert.ok(horn.every(o=>o.to.to===bus),'both horn notes use the effects mixer, not music or master');
 audio.update({driving:true,speed:12,lateral:9});const first=notes;
 const steady=targets;ctx.currentTime+=.016;
 audio.update({driving:true,speed:12,lateral:9});
 assert.equal(targets,steady,'unchanged targets keep ramping without new automation');
 audio.update({driving:true,speed:13,lateral:9});assert.ok(targets>steady);
 audio.setMuted(true);assert.equal(bus.to.gain.value,0);ctx.currentTime+=10;
 audio.event('horn');audio.update({driving:true});assert.equal(notes,first);
 audio.setMuted(false);ctx.state='interrupted';assert.equal(audio.ready,false);
 audio.update({driving:true});assert.equal(notes,first);
 await audio.unlock();audio.update({driving:true});assert.ok(notes>first);assert.equal(created,1);
 audio.setActive(false);assert.equal(bus.to.gain.value,0);
 t.mock.timers.tick(1900);assert.equal(ctx.state,'running');
 audio.setActive(true);t.mock.timers.tick(500);assert.equal(ctx.state,'running');
 audio.setActive(false);t.mock.timers.tick(2100);assert.equal(ctx.state,'suspended');
 audio.setActive(true);await Promise.resolve();assert.equal(audio.ready,true);
 audio.setActive(false);t.mock.timers.tick(2100);ctx.denied=true;
 audio.setActive(true);await Promise.resolve();assert.equal(audio.ready,false);
 ctx.denied=false;assert.ok(await audio.unlock());assert.equal(created,1);
});

test('neither entering a car nor tuning announces a silent station',()=>{
 for(const muted of [{music:0},{master:0}]){
  const messages=[],audio=createDrivingAudio(s=>messages.push(s));
  audio.setMix(muted);audio.update({driving:true});audio.tune(1);
  assert.deepEqual(messages,[]);
  audio.setMix({master:1,music:1});audio.tune(1);assert.equal(messages.length,1);
 }
});

test('load and speed raise the rev; the SUV and ordinary cars have distinct idle and pitch',()=>{
 for(const electric of [false,true]){
  const idle=drivingSound(0,0,0,electric,false),roll=drivingSound(12,0,0,electric,false);
  const full=drivingSound(12,1,0,electric,false);
  assert.ok(idle.rev<roll.rev&&roll.rev<full.rev&&roll.level<full.level);
  assert.deepEqual(full,drivingSound(-12,-1,0,electric,false));
  assert.equal(idle.level===0,electric);
 }
 assert.notEqual(drivingSound(16,1,0,true,false).rev,drivingSound(16,1,0,false,false).rev);
});
test('tyres react to the surface and high lateral load, not parking manoeuvres',()=>{
 const road=drivingSound(12,1,5,true,false),rough=drivingSound(12,1,5,true,true);
 assert.equal(road.slip,0);assert.ok(rough.slip>road.slip&&rough.tyreHz>road.tyreHz);
 assert.equal(drivingSound(3,0,20,false,false).slip,0);
 assert.equal(drivingSound(20,0,-40,false,false).slip,1);
});
test('day, night and road class select the ambience',()=>{
 assert.deepEqual(cityBed(6,'residential'),{night:false,busy:false});
 assert.deepEqual(cityBed(18,'primary'),{night:true,busy:true});
 assert.ok(cityBed(0,'service').night);assert.ok(!cityBed(15,'trunk').night);
});

test('shore mix follows nearest edge including closing and repeated vertices',()=>{
 const water=[{box:{x:0,y:0,r:300,b:300},p:[[0,0],[300,0],[300,0],[300,300],[0,300]]}];
 assert.equal(shoreLevel(water,-60,150),.5);
 assert.equal(shoreLevel(water,300,10),1);
 assert.equal(shoreLevel(water,421,300),0);
 assert.equal(shoreLevel([],0,0),0);
});

test('bridge spans retain water ambience beyond the shoreline fade radius',()=>{
 const lake={box:{x:0,y:0,r:600,b:600},p:[[0,0],[600,0],[600,600],[0,600]]};
 assert.equal(shoreLevel([lake],300,300),1);
});

test('coast fill edges do not create sound on dry land',()=>{
 const coast={box:{x:-7000,y:0,r:600,b:600},coastPoints:2,
  p:[[600,0],[600,600],[-7000,600],[-7000,0]]};
 assert.equal(shoreLevel([coast],300,-1),0);
 assert.equal(shoreLevel([coast],300,601),0);
 assert.equal(shoreLevel([coast],300,300),1);
 assert.equal(shoreLevel([coast],660,300),.5);
});

test('EV pitch follows wheel speed and load controls traction volume',()=>{
 const coast=evSound(12,0,0,-1.5),power=evSound(12,1,0,4);
 assert.ok(power.traction>coast.traction&&coast.regen>power.regen);
 assert.equal(power.rate,coast.rate);
 assert.ok(evSound(25,1,0,1).rate>power.rate);
 assert.equal(power.backing,0);
});
test('EV brakes override power and reverse warning waits for backwards movement',()=>{
 const pedal=evSound(10,1,1,-9),opposite=evSound(10,-1,0,-7);
 assert.deepEqual(pedal,opposite);
 assert.equal(pedal.traction,0);
 assert.ok(pedal.regen>evSound(10,0,.5,-4).regen);
 assert.equal(pedal.backing,0);
 const reverse=evSound(-3,-1,0,-3);
 assert.ok(reverse.backing>0&&reverse.traction>0);
 assert.equal(reverse.regen,0);
 assert.ok(evSound(-3,1,0,7).regen>0);
 for(const key of ['traction','regen','backing'])assert.equal(evSound(0,-1,0,0)[key],0);
});

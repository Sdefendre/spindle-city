// EV, road, wind and impact synthesis mixed with locally hosted, licensed
// recordings. One AudioContext, bounded voices, no audio network dependency.
import {audioSettings,createRadio,nextStation,stations,tone} from './radio.js';
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
// Sound only: lateral acceleration is supplied by the driving model.
export function drivingSound(speed,throttle,lateral,electric,rough){
 const v=Math.min(Math.abs(speed),36),load=clamp(Math.abs(throttle),0,1);
 const rev=electric?84+v*12+load*32:37+v*4+load*23;
 const slip=v>5?clamp((Math.abs(lateral)-(rough?3:5))/8,0,1):0;
 return {rev,level:(electric&&v<.1&&!load?0:.022)+load*.052+v*.0005,slip,
  tyreHz:(rough?880:480)+v*(electric?48:58)};
}
// Wheel speed sets pitch. Opposite pedal input slows the car until it
// actually changes direction, including when pulling out of reverse.
export function evSound(speed,throttle,brake,acceleration){
 const v=Math.abs(speed),motion=clamp(v/1.4,0,1);
 const opposing=throttle*speed<0;
 const stop=clamp(Math.max(brake,opposing?Math.abs(throttle):0),0,1);
 const load=stop?0:clamp(Math.abs(throttle),0,1);
 const lift=load<.02?clamp(-Math.sign(speed)*acceleration/5,0,.32):0;
 const regen=motion*Math.max(stop,lift);
 return {
  traction:motion*(.035+.15*load)*(1-regen),
  regen:regen*.19,
  backing:speed<0?.21*clamp(v/.45,0,1):0,
  rate:.43+Math.min(v,36)*.039,
  warningRate:.9+Math.min(v,6)*.035
 };
}
export function cityBed(hour,type){
 const busy=type==='motorway'||type==='trunk'||type==='primary';
 return {night:hour<6||hour>=18,busy};
}
function chirp(bus,night,level,quality){
 const t=bus.context.currentTime+.02,n=quality==='mobile'?2:quality==='balanced'?3:4;
 const base=night?3900:1600+Math.random()*700;
 for(let i=0;i<n;i++){
  const f=base*(night?1:i%2?.9:1.1);
  tone(bus,t+i*(night?.072:.135),f,night?.055:.12,level,'sine',f*(night?1.03:i%2?1.38:.76));
 }
}
export function createDrivingAudio(notify=()=>{},water=[]){
 const key='spindle-audio-v1';let saved;
 try{saved=JSON.parse(localStorage.getItem(key))}catch{}
 let mix=audioSettings(saved),music,sfx,radio,inCar=false,chat=false;
 function applyMix(){
  if(!ctx)return;
  gain(master.gain,active&&!muted?.65*mix.master:0);
  gain(music.gain,mix.music*(chat?.1:1));gain(sfx.gain,mix.sfx*(chat?.18:1));
  if(!active||muted||!mix.master||!mix.music)radio(0);
 }
 function setMix(values){
  mix=audioSettings({...mix,...values});applyMix();
  try{localStorage.setItem(key,JSON.stringify(mix))}catch{}
 }
 function announce(){
  if(muted||!mix.master||!mix.music)return;
  const {name,track}=stations[mix.station];
  notify(track?name+' · '+track:name);
 }
 function tune(dir){setMix({station:nextStation(mix.station,dir)});announce()}
 let nextCall=0,ctx=null,master=null,muted=false,active=false,unlocked=false,nodes=null,lastStep=0,lastImpact=-1,buffers={};
 let step=0,shore=0,nextShore=0;
 const cutoff={traction:3400,regen:2900,backing:1700,traffic:1500,skid:2400,harbor:8000};
 const files={traction:'ev-traction.wav',regen:'ev-regen.wav',backing:'ev-backing.wav',
  harbor:'harbor.wav',
  step0:'step0.wav',step1:'step1.wav',step2:'step2.wav',step3:'step3.wav',
  open:'door-open.wav',close:'door-close.wav',skid:'tire-skid.wav',traffic:'traffic-pass.wav'};
 // Automation keeps ramping between frames. Only schedule a changed target.
 const targets=new WeakMap();
 function gain(param,value,tau=.08){
  if(targets.get(param)===value)return;
  param.setTargetAtTime(value,ctx.currentTime,tau);targets.set(param,value);
 }
 function noiseBuffer(){const b=ctx.createBuffer(1,ctx.sampleRate*3,ctx.sampleRate),a=b.getChannelData(0);let v=0;for(let i=0;i<a.length;i++){v=(v+(Math.random()*2-1)*.035)/1.035;a[i]=v*5}return b;}
 function bed(buffer,type,hz){const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),g=ctx.createGain();source.buffer=buffer;source.loop=true;filter.type=type;filter.frequency.value=hz;g.gain.value=0;source.connect(filter).connect(g).connect(sfx);source.start();return {source,filter,g};}
 function oscillator(type,hz){const source=ctx.createOscillator(),g=ctx.createGain();source.type=type;source.frequency.value=hz;g.gain.value=0;source.connect(g).connect(sfx);source.start();return{source,g};}
 let idleTimer;
 function suspendSoon(){
  clearTimeout(idleTimer);
  idleTimer=setTimeout(()=>{
   if(!active&&ctx.state==='running')ctx.suspend().catch(()=>{});
  },2000);
 }
 async function unlock(){
  if(!ctx){
   const AC=globalThis.AudioContext||globalThis.webkitAudioContext;if(!AC)return false;ctx=new AC({latencyHint:'interactive'});
   master=ctx.createGain();master.gain.value=0;const limit=ctx.createDynamicsCompressor();limit.threshold.value=-16;limit.knee.value=16;limit.ratio.value=5;master.connect(limit).connect(ctx.destination);
   music=ctx.createGain();sfx=ctx.createGain();music.connect(master);sfx.connect(master);radio=createRadio(music);
   const noise=noiseBuffer();nodes={road:bed(noise,'lowpass',900),wind:bed(noise,'highpass',700),motor:oscillator('triangle',84),motor2:oscillator('sine',310),reverse:oscillator('sine',620),squeal:oscillator('sine',970)};
   for(const [key,file] of Object.entries(files))fetch('assets/audio/'+file,{priority:'low'}).then(r=>{if(!r.ok)throw new Error(file);return r.arrayBuffer()}).then(b=>ctx.decodeAudioData(b)).then(buffer=>{buffers[key]=buffer;if(cutoff[key])nodes[key]=bed(buffer,'lowpass',cutoff[key])}).catch(()=>{});
  }
  try{await ctx.resume()}catch{unlocked=false;return false}
  unlocked=ctx.state==='running';applyMix();
  if(!active)suspendSoon();
  return unlocked;
 }
 function setActive(value){
  if(active===value)return;
  active=value;if(!ctx)return;
  clearTimeout(idleTimer);applyMix();
  if(active)unlock(); // A blocked resume leaves ready false for the next user gesture.
  else suspendSoon();
 }
 function setMuted(value){muted=value;applyMix();}
 function thump(strength=.3,foot=false){if(!ctx||!active||muted||!unlocked)return;const now=ctx.currentTime;
  const oscillator=ctx.createOscillator(),g=ctx.createGain();oscillator.type='triangle';oscillator.frequency.setValueAtTime(foot?100:95,now);oscillator.frequency.exponentialRampToValueAtTime(foot?55:30,now+.18);g.gain.setValueAtTime(clamp(strength,0,.65),now);g.gain.exponentialRampToValueAtTime(.001,now+(foot?.1:.35));oscillator.connect(g).connect(sfx);oscillator.start();oscillator.stop(now+.4);
 }
 function event(name,strength=1){if(!ctx||!active||muted||!unlocked)return;if(name==='horn'){
   for(const hz of [345,432]){
    const {source,g}=oscillator('triangle',hz),t=ctx.currentTime;
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.07,t+.025);g.gain.setValueAtTime(.07,t+.19);g.gain.linearRampToValueAtTime(0,t+.23);source.stop(t+.24);
   }
   return;
  }
  if(name==='impact'){if(ctx.currentTime-lastImpact<.3)return;lastImpact=ctx.currentTime;thump(clamp(strength/16,.08,.6));return;}const buffer=buffers[name];if(!buffer){thump(.09);return;}const source=ctx.createBufferSource(),g=ctx.createGain();source.buffer=buffer;g.gain.value=.28;source.connect(g).connect(sfx);source.start();}
 function update({speed=0,throttle=0,brake=0,acceleration=0,lateral=0,driving=false,walking=false,running=false,x=0,y=0,nearTraffic=0,inside=false,quality='high',hour=12,roadType='',rough=false,electric=false,dt=.016}={}){
  if(inCar!==driving){inCar=driving;if(driving)announce()}
  if(!ctx||!nodes||!unlocked||ctx.state!=='running'||!active||muted||!mix.master)return;
  radio(driving&&mix.music?mix.station:0,quality);
  const v=Math.abs(speed),road=clamp(v/27,0,1),cabin=inside?.64:1;
  const {rev,level,slip,tyreHz}=drivingSound(speed,throttle,lateral,electric,rough);
  const {night,busy}=cityBed(hour,roadType);
  gain(nodes.road.g.gain,driving?road*(rough?.46:.32)*cabin:0);gain(nodes.road.filter.frequency,tyreHz);
  gain(nodes.wind.g.gain,driving?Math.max(0,v-6)/24*.12*cabin:.009);
  if(nodes.harbor){
   if(ctx.currentTime>=nextShore){
    shore=shoreLevel(water,x,y);
    nextShore=ctx.currentTime+(quality==='mobile'?.5:.25);
   }
   gain(nodes.harbor.g.gain,shore*(night?.13:.22)*(inside?.3:1),.45);
  }
  const ev=driving&&electric?evSound(speed,throttle,brake,acceleration):null;
  for(const key of ['traction','regen','backing']){
   const node=nodes[key];if(!node)continue;
   gain(node.g.gain,ev?ev[key]*cabin:0,.065);
   if(!ev)continue;
   gain(node.source.playbackRate,key==='backing'?ev.warningRate:ev.rate,.09);
   gain(node.filter.frequency,cutoff[key]*(inside?.52:1));
  }
  // Keep the original motor as a quiet fundamental, or full fallback offline.
  const sampled=ev&&nodes.traction&&nodes.regen;
  const motor=driving?level*cabin*(sampled?.12*clamp(v,0,1):1):0;
  gain(nodes.motor.g.gain,motor);gain(nodes.motor.source.frequency,rev,.12);
  gain(nodes.motor2.g.gain,motor*(electric?.34:.55));gain(nodes.motor2.source.frequency,rev*(electric?2.01:3.02),.13);
  gain(nodes.reverse.g.gain,driving&&speed<-.2&&!(ev&&nodes.backing)?.025:0);
  gain(nodes.squeal.g.gain,driving?slip*(nodes.skid?.014:.04)*cabin:0,.04);
  gain(nodes.squeal.source.frequency,780+v*8+slip*265,.03);
  if(nodes.skid){
   gain(nodes.skid.g.gain,driving?slip*.32*cabin:0,.04);
   gain(nodes.skid.source.playbackRate,.83+slip*.23+v*.006);
  }
  if(nodes.traffic)gain(nodes.traffic.g.gain,((busy?.026:.009)*(night?.55:1)+clamp(nearTraffic,0,1)*.075)*cabin);
  if(ctx.currentTime>=nextCall&&mix.sfx){
   chirp(sfx,night,(driving?.009:.019)*cabin*(busy?.4:1),quality);
   nextCall=ctx.currentTime+(night?1.2:3)+Math.random()*(night?1:5)+(quality==='mobile'?2:0);
  }
  lastStep+=dt;if(walking&&lastStep>(running?.28:.48)){
   lastStep=0;
   const index=step++%4,buffer=buffers['step'+index];
   if(!buffer){thump(running?.065:.04,true);return;}
   const source=ctx.createBufferSource(),g=ctx.createGain();
   source.buffer=buffer;
   source.playbackRate.value=(running?1.09:.98)+Math.random()*.05;
   g.gain.value=[.55,.26,.38,.38][index]*(running?1.35:1);
   source.connect(g).connect(sfx);source.start();
  }
 }
 return{unlock,setActive,setMuted,update,event,tune,setMix,setChat(value){chat=value;applyMix()},get dialogue(){return master},get mix(){return {...mix}},get effects(){return sfx},get ready(){return unlocked&&ctx.state==='running'},get muted(){return muted}};
}

// Map coordinates match the player, including on bridges. Cull distant
// polygons before projecting onto each shoreline segment.
export function shoreLevel(water,x,y){
 const radius=120;
 let best=radius*radius;
 for(const {p,box,coastPoints} of water){
  if(x<box.x-radius||x>box.r+radius||y<box.y-radius||y>box.b+radius)continue;
  let inside=false;
  for(let i=0,j=p.length-1;i<p.length;j=i++){
   const dx=p[i][0]-p[j][0],dy=p[i][1]-p[j][1];
   const ax=x-p[j][0],ay=y-p[j][1];
   // Use the full polygon for containment, but only mapped edges for distance.
   if((p[i][1]>y)!==(p[j][1]>y)&&ax<dx*ay/dy)inside=!inside;
   if(coastPoints!==undefined&&(i===0||i>=coastPoints))continue;
   const t=clamp((ax*dx+ay*dy)/(dx*dx+dy*dy||1),0,1);
   best=Math.min(best,(ax-t*dx)**2+(ay-t*dy)**2);
  }
  if(inside)return 1;
 }
 return 1-Math.sqrt(best)/radius;
}

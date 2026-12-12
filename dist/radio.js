// Original eight-bar scores. Each chord is a bass note and three upper voices
// in MIDI semitones. Patterns select chord tones on an eighth-note grid.
export const stations=[
 {name:'Radio off'},
 {name:'Loom FM',track:'Night Shuttle',bpm:112,
  chords:[[38,53,57,60],[34,53,57,62],[41,52,57,60],[36,52,55,62]],
  pattern:[1,2,3,2,1,3,2,3,2,0,1,2,3,2,0,1]},
 {name:'Porch 88',track:'Side Street',bpm:78,
  chords:[[41,52,55,57],[40,50,55,59],[38,53,57,60],[33,49,55,59]],
  pattern:[3,0,2,0,0,1,0,2,0,1,0,3,2,0,0,0]},
 {name:'Estuary',track:'Slack Tide',bpm:60,
  chords:[[36,52,55,62],[43,50,57,59],[33,52,55,60],[41,52,55,57]],
  pattern:[2,0,0,3,0,0,1,0,0,0,3,0,2,0,0,0]},
];
const defaults={master:1,music:.65,sfx:1,station:1};
export function audioSettings(saved){
 const mix={...defaults};
 for(const key of ['master','music','sfx'])if(Number.isFinite(saved?.[key]))mix[key]=Math.min(1,Math.max(0,saved[key]));
 if(Number.isInteger(saved?.station)&&saved.station>=0&&saved.station<stations.length)mix.station=saved.station;
 return mix;
}
export const nextStation=(id,dir)=>(id+dir+stations.length)%stations.length;
const hz=midi=>440*2**((midi-69)/12);

// Each note owns a finite envelope. Nothing schedules work between game frames.
export function tone(bus,t,f,duration,level,type='sine',end=f,attack=.012){
 const ctx=bus.context,o=ctx.createOscillator(),v=ctx.createGain();
 o.type=type;o.frequency.setValueAtTime(f,t);
 if(end!==f)o.frequency.exponentialRampToValueAtTime(end,t+duration*.75);
 v.gain.setValueAtTime(0,t);v.gain.linearRampToValueAtTime(level,t+attack);
 v.gain.exponentialRampToValueAtTime(.0001,t+duration);
 o.connect(v).connect(bus);o.start(t);o.stop(t+duration+.01);
}
function playStep(bus,id,step,t,quality){
 const {chords,pattern,bpm}=stations[id],beat=60/bpm,i=step%8,bar=Math.floor(step/8);
 const chord=chords[bar%4],lofi=id===2,ambient=id===3,mobile=quality==='mobile';
 const note=pattern[(step+(bar>=4?8:0))%16];
 if(lofi&&i%2)t+=beat*.07;
 if(i===0||(!ambient&&i===(lofi?5:4))){
  tone(bus,t,hz(chord[0]),beat*(ambient?4:1.7),.13,lofi?'sine':'triangle');
  if(!mobile&&(!i||lofi)){
   for(const n of chord.slice(1,quality==='high'?4:3))tone(bus,t,hz(n),beat*(ambient?5:1.9),.045,'sine',hz(n),ambient?.8:.04);
  }
 }
 if(note){
  const f=hz(chord[note]+(bar===7||ambient?24:12));
  tone(bus,t,f,beat*(ambient?2.8:lofi?1.2:.53),ambient?.064:.08,id===1?'triangle':'sine',f,ambient?.14:.009);
  if(quality==='high'&&i%2===0)tone(bus,t+beat*.75,f,beat*.72,.021);
 }
 if(!ambient){
  if(lofi?i===0||i===5:i%2===0)tone(bus,t,145,.2,.2,'sine',40,.004);
  if(i===2||i===6)tone(bus,t,240,.12,.047,'triangle',115,.003);
  if(!mobile&&i%2)tone(bus,t,6700,.043,.012,'square',4100,.002);
 }
}
export function createRadio(output){
 const ctx=output.context;
 const buses=stations.map(()=>{const b=ctx.createGain();b.gain.value=0;b.connect(output);return b});
 let current=0,step=0,next=0;
 return function update(id,quality){
  const now=ctx.currentTime;
  if(current!==id){
   buses[current].gain.setTargetAtTime(0,now,.085);
   current=id;step=0;next=now+.015;
   if(id)buses[id].gain.setTargetAtTime(1,now,.12);
  }
  if(!id)return;
  // Never replay a backlog after a stall, background tab or iOS interruption.
  if(next<now)next=now+.01;
  while(next<now+.13){
   playStep(buses[id],id,step,next,quality);
   step=(step+1)%64;next+=30/stations[id].bpm;
  }
 };
}

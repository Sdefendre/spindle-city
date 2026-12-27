import {mouthOpening} from './speech-motion.js';
import {actor,clipPath} from './voice-cast.js';

// A hint for the usual starting sidewalk. walkStart confirms the actual
// speaker on each device, which can differ with crowd size or obstructions.
let opening;
export function warmOpening(city){
 const id={boston:0,'fall-river':1,'new-bedford':2}[city];
 if(Number.isInteger(id)){
  const place=city.replace('-','');
  opening=prepare(id,['hello','greeting','neighborhood',place,'drive','name-'+place,'food','mood','hobby','joke','bye','thanks','unsure']);
 }
}
function fetchClip(id,key,priority,signal){
 const url=new URL(clipPath(id,key),import.meta.url);
 return fetch(url,{priority,signal}).then(r=>r.ok?r.arrayBuffer():null).catch(()=>null);
}
function prepare(id,keys,priority='high',controller){
 const clips=new Map();
 for(const key of keys)clips.set(key,fetchClip(id,key,priority,controller?.signal));
 const batch={id,clips,controller,helloReady:false};
 if(controller)clips.get('hello').then(bytes=>{batch.helloReady=!!bytes});
 return batch;
}

// Short authored lines are pre-rendered by Kokoro. Only custom answers need
// the speech worker. Reuse the game's unlocked audio context on touch devices.
export function makeVoice(engine){
 let worker,loading=false,ready=false,failed=false,percent=0,deadline;
 let turn=0,lineStart=0,playing=null,request=null,reply=null,first=opening,alternate,topics;
 opening=null;
 function prepareHello(id,approaching=false){
  // Another resident can greet us before we reach the spawn target.
  if(first?.id===id)return;
  if(alternate?.id===id){
   if(!approaching&&!alternate.clips.has('greeting')){
    alternate.clips.set('greeting',fetchClip(id,'greeting','high'));
   }
   return;
  }
  alternate?.controller?.abort();
  // While passing through a neighborhood, defer the longer line until talking.
  alternate=approaching?prepare(id,['hello'],'low',new AbortController()):prepare(id,['hello','greeting']);
 }
 function prepareTopics(id,city){
  if(engine.muted||!engine.mix.master)return;
  const keys=['neighborhood',city,'drive','name-'+city,'food','mood','hobby','joke','bye','thanks','unsure'];
  if(topics?.id!==id)topics=first?.id===id?first:prepare(id,keys);
 }
 function stop(){
  turn++;
  request?.abort();request=null;reply=null;
  if(playing){
   playing.onended=null;
   playing.stop();playing.disconnect();playing=null;
  }
 }
 function play(id,buffer){
  const bus=engine.dialogue;
  if(turn!==id||!bus||engine.muted||!engine.mix.master)return;
  const source=bus.context.createBufferSource();
  source.buffer=buffer;source.connect(bus);
  source.onended=()=>{source.disconnect();if(playing===source)playing=null};
  lineStart=bus.context.currentTime;
  source.start();playing=source;
 }
 function reset(){
  clearTimeout(deadline);
  worker?.terminate();worker=null;ready=loading=false;reply=null;
 }
 function fail(){
  reset();failed=true;
 }
 function arm(){
  // Startup includes the worker import and WASM download. Neither reports
  // model progress while waiting behind the city's first asset requests.
  clearTimeout(deadline);deadline=setTimeout(fail,loading?300000:90000);
 }
 function enable(){
  if(worker||engine.muted||!engine.mix.master)return;
  failed=false;loading=true;percent=0;
  try{
   worker=new Worker(new URL('./npc-speech-worker.js',import.meta.url),{type:'module'});
   arm();
   worker.onerror=fail;
   worker.onmessage=({data})=>{
    if(data.error){fail();return}
    if(data.percent!==undefined){percent=data.percent;arm();return}
    clearTimeout(deadline);
    if(data.ready){
     loading=false;ready=true;
     if(reply){arm();worker.postMessage(reply)}
     return;
    }
    if(data.id!==turn||!engine.dialogue)return;
    reply=null;
    const buf=engine.dialogue.context.createBuffer(1,data.audio.length,data.sampling_rate);
    buf.copyToChannel(data.audio,0);
    play(data.id,buf);
   };
   worker.postMessage({});
  }catch{fail()}
 }
 async function speak(person,text,key){
  stop();
  const id=turn,bus=engine.dialogue;
  if(!bus||engine.muted||!engine.mix.master||!text)return;
  if(!key){
   // A player may have opted into text only while muted. Unmuting
   // must not start a second large download without their choice.
   if(!worker)return;
   reply={id,text:text.slice(0,240),options:actor(person.i)};
   if(ready){arm();worker.postMessage(reply)}
   return;
  }
  request=new AbortController();
  try{
   const signal=request.signal;
   let bytes;
   const start=first?.id===person.i?first:alternate;
   const batch=key==='hello'||key==='greeting'?start:topics;
   if(batch?.id===person.i&&batch.clips.has(key)){
    if(key==='hello'&&batch.controller&&!batch.helloReady){
     // Once the prompt appears, a queued speculative request can yield to speech.
     batch.controller.abort();
     batch.clips.delete(key);
    }else{
     // decodeAudioData detaches its input, so give it a separate copy.
     bytes=(await batch.clips.get(key))?.slice(0);
    }
    if(signal.aborted)return;
   }
   if(!bytes){
    const url=new URL(clipPath(person.i,key),import.meta.url);
    const r=await fetch(url,{signal,priority:'high'});
    if(!r.ok)return;
    bytes=await r.arrayBuffer();
   }
   if(signal.aborted)return;
   const buffer=await bus.context.decodeAudioData(bytes);
   play(id,buffer);
  }catch{/* A missing recording or canceled turn still has captions. */}
  finally{if(turn===id)request=null}
 }
 function status(){
  if(loading)return 'Voice · '+percent+'%';
  if(failed)return 'AI voice unavailable';
  return reply?'Voicing reply…':'';
 }
 return {speak,stop,prepareHello,prepareTopics,enable,status,destroy(){stop();alternate?.controller?.abort();reset()},get speaking(){return !!playing},
  get muted(){return engine.muted||!engine.mix.master},
  get canEnableSpeech(){return !worker&&!this.muted},
  get readyForChat(){return !loading||this.muted},
  get mouth(){
   if(!playing||playing.context.state!=='running')return 0;
   return mouthOpening(playing.buffer,playing.context.currentTime-lineStart);
  }
 };
}

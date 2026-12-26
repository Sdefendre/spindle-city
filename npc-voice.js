import {actor,clipPath} from './voice-cast.js';

// Short authored lines are pre-rendered by Kokoro. Only custom answers need
// the speech worker. Reuse the game's unlocked audio context on touch devices.
export function makeVoice(engine){
 let worker,loading=false,ready=false,failed=false,percent=0,deadline;
 let turn=0,playing=null,request=null,reply=null,first=null;
 function prepareHello(id){
  // Only the on-foot start has a known first speaker. Warm one small clip
  // during the walk so it does not queue behind on-demand city models.
  const url=new URL(clipPath(id,'hello'),import.meta.url);
  first={id,bytes:fetch(url,{priority:'high'}).then(r=>r.ok?r.arrayBuffer():null).catch(()=>null)};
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
  clearTimeout(deadline);deadline=setTimeout(fail,90000);
 }
 function enable(){
  if(worker||engine.muted)return;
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
   if(!failed)enable();
   if(!worker)return;
   reply={id,text:text.slice(0,240),options:actor(person.i)};
   if(ready){arm();worker.postMessage(reply)}
   return;
  }
  request=new AbortController();
  try{
   const signal=request.signal;
   let bytes;
   if(first&&key==='hello'){
    const prepared=first;first=null;
    if(prepared.id===person.i)bytes=await prepared.bytes;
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
 return {speak,stop,prepareHello,enable,status,destroy(){stop();reset()},get speaking(){return !!playing}};
}

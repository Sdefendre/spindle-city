import {mouthOpening} from './speech-motion.js';
import {actor,clipPath} from './voice-cast.js';

// A hint for the usual starting sidewalk. walkStart confirms the actual
// speaker on each device, which can differ with crowd size or obstructions.
let opening;
const OPENING_GRACE_MS=650;
export const openingResidents={boston:0,'fall-river':1,'new-bedford':2};
const packedHellos=typeof __SPINDLE_PACKED_HELLOS__==='undefined'?{}:__SPINDLE_PACKED_HELLOS__;
export function warmOpening(city){
 const id=openingResidents[city];
 if(Number.isInteger(id)){
  const place=city.replace('-','');
  const keys=['hello','greeting','neighborhood',place,'drive','name-'+place,'food','mood','hobby','joke','bye','thanks','unsure'];
  opening={id,clips:new Map(keys.map(key=>[key,openingClip(id,key)]))};
 }
}
async function fetchClip(id,key,priority,signal,cache){
 const request=path=>fetch(new URL(path,import.meta.url),{priority,signal,cache})
  .then(r=>r.ok?r.arrayBuffer():null).catch(()=>null);
 // The demand retry can use the original URL if the packed route stalls.
 const packed=key==='hello'&&cache!=='no-store'&&packedHellos[id];
 if(packed){
  const bytes=await request(packed);
  if(bytes||signal.aborted)return bytes;
 }
 return request(clipPath(id,key));
}
function openingClip(id,key){
 const controller=new AbortController(),clip={controller};
 clip.pending=fetchClip(id,key,'high',controller.signal).then(bytes=>{
  clip.pending=null;
  if(!controller.signal.aborted)clip.bytes=bytes;
  return clip.bytes;
 });
 return clip;
}
function readOpening(clip,signal){
 if(!clip.pending)return clip.bytes;
 let timer,cancel;
 const wait=new Promise(resolve=>{
  cancel=()=>resolve(null);
  signal.addEventListener('abort',cancel,{once:true});
  timer=setTimeout(()=>{
   // Let the active turn retry just this clip if the opening request stalls.
   clip.pending=null;
   clip.controller.abort();
   resolve(null);
  },OPENING_GRACE_MS);
 });
 return Promise.race([clip.pending,wait]).finally(()=>{
  clearTimeout(timer);
  signal.removeEventListener('abort',cancel);
 });
}

function authoredOffset(buffer,approach){
 // Check every channel and retain 25 ms of lead-in for additional skips.
 // Keep the existing automatic hello offset when it already qualified.
 const quietPeak=.00056,normal=.2,quick=.3,rate=buffer.sampleRate;
 const standard=Math.ceil(normal*rate),previousCap=Math.ceil(quick*rate);
 if(buffer.length<=standard)return 0;
 const cap=Math.floor(.5*rate),leadIn=Math.ceil(.025*rate);
 let quiet=buffer.length>previousCap?Math.min(buffer.length,cap+leadIn):standard;
 for(let channel=0;channel<buffer.numberOfChannels;channel++){
  const samples=buffer.getChannelData(channel);
  for(let i=0;i<quiet;i++){
   if(Math.abs(samples[i])>=quietPeak){
    if(i<standard)return 0;
    quiet=i;
    break;
   }
  }
 }
 const minimum=approach&&quiet>=previousCap?quick:normal;
 return Math.max(minimum,Math.min(cap,quiet-leadIn)/rate);
}

// Short authored lines are pre-rendered by Kokoro. Only custom answers need
// the speech worker. Reuse the game's unlocked audio context on touch devices.
export function makeVoice(engine){
 let worker,loading=false,ready=false,failed=false,percent=0,deadline;
 let turn=0,lineStart=0,playing=null,request=null,reply=null,first=opening,alternate,replyHint;
 // ONNX Runtime rejects a second generate() while one is running ("Session
 // already started"), so only one synthesis job may be in flight. A newer turn
 // replaces `reply` and is dispatched when the current job settles.
 let inFlight=false;
 opening=null;
 function prepareHello(id){
  if(first?.id===id||alternate?.id===id)return;
  alternate?.controller?.abort();
  const hint={id,bytes:null,controller:new AbortController()};
  alternate=hint;
  fetchClip(id,'hello','low',hint.controller.signal).then(bytes=>{
   hint.bytes=bytes;hint.controller=null;
  });
 }
 function clearReplyHint(){
  if(!replyHint)return;
  clearTimeout(replyHint.timer);
  replyHint.controller?.abort();
  replyHint=null;
 }
 function warmReply(){
  const hint=replyHint;
  // Let the opening line finish downloading before warming a typed reply.
  if(!hint||hint.timer||hint.controller||request||engine.muted||!engine.mix.master)return;
  hint.controller=new AbortController();
  fetchClip(hint.id,hint.key,'low',hint.controller.signal).then(bytes=>{hint.bytes=bytes});
 }
 function prepareReply(id,key){
  if(replyHint?.id===id&&replyHint.key===key)return;
  clearReplyHint();
  if(!key||engine.muted||!engine.mix.master||!engine.dialogue||(first?.id===id&&first.clips.has(key)))return;
  const hint=replyHint={id,key,bytes:null,timer:null,controller:null};
  hint.timer=setTimeout(()=>{hint.timer=null;warmReply()},150);
 }
 function stop({keepReply=false}={}){
  turn++;
  request?.abort();request=null;reply=null;
  if(!keepReply)clearReplyHint();
  // Active speech takes priority over a speculative download. Completed
  // approach hellos can still be reused without going back to the network.
  if(alternate?.controller){alternate.controller.abort();alternate=null}
  if(playing){
   playing.onended=null;
   playing.stop();playing.disconnect();playing=null;
  }
 }
 function play(id,buffer,key){
  const bus=engine.dialogue;
  if(turn!==id||!bus||engine.muted||!engine.mix.master)return;
  const source=bus.context.createBufferSource();
  source.buffer=buffer;source.connect(bus);
  source.onended=()=>{source.disconnect();if(playing===source)playing=null};
  const offset=key?authoredOffset(buffer,key==='hello'):0;
  lineStart=bus.context.currentTime-offset;
  source.start(0,offset);playing=source;
 }
 function reset(){
  clearTimeout(deadline);
  worker?.terminate();worker=null;ready=loading=inFlight=false;reply=null;
 }
 function fail(){
  reset();failed=true;
 }
 function arm(){
  // Startup includes the worker import and WASM download. Neither reports
  // model progress while waiting behind the city's first asset requests.
  clearTimeout(deadline);deadline=setTimeout(fail,loading?300000:90000);
 }
 // Post the newest pending job only when the worker is idle. Posting a second
 // job while ONNX Runtime is mid-generate crashes the session for good.
 function dispatch(){
  if(!worker||!ready||inFlight||!reply)return;
  inFlight=true;
  arm();
  worker.postMessage(reply);
 }
 function enable(){
  if(worker||engine.muted||!engine.mix.master)return;
  clearReplyHint();
  failed=false;loading=true;percent=0;inFlight=false;
  try{
   worker=new Worker(new URL('./npc-speech-worker.js',import.meta.url),{type:'module'});
   arm();
   worker.onerror=fail;
   worker.onmessage=({data})=>{
    if(data.error){fail();return}
    if(data.percent!==undefined){percent=data.percent;arm();return}
    if(data.ready){
     loading=false;ready=true;
     dispatch();
     return;
    }
    // Only the settled job may clear the watchdog; a stale reply must not
    // disarm the timeout of the turn that replaced it.
    if(data.id!==undefined)inFlight=false;
    if(data.id!==turn||!engine.dialogue){dispatch();return}
    clearTimeout(deadline);
    reply=null;
    const buf=engine.dialogue.context.createBuffer(1,data.audio.length,data.sampling_rate);
    buf.copyToChannel(data.audio,0);
    play(data.id,buf);
    dispatch();
   };
   worker.postMessage({});
  }catch{fail()}
 }
 async function speak(person,text,key){
  const hint=replyHint?.id===person.i&&replyHint.key===key?replyHint:null;
  stop();
  const id=turn,bus=engine.dialogue;
  if(!bus||engine.muted||!engine.mix.master||!text)return;
  if(!key){
   // A player may have opted into text only while muted. Unmuting
   // must not start a second large download without their choice.
   if(!worker)return;
   reply={id,text:text.slice(0,240),options:actor(person.i)};
   dispatch();
   return;
  }
  request=new AbortController();
  try{
   const signal=request.signal;
   let source=hint,clip;
   // The opening resident already has a warm reply bank. Elsewhere, request
   // only the spoken line so unused topics cannot contend with the greeting.
   if(first?.id===person.i&&first.clips.has(key)){
    source=clip=first.clips.get(key);
   }else if(key==='hello'&&alternate?.id===person.i){
    source=alternate;
   }
   const warmed=clip?await readOpening(clip,signal):source?.bytes;
   if(signal.aborted)return;
   let bytes=warmed;
   // An old service worker fetch can keep the HTTP cache entry busy.
   let fresh=!bytes&&(clip?.needsFresh||clip?.controller.signal.aborted);
   if(!bytes)bytes=await fetchClip(person.i,key,'high',signal,fresh?'no-store':undefined);
   if(!bytes||signal.aborted)return;
   let buffer;
   try{
    // decodeAudioData detaches its input. Keep copies of reusable MP3s.
    buffer=await bus.context.decodeAudioData(warmed||fresh&&clip?bytes.slice(0):bytes);
   }catch{
    if(signal.aborted||fresh)return;
    // Successful HTTP responses can still contain invalid speech. Retry the
    // original recording once and never retain bytes that failed to decode.
    if(warmed&&source.bytes===warmed)source.bytes=null;
    if(clip)clip.needsFresh=true;
    bytes=await fetchClip(person.i,key,'high',signal,'no-store');
    if(!bytes||signal.aborted)return;
    fresh=true;
    buffer=await bus.context.decodeAudioData(clip?bytes.slice(0):bytes);
   }
   if(fresh&&clip&&!signal.aborted)clip.bytes=bytes;
   play(id,buffer,key);
  }catch{/* A missing recording or canceled turn still has captions. */}
  finally{if(turn===id){request=null;warmReply()}}
 }
 function status(){
  if(loading)return 'Voice · '+percent+'%';
  if(failed)return 'AI voice unavailable';
  return reply?'Voicing reply…':'';
 }
 return {speak,stop,prepareHello,prepareReply,enable,status,destroy(){stop();reset()},get speaking(){return !!playing},
  get muted(){return engine.muted||!engine.mix.master},
  get canEnableSpeech(){return !worker&&!this.muted},
  get readyForChat(){return !loading||this.muted},
  get mouth(){
   if(!playing||playing.context.state!=='running')return 0;
   return mouthOpening(playing.buffer,playing.context.currentTime-lineStart);
  }
 };
}

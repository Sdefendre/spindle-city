import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,statSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {makeVoice,warmOpening} from '../dist/npc-voice.js';
import {actor} from '../dist/voice-cast.js';

test('every authored line has a compressed Kokoro recording with a matching script',()=>{
 const script=execFileSync(process.execPath,['scripts/voices/lines.mjs']);
 const lines=JSON.parse(script);
 assert.equal(new Set(lines.map(line=>line.path)).size,24*18);
 assert.equal(new Set(lines.map(line=>line.voice)).size,9);
 assert.equal(createHash('sha256').update(script).digest('hex'),readFileSync('scripts/voices/script.sha256','utf8').trim());
 for(const {path} of lines)assert.ok(statSync('dist/'+path).size>1400,path);
});

function recordedBuffer(...channels){
 return {sampleRate:1000,length:channels[0].length,duration:channels[0].length/1000,
  numberOfChannels:channels.length,getChannelData:channel=>channels[channel]};
}

function setup(t,city,api={makeVoice,warmOpening}){
 const sources=[],requests=[];
 const bus={context:{
  currentTime:1,state:'running',
  createBufferSource(){
   const source={context:this,connect(target){assert.equal(target,bus)},
    start(when,offset){this.started=true;this.offset=offset},stop(){this.stopped=true},disconnect(){}};
   sources.push(source);return source;
  },
  createBuffer(){return {copyToChannel(data){this.samples=data}}},
  decodeAudioData:async bytes=>recordedBuffer(new Float32Array(bytes))
 }};
 const engine={dialogue:bus,muted:false,mix:{master:.8}};
 const fetch=globalThis.fetch;
 globalThis.fetch=(url,{signal,priority,cache})=>new Promise(resolve=>requests.push({
  url,signal,priority,cache,finish:(bytes=[1,2,3])=>resolve({ok:true,arrayBuffer:async()=>bytes}),
  miss:()=>resolve({ok:false})
 }));
 if(city)api.warmOpening(city);
 const voice=api.makeVoice(engine);
 t.after(()=>{globalThis.fetch=fetch;voice.destroy()});
 return {engine,voice,sources,requests};
}
test('late MP3 responses cannot speak over a new turn or survive a mute',async t=>{
 const {engine,voice,sources,requests}=setup(t);
 const old=voice.speak({i:1},'Hi','hello');
 const current=voice.speak({i:1},'Good day','greeting');
 assert.ok(requests[0].signal.aborted);
 assert.match(requests[1].url.href,/01\/greeting.mp3$/);
 requests[1].finish();await current;
 requests[0].finish();await old;
 assert.equal(sources.length,1);assert.ok(voice.speaking);
 voice.stop();assert.ok(sources[0].stopped);
 engine.muted=true;
 await voice.speak({i:1},'Hi','hello');
 assert.equal(requests.length,2);assert.equal(voice.speaking,false);
});

test('an unavailable packed hello retries the raw clip unless the turn was canceled',async t=>{
 const path='opening-00-ea6aec00518da87b/hello.mp3';
 globalThis.__SPINDLE_PACKED_HELLOS__={0:path};
 let api;
 try{api=await import('../dist/npc-voice.js?packed-hello')}
 finally{delete globalThis.__SPINDLE_PACKED_HELLOS__}
 const {voice,sources,requests}=setup(t,null,api);
 const first=voice.speak({i:0},'Hello','hello');
 assert.ok(requests[0].url.pathname.endsWith('/'+path));
 requests[0].miss();
 await new Promise(resolve=>setImmediate(resolve));
 assert.match(requests[1].url.pathname,/\/assets\/voices\/00\/hello\.mp3$/);
 assert.equal(requests[1].signal,requests[0].signal);
 requests[1].finish();
 await first;
 assert.equal(sources.length,1);
 const stopped=voice.speak({i:0},'Hello again','hello');
 voice.stop();
 requests[2].miss();
 await stopped;
 assert.equal(requests.length,3);
 assert.equal(sources.length,1);
});

test('authored audio skips the quiet prefix and advances the mouth clock with the same buffer',async t=>{
 const {voice,engine,sources,requests}=setup(t);
 const samples=new Float32Array(450);
 samples.fill(.25,242,375);
 const buffer=recordedBuffer(samples);
 engine.dialogue.context.decodeAudioData=async()=>buffer;
 const phrase=voice.speak({i:1},'Good day','greeting');
 requests[0].finish();await phrase;
 assert.equal(sources[0].offset,.217);
 assert.equal(sources[0].buffer,buffer);
 assert.equal(voice.mouth,0);
 engine.dialogue.context.currentTime+=.08;
 assert.ok(voice.mouth>.9);
});

test('short recordings and early sound on any channel preserve the full clip',async t=>{
 const {voice,engine,sources,requests}=setup(t);
 const right=new Float32Array(450);
 right[195]=.001;
 const buffers=[recordedBuffer(new Float32Array(200)),recordedBuffer(new Float32Array(450),right)];
 for(const [i,buffer] of buffers.entries()){
  engine.dialogue.context.decodeAudioData=async()=>buffer;
  const phrase=voice.speak({i:1},'Good day','greeting');
  requests[i].finish();await phrase;
  assert.equal(sources[i].offset,0);
  assert.equal(sources[i].buffer,buffer);
 }
});

test('automatic hellos shorten the guarded pause and keep mouth timing on the same audio',async t=>{
 const {voice,engine,sources,requests}=setup(t);
 const left=new Float32Array(450);
 left.fill(.25,350,400);
 const beforeQuick=new Float32Array(450),beforeNormal=new Float32Array(450);
 const legacyLead=new Float32Array(450);
 beforeQuick[260]=.001;
 beforeNormal[198]=.001;
 legacyLead[312]=.001;
 const cases=[
  ['hello',recordedBuffer(left),.325],
  ['hello',recordedBuffer(left,beforeQuick),.235],
  ['hello',recordedBuffer(left,beforeNormal),0],
  ['hello',recordedBuffer(left,legacyLead),.3],
  ['hello',recordedBuffer(new Float32Array(300)),.2],
  ['hello',recordedBuffer(new Float32Array(200)),0],
 ];
 for(const [i,[key,buffer,offset]] of cases.entries()){
  engine.dialogue.context.decodeAudioData=async()=>buffer;
  const phrase=voice.speak({i:0},'Hello',key);
  requests[i].finish();
  await phrase;
  assert.equal(sources[i].offset,offset,key);
  assert.equal(sources[i].buffer,buffer);
  if(i===0){
   assert.equal(voice.mouth,0);
   engine.dialogue.context.currentTime+=.05;
   assert.ok(voice.mouth>.9);
  }
 }
});

test('authored replies retain the lead-in on every channel and stay within the cap',async t=>{
 const {voice,engine,sources,requests}=setup(t);
 const cases=[
  [450,[199],0],
  [450,[200],.2],
  [450,[225,324],.2],
  [450,[300,242],.217],
  [450,[324],.299],
  [450,[325],.3],
  [450,[],.425],
  [300,[],.2],
  [311,[],.286],
 ];
 for(const [i,[length,peaks,offset]] of cases.entries()){
  const channels=peaks.map((at,channel)=>{
   const samples=new Float32Array(length);
   samples[at]=channel===0?.001:-.001;
   return samples;
  });
  const buffer=recordedBuffer(...(channels.length?channels:[new Float32Array(length)]));
  engine.dialogue.context.decodeAudioData=async()=>buffer;
  const answer=voice.speak({i:0},'Coffee','food');
  requests[i].finish();
  await answer;
  assert.equal(sources[i].offset,offset,JSON.stringify({length,peaks}));
  assert.equal(sources[i].buffer,buffer);
 }
});

test('the extended authored offset keeps a whole-frame lead before either channel sounds',async t=>{
 const {voice,engine,sources,requests}=setup(t);
 for(const rate of [44100,48000]){
  const cap=Math.floor(.5*rate),lead=Math.ceil(.025*rate);
  for(const delta of [-1,0]){
   const left=new Float32Array(rate),right=new Float32Array(rate);
   right[cap+lead+delta]=-.001;
   const buffer={...recordedBuffer(left,right),sampleRate:rate,duration:1};
   engine.dialogue.context.decodeAudioData=async()=>buffer;
   const answer=voice.speak({i:0},'Coffee','food');
   requests.at(-1).finish();await answer;
   assert.equal(sources.at(-1).offset,(cap+delta)/rate);
   assert.equal(sources.at(-1).buffer,buffer);
  }
 }
});

test('an authored reply that finishes decoding after the turn ends stays silent',async t=>{
 const {voice,engine,sources,requests}=setup(t);
 const entered=Promise.withResolvers(),decoded=Promise.withResolvers();
 engine.dialogue.context.decodeAudioData=()=>{
  entered.resolve();
  return decoded.promise;
 };
 const answer=voice.speak({i:0},'Coffee','food');
 requests[0].finish();
 await entered.promise;
 voice.stop();
 const samples=new Float32Array(450);
 samples[300]=.25;
 decoded.resolve(recordedBuffer(samples));
 await answer;
 assert.equal(sources.length,0);
});
test('generated answers use the same cast and discard stale worker results',async t=>{
 const {voice,sources}=setup(t),old=globalThis.Worker;
 let worker;
 globalThis.Worker=class {
  constructor(){worker=this}
  postMessage(message){this.job=message}
  terminate(){}
 };
 t.after(()=>{if(old)globalThis.Worker=old;else delete globalThis.Worker});
 voice.enable();
 await voice.speak({i:3},'Tell you what.');
 worker.onmessage({data:{ready:true}});
 const {id,options}=worker.job;
 assert.deepEqual(options,actor(3));
 voice.stop();
 worker.onmessage({data:{id,audio:new Float32Array(2),sampling_rate:24000}});
 assert.equal(sources.length,0);
 await voice.speak({i:3},'Great weather.');
 worker.onmessage({data:{id:worker.job.id,audio:new Float32Array(3),sampling_rate:24000}});
 assert.equal(sources[0].buffer.samples.length,3);
 assert.equal(sources[0].offset,0);
 assert.ok(voice.speaking);
});

test('only one speech job is in flight so ONNX cannot be re-entered',async t=>{
 const {voice,sources}=setup(t),old=globalThis.Worker;
 const posted=[];
 let worker;
 globalThis.Worker=class {
  constructor(){worker=this}
  postMessage(message){if(message.text)posted.push(message.text)}
  terminate(){}
 };
 t.after(()=>{if(old)globalThis.Worker=old;else delete globalThis.Worker});
 voice.enable();
 worker.onmessage({data:{ready:true}});

 // First question starts synthesising.
 await voice.speak({i:3},'First question.');
 assert.deepEqual(posted,['First question.']);

 // A second question while the first is still generating must queue, not post.
 await voice.speak({i:3},'Second question.');
 assert.deepEqual(posted,['First question.'],'a second job must not be posted while one runs');

 // The first job settling releases the queued turn.
 worker.onmessage({data:{id:1,audio:new Float32Array(2),sampling_rate:24000}});
 assert.deepEqual(posted,['First question.','Second question.']);
 assert.equal(sources.length,0,'the stale reply must not play over the new turn');

 // And the queued job settles normally.
 worker.onmessage({data:{id:2,audio:new Float32Array(3),sampling_rate:24000}});
 assert.equal(sources.length,1);
 assert.equal(sources[0].buffer.samples.length,3);
});

test('early opening clips match each spawn and are reused without refetching',async t=>{
 for(const [city,i] of [['boston',0],['fall-river',1],['new-bedford',2]]){
  await t.test(city,async sub=>{
   const {voice,requests,sources}=setup(sub,city);
   assert.equal(requests.length,13);
   voice.prepareHello(i);
   for(const [n,key] of ['hello','greeting'].entries()){
    assert.ok(requests[n].url.href.endsWith('/0'+i+'/'+key+'.mp3'));
    const play=voice.speak({i},'Hi',key);
    requests[n].finish();await play;
   }
   assert.equal(requests.length,13);
   assert.equal(sources.length,2);
   const again=voice.speak({i},'Hi','greeting');
   assert.equal(requests.length,13);
   await again;
   const cityClip=city.replace('-','');
   const answer=voice.speak({i},'Hello',cityClip);
   requests[3].finish();await answer;
   assert.equal(requests.length,13);
  });
 }
});

test('a stalled opening recording hands off to a single demand request',async t=>{
 for(const key of ['hello','greeting','food'])await t.test(key,async sub=>{
  sub.mock.timers.enable({apis:['setTimeout']});
  const {voice,requests,sources}=setup(sub,'boston');
  const warmed=requests.find(request=>request.url.pathname.endsWith('/00/'+key+'.mp3'));
  const line=voice.speak({i:0},'Avery speaks.',key);
  sub.mock.timers.tick(649);
  assert.equal(requests.length,13);
  assert.equal(warmed.signal.aborted,false);
  sub.mock.timers.tick(1);
  await new Promise(setImmediate);
  assert.equal(warmed.signal.aborted,true);
  assert.equal(requests.length,14);
  assert.equal(requests[13].url.href,warmed.url.href);
  assert.equal(requests[13].priority,'high');
   assert.equal(requests[13].cache,'no-store');
  assert.equal(sources.length,0);
  requests[13].finish();
  await line;
  assert.equal(sources.length,1);
   warmed.finish();
   await new Promise(setImmediate);
   await voice.speak({i:0},'Avery repeats the line.',key);
   assert.equal(requests.length,14);
   assert.equal(sources.length,2);
 });
});

test('a corrupt preloaded line retries once and then reuses the decoded recording',async t=>{
 const path='opening-00-ea6aec00518da87b/hello.mp3';
 globalThis.__SPINDLE_PACKED_HELLOS__={0:path};
 let api;
 try{api=await import('../dist/npc-voice.js?corrupt-packed-hello')}
 finally{delete globalThis.__SPINDLE_PACKED_HELLOS__}
 const {voice,engine,requests,sources}=setup(t,'boston',api);
 const decode=engine.dialogue.context.decodeAudioData;
 engine.dialogue.context.decodeAudioData=async bytes=>{
  if(!bytes.length)throw Error('Empty recording');
  return decode(bytes);
 };
 assert.ok(requests[0].url.pathname.endsWith('/'+path));
 requests[0].finish([]);
 const line=voice.speak({i:0},'Hello','hello');
 await new Promise(setImmediate);
 assert.equal(requests.length,14);
 assert.match(requests[13].url.pathname,/\/assets\/voices\/00\/hello\.mp3$/);
 assert.equal(requests[13].cache,'no-store');
 requests[13].finish();
 await line;
 assert.equal(sources.length,1);
 await voice.speak({i:0},'Hello again','hello');
 assert.equal(requests.length,14);
 assert.equal(sources.length,2);
});

test('a stopped turn cannot retry an invalid recording that finishes decoding later',async t=>{
 const {voice,engine,requests,sources}=setup(t,'boston');
 const entered=Promise.withResolvers(),decoded=Promise.withResolvers();
 engine.dialogue.context.decodeAudioData=()=>{entered.resolve();return decoded.promise};
 requests[0].finish([]);
 const line=voice.speak({i:0},'Hello','hello');
 await entered.promise;
 voice.stop();
 decoded.reject(Error('Invalid recording'));
 await line;
 assert.equal(requests.length,13);
 assert.equal(sources.length,0);
});

test('leaving during an opening wait cancels the turn and keeps the shared clip',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const {voice,requests,sources}=setup(t,'boston');
 const line=voice.speak({i:0},'Hi','hello');
 voice.stop();
 await line;
 t.mock.timers.tick(650);
 assert.equal(requests.length,13);
 assert.equal(requests[0].signal.aborted,false);
 assert.equal(sources.length,0);
 requests[0].finish();
 await voice.speak({i:0},'Hi again','hello');
 assert.equal(requests.length,13);
 assert.equal(sources.length,1);
});

test('an undecodable retry can be requested again on the next turn',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const {engine,voice,requests,sources}=setup(t,'boston');
 const decode=engine.dialogue.context.decodeAudioData;
 engine.dialogue.context.decodeAudioData=async bytes=>{
  if(!bytes.length)throw Error('Empty recording');
  return decode(bytes);
 };
 const first=voice.speak({i:0},'Hi','hello');
 t.mock.timers.tick(650);
 await new Promise(setImmediate);
 requests[13].finish([]);
 await first;
 assert.equal(sources.length,0);

 const next=voice.speak({i:0},'Hi again','hello');
 await new Promise(setImmediate);
 assert.equal(requests.length,15);
 assert.equal(requests[14].cache,'no-store');
 requests[14].finish();
 await next;
 assert.equal(sources.length,1);
 await voice.speak({i:0},'Hi once more','hello');
 assert.equal(requests.length,15);
 assert.equal(sources.length,2);
});

test('an alternate walker preserves the hint and a late clip stays silent after leaving',async t=>{
 const {voice,requests,sources}=setup(t,'boston');
 voice.prepareHello(4);
 assert.match(requests[13].url.href,/04\/hello\.mp3$/);
 const play=voice.speak({i:4},'Hi','hello');
 voice.stop();
 assert.ok(requests[13].signal.aborted);
 assert.ok(requests[14].signal.aborted);
 for(const req of requests)req.finish();
 await play;
 assert.equal(sources.length,0);
 await voice.speak({i:0},'Hi','hello');
 assert.equal(sources.length,1);
 assert.equal(requests.length,15);
});

test('approaching keeps one low-priority walker and reuses a completed hello',async t=>{
 const {voice,requests,sources}=setup(t);
 voice.prepareHello(2);
 assert.equal(requests[0].priority,'low');
 voice.prepareHello(1);
 voice.prepareHello(1);
 assert.equal(requests.length,2);
 assert.ok(requests[0].signal.aborted);
 assert.match(requests[1].url.href,/01\/hello\.mp3$/);
 assert.equal(requests[1].priority,'low');
 requests[1].finish();
 await new Promise(setImmediate);
 await voice.speak({i:1},'Hi','hello');
 assert.equal(requests.length,2);
 const greeting=voice.speak({i:1},'How are you?','greeting');
 assert.equal(requests.length,3);
 assert.match(requests[2].url.href,/01\/greeting\.mp3$/);
 assert.equal(requests[2].priority,'high');
 requests[2].finish();await greeting;
 assert.equal(requests.length,3);
 assert.equal(sources.length,2);
});

test('a greeting replaces a pending speculative clip with a high-priority request',async t=>{
 const {voice,requests,sources}=setup(t);
 voice.prepareHello(1);
 const hello=voice.speak({i:1},'Hi','hello');
 assert.equal(requests.length,2);
 assert.ok(requests[0].signal.aborted);
 assert.equal(requests[1].priority,'high');
 assert.equal(requests[1].url.href,requests[0].url.href);
 requests[1].finish();await hello;
 assert.equal(sources.length,1);
});

test('alternate locals load only the selected audible line',async t=>{
 const {voice,engine,requests,sources}=setup(t);
 engine.muted=true;
 await voice.speak({i:4},'Good to meet you.','greeting');
 assert.equal(requests.length,0);
 engine.muted=false;
 const play=voice.speak({i:4},'Good to meet you.','greeting');
 assert.equal(requests.length,1);
 assert.match(requests[0].url.href,/04\/greeting\.mp3$/);
 requests[0].finish();await play;
 const next=voice.speak({i:1},'Drive safely.','drive');
 assert.equal(requests.length,2);
 assert.match(requests[1].url.href,/01\/drive\.mp3$/);
 assert.equal(requests[1].priority,'high');
 requests[1].finish();await next;
 assert.equal(sources.length,2);
});

test('one completed typed reply can be reused after the greeting request finishes',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const {voice,requests,sources}=setup(t);
 const greeting=voice.speak({i:1},'Good day','greeting');
 voice.prepareReply(1,'food');
 t.mock.timers.tick(150);
 assert.equal(requests.length,1);
 requests[0].finish();await greeting;
 assert.equal(requests.length,2);
 assert.match(requests[1].url.href,/01\/food.mp3$/);
 assert.equal(requests[1].priority,'low');
 voice.prepareReply(1,'food');
 assert.equal(requests.length,2);
 requests[1].finish();await new Promise(setImmediate);
 voice.stop({keepReply:true});
 await voice.speak({i:1},'Coffee','food');
 assert.equal(requests.length,2);
 assert.equal(sources.length,2);
});

test('changed typing cancels its hint and submitting a pending hint keeps the high priority path',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const {voice,requests,sources}=setup(t);
 voice.prepareReply(1,'name-boston');
 t.mock.timers.tick(150);
 voice.prepareReply(1,'food');
 assert.equal(requests[0].signal.aborted,true);
 t.mock.timers.tick(150);
 const answer=voice.speak({i:1},'Coffee','food');
 assert.equal(requests[1].signal.aborted,true);
 assert.equal(requests[2].priority,'high');
 assert.equal(requests[2].url.href,requests[1].url.href);
 requests[0].finish();requests[1].finish();requests[2].finish();
 await answer;
 assert.equal(sources.length,1);
 voice.prepareReply(1,'drive');
 voice.stop();
 t.mock.timers.tick(150);
 assert.equal(requests.length,3);
});

test('opening and leaving a conversation cancels unspoken alternate lines',async t=>{
 for(const key of ['greeting','returnHello'])await t.test(key,async sub=>{
  const {voice,requests,sources}=setup(sub);
  voice.prepareHello(4);
  const greeting=voice.speak({i:4},'Good to see you.',key);
  assert.equal(requests.length,2);
  assert.ok(requests[0].signal.aborted);
  assert.ok(requests[1].url.href.endsWith('/04/'+key+'.mp3'));
  assert.equal(requests[1].priority,'high');
  voice.stop();
  assert.ok(requests[1].signal.aborted);
  for(const request of requests)request.finish();
  await greeting;
  assert.equal(requests.length,2);
  assert.equal(sources.length,0);
 });
});

test('quick answers match the spoken script for every local in every city',async()=>{
 const {buildConversation}=await import('../dist/conversation-core.js');
 const {quickReply}=await import('../dist/quick-chat.js');
 const {clipPath}=await import('../dist/voice-cast.js');
 const lines=JSON.parse(execFileSync(process.execPath,['scripts/voices/lines.mjs']));
 const scripts=new Map(lines.map(({path,text})=>[path,text]));
 for(const city of ['boston','newbedford','fallriver'])for(let id=0;id<24;id++){
  const value=buildConversation({config:{id:city},ped:{id}});
  for(const q of ['Hi','How are you','Things to do','Road advice','This town','What are you into','Breakfast','Thanks','Bye','Tell me a joke','Remember me','unknown']){
   const {key,text}=quickReply(value,q);
   assert.ok(text);
   assert.equal(scripts.get(clipPath(id,key==='name'?'name-'+city:key)),text);
  }
 }
});

test('speech metadata uses decoded byte counts without buffering model streams',async()=>{
 const {speechResponse}=await import('../dist/speech-response.js');
 const {gzipSync}=await import('node:zlib');
 const config=readFileSync('dist/vendor/kokoro/model/config.json');
 const compressed=gzipSync(config).length;
 assert.ok(compressed>config.length);
 const headers={'content-type':'application/json','content-encoding':'gzip','content-length':compressed};
 const result=await speechResponse(new Response(config,{headers}));
 assert.equal(Number(result.headers.get('content-length')),config.length);
 assert.equal(result.headers.has('content-encoding'),false);
 assert.deepEqual(await result.json(),JSON.parse(config));
 for(const response of [
  new Response('model',{headers:{...headers,'content-type':'application/octet-stream'}}),
  new Response(config,{headers:{'content-type':'application/json'}}),
  new Response('unavailable',{headers,status:404})
 ]){
  assert.equal(await speechResponse(response),response);
  assert.equal(response.bodyUsed,false);
 }
});

test('unmute keeps an enabled text model usable without silently loading voice weights',async t=>{
 const {voice,engine}=setup(t),old=globalThis.Worker,workers=[];
 globalThis.Worker=class {
  constructor(){workers.push(this)}
  postMessage(){}
  terminate(){}
 };
 t.after(()=>{if(old)globalThis.Worker=old;else delete globalThis.Worker});
 engine.muted=true;
 voice.enable();
 assert.ok(voice.readyForChat);
 assert.equal(voice.canEnableSpeech,false);
 engine.muted=false;
 assert.ok(voice.readyForChat);
 assert.ok(voice.canEnableSpeech);
 await voice.speak({i:3},'A text-only answer.');
 assert.equal(workers.length,0);
 voice.enable();
 assert.equal(workers.length,1);
 assert.equal(voice.readyForChat,false);
 assert.equal(voice.canEnableSpeech,false);
 workers[0].onerror();
 assert.ok(voice.readyForChat);
 assert.ok(voice.canEnableSpeech);
 voice.enable();
 workers[1].onmessage({data:{ready:true}});
 assert.ok(voice.readyForChat);
 assert.equal(voice.canEnableSpeech,false);
});

// All assets are served with the game. Conversation history stays in memory.
// The GGUF is split into static parts to stay below the host's file size limit.
const weights=new URL('./vendor/wllama/smollm2/part-',import.meta.url).href;
const size=105454432;
const saved='spindle-city-npc-chat-v1';

export function dialoguePrompt(person,question,history=[]){
 const prompt=`You are ${person.name}, a ${person.role} in ${person.city}. ${person.persona}. Nearby is ${person.landmark}. A passerby is speaking to you. Reply in character, in first person. Give one short, friendly sentence. No markdown.`;
 const clean=s=>String(s).replace(/<\|.*?\|>/g,'').trim().slice(0,180);
 const prior=history.slice(-2).filter((turn,i,arr)=>arr[0].role==='user'&&turn.role===(i?'assistant':'user'));
 return [{role:'system',content:prompt},...prior.map(t=>({role:t.role,content:clean(t.content)})),{role:'user',content:clean(question)}];
}

async function getWeights(onProgress){
 let cache;
 try{cache=await caches.open('spindle-dialogue-smollm2-v1')}catch{}
 let cached;
 try{cached=await cache?.match(weights)}catch{}
 if(cached){
  const blob=await cached.blob();
  if(blob.size===size)return blob;
 }
 const controller=new AbortController();
 let deadline;
 function keepAlive(){
  clearTimeout(deadline);
  // The initial connection can queue behind city assets on a cold start.
  deadline=setTimeout(()=>controller.abort(),total?45000:180000);
 }
 const chunks=[];
 let total=0;
 try{
  keepAlive();
  for(const part of ['a','b','c']){
   const response=await fetch(weights+part,{signal:controller.signal});
   if(!response.ok||!response.body)throw Error('Could not download dialogue model');
   const reader=response.body.getReader();
   for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    total+=value.byteLength;
    if(total>size){controller.abort();throw Error('Unexpected dialogue model size')}
    chunks.push(value);
    onProgress(Math.floor(total*100/size));
    keepAlive();
   }
  }
 }finally{clearTimeout(deadline)}
 if(total!==size)throw Error('Incomplete dialogue model');
 const blob=new Blob(chunks);
 try{await cache?.put(weights,new Response(blob))}catch{}
 return blob;
}

export function makeBrain(){
 let engine,pending,failed=false,busy=false,progress=0;
 async function load(){
  const {Wllama}=await import('./vendor/wllama/index.min.js');
  const file=await getWeights(percent=>{progress=percent});
  progress=100;
  const wasm=new URL('./vendor/wllama/wllama.wasm',import.meta.url).href;
  const instance=new Wllama({default:wasm});
  try{
   await instance.loadModel([file],{n_threads:1,n_ctx:768,n_batch:96});
   engine=instance;
   try{localStorage.setItem(saved,'on')}catch{}
  }catch(e){await instance.exit().catch(()=>{});throw e}
 }
 function enableAI(){
  if(engine)return Promise.resolve();
  if(!pending){
   failed=false;progress=0;
   pending=load().catch(e=>{failed=true;console.warn('Local dialogue unavailable',e.message)}).finally(()=>{pending=null});
  }
  return pending;
 }
 function getStatus(){
  if(engine)return {text:'SmolLM2 · On this device',ready:true};
  if(pending)return {text:progress<100?'Downloading SmolLM2 · '+progress+'%':'Starting SmolLM2…',busy:true};
  return {text:failed?'Download unavailable. Topics still work.':'Free chat · 116 MB + 116 MB for voice',canEnable:true};
 }
 async function ask(person,question,history){
  if(!engine||busy)throw Error('Dialogue model busy');
  busy=true;
  try{
   const reply=await engine.createChatCompletion({messages:dialoguePrompt(person,question,history),temperature:.55,top_p:.85,max_tokens:48});
   const text=reply.choices[0].message.content.trim().split('\n')[0];
   return text.match(/^.*?[.!?](?=\s|$)/)?.[0]||text;
  }finally{busy=false}
 }
 function restore(){
  try{if(localStorage.getItem(saved)==='on')return enableAI()}catch{}
 }
 return {enableAI,getStatus,ask,restore};
}

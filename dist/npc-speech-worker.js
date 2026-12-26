// Optional, isolated from the frame loop. Only model assets cross the network.
import {KokoroTTS,env} from './vendor/kokoro/kokoro.web.js';
import {speechResponse} from './speech-response.js';
const fetchAsset=self.fetch.bind(self);
self.fetch=(...args)=>fetchAsset(...args).then(speechResponse);
env.wasmPaths=new URL('./vendor/kokoro/',import.meta.url).href;
let engine,percent=-1;
function progress_callback(info){
 if(info.status!=='progress'||!info.file?.endsWith('.onnx'))return;
 const next=Math.trunc(info.progress);
 if(next!==percent){percent=next;postMessage({percent})}
}
self.onmessage=async({data:{id,text,options}})=>{
 try{
  if(!engine){
   engine=await KokoroTTS.from_pretrained('model',{
    dtype:'q8',device:'wasm',progress_callback
   });
   postMessage({ready:true});
  }
  if(!text)return;
  const {audio,sampling_rate}=await engine.generate(text,options);
  postMessage({id,audio,sampling_rate},[audio.buffer]);
 }catch(error){
  postMessage({id,error:String(error.message||error).slice(0,160)});
 }
};

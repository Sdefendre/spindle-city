import {background,prioritize} from './background-assets.js';
import {unpackPlayer} from './player-pack.js';
export const playerAsset='assets/models/fall-river-player.glb';
export const walkerAsset='assets/models/npcs/npc_woman_casual.glb';
export const workwearAsset='assets/models/npcs/npc_man_workwear.glb';
export const firstWalker=city=>city==='new-bedford'?'manWorkwear':'womanCasual';
const pending=new Map();
const canonical=path=>new URL(path,import.meta.url).href;
const compact=new Set([walkerAsset,workwearAsset,playerAsset].map(canonical));
// The packer supplies the content-addressed asset to the Pages bundle.
const packedPlayer=typeof __SPINDLE_PACKED_PLAYER__==='string'?__SPINDLE_PACKED_PLAYER__:null;
// Slow links can take longer than this to finish a healthy archive.
const PACKED_PLAYER_IDLE_MS=4500;

// Decode the precompressed, self-contained GLB only when needed. Some hosts
// already expand .gz at the HTTP layer, so check the gzip signature first.
async function compactBytes(url,watchProgress=false){
 const origin=watchProgress?new AbortController():null;
 let timer,bytes;
 function expectBytes(){
  clearTimeout(timer);
  timer=setTimeout(()=>origin.abort(),PACKED_PLAYER_IDLE_MS);
 }
 try{
  if(origin)expectBytes();
  const response=await fetch(url.href,{priority:'high',signal:origin?.signal});
  if(!response.ok)return null;
  const body=origin&&response.body?new Response(response.body.pipeThrough(new TransformStream({
   transform(chunk,stream){
    if(chunk.byteLength)expectBytes();
    stream.enqueue(chunk);
   }
  }))):response;
  bytes=await body.arrayBuffer();
 }finally{clearTimeout(timer)}
 const header=new Uint8Array(bytes);
 if(header[0]!==31||header[1]!==139)return bytes;
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
 return new Response(stream).arrayBuffer();
}

async function transfer(path){
 if(packedPlayer&&path===canonical(playerAsset)){
  try{
   const bytes=await compactBytes(new URL(packedPlayer,import.meta.url),true);
   if(bytes)return unpackPlayer(new Uint8Array(bytes)).buffer;
  }catch{/* A retired or invalid packed asset can use the standard GLB archive. */}
 }
 const file=path.split('/').pop();
 return compactBytes(new URL('assets/models/compact/'+file+'.gz',import.meta.url));
}

export function warmCharacters(city){
 if(typeof DecompressionStream!=='function')return;
 const start=firstWalker(city)==='manWorkwear'?workwearAsset:walkerAsset;
 for(const path of [start,playerAsset]){
  const url=canonical(path);
  if(!pending.has(url))pending.set(url,transfer(url).catch(()=>null));
 }
 prioritize(pending.get(canonical(start)));
}

export async function loadCharacter(loader,path){
 const url=canonical(path);
 const ahead=pending.get(url);
 if(!ahead&&url!==canonical(playerAsset))return background(()=>decode(loader,path,url));
 return decode(loader,path,url,ahead);
}
async function decode(loader,path,url,ahead){
 if(compact.has(url)&&typeof DecompressionStream==='function'){
  const download=ahead??transfer(url);
  pending.delete(url);
  try{
   const bytes=await download;
   if(bytes)return await loader.parseAsync(bytes,new URL('.',url).href);
  }catch{/* Older decoders and incomplete transfers can use the originals. */}
 }
 return loader.loadAsync(path);
}

// A hard alpha mask loses fine hair at portrait distances.
export function softenFacialHair(material){
 if(!/^(eyebrows|eyelashes|beard)$/i.test(material.name))return;
 material.transparent=true;material.alphaTest=.02;
 material.depthWrite=false;material.forceSinglePass=true;
}

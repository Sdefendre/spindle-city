// Fetch the same two self-contained GLBs used in play while the map loads.
// Decode them when the renderer requests them, without blocking the menu.
export const playerAsset='assets/models/fall-river-player.glb';
export const walkerAsset='assets/models/npcs/npc_woman_casual.glb';
export const workwearAsset='assets/models/npcs/npc_man_workwear.glb';
export const firstWalker=city=>city==='new-bedford'?'manWorkwear':'womanCasual';
const pending=new Map();
export function warmCharacters(city){
 const start=firstWalker(city)==='manWorkwear'?workwearAsset:walkerAsset;
 for(const path of [start,playerAsset]){
  const url=new URL(path,import.meta.url).href;
  if(!pending.has(url))pending.set(url,fetch(url).then(r=>r.ok?r.arrayBuffer():null).catch(()=>null));
 }
}

export async function loadCharacter(loader,path){
 const url=new URL(path,import.meta.url);
 const transfer=pending.get(url.href);
 if(transfer){
  pending.delete(url.href);
  const bytes=await transfer;
  if(bytes)return loader.parseAsync(bytes,new URL('.',url).href);
 }
 return loader.loadAsync(path);
}

// A hard alpha mask loses fine hair at portrait distances.
export function softenFacialHair(material){
 if(!/^(eyebrows|eyelashes|beard)$/i.test(material.name))return;
 material.transparent=true;material.alphaTest=.02;
 material.depthWrite=false;material.forceSinglePass=true;
}

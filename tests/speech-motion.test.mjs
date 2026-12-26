import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from '../dist/vendor/three.module.js';
import {NPC_VARIANTS} from '../dist/npc-model.js';
import {createFace,mouthOpening} from '../dist/speech-motion.js';
import {warmCharacters,loadCharacter,playerAsset,walkerAsset} from '../dist/character-assets.js';

test('mouth follows the playing line, including pauses, at both voice rates',()=>{
 for(const sampleRate of [24000,48000]){
  const samples=new Float32Array(sampleRate);
  for(let i=sampleRate/4;i<sampleRate/2;i++)samples[i]=.08*Math.sin(i*.083);
  const buffer={duration:1,sampleRate,getChannelData:()=>samples};
  for(const t of [-1,0,.1,.7,1,NaN])assert.equal(mouthOpening(buffer,t),0);
  const open=mouthOpening(buffer,.4);
  assert.ok(open>.4&&open<1);
  samples.fill(1);
  assert.equal(mouthOpening(buffer,.4),1);
 }
});

// Read the exact shipped skin buffers. An asset replacement must preserve the
// lip landmarks or update the motion profile along with the new mesh.
function skinFromGLB(variant){
 const file=readFileSync(new URL(NPC_VARIANTS[variant].src));
 const end=20+file.readUInt32LE(12);
 const glb=JSON.parse(file.toString('utf8',20,end));
 const prim=glb.meshes.flatMap(m=>m.primitives).find(p=>glb.materials[p.material].name==='Skin');
 const array=(key,n,Type)=>{
  const a=glb.accessors[key],view=glb.bufferViews[a.bufferView];
  return new Type(file.buffer,file.byteOffset+end+8+(view.byteOffset||0)+(a.byteOffset||0),a.count*n);
 };
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.BufferAttribute(array(prim.attributes.POSITION,3,Float32Array),3));
 geometry.setIndex(new T.BufferAttribute(array(prim.indices,1,glb.accessors[prim.indices].componentType===5123?Uint16Array:Uint32Array),1));
 return new T.SkinnedMesh(geometry,new T.MeshStandardMaterial({name:'Skin'}));
}

for(const variant of ['womanCasual','manWorkwear','manJacket']){
 test(variant+' lips separate and return to neutral without changing the shared mesh',()=>{
  const mesh=skinFromGLB(variant),source=mesh.geometry;
  const animate=createFace(mesh,variant);
  assert.notEqual(mesh.geometry,source);
  assert.equal(source.morphAttributes.position,undefined);
  const delta=mesh.geometry.morphAttributes.position[0],positions=source.attributes.position;
  const [top,bottom]=variant==='womanCasual'?[1960,953]:[934,931];
  assert.ok(delta.getY(top)>0);
  assert.ok(delta.getY(bottom)<-.009);
  assert.ok(positions.getY(top)+delta.getY(top)>positions.getY(bottom)+delta.getY(bottom));
  for(let i=0;i<delta.count;i++){
   if(!delta.getY(i))continue;
   assert.ok(Math.abs(positions.getX(i))<.053);
   assert.ok(Math.abs(positions.getY(i)-positions.getY(top))<.074);
   assert.ok(Math.abs(delta.getY(i))<.014);
  }
  for(const level of [.6,1,0]){
   animate(level);
   assert.equal(mesh.morphTargetInfluences[0],level);
  }
 });
}

test('character warmup shares one transfer per actor and retries a failed download normally',async t=>{
 const seen=[];
 t.mock.method(globalThis,'fetch',async url=>{
  seen.push(url);
  return {ok:url.endsWith('npc_woman_casual.glb.gz'),arrayBuffer:async()=>{
   const data=readFileSync(new URL(url));
   return data.buffer.slice(data.byteOffset,data.byteOffset+data.length);
  }};
 });
 warmCharacters();warmCharacters();
 const loader={parseAsync:async data=>new TextDecoder().decode(new Uint8Array(data,0,4)),loadAsync:async src=>'retry '+src};
 assert.equal(await loadCharacter(loader,NPC_VARIANTS.womanCasual.src),'glTF');
 assert.equal(await loadCharacter(loader,playerAsset),'retry '+playerAsset);
 assert.equal(seen.length,2);
});

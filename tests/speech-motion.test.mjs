import test from 'node:test';
import assert from 'node:assert/strict';
import {mouthOpening} from '../dist/speech-motion.js';
import {pack} from './helpers/maps.mjs';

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

// Lip weights live in the fourth normal byte of each baked vertex.
for(const variant of ['womanCasual','manWorkwear','manJacket']){
 test(variant+' lips separate without moving the rest of the body',()=>{
  const m=pack('char-'+variant),vb=m.views.vb,n=vb.byteLength/24;
  const dv=new DataView(vb.buffer,vb.byteOffset,vb.byteLength);
  const at=(i,k)=>m.box[k]+dv.getUint16(i*24+k*2,true)/65535*(m.box[k+3]-m.box[k]);
  assert.ok(m.drop>0&&m.drop<.014);
  let moved=0,peak=0;
  for(let i=0;i<n;i++){
   const w=dv.getInt8(i*24+11)/127;
   if(!w)continue;
   moved++;peak=Math.max(peak,w);
   assert.ok(Math.abs(at(i,0))<.06);
   assert.ok(Math.abs(at(i,1)-m.head[1])<.25);
  }
  assert.ok(moved>10&&peak*m.drop>.008);
 });
}

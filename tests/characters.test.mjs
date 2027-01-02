import test from 'node:test';
import assert from 'node:assert/strict';
import {createActor,createCast,decodeAnim,samplePose,NPC_MODELS,PLAYER_LOOK} from '../dist/engine/actors.js';
import {createCrowdView,modelFor,castOrder} from '../dist/engine/crowd.js';
import {BONES,proceduralGait} from '../dist/engine/models.js';
import {ASSETS} from '../dist/engine/manifest.js';
import {fakeRenderer} from './helpers/fake-renderer.mjs';
import {pack,raw,serveAssets} from './helpers/maps.mjs';

const F=BONES*12;

for(const id of ['player',...NPC_MODELS])test(id+' is a compact rig with idle and walk clips and stands on the ground',()=>{
 assert.ok(raw(ASSETS['char-'+id]).length<300*1024);
 const m=pack('char-'+id),model={...m,anim:decodeAnim(m)};
 assert.equal(m.bones,BONES);
 assert.ok(m.clips.idle&&m.clips.walk&&m.far>0&&m.far<m.near/2);
 assert.equal(m.near+m.far,m.views.idx.length);
 const vb=m.views.vb,dv=new DataView(vb.buffer,vb.byteOffset,vb.byteLength),pose=samplePose(model,'idle',0,new Float32Array(F));
 let lo=Infinity,hi=-Infinity;
 for(let i=0;i<vb.byteLength/24;i++){
  const o=i*24,p=[0,1,2].map(k=>m.box[k]+dv.getUint16(o+k*2,true)/65535*(m.box[k+3]-m.box[k]));
  let y=0,sum=0;
  for(let k=0;k<4;k++){
   const w=vb[o+20+k]/255,j=vb[o+16+k];
   assert.ok(j<BONES);
   if(!w)continue;
   sum+=w;const b=j*12+4;
   y+=w*(pose[b]*p[0]+pose[b+1]*p[1]+pose[b+2]*p[2]+pose[b+3]);
  }
  assert.ok(Math.abs(sum-1)<.03);
  lo=Math.min(lo,y);hi=Math.max(hi,y);
 }
 assert.ok(Math.abs(lo)<.12,'feet at '+lo);
 assert.ok(Math.abs(hi-m.height)<.25,'top at '+hi);
});

test('the player has a run cycle and gaits blend smoothly',()=>{
 assert.ok(pack('char-player').clips.run);
 const a=createActor(proceduralGait());
 a.pose(.1,false,false);
 a.pose(.05,true,false);
 assert.equal(a.clip,'walk');assert.ok(a.blend>0&&a.blend<1);
 a.pose(.3,true,true);a.pose(.3,true,true);
 assert.equal(a.clip,'run');assert.equal(a.blend,1);
 assert.ok(a.bones.every(Number.isFinite));
});

test('character loads share one transfer and a failed download can be retried',async t=>{
 let down=true;
 const seen=serveAssets(t,f=>down&&f.includes('hiker'));
 t.mock.method(console,'warn',()=>{});
 const cast=createCast(fakeRenderer());
 const [a,b]=await Promise.all([cast.load('dogWalker'),cast.load('dogWalker',true)]);
 assert.equal(a,b);assert.equal(seen.length,1);
 assert.equal(await cast.load('hiker'),null);
 down=false;
 assert.ok(await cast.load('hiker'));
});

test('detailed models go to the nearest walkers and each resident keeps one look',async t=>{
 serveAssets(t);
 const r=fakeRenderer(),cast=createCast(r),view=createCrowdView(r,cast,'boston');
 await cast.load('womanCasual');
 const people=[30,5,20,10].map((d,id)=>({id,x:0,y:d*1.5,scale:1,variant:PLAYER_LOOK,c:{root:{visible:true,rotation:{y:0}}}}));
 const out=[];view.draw(out,people,[0,2,0],.016,{limit:2,range:100,rain:0});
 assert.deepEqual(out.map(a=>a.model.id||'stand-in'),['stand-in','womanCasual','stand-in','womanCasual']);
 assert.equal(out[0].far,true);
 assert.equal(view.speaker(people[0],0,.016,true,.5,.1).model.id,'womanCasual');
 for(const city of ['boston','fall-river','new-bedford']){
  assert.equal(modelFor(5,city,5),castOrder(city)[0]);
  assert.equal(new Set(Array.from({length:7},(_,id)=>modelFor(id,city,5))).size,7);
 }
 assert.equal(castOrder('new-bedford')[0],'manWorkwear');
});

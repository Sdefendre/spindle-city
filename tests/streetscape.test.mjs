import test from 'node:test';
import assert from 'node:assert/strict';
import {canopyGeometry,lampGeometry} from '../dist/streetscape.js';
import {fasciaPanel} from '../dist/shopfronts.js';

test('shop panels remain readable for either footprint winding and fit their atlas rows',()=>{
 for(const nz of [-1,1])for(let i=0;i<16;i++){
  const {left,right,lo,hi}=fasciaPanel({dx:1,dz:0,nx:0,nz,len:6},3,i);
  assert.ok(Math.min(left,right)>0&&Math.max(left,right)<6);
  assert.equal(Math.sign(right-left),nz);
  assert.ok(lo>0&&hi<1&&hi>lo);
  assert.equal(Math.floor(lo*8),Math.floor(hi*8));
 }
});

test('street hardware stays aligned with the lamp emitter and canopy stays batched',()=>{
 const mast=lampGeometry(),tree=canopyGeometry();
 mast.computeBoundingBox();
 const {min,max}=mast.boundingBox;
 assert.ok(min.y>=0&&max.y>5.94&&max.y<6.1);
 assert.ok(max.z>2.05&&max.z<2.55);
 assert.equal(tree.index.count,18);
 for(const mesh of [tree,mast]){
  const {normal,position}=mesh.attributes;
  assert.equal(normal.count,position.count);
  assert.ok(normal.array.every(Number.isFinite)&&position.array.every(Number.isFinite));
 }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {roadCenterDistance,routeGeometry,sidewalkFrame} from '../dist/pedestrians.js';

test('the crowd range check follows the road center through bends and clamps at both ends',()=>{
 const geom=routeGeometry({p:[[0,0],[3,4],[3,4],[3,9]],width:20});
 const x=6,y=8;
 assert.equal(roadCenterDistance(geom,-1,x,y),10);
 assert.equal(roadCenterDistance(geom,5,x,y),5);
 assert.equal(roadCenterDistance(geom,9,x,y),3);
 assert.equal(roadCenterDistance(geom,11,x,y),Math.hypot(3,1));
 for(const pos of [-1,0,2.5,5,5.01,7.5,10,11]){
  for(const [side,lane] of [[-1,.82],[1,2.28]]){
   const frame=sidewalkFrame(geom,pos,side,lane);
   assert.equal(roadCenterDistance(geom,pos,x,y),Math.hypot(frame.cx-x,frame.cy-y));
  }
 }
});

test('a route without a nonzero segment is out of range',()=>{
 const geom=routeGeometry({p:[[2,3],[2,3]]});
 assert.equal(roadCenterDistance(geom,0,2,3),Infinity);
});

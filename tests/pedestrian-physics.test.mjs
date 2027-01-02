import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {createPedestrianPhysics} from '../dist/pedestrian-physics.js';

test('a struck pedestrian becomes articulated, falls under gravity and settles without non-finite transforms',()=>{
 const scene=new T.Scene(),physics=createPedestrianPhysics(scene,{buildings:[]},{mobile:true});
 const person={id:1,x:0,y:0,scale:1,variant:{},c:{root:new T.Group()}};scene.add(person.c.root);
 physics.knock(person,0,1,6);
 assert.equal(person.knocked,true);assert.equal(person.c.root.visible,false);
 const meshes=scene.children.filter(n=>n.isMesh);assert.ok(meshes.length>=8,'a person has independently moving body segments');
 const initialHeight=meshes.reduce((sum,m)=>sum+m.position.y,0);
 for(let i=0;i<240;i++)physics.update(1/60,null,[person],{x:0,y:0});
 for(const mesh of meshes){assert.ok(mesh.position.toArray().every(Number.isFinite));assert.ok(mesh.position.y>-.4&&mesh.position.y<1.5,'body segment remains near the ground');}
 assert.ok(meshes.reduce((sum,m)=>sum+m.position.y,0)/meshes.length<.8,'fallen body settles below standing height');
 assert.ok(Number.isFinite(person.x)&&Number.isFinite(person.y));
});

// Knock a pedestrian east toward a building whose west wall is at x=503.
function knockTowardWall(p){
 const scene=new T.Scene(),building={p,box:{x:503,y:480,r:543,b:520}};
 const physics=createPedestrianPhysics(scene,{buildings:[building]});
 const person={id:1,x:500,y:500,scale:1,variant:{},c:{root:new T.Group()}};scene.add(person.c.root);
 physics.knock(person,1,0,12);
 for(let i=0;i<240;i++)physics.update(1/60,null,[person],{x:500,y:500});
 return {x:person.x,y:person.y};
}

test('every side of an open building outline stops a knocked pedestrian',()=>{
 // Boston outlines list each corner once, so the last side closes the ring.
 const corners=[[503,520],[543,520],[543,480],[503,480]];
 const closed=knockTowardWall([...corners,corners[0]]);
 assert.ok(closed.x<503,'a closed outline stops the body outside the wall');
 for(let turn=0;turn<4;turn++){
  const open=[...corners.slice(turn),...corners.slice(0,turn)];
  const rest=knockTowardWall(open);
  assert.ok(rest.x<503,`the body passed through the wall to x=${rest.x.toFixed(1)}`);
 }
 assert.deepEqual(knockTowardWall(corners),closed,'closing the ring adds the same wall');
});

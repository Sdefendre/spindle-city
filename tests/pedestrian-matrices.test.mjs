import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Vector3} from '../dist/vendor/three.module.js';
import {makeCharacter} from '../dist/character.js';
import {createPedestrians} from '../dist/pedestrians.js';

function worldMatrices(root){
 const matrices=[];
 root.traverse(node=>matrices.push(node.matrixWorld.toArray()));
 return matrices;
}

test('hidden default walkers skip scene traversal and refresh before becoming visible',t=>{
 const document=globalThis.document;
 globalThis.document={createElement:()=>({getContext:()=>({fillRect(){}})})};
 t.after(()=>{
  if(document===undefined)delete globalThis.document;
  else globalThis.document=document;
 });
 const scene=new Scene();
 scene.matrixAutoUpdate=false;
 const road={name:'Main Street',type:'residential',bridge:'no',tunnel:'no',width:18,drive:true,
  p:[[10,100],[210,100]],box:{x:10,y:100,r:210,b:100}};
 const Geo={W:480,H:480,roads:[road],driving:[road],blocked:()=>false};
 const {pedestrians}=createPedestrians(scene,Geo,()=>.5);
 const [person]=pedestrians;
 const walker=person.c;
 const reference=makeCharacter(scene,{variant:person.variant});
 reference.root.scale.copy(walker.root.scale);
 const updatedHand=walker.rightHand.updateMatrixWorld;
 let handVisits=0;
 walker.rightHand.updateMatrixWorld=function(force){
  handVisits++;
  updatedHand.call(this,force);
 };
 const actors=[walker,reference];
 const setVisibility=visible=>{for(const actor of actors)actor.root.visible=visible};
 const setPose=(time,x)=>{
  for(const actor of actors){
   actor.root.position.set(x,.05,2*x);
   actor.root.rotation.y=x*.27;
   actor.update(time,true,time>.15,{talking:true,lookYaw:.3});
   actor.rightHand.parent.rotation.x+=.41;
  }
 };

 setVisibility(true);
 setPose(.1,2);
 scene.updateMatrixWorld();
 assert.deepEqual(worldMatrices(walker.root),worldMatrices(reference.root));
 assert.equal(handVisits,1);
 const initialHand=walker.rightHand.matrixWorld.toArray();

 setVisibility(false);
 setPose(.2,4);
 scene.updateMatrixWorld();
 assert.equal(handVisits,1);
 assert.deepEqual(walker.rightHand.matrixWorld.toArray(),initialHand);
 assert.notDeepEqual(reference.rightHand.matrixWorld.toArray(),initialHand);
 scene.position.set(3,1,-4);
 scene.updateMatrix();
 assert.deepEqual(walker.rightHand.localToWorld(new Vector3()),reference.rightHand.localToWorld(new Vector3()));
 assert.equal(handVisits,1);
 setPose(.25,4.5);
 scene.updateMatrixWorld();
 assert.equal(handVisits,2);
 assert.deepEqual(worldMatrices(walker.root),worldMatrices(reference.root));
 setPose(.27,4.7);
 for(const actor of actors)actor.root.updateMatrixWorld(true);
 assert.equal(handVisits,3);
 assert.deepEqual(worldMatrices(walker.root),worldMatrices(reference.root));

 setPose(.3,5);
 setVisibility(true);
 scene.updateMatrixWorld();
 assert.equal(handVisits,4);
 assert.deepEqual(worldMatrices(walker.root),worldMatrices(reference.root));
 assert.deepEqual(walker.rightHand.localToWorld(new Vector3()),reference.rightHand.localToWorld(new Vector3()));
});

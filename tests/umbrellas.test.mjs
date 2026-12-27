import test from 'node:test';
import assert from 'node:assert/strict';
import {density} from '../dist/traffic-core.js';
import {stepWeather} from '../dist/weather.js';
import {Bone,Color,Group,Matrix4,PerspectiveCamera,Scene,Vector3} from '../dist/vendor/three.module.js';
import {makeUmbrellas,umbrellaColor,umbrellaOpen} from '../dist/umbrellas.js';

test('most pedestrians carry umbrellas, with stable colors across crowd reordering',()=>{
 for(const {people} of Object.values(density)){
  const ids=Array.from({length:people},(_,id)=>id);
  const colors=ids.map(umbrellaColor),carriers=colors.filter(c=>c!==null);
  assert.ok(carriers.length>people/2&&carriers.length<people);
  assert.equal(new Set(carriers).size,5);
  assert.deepEqual(ids.reverse().map(umbrellaColor).reverse(),colors);
 }
});

test('walkers open at different times and follow the smoothed front back down',()=>{
 const weather=stepWeather(null,'clear');
 const ids=Array.from({length:density.high.people},(_,id)=>id).filter(id=>umbrellaColor(id)!==null);
 const amounts=()=>ids.map(id=>umbrellaOpen(id,weather.rain));
 assert.ok(amounts().every(v=>v===0));
 assert.ok(new Set(ids.map(id=>umbrellaOpen(id,.3))).size>1);
 for(const name of ['rain','overcast']){
  let previous=amounts();
  for(let frame=0;frame<240;frame++){
   stepWeather(weather,name,1/30);
   const next=amounts();
   for(const [i,v] of next.entries()){
    assert.ok(v>=0&&v<=1);
    assert.ok(name==='rain'?v>=previous[i]:v<=previous[i]);
    assert.ok(Math.abs(v-previous[i])<.05);
   }
   previous=next;
  }
  assert.ok(previous.every(v=>v===(name==='rain'?1:0)));
 }
 assert.ok(weather.wet>.5,'umbrellas close before the streets dry');
});

test('the two batches follow the current actor, tier and knock-down state',()=>{
 const scene=new Scene(),camera=new PerspectiveCamera();
 const people=[0,1,2].map((id,i)=>{
  const root=new Group();
  root.position.z=-[5,38,62][i];
  return {id,c:{root},crossing:true,flee:1};
 });
 const umbrellas=makeUmbrellas(scene,camera,people);
 const [fabric,shafts]=scene.children;
 assert.equal(scene.children.length,2);
 assert.ok(fabric.isInstancedMesh&&shafts.isInstancedMesh);
 function draw(rain,tier,expected){
  umbrellas.update(rain,tier);
  for(const mesh of [fabric,shafts])assert.equal(mesh.visible?mesh.count:0,expected);
  umbrellas.restoreArms();
 }
 draw(0,'high',0);
 draw(1,'high',3);
 draw(1,'balanced',2);
 draw(1,'mobile',1);
 people[0].knocked=true;
 draw(1,'mobile',0);
 people[0].knocked=false;
 people[0].c.root.visible=false;
 draw(1,'high',2);
 const root=new Group();
 root.position.set(8,0,0);
 people[0].c={root,height:1.7};
 draw(1,'mobile',1);
 const matrix=new Matrix4(),color=new Color();
 fabric.getMatrixAt(0,matrix);
 fabric.getColorAt(0,color);
 assert.ok(Math.abs(matrix.elements[12]-8)<.2);
 assert.equal(color.getHex(),umbrellaColor(0));
 camera.position.set(8,2,0);
 draw(1,'mobile',0);
});

test('carrying raises the hand only for rendering and keeps the shaft connected to the hub',()=>{
 for(const Joint of [Group,Bone]){
  const scene=new Scene(),root=new Group(),arm=new Joint(),elbow=new Joint(),hand=new Joint();
  root.position.z=-5;root.rotation.y=1.2;root.scale.setScalar(.9);
  root.add(arm);arm.add(elbow);elbow.add(hand);
  arm.position.set(-.2,1.35,0);arm.rotation.x=.35;
  elbow.position.y=hand.position.y=hand.isBone?.26:-.35;
  const original=[arm.quaternion.clone(),elbow.quaternion.clone()];
  const umbrellas=makeUmbrellas(scene,new PerspectiveCamera(),[{id:0,c:{root,rightHand:hand}}]);
  const [fabric,shafts]=scene.children,hub=new Matrix4(),pole=new Matrix4();
  for(const rain of [.42,1,.42]){
   umbrellas.update(rain,'high');
   assert.ok(!arm.quaternion.equals(original[0])&&!elbow.quaternion.equals(original[1]));
   fabric.getMatrixAt(0,hub);
   shafts.getMatrixAt(0,pole);
   const top=new Vector3(0,1,0).applyMatrix4(pole);
   assert.ok(top.distanceTo(new Vector3().setFromMatrixPosition(hub))<1e-5);
   umbrellas.restoreArms();
   assert.ok(arm.quaternion.equals(original[0])&&elbow.quaternion.equals(original[1]));
  }
 }
});

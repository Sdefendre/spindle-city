import test from 'node:test';
import assert from 'node:assert/strict';
import {createCameraRig,bindView} from '../dist/engine/camera.js';
import {loadSettings} from '../dist/settings-core.js';

const open={wallHit:(x,y,dx,dy,len)=>len};
const player={x:0,y:0,heading:Math.PI};
const shot=(rig,vehicle,dt=.016)=>rig.update(dt,{player,vehicle,firstPerson:false,rear:false,seat:null,aspect:1.6});

test('holding the view button looks back without switching cameras on release',()=>{
 let time=0,clicks=0;
 const button={setPointerCapture(){}},held=bindView(button,()=>clicks++,()=>true,()=>time);
 button.onpointerdown({button:0});time=100;assert.equal(held(),false);
 button.onpointerup();button.onclick({detail:1});assert.equal(clicks,1);
 button.onpointerdown({button:0});time=400;assert.equal(held(),true);
 button.onpointerup();button.onlostpointercapture();button.onclick({detail:1});
 assert.equal(held(),false);assert.equal(clicks,1);
 button.onpointerdown({button:0});button.onpointercancel();time=1000;assert.equal(held(),false);
 button.onclick({detail:0});assert.equal(clicks,2);
});

test('speed pulls the chase camera back and damping is stable across frame rates',()=>{
 const reach=speed=>{const rig=createCameraRig(open);return shot(rig,{velocity:speed,heading:Math.PI}).eye[2]};
 assert.ok(Math.abs(reach(40)-reach(0)-1.35)<1e-6);
 const settle=n=>{const rig=createCameraRig(open);shot(rig,null);rig.yaw=1;for(let i=0;i<n;i++)shot(rig,null,.2/n);return rig.eye[0]};
 assert.ok(Math.abs(settle(6)-settle(24))<1e-9);
});

test('body pitch follows weight transfer while reset clears lean and slide',()=>{
 const rig=createCameraRig(open);let pose;
 const car={drive:{acceleration:5,lateral:8},slip:.34,root:{userData:{setTilt:(p,r)=>pose=[p,r],setBrake(){}}}};
 rig.updateCar(car,.1);assert.ok(pose[0]<0&&pose[1]>0);
 car.drive.acceleration=-10;rig.updateCar(car,.1);assert.ok(pose[0]>0);
 rig.resetCar(car);assert.equal(car.slip,0);assert.deepEqual(pose,[0,0]);
});

test('player FOV, camera shake and reduced motion settings apply',()=>{
 const rig=createCameraRig(open),car=velocity=>({velocity,heading:Math.PI});
 const still=[...shot(rig,car(0)).eye];
 rig.impact(18);shot(rig,car(0));assert.notEqual(rig.roll,0);
 rig.configure({...loadSettings(null),fov:80,shake:'off'});
 assert.deepEqual(shot(rig,car(0)).eye,still);assert.equal(rig.fov,80);assert.equal(rig.roll,0);
 rig.snap=true;assert.ok(shot(rig,car(25)).fov>80);
 rig.configure({...loadSettings(null),motion:'on',fov:68});
 rig.impact(15);rig.snap=true;assert.equal(shot(rig,car(25)).fov,68);assert.equal(rig.roll,0);
});

test('a wall behind the player pulls the camera in',()=>{
 const rig=createCameraRig({wallHit:()=>3});
 assert.ok(Math.hypot(shot(rig,null).eye[0],rig.eye[2])<2);
});

test('the driver sits left of centre and looks along the heading',()=>{
 const rig=createCameraRig(open),vehicle={velocity:0,heading:0};
 rig.yaw=-Math.PI;
 rig.update(.016,{player,vehicle,firstPerson:true,rear:false,seat:{side:.36,height:1.27,down:.13},aspect:1.6});
 assert.ok(Math.abs(rig.eye[0]-.36)<1e-9&&rig.eye[1]===1.27&&rig.target[2]>9);
});

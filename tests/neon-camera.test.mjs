import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Vector3,Quaternion,Object3D} from '../dist/vendor/three.module.js';
import {
 createDriveFeel,createWallProbe,bindView,
 TOP_SPEED,HARD_HIT,SHAKE_HIT,
 clampDt,dampFactor,stepSpring,springImpulse,impactSeverity,followRate
} from '../dist/drive-feel.js';
import {loadSettings} from '../dist/settings-core.js';

function runSpring(initial,target,omega,zeta,steps){
 const state={x:initial.x,v:initial.v};
 for(const dt of steps)stepSpring(state,target,omega,zeta,dt);
 return state;
}

function makeCar(drive={}){
 const pose={pitch:0,roll:0,brake:0};
 const car={
  drive:{...drive},slip:0,pitch:0,roll:0,
  root:{userData:{
   setTilt(p,r){pose.pitch=p;pose.roll=r},
   setBrake(b){pose.brake=b}
  }}
 };
 return {car,pose};
}

test('exact analytical springs and damping stay frame-rate independent and reject invalid dt',()=>{
 assert.equal(clampDt(0),0);
 assert.equal(clampDt(-0.05),0);
 assert.equal(clampDt(NaN),0);
 assert.equal(clampDt(Infinity),0);
 assert.equal(clampDt(0.5),0.1);
 assert.equal(dampFactor(10,NaN),0);
 assert.equal(dampFactor(Infinity,0.016),0);
 assert.equal(dampFactor(-4,0.016),0);

 // Underdamped, critically damped, and overdamped springs must match across 30/60/120 Hz and jittery dt.
 const schedules=[
  Array(15).fill(1/30),
  Array(30).fill(1/60),
  Array(60).fill(1/120),
  [0.012,0.033,0.008,0.027,0.019,0.041,0.01,0.05,0.025,0.025,0.05,0.05,0.05,0.05,0.05],
 ];
 for(const [omega,zeta] of [[24,0.36],[7.5,1],[14,1.35]]){
  const baseline=runSpring({x:0,v:6},0.4,omega,zeta,schedules[0]);
  for(const schedule of schedules.slice(1)){
   const result=runSpring({x:0,v:6},0.4,omega,zeta,schedule);
   assert.ok(Math.abs(result.x-baseline.x)<1e-9,`x drift ${Math.abs(result.x-baseline.x)} for zeta=${zeta}`);
   assert.ok(Math.abs(result.v-baseline.v)<1e-8,`v drift ${Math.abs(result.v-baseline.v)} for zeta=${zeta}`);
  }
 }

 // Calibrated underdamped velocity impulse reaches the requested peak excursion without overshoot blowup.
 const targetAmp=0.24,omega=24,zeta=0.36;
 const state={x:0,v:springImpulse(targetAmp,omega,zeta)};
 let peak=0;
 for(let i=0;i<300;i++){
  stepSpring(state,0,omega,zeta,0.001);
  peak=Math.max(peak,state.x);
 }
 assert.ok(Math.abs(peak-targetAmp)<1e-3,`expected peak near ${targetAmp}, got ${peak}`);
 assert.equal(springImpulse(NaN,omega,zeta),0);
 assert.equal(springImpulse(targetAmp,Infinity,zeta),0);
 assert.deepEqual(stepSpring({x:0.2,v:1},0,Infinity,0.5,0.016),{x:0.2,v:1});
});

test('follow() sanitizes bad dt and adapts smoothly across speed, cornering, reverse and reduced motion',()=>{
 const camera=new PerspectiveCamera(68),feel=createDriveFeel(camera);
 assert.equal(feel.follow(0,true),0);
 assert.equal(feel.follow(-0.02,true),0);
 assert.equal(feel.follow(NaN,true),0);
 assert.equal(feel.follow(Infinity,true),0);
 assert.equal(feel.follow(0.5,true),feel.follow(0.1,true));

 const idleRate=followRate({driving:true,speedFrac:0,cornerLoad:0});
 const fastRate=followRate({driving:true,speedFrac:1,cornerLoad:0});
 const cornerRate=followRate({driving:true,speedFrac:1,cornerLoad:1});
 const reverseRate=followRate({driving:true,speedFrac:0,reversing:true});
 const reducedDrive=followRate({driving:true,speedFrac:1,cornerLoad:1,reduced:true});
 const reducedWalk=followRate({driving:false,reduced:true});
 const normalWalk=followRate({driving:false,reduced:false});

 assert.ok(fastRate<idleRate);
 assert.ok(cornerRate<fastRate&&cornerRate>=7.6);
 assert.equal(reverseRate,idleRate);
 assert.ok(reducedDrive>idleRate);
 assert.ok(reducedWalk>normalWalk);
});

test('chase camera responds realistically to acceleration surge, braking, cornering, reverse and snap',()=>{
 const camera=new PerspectiveCamera(68),feel=createDriveFeel(camera);
 const {car}=makeCar({speed:12,acceleration:0,lateral:0,braking:false,reversing:false});

 // Establish steady cruise at 12 m/s.
 let steadyPull=0;
 for(let i=0;i<120;i++){
  feel.updateCar(car,1/60);
  feel.begin();
  steadyPull=feel.chase(1/60,{driving:true,thirdPerson:true,speed:12,snap:false});
  feel.end(1/60);
 }
 const steadyFov=camera.fov;
 assert.ok(steadyPull>0.4&&steadyPull<0.8);
 assert.ok(steadyFov>68);

 // Hard acceleration surges chase distance backward and subtly increases FOV.
 car.drive.acceleration=8;
 let accelPull=steadyPull;
 for(let i=0;i<24;i++){
  feel.updateCar(car,1/60);
  feel.begin();
  accelPull=feel.chase(1/60,{driving:true,thirdPerson:true,speed:12,snap:false});
  feel.end(1/60);
 }
 assert.ok(accelPull>steadyPull+0.15,`expected accel surge > steady (${accelPull} vs ${steadyPull})`);
 assert.ok(camera.fov>steadyFov);

 // Hard braking closes chase distance in and reduces dynamic FOV without dropping below safety floor.
 car.drive.acceleration=-12;car.drive.braking=true;
 let brakePull=accelPull;
 for(let i=0;i<24;i++){
  feel.updateCar(car,1/60);
  feel.begin();
  brakePull=feel.chase(1/60,{driving:true,thirdPerson:true,speed:12,snap:false});
  feel.end(1/60);
 }
 assert.ok(brakePull<steadyPull-0.1,`expected braking close-in < steady (${brakePull} vs ${steadyPull})`);
 assert.ok(camera.fov<steadyFov&&camera.fov>=64);

 // Cornering right (lateral < 0) adds bounded camera-local apex lead (+X) and eases follow rate.
 const straightFollow=feel.follow(0.016,true);
 car.drive.acceleration=0;car.drive.braking=false;car.drive.lateral=-10;
 camera.position.set(0,2.5,-6);camera.lookAt(0,1.45,0);
 for(let i=0;i<30;i++){
  feel.updateCar(car,1/60);
  feel.begin();
  feel.chase(1/60,{driving:true,thirdPerson:true,speed:16,snap:false});
  feel.end(1/60);
 }
 const cornerFollow=feel.follow(0.016,true);
 assert.ok(cornerFollow<straightFollow,'cornering should ease chase follow slightly');
 const localShift=camera.position.clone().sub(new Vector3(0,2.5,-6)).applyQuaternion(camera.quaternion.clone().invert());
 assert.ok(localShift.x>0.05&&localShift.x<=0.201,`expected bounded +X apex lead, got ${localShift.x}`);
 assert.ok(localShift.y<0&&localShift.y>=-0.101,`expected subtle speed squat, got ${localShift.y}`);

 // Reversing tucks camera slightly closer without widening FOV.
 car.drive.lateral=0;car.drive.speed=-5;car.drive.reversing=true;car.drive.acceleration=-2;
 let reversePull=0;
 for(let i=0;i<90;i++){
  feel.updateCar(car,1/60);
  feel.begin();
  reversePull=feel.chase(1/60,{driving:true,thirdPerson:true,speed:-5,snap:false});
  feel.end(1/60);
 }
 assert.ok(reversePull<-0.15&&reversePull>=-0.55,`expected gentle reverse tuck-in, got ${reversePull}`);
 assert.equal(camera.fov,68);

 // Snap (look-back / view switch) clears transient surge and sway; first-person keeps base FOV.
 car.drive.acceleration=8;car.drive.lateral=-10;car.drive.reversing=false;
 feel.updateCar(car,1/60);
 feel.begin();
 const snappedPull=feel.chase(1/60,{driving:true,thirdPerson:true,speed:TOP_SPEED,snap:true});
 assert.equal(snappedPull,1.35);
 feel.begin();
 const cockpitPull=feel.chase(1/60,{driving:true,thirdPerson:false,speed:TOP_SPEED,snap:true});
 assert.equal(cockpitPull,0);
 assert.equal(camera.fov,68);
});

test('full chase and impact pipeline produces identical trajectories at 30 Hz, 60 Hz and 120 Hz',()=>{
 function simulate(stepsPerSecond){
  const dt=1/stepsPerSecond;
  const camera=new PerspectiveCamera(68);
  const feel=createDriveFeel(camera);
  const {car}=makeCar({speed:16,acceleration:5,lateral:-7,braking:false,reversing:false});
  const basePos=new Vector3(4,2.45,-8);
  let lastPull=0;
  // 0.25s of accelerating turn, then a hard impact, then 0.20s of settling.
  const preSteps=Math.round(0.30*stepsPerSecond);
  const postSteps=Math.round(0.20*stepsPerSecond);
  for(let i=0;i<preSteps;i++){
   feel.updateCar(car,dt);
   feel.begin();
   lastPull=feel.chase(dt,{driving:true,thirdPerson:true,speed:16,snap:false});
   camera.position.copy(basePos);camera.lookAt(4,1.45,0);
   feel.end(dt);
  }
  feel.impact(12);
  car.drive.acceleration=0;car.drive.lateral=0;car.drive.speed=0;
  for(let i=0;i<postSteps;i++){
   feel.updateCar(car,dt);
   feel.begin();
   lastPull=feel.chase(dt,{driving:true,thirdPerson:true,speed:0,snap:false});
   camera.position.copy(basePos);camera.lookAt(4,1.45,0);
   feel.end(dt);
  }
  return {
   pull:lastPull,fov:camera.fov,
   pos:camera.position.clone(),quat:camera.quaternion.clone(),
   pitch:car.pitch,roll:car.roll
  };
 }

 const r30=simulate(30),r60=simulate(60),r120=simulate(120);
 for(const other of [r60,r120]){
  assert.ok(Math.abs(r30.pull-other.pull)<1e-5,`pull diff ${Math.abs(r30.pull-other.pull)}`);
  assert.ok(Math.abs(r30.fov-other.fov)<1e-4,`fov diff ${Math.abs(r30.fov-other.fov)}`);
  assert.ok(r30.pos.distanceTo(other.pos)<1e-5,`pos diff ${r30.pos.distanceTo(other.pos)}`);
  assert.ok(r30.quat.angleTo(other.quat)<1e-5,`quat diff ${r30.quat.angleTo(other.quat)}`);
  assert.ok(Math.abs(r30.pitch-other.pitch)<1e-5,`pitch diff ${Math.abs(r30.pitch-other.pitch)}`);
  assert.ok(Math.abs(r30.roll-other.roll)<1e-5,`roll diff ${Math.abs(r30.roll-other.roll)}`);
 }
});

test('impact feedback scales with severity, stays camera-local, resists stacking blowup and restores pose cleanly',()=>{
 assert.equal(impactSeverity(NaN),0);
 assert.equal(impactSeverity(SHAKE_HIT-0.01),0);
 const light=impactSeverity(SHAKE_HIT);
 const hard=impactSeverity(HARD_HIT);
 const max=impactSeverity(35);
 assert.ok(light>0&&hard>light&&max===1);

 // Camera-local orientation check: rotating camera 90° around Y rotates the world offset by 90°.
 const camA=new PerspectiveCamera(68),camB=new PerspectiveCamera(68);
 camA.lookAt(0,0,1);
 camB.lookAt(1,0,0);
 const feelA=createDriveFeel(camA),feelB=createDriveFeel(camB);
 feelA.impact(12);feelB.impact(12);
 feelA.end(0.02);feelB.end(0.02);
 const localA=camA.position.clone().applyQuaternion(camA.quaternion.clone().invert());
 const localB=camB.position.clone().applyQuaternion(camB.quaternion.clone().invert());
 assert.ok(camA.position.length()>0.04);
 assert.ok(localA.distanceTo(localB)<1e-4,'impact shake must be consistent in camera-local space');

 // Rotational punch is present during shake and begin() restores exact position and quaternion with zero drift,
 // including when ground clearance clamping triggers near y = 0.7.
 const cam=new PerspectiveCamera(68),feel=createDriveFeel(cam);
 const anchor=new Vector3(10,0.72,15);
 cam.position.copy(anchor);cam.lookAt(10,1.45,21);
 const baseQuat=cam.quaternion.clone();
 feel.impact(20);
 feel.end(0.02);
 assert.ok(cam.position.y>=0.45,'camera shake must respect road clearance');
 assert.ok(cam.quaternion.angleTo(baseQuat)>0.002,'impact should apply subtle rotational punch');
 feel.begin();
 assert.ok(cam.position.distanceTo(anchor)<1e-9,'begin() must restore exact pre-shake position');
 assert.ok(cam.quaternion.angleTo(baseQuat)<1e-7,'begin() must restore exact pre-shake quaternion');

 // Repeated same-frame impacts must never cancel to zero or explode past safe amplitude caps.
 const burstCam=new PerspectiveCamera(68),burstFeel=createDriveFeel(burstCam);
 burstFeel.impact(12);
 burstFeel.impact(12);
 burstFeel.end(0.02);
 const doubleMag=burstCam.position.length();
 assert.ok(doubleMag>0.06,'same-frame repeat impact must not cancel lateral impulse');
 for(let i=0;i<50;i++)burstFeel.impact(28);
 let maxDist=0;
 for(let i=0;i<60;i++){
  burstFeel.begin();
  burstFeel.end(1/60);
  maxDist=Math.max(maxDist,burstCam.position.length());
 }
 assert.ok(maxDist>0.1&&maxDist<0.65,`impact burst must stay bounded, got peak ${maxDist}`);
 // After enough time (~1.2s), impact shake settles cleanly to zero.
 for(let i=0;i<90;i++){burstFeel.begin();burstFeel.end(1/60)}
 assert.ok(burstCam.position.length()<1e-5);

 // First-person cockpit impact shake is moderated relative to third-person and preserves cockpit FOV.
 const fpCam=new PerspectiveCamera(68),tpCam=new PerspectiveCamera(68);
 const fpFeel=createDriveFeel(fpCam),tpFeel=createDriveFeel(tpCam);
 fpFeel.chase(0.016,{driving:true,thirdPerson:false,speed:14,snap:true});
 tpFeel.chase(0.016,{driving:true,thirdPerson:true,speed:14,snap:true});
 fpFeel.impact(14);tpFeel.impact(14);
 fpFeel.chase(0.02,{driving:true,thirdPerson:false,speed:0,snap:false});
 tpFeel.chase(0.02,{driving:true,thirdPerson:true,speed:0,snap:false});
 fpFeel.end(0.02);tpFeel.end(0.02);
 assert.equal(fpCam.fov,68);
 assert.ok(fpCam.position.length()>0&&fpCam.position.length()<tpCam.position.length()*0.7);
});

test('reduced motion respects live OS matchMedia, overrides, instant cleanup and preserves brake lights',t=>{
 const mql={matches:false};
 const prevMatchMedia=globalThis.matchMedia;
 globalThis.matchMedia=()=>mql;
 t.after(()=>{globalThis.matchMedia=prevMatchMedia});

 const camera=new PerspectiveCamera(68),feel=createDriveFeel(camera);
 const {car,pose}=makeCar({speed:20,acceleration:6,lateral:-9,braking:true,reversing:false});
 assert.equal(feel.reducedMotion,false);

 // Build up speed FOV, chase pullback, body tilt, and active impact shake.
 camera.position.set(0,2.5,-6);camera.lookAt(0,1.45,0);
 const baseQuat=camera.quaternion.clone();
 feel.updateCar(car,0.1);
 feel.begin();
 const activePull=feel.chase(0.1,{driving:true,thirdPerson:true,speed:24,snap:false});
 feel.impact(16);
 feel.end(0.02);
 assert.ok(activePull>0.3&&camera.fov>68);
 assert.ok(Math.abs(car.pitch)>0.005&&Math.abs(car.roll)>0.005);
 assert.ok(camera.quaternion.angleTo(baseQuat)>0.001);

 // Live OS prefers-reduced-motion toggle under motion:'system' immediately zeroes all motion state.
 mql.matches=true;
 assert.equal(feel.reducedMotion,true);
 feel.updateCar(car,0.016);
 assert.equal(car.pitch,0,'reduced motion must zero car.pitch so EV swaps cannot inherit stale tilt');
 assert.equal(car.roll,0,'reduced motion must zero car.roll so EV swaps cannot inherit stale tilt');
 assert.equal(pose.pitch,0);assert.equal(pose.roll,0);
 assert.equal(pose.brake,1,'brake lights must remain active under reduced motion');
 feel.begin();
 assert.equal(feel.chase(0.016,{driving:true,thirdPerson:true,speed:24,snap:false}),0);
 assert.equal(camera.fov,68);
 feel.impact(20);
 feel.end(0.016);
 assert.ok(camera.position.distanceTo(new Vector3(0,2.5,-6))<1e-9);
 assert.ok(camera.quaternion.angleTo(baseQuat)<1e-7);

 // Explicit motion:'off' overrides OS prefers-reduced-motion.
 feel.configure({...loadSettings(null),motion:'off',fov:72,shake:'on'});
 assert.equal(feel.reducedMotion,false);
 assert.equal(camera.fov,72);
 feel.impact(14);feel.end(0.02);
 assert.ok(camera.position.distanceTo(new Vector3(0,2.5,-6))>0.03);

 // Toggling motion:'on' in Settings immediately cleans applied camera offset and restores exact FOV.
 feel.configure({...loadSettings(null),motion:'on',fov:76,shake:'on'});
 assert.equal(feel.reducedMotion,true);
 assert.equal(camera.fov,76);
 assert.ok(camera.position.distanceTo(new Vector3(0,2.5,-6))<1e-9);
 assert.ok(camera.quaternion.angleTo(baseQuat)<1e-7);
});

test('camera shake off suppresses camera jolt while keeping body suspension feedback and chase FOV',()=>{
 const camera=new PerspectiveCamera(68),feel=createDriveFeel(camera);
 feel.configure({...loadSettings(null),motion:'off',fov:70,shake:'off'});
 const {car,pose}=makeCar({speed:0,acceleration:0,lateral:0,braking:false,reversing:false});
 camera.position.set(0,2.5,-6);camera.lookAt(0,1.45,0);
 const baseQuat=camera.quaternion.clone();

 feel.impact(15);
 feel.updateCar(car,0.02);
 feel.begin();
 feel.chase(0.02,{driving:true,thirdPerson:true,speed:0,snap:false});
 feel.end(0.02);

 assert.ok(camera.position.distanceTo(new Vector3(0,2.5,-6))<1e-9);
 assert.ok(camera.quaternion.angleTo(baseQuat)<1e-7);
 assert.equal(camera.fov,70);
 assert.ok(Math.abs(pose.pitch)>0.002,'chassis suspension still reacts to impact when only camera shake is off');
});

test('wall probe does not return a stale cold cache on default ray coordinates and bindView preserves touch and keyboard',()=>{
 const wall=new Object3D();let queries=0;
 wall.raycast=(ray,hits)=>{queries++;hits.push({distance:3.2})};
 const probe=createWallProbe([wall]);
 // Default Three.js Raycaster starts at (0,0,0), dir (0,0,-1), far Infinity; first call must still probe.
 assert.equal(probe(new Vector3(0,0,0),new Vector3(0,0,-1),Infinity),3.2);
 assert.equal(queries,1);
 assert.equal(probe(new Vector3(0,0,0),new Vector3(0,0,-1),Infinity),3.2);
 assert.equal(queries,1);

 // Touch hold while not driving does not capture or suppress normal view click; keyboard click always switches.
 let now=0,switches=0,isDriving=false;
 const btn={};
 const held=bindView(btn,()=>switches++,()=>isDriving,()=>now);
 btn.onpointerdown({button:0,pointerId:1});now=500;
 assert.equal(held(),false);
 btn.onpointerup();btn.onclick({detail:1});
 assert.equal(switches,1);
 isDriving=true;
 btn.onpointerdown({button:0,pointerId:2});now=800;
 assert.equal(held(),true);
 btn.onpointerup();btn.onclick({detail:1});
 assert.equal(switches,1);
 btn.onclick({detail:0});
 assert.equal(switches,2);
});

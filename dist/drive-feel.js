import * as T from './vendor/three.module.js';
// Presentation-only driving feedback: frame-rate independent chase camera,
// dynamic FOV, suspension weight transfer, brake lights and physical impact
// feedback. Nothing here touches collision. Reduced motion disables FOV shifts,
// chase pullback, body tilt, cornering sway and impact shake.
const clamp=T.MathUtils.clamp,damp=T.MathUtils.damp;
export const TOP_SPEED=27,HARD_HIT=8,SHAKE_HIT=1.5;
const MAX_DT=.1,REVERSE_SPEED=6,CHASE_PULLBACK=1.35;
const MOTION_MODES=new Set(['system','on','off']);
const SHAKE_AXES={
 x:{amp:.24,omega:24,zeta:.36},
 y:{amp:.16,omega:29,zeta:.4},
 z:{amp:.22,omega:19,zeta:.48},
 pitch:{amp:.026,omega:21,zeta:.44},
 roll:{amp:.032,omega:23,zeta:.4},
 fov:{amp:2,omega:18,zeta:.48},
 pull:{amp:.28,omega:16,zeta:.5},
 bodyPitch:{amp:.026,omega:16,zeta:.38},
 bodyRoll:{amp:.024,omega:15,zeta:.38},
};

export function clampDt(dt){
 return Number.isFinite(dt)&&dt>0?Math.min(dt,MAX_DT):0;
}

export function dampFactor(rate,dt){
 const h=clampDt(dt);
 return Number.isFinite(rate)&&rate>0&&h>0?1-Math.exp(-rate*h):0;
}

// Exact analytical damped harmonic oscillator step for x'' + 2*z*w*x' + w^2*(x - target) = 0.
// Preserves continuous-time trajectories across arbitrary frame rates.
export function stepSpring(state,target,omega,zeta,dt){
 const h=clampDt(dt);
 const goal=Number.isFinite(target)?target:0;
 const x0=Number.isFinite(state.x)?state.x:0;
 const v0=Number.isFinite(state.v)?state.v:0;
 if(!Number.isFinite(omega)||!(omega>0)||h===0){state.x=x0;state.v=v0;return state}
 const y0=x0-goal,z=Math.max(0,Number.isFinite(zeta)?zeta:1);
 let y,v;
 if(Math.abs(z-1)<1e-4){
  const e=Math.exp(-omega*h),b=v0+omega*y0;
  y=e*(y0+b*h);
  v=e*(v0-b*omega*h);
 }else if(z<1){
  const wd=omega*Math.sqrt(1-z*z),e=Math.exp(-z*omega*h);
  const c=Math.cos(wd*h),s=Math.sin(wd*h);
  y=e*(y0*c+(v0+z*omega*y0)/wd*s);
  v=e*(v0*c-(omega*omega*y0+z*omega*v0)/wd*s);
 }else{
  const g=omega*Math.sqrt(z*z-1),r1=-z*omega+g,r2=-z*omega-g;
  const c1=(v0-r2*y0)/(2*g),c2=(r1*y0-v0)/(2*g);
  const e1=Math.exp(r1*h),e2=Math.exp(r2*h);
  y=c1*e1+c2*e2;
  v=c1*r1*e1+c2*r2*e2;
 }
 if(Math.abs(y)<1e-5&&Math.abs(v)<1e-4){state.x=goal;state.v=0}
 else{state.x=goal+y;state.v=v}
 return state;
}

// Velocity impulse that produces an exact peak excursion of `amplitude` for an underdamped spring.
export function springImpulse(amplitude,omega,zeta){
 if(!Number.isFinite(amplitude)||!Number.isFinite(omega)||!(omega>0))return 0;
 const z=clamp(Number.isFinite(zeta)?zeta:.5,0,.999);
 if(z===0)return amplitude*omega;
 return amplitude*omega*Math.exp(z*Math.acos(z)/Math.sqrt(1-z*z));
}

export function impactSeverity(speed){
 if(!Number.isFinite(speed)||speed<SHAKE_HIT)return 0;
 const norm=clamp((speed-SHAKE_HIT)/(22-SHAKE_HIT),0,1);
 return clamp(.14+.86*Math.pow(norm,.82),0,1);
}

export function followRate({driving=false,speedFrac=0,cornerLoad=0,reversing=false,reduced=false}={}){
 if(!driving)return reduced?12:9;
 if(reduced)return 18;
 if(reversing)return 14;
 const speed=clamp(Number.isFinite(speedFrac)?speedFrac:0,0,1);
 const corner=clamp(Number.isFinite(cornerLoad)?cornerLoad:0,0,1);
 return Math.max(7.6,14-5*speed-1.4*corner);
}

function makeSpring(){return {x:0,v:0}}
function zeroSpring(s){s.x=0;s.v=0}
function kickSpring(s,spec,severity,dir){
 const peak=springImpulse(spec.amp*severity,spec.omega,spec.zeta);
 const cap=springImpulse(spec.amp*1.15,spec.omega,spec.zeta);
 s.v=clamp(s.v+peak*dir,-cap,cap);
}

const WALL_CELL=64,WALL_PAD=.001;
function wallCells(left,top,right,bottom){
 const cells=[left,top,right,bottom].map(value=>Math.floor(value/WALL_CELL));
 if(!cells.every(Number.isSafeInteger))return null;
 const [x0,z0,x1,z1]=cells;
 return (x1-x0+1)*(z1-z0+1)<=256?cells:null;
}

// Baked architecture already has world-space bounding spheres. Index their
// padded XZ projections, including any overhang across the source tile.
function indexBakedWalls(walls){
 const grid=new Map(),fallback=[];
 for(const [i,wall] of walls.entries()){
  const sphere=wall.geometry?.boundingSphere;
  const bounds=sphere&&sphere.radius>=0?wallCells(
   sphere.center.x-sphere.radius-WALL_PAD,sphere.center.z-sphere.radius-WALL_PAD,
   sphere.center.x+sphere.radius+WALL_PAD,sphere.center.z+sphere.radius+WALL_PAD
  ):null;
  if(!bounds){fallback.push(i);continue}
  const [x0,z0,x1,z1]=bounds;
  for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){
   const key=x+','+z;
   const cell=grid.get(key);
   if(cell)cell.push(i);
   else grid.set(key,[i]);
  }
 }
 const ids=new Set(),selected=[];
 return ({origin,direction},length)=>{
  const directionLength=direction.lengthSq();
  if(!Number.isFinite(length)||length<0||!Number.isFinite(origin.y)||
   !(Math.abs(directionLength-1)<1e-6))return walls;
  const reach=length/Math.sqrt(directionLength);
  const x=origin.x+direction.x*reach,z=origin.z+direction.z*reach;
  const bounds=wallCells(Math.min(origin.x,x),Math.min(origin.z,z),Math.max(origin.x,x),Math.max(origin.z,z));
  if(!bounds)return walls;
  const [x0,z0,x1,z1]=bounds;
  ids.clear();
  for(const id of fallback)ids.add(id);
  for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){
   const cell=grid.get(x+','+z);
   if(cell)for(const id of cell)ids.add(id);
  }
  selected.length=0;
  for(const id of [...ids].sort((a,b)=>a-b))selected.push(walls[id]);
  return selected;
 };
}

// Reuse the last obstruction while the segment is unchanged. Only callers
// with static, world-space geometry opt into the spatial filter.
export function createWallProbe(walls,{baked=false}={}){
 const ray=new T.Raycaster(),hits=[];
 const nearby=baked?indexBakedWalls(walls):null;
 let distance=Infinity,probed=false;
 return (origin,direction,length)=>{
  if(probed&&ray.far===length&&ray.ray.origin.equals(origin)&&ray.ray.direction.equals(direction))return distance;
  ray.set(origin,direction);ray.far=length;probed=true;
  hits.length=0;ray.intersectObjects(nearby?nearby(ray.ray,length):walls,false,hits);
  distance=hits[0]?.distance??Infinity;
  return distance;
 };
}

// Tap to switch cameras as before; hold the same control for a rear view.
export function bindView(button,changeView,driving,now=()=>performance.now()){
 let start=null,consume=false;
 const held=()=>start!==null&&now()-start>=250;
 button.onpointerdown=e=>{
  consume=false;
  if(e.button!==0||!driving())return;
  button.setPointerCapture?.(e.pointerId);start=now();
 };
 button.onpointerup=()=>{consume=held();start=null};
 button.onpointercancel=button.onlostpointercapture=()=>{start=null};
 button.oncontextmenu=e=>{if(start!==null)e.preventDefault()};
 button.onclick=e=>{if(!consume||!e.detail)changeView();consume=false};
 return held;
}

export function createDriveFeel(camera){
 let mqFn=globalThis.matchMedia;
 let query=typeof mqFn==='function'?mqFn('(prefers-reduced-motion: reduce)'):null;
 let motion='system';
 const reduced=()=>{
  if(motion==='on')return true;
  if(motion==='off')return false;
  if(globalThis.matchMedia!==mqFn){
   mqFn=globalThis.matchMedia;
   query=typeof mqFn==='function'?mqFn('(prefers-reduced-motion: reduce)'):null;
  }
  return !!query?.matches;
 };
 let baseFov=Number.isFinite(camera?.fov)&&camera.fov>0?camera.fov:68;
 let shakeOn=true,inCar=false,inThirdPerson=true,hitSign=1;
 let speedFrac=0,reverseFrac=0,cornerLoad=0;
 let chaseSpeed=0,carAccel=0,carLateral=0,carReversing=false,activeCar=null,weightPitch=0,weightRoll=0;
 const surge=makeSpring(),lateralSway=makeSpring();
 const impactPull=makeSpring(),impactFov=makeSpring();
 const shakeX=makeSpring(),shakeY=makeSpring(),shakeZ=makeSpring();
 const shakePitch=makeSpring(),shakeRoll=makeSpring();
 const bodyPitch=makeSpring(),bodyRoll=makeSpring();
 const localPos=new T.Vector3(),appliedPos=new T.Vector3();
 const rotEuler=new T.Euler(0,0,0,'YXZ'),appliedRot=new T.Quaternion(),appliedRotInv=new T.Quaternion();
 let rotApplied=false;

 function removeApplied(){
  if(appliedPos.lengthSq()>0){camera.position.sub(appliedPos);appliedPos.set(0,0,0)}
  if(rotApplied){
   camera.quaternion.multiply(appliedRotInv).normalize();
   appliedRot.identity();appliedRotInv.identity();rotApplied=false;
  }
 }
 function clearCameraShake(){
  zeroSpring(shakeX);zeroSpring(shakeY);zeroSpring(shakeZ);
  zeroSpring(shakePitch);zeroSpring(shakeRoll);
  zeroSpring(impactFov);zeroSpring(impactPull);
 }
 function clearMotion(){
  removeApplied();clearCameraShake();
  zeroSpring(surge);zeroSpring(lateralSway);
  zeroSpring(bodyPitch);zeroSpring(bodyRoll);
  speedFrac=reverseFrac=cornerLoad=0;
  weightPitch=weightRoll=0;
 }
 function applyFov(targetFov){
  if(Math.abs(camera.fov-targetFov)>1e-4){
   camera.fov=targetFov;
   camera.updateProjectionMatrix();
  }
 }

 return {
  configure(prefs){
   if(!prefs)return;
   if(MOTION_MODES.has(prefs.motion))motion=prefs.motion;
   if(Number.isFinite(prefs.fov)&&prefs.fov>0){baseFov=prefs.fov;applyFov(baseFov)}
   if(prefs.shake==='on'||prefs.shake==='off')shakeOn=prefs.shake==='on';
   if(reduced()){clearMotion();applyFov(baseFov)}
   else if(!shakeOn){removeApplied();clearCameraShake()}
  },
  get reducedMotion(){return reduced()},
  // Body attitude and lights for the car the player is in. v.drive comes from play3d.
  updateCar(v,dt){
   if(!v)return;
   const h=clampDt(dt),d=v.drive||{},u=v.root?.userData;
   const brakeOn=d.braking||d.reversing?1:0;
   if(v!==activeCar){
    const switching=!!activeCar;
    activeCar=v;
    weightPitch=Number.isFinite(v.pitch)?v.pitch:0;
    weightRoll=Number.isFinite(v.roll)?v.roll:0;
    if(switching){zeroSpring(bodyPitch);zeroSpring(bodyRoll)}
   }
   const isImpact=Number.isFinite(d.impact)&&d.impact>=SHAKE_HIT;
   const rawAccel=Number.isFinite(d.acceleration)?d.acceleration:0;
   const rawLat=Number.isFinite(d.lateral)?d.lateral:0;
   carAccel=isImpact?0:clamp(rawAccel,-14,10);
   carLateral=clamp(rawLat,-16,16);
   carReversing=!!d.reversing||(Number.isFinite(d.speed)&&d.speed<-.1);
   if(reduced()){
    weightPitch=weightRoll=0;zeroSpring(bodyPitch);zeroSpring(bodyRoll);
    v.pitch=0;v.roll=0;
    u?.setTilt?.(0,0);u?.setBrake?.(brakeOn);
    return;
   }
   const pitchAccel=isImpact?clamp(rawAccel,-14,10):carAccel;
   weightPitch=damp(weightPitch,clamp(-pitchAccel*.006,-.042,.048),9.5,h);
   weightRoll=damp(weightRoll,clamp(carLateral*.0036,-.058,.058),8.5,h);
   stepSpring(bodyPitch,0,SHAKE_AXES.bodyPitch.omega,SHAKE_AXES.bodyPitch.zeta,h);
   stepSpring(bodyRoll,0,SHAKE_AXES.bodyRoll.omega,SHAKE_AXES.bodyRoll.zeta,h);
   v.pitch=clamp(weightPitch+bodyPitch.x,-.058,.072);
   v.roll=clamp(weightRoll+bodyRoll.x,-.072,.072);
   u?.setTilt?.(v.pitch,v.roll);u?.setBrake?.(brakeOn);
  },
  resetCar(v){
   activeCar=null;carAccel=0;carLateral=0;carReversing=false;
   weightPitch=weightRoll=0;zeroSpring(bodyPitch);zeroSpring(bodyRoll);
   zeroSpring(surge);zeroSpring(lateralSway);cornerLoad=0;
   if(!v)return;
   v.drive=null;v.slip=v.pitch=v.roll=0;
   v.root?.userData?.setTilt?.(0,0);v.root?.userData?.setBrake?.(0);
  },
  impact(speed){
   if(reduced())return;
   const severity=impactSeverity(speed);
   if(!severity)return;
   const dir=Math.abs(carLateral)>.6?-Math.sign(carLateral):(hitSign=-hitSign);
   const lonDir=carReversing?1:-1;
   kickSpring(bodyPitch,SHAKE_AXES.bodyPitch,severity,-lonDir);
   kickSpring(bodyRoll,SHAKE_AXES.bodyRoll,severity,dir);
   if(!shakeOn)return;
   kickSpring(shakeX,SHAKE_AXES.x,severity,dir);
   kickSpring(shakeY,SHAKE_AXES.y,severity,-1);
   kickSpring(shakeZ,SHAKE_AXES.z,severity,lonDir);
   kickSpring(shakePitch,SHAKE_AXES.pitch,severity,lonDir);
   kickSpring(shakeRoll,SHAKE_AXES.roll,severity,dir);
   kickSpring(impactFov,SHAKE_AXES.fov,severity,-1);
   kickSpring(impactPull,SHAKE_AXES.pull,severity,-1);
  },
  // Call before positioning the camera: removes last frame's offsets so smoothing stays clean.
  begin(){removeApplied()},
  // Returns extra chase distance (metres) for the third-person driving camera.
  chase(dt,{driving=false,thirdPerson=true,speed=0,snap=false}={}){
   const h=clampDt(dt),rm=reduced();
   const safeSpeed=Number.isFinite(speed)?speed:0;
   chaseSpeed=safeSpeed;inCar=!!driving;inThirdPerson=!!thirdPerson;
   if(!driving){carAccel=0;carLateral=0;carReversing=false}
   if(rm||!driving||!thirdPerson){
    speedFrac=reverseFrac=cornerLoad=0;
    zeroSpring(surge);zeroSpring(lateralSway);
    if(rm||!driving){zeroSpring(impactPull);zeroSpring(impactFov)}
    else{
     stepSpring(impactPull,0,SHAKE_AXES.pull.omega,SHAKE_AXES.pull.zeta,h);
     stepSpring(impactFov,0,SHAKE_AXES.fov.omega,SHAKE_AXES.fov.zeta,h);
    }
    applyFov(baseFov);
    return 0;
   }
   const targetForward=clamp(Math.max(0,safeSpeed)/TOP_SPEED,0,1);
   const targetReverse=clamp(Math.max(0,-safeSpeed)/REVERSE_SPEED,0,1);
   const targetCorner=safeSpeed>2?clamp(Math.abs(carLateral)/12,0,1):0;
   if(snap){
    speedFrac=targetForward;reverseFrac=targetReverse;cornerLoad=0;
    zeroSpring(surge);zeroSpring(lateralSway);
    zeroSpring(impactPull);zeroSpring(impactFov);
   }else{
    speedFrac=damp(speedFrac,targetForward,targetForward>speedFrac?4.5:2.8,h);
    reverseFrac=damp(reverseFrac,targetReverse,5.5,h);
    cornerLoad=damp(cornerLoad,targetCorner,targetCorner>cornerLoad?6:3.5,h);
    const surgeTarget=carAccel>=0?clamp(carAccel*.048,0,.42):clamp(carAccel*.028,-.38,0);
    stepSpring(surge,surgeTarget,7.5,1,h);
    stepSpring(impactPull,0,SHAKE_AXES.pull.omega,SHAKE_AXES.pull.zeta,h);
    stepSpring(impactFov,0,SHAKE_AXES.fov.omega,SHAKE_AXES.fov.zeta,h);
   }
   const speedFov=speedFrac*(7.5+3.5*speedFrac);
   const dynamicFov=snap?0:surge.x*3.2+(shakeOn?impactFov.x:0);
   const fov=safeSpeed<0?baseFov:clamp(baseFov+speedFov+dynamicFov,Math.max(45,baseFov-4),Math.min(105,baseFov+14));
   applyFov(Math.abs(fov-baseFov)<1e-4?baseFov:fov);
   if(snap)return speedFrac*CHASE_PULLBACK;
   const pull=speedFrac*CHASE_PULLBACK+surge.x-reverseFrac*.28+(shakeOn?impactPull.x:0);
   return clamp(pull,-.55,1.85);
  },
  follow(dt,driving){
   const rm=reduced();
   const rate=followRate({
    driving:!!driving,
    speedFrac:driving?speedFrac:0,
    cornerLoad:driving?cornerLoad:0,
    reversing:driving&&(carReversing||reverseFrac>.05),
    reduced:rm
   });
   return dampFactor(rate,dt);
  },
  // Call after positioning the camera.
  end(dt){
   const h=clampDt(dt);
   if(reduced()){clearMotion();return}
   const activeChase=inCar&&inThirdPerson;
   const targetSway=activeChase&&!carReversing&&chaseSpeed>1.62?clamp(-carLateral*.016,-.2,.2):0;
   if(activeChase)stepSpring(lateralSway,targetSway,6.5,1,h);
   else zeroSpring(lateralSway);
   if(shakeOn){
    stepSpring(shakeX,0,SHAKE_AXES.x.omega,SHAKE_AXES.x.zeta,h);
    stepSpring(shakeY,0,SHAKE_AXES.y.omega,SHAKE_AXES.y.zeta,h);
    stepSpring(shakeZ,0,SHAKE_AXES.z.omega,SHAKE_AXES.z.zeta,h);
    stepSpring(shakePitch,0,SHAKE_AXES.pitch.omega,SHAKE_AXES.pitch.zeta,h);
    stepSpring(shakeRoll,0,SHAKE_AXES.roll.omega,SHAKE_AXES.roll.zeta,h);
   }else{
    clearCameraShake();
   }
   const posScale=inThirdPerson?1:.52;
   const rotScale=inThirdPerson?1:.75;
   const lx=(activeChase?lateralSway.x:0)+(shakeOn?shakeX.x*posScale:0);
   const ly=(activeChase?-speedFrac*.1:0)+(shakeOn?shakeY.x*posScale:0);
   const lz=shakeOn?shakeZ.x*posScale:0;
   if(Math.abs(lx)>1e-5||Math.abs(ly)>1e-5||Math.abs(lz)>1e-5){
    localPos.set(lx,ly,lz);
    appliedPos.copy(localPos).applyQuaternion(camera.quaternion);
    if(camera.position.y>=.7&&camera.position.y+appliedPos.y<.45)appliedPos.y=.45-camera.position.y;
    camera.position.add(appliedPos);
   }
   if(shakeOn){
    const rx=shakePitch.x*rotScale,rz=shakeRoll.x*rotScale;
    if(Math.abs(rx)>1e-5||Math.abs(rz)>1e-5){
     rotEuler.set(rx,0,rz,'YXZ');
     appliedRot.setFromEuler(rotEuler);
     appliedRotInv.copy(appliedRot).invert();
     camera.quaternion.multiply(appliedRot);
     rotApplied=true;
    }
   }
  }
 };
}

import * as T from './vendor/three.module.js';
// Presentation-only driving feedback: speed-linked chase camera and FOV, body
// roll/pitch, brake lights and impact shake. Nothing here touches collision.
// prefers-reduced-motion disables the FOV change and the shake.
const clamp=T.MathUtils.clamp,damp=T.MathUtils.damp;
export const TOP_SPEED=27,HARD_HIT=8,SHAKE_HIT=1.5;

// Architecture is static. Reuse the last obstruction only while both ends
// of the chase ray are unchanged; moving or orbiting still probes every frame.
export function createWallProbe(walls){
 const ray=new T.Raycaster(),hits=[];
 let distance=Infinity;
 return (origin,direction,length)=>{
  if(ray.far===length&&ray.ray.origin.equals(origin)&&ray.ray.direction.equals(direction))return distance;
  ray.set(origin,direction);ray.far=length;
  hits.length=0;ray.intersectObjects(walls,false,hits);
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
  button.setPointerCapture(e.pointerId);start=now();
 };
 button.onpointerup=()=>{consume=held();start=null};
 button.onpointercancel=button.onlostpointercapture=()=>{start=null};
 button.oncontextmenu=e=>{if(start!==null)e.preventDefault()};
 button.onclick=e=>{if(!consume||!e.detail)changeView();consume=false};
 return held;
}

export function createDriveFeel(camera){
 const query=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');let motion='system';
 const reduced=()=>motion==='on'||motion==='system'&&!!query?.matches;
 let baseFov=camera.fov,shakeOn=true;const offset=new T.Vector3();let speedFrac=0,shake=0,clock=0;
 return {
  configure(prefs){motion=prefs.motion;baseFov=prefs.fov;shakeOn=prefs.shake==='on';if(!shakeOn)shake=0},
  get reducedMotion(){return reduced()},
  // Body attitude and lights for the car the player is in. v.drive comes from play3d.
  updateCar(v,dt){const h=Number.isFinite(dt)&&dt>0?Math.min(dt,.1):0,d=v.drive||{},u=v.root.userData;
   v.pitch=damp(v.pitch||0,clamp(-(d.acceleration||0)*.006,-.04,.046),9,h);
   v.roll=damp(v.roll||0,clamp((d.lateral||0)*.0036,-.058,.058),8,h);
   if(reduced())u.setTilt?.(0,0);else u.setTilt?.(v.pitch,v.roll);u.setBrake?.(d.braking||d.reversing?1:0)},
  resetCar(v){if(!v)return;v.drive=null;v.slip=v.pitch=v.roll=0;v.root.userData.setTilt?.(0,0);v.root.userData.setBrake?.(0)},
  impact(speed){if(!shakeOn||reduced()||!Number.isFinite(speed)||speed<SHAKE_HIT)return;shake=Math.max(shake,Math.min(.4,(speed-SHAKE_HIT)*.028+.05))},
  // Call before positioning the camera: removes last frame's shake so smoothing stays clean.
  begin(){camera.position.sub(offset);offset.set(0,0,0)},
  // Returns extra chase distance (metres) for the third-person driving camera.
  chase(dt,{driving,thirdPerson,speed,snap}){
   const h=Number.isFinite(dt)&&dt>0?Math.min(dt,.1):0;
   const target=driving&&thirdPerson&&!reduced()?clamp(Math.abs(speed||0)/TOP_SPEED,0,1):0;
   speedFrac=!driving||snap||reduced()?target:damp(speedFrac,target,target>speedFrac?4.5:3,h);
   if(speedFrac<.002)speedFrac=0;
   const fov=baseFov+speedFrac*(8+3*speedFrac);
   if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix()}
   return speedFrac*1.35},
  follow(dt,driving){return 1-Math.exp(-(driving?14-5*speedFrac:9)*dt)},
  // Call after positioning the camera.
  end(dt){const h=Number.isFinite(dt)&&dt>0?Math.min(dt,.1):0;clock+=h;if(shake<.003){shake=0;return}if(reduced()){shake=0;return}
   offset.set(Math.sin(clock*47)*shake,Math.sin(clock*61+1.3)*shake*.6,Math.sin(clock*53+2.1)*shake);camera.position.add(offset);shake*=Math.exp(-7*h)}
 };
}

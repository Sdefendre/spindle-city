// Metres, metres/second and radians. Collision is a swept, oriented vehicle
// footprint, rather than the player's old small circle sliding along each axis.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const contactTolerance=1e-8;
export const angleDelta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const cross=(a,b,c)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
function inside(p,polygon){let hit=false;for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
 const a=polygon[i],b=polygon[j];if((a.z>p.z)!==(b.z>p.z)&&p.x<(b.x-a.x)*(p.z-a.z)/(b.z-a.z)+a.x)hit=!hit;
}return hit;}
function intersects(a,b,c,d){const x=cross(a,b,c),y=cross(a,b,d),u=cross(c,d,a),v=cross(c,d,b);return x*y<=0&&u*v<=0&&Math.max(Math.min(a.x,b.x),Math.min(c.x,d.x))<=Math.min(Math.max(a.x,b.x),Math.max(c.x,d.x))+contactTolerance&&Math.max(Math.min(a.z,b.z),Math.min(c.z,d.z))<=Math.min(Math.max(a.z,b.z),Math.max(c.z,d.z))+contactTolerance;}
export function carCorners(x,z,heading,halfWidth=.96,halfLength=2.38){
 const s=Math.sin(heading),c=Math.cos(heading);
 return [[-halfWidth,-halfLength],[halfWidth,-halfLength],[halfWidth,halfLength],[-halfWidth,halfLength]].map(([a,b])=>({x:x+a*c+b*s,z:z-a*s+b*c}));
}
function polygonsTouch(a,b){
 if(a.some(p=>inside(p,b))||b.some(p=>inside(p,a)))return true;
 for(let i=0;i<a.length;i++)for(let j=0;j<b.length;j++)if(intersects(a[i],a[(i+1)%a.length],b[j],b[(j+1)%b.length]))return true;
 return false;
}
function footprintBounds(polygon){
 let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
 for(const {x,z} of polygon){
  left=Math.min(left,x);right=Math.max(right,x);
  top=Math.min(top,z);bottom=Math.max(bottom,z);
 }
 return {polygon,left,right,top,bottom};
}
function circleTouch(x,z,heading,p){const dx=p.x-x,dz=p.z-z,c=Math.cos(heading),s=Math.sin(heading),a=dx*c-dz*s,b=dx*s+dz*c;return Math.hypot(a-clamp(a,-.96,.96),b-clamp(b,-2.38,2.38))<p.radius;}

export function createCollisionWorld({buildings=[],props=[],fixedProps=0,blocked=null,allowsTunnel=null}={}){
 const buckets=new Map(),cell=32;let struck=null;
 for(const polygon of buildings){
  if(polygon.length<3)continue;
  const footprint=footprintBounds(polygon);
  const left=Math.floor(footprint.left/cell),right=Math.floor(footprint.right/cell);
  const top=Math.floor(footprint.top/cell),bottom=Math.floor(footprint.bottom/cell);
  for(let x=left;x<=right;x++)for(let z=top;z<=bottom;z++){
   const key=x+','+z;
   if(!buckets.has(key))buckets.set(key,[]);
   buckets.get(key).push(footprint);
  }
 }
 // Index the fixed trees, lamps and other scenery. Streamed signal poles
 // stay in the live tail and are always checked against their current positions.
 const propCells=new Map(),vehicleReach=3;
 for(let i=0;i<fixedProps;i++){
  const prop=props[i],reach=prop.radius+vehicleReach;
  const left=Math.floor((prop.x-reach)/cell),right=Math.floor((prop.x+reach)/cell);
  const top=Math.floor((prop.z-reach)/cell),bottom=Math.floor((prop.z+reach)/cell);
  for(let x=left;x<=right;x++)for(let z=top;z<=bottom;z++){
   const key=x+','+z;
   if(!propCells.has(key))propCells.set(key,[]);
   propCells.get(key).push(prop);
  }
 }
 function firstProp(x,z,reach,touches){
  // Retain input order so simultaneous hits still report the same prop.
  if(reach<=vehicleReach&&fixedProps){
   const local=propCells.get(Math.floor(x/cell)+','+Math.floor(z/cell));
   if(local)for(const prop of local)if(touches(prop))return prop;
   for(let i=fixedProps;i<props.length;i++)if(touches(props[i]))return props[i];
  }else{
   for(const prop of props)if(touches(prop))return prop;
  }
  return null;
 }
 function blocksWalker(x,z,radius){
  return !!firstProp(x,z,radius,prop=>Math.hypot(x-prop.x,z-prop.z)<prop.radius+radius);
 }
 // struckCar: the car footprint behind the most recent 'vehicle' hit (cleared with clearStruck).
 return {get struckCar(){return struck},clearStruck(){struck=null},blocksWalker,hits(x,z,heading,cars=[],ignore=null){
  const corners=carCorners(x,z,heading),samples=[{x,z},...corners,...corners.map((p,i)=>({x:(p.x+corners[(i+1)%4].x)/2,z:(p.z+corners[(i+1)%4].z)/2}))];
  if(blocked&&samples.some(p=>blocked(p.x,p.z)))return 'boundary';
  if(!allowsTunnel?.(x,z)){
   const nearby=new Set();for(const p of samples)for(const b of buckets.get(Math.floor(p.x/cell)+','+Math.floor(p.z/cell))||[])nearby.add(b);
   const {left,right,top,bottom}=footprintBounds(corners);
   for(const footprint of nearby){
    // Keep the same edge tolerance as the exact polygon intersection.
    if(left>footprint.right+contactTolerance||footprint.left>right+contactTolerance||
     top>footprint.bottom+contactTolerance||footprint.top>bottom+contactTolerance)continue;
    if(polygonsTouch(corners,footprint.polygon))return 'building';
   }
  }
  const prop=firstProp(x,z,vehicleReach,p=>{
   const dx=p.x-x,dz=p.z-z,range=p.radius+vehicleReach;
   return dx*dx+dz*dz<range*range&&circleTouch(x,z,heading,p);
  });
  if(prop)return prop.kind||'street object';
  for(const car of cars){if(car===ignore||Math.hypot(car.x-x,car.z-z)>6)continue;if(polygonsTouch(corners,carCorners(car.x,car.z,car.heading))){struck=car;return 'vehicle';}}
  return null;
 }};
}

const dynamicsMap=new WeakMap();
function getDynamics(key,state,reset){
 let d=dynamicsMap.get(key);
 const x=state.x||0,z=state.z||0,speed=state.speed||0;
 if(!d){
  d={throttle:0,brake:0,oppose:0,reverseHold:0,holdDir:0,ready:false,lastX:x,lastZ:z,lastSpeed:speed};
  dynamicsMap.set(key,d);
 }
 if(reset||(d.ready&&(Math.hypot(x-d.lastX,z-d.lastZ)>5||Math.abs(speed-d.lastSpeed)>1.5))){
  d.throttle=d.brake=d.oppose=d.reverseHold=d.holdDir=0;
 }
 d.ready=true;
 return d;
}
function softLimit(value,limit){
 if(limit<=1e-5)return 0;
 const r=value/limit,a=Math.abs(r);
 return a<=.7?value:Math.sign(r)*limit*(.7+.3*Math.tanh((a-.7)/.3));
}

/** Fixed-small-step bicycle model. Returns motion and impact data for visuals/audio. */
export function stepDriving(state,input,dt,world,cars=[],ignore=null){
 const inp=input||{};
 const duration=clamp(Number.isFinite(dt)?dt:0,0,.1),steps=Math.max(1,Math.ceil(duration/.008)),h=duration/steps;
 const rawThrottle=clamp(inp.throttle||0,-1,1),rawBrake=clamp(inp.brake||0,0,1),maxSpeed=Math.max(1,inp.maxSpeed||27);
 const wet=clamp(inp.wet||0,0,1),surfaceGrip=1-.2*wet,vehGrip=clamp(inp.grip??1,.7,1.3),grip=surfaceGrip*vehGrip;
 const rawSteer=clamp(inp.steer||0,-1,1),startSpeed=state.speed||0;
 const power=inp.power??5,wheelbase=clamp(inp.wheelbase??2.89,2.2,3.8);
 const steerScale=clamp(inp.steering??1,.7,1.25),steerResp=clamp(inp.response??1,.7,1.3);
 const brakePower=clamp(inp.braking??1,.7,1.3),regen=clamp(inp.regen??1.15,.3,1.6);
 const dynKey=inp.vehicle&&typeof inp.vehicle==='object'?inp.vehicle:state;
 const d=getDynamics(dynKey,state,!!inp.reset);
 let impact=0,impactDirection=0,collision=null,travel=0,yawRate=0;
 for(let i=0;i<steps;i++){
  const speed=state.speed||0,abs=Math.abs(speed),sign=Math.sign(speed);
  const opposing=rawThrottle*speed<0&&abs>.01;
  if(opposing&&abs>.4){d.reverseHold=rawThrottle<0?.18:.1;d.holdDir=Math.sign(rawThrottle);}
  else if(abs<=.01){
   if(d.reverseHold>0&&rawThrottle*d.holdDir>.05)d.reverseHold=Math.max(0,d.reverseHold-h);
   else{d.reverseHold=0;d.holdDir=0;}
  }else if(rawThrottle*speed>0){d.reverseHold=0;d.holdDir=0;}
  const holding=abs<=.01&&d.reverseHold>0&&rawThrottle*d.holdDir>.05;
  const brakeCut=clamp(1-rawBrake*1.4,0,1);
  const driveCmd=opposing||holding?0:rawThrottle*brakeCut;
  const brakeRate=rawBrake>=d.brake?7.5:15;
  d.brake+=(rawBrake-d.brake)*(1-Math.exp(-brakeRate*h));
  if(rawBrake===0&&d.brake<1e-4)d.brake=0;
  const opposeCmd=opposing?Math.abs(rawThrottle):0;
  const opposeRate=opposeCmd>=d.oppose?8.5:16;
  d.oppose+=(opposeCmd-d.oppose)*(1-Math.exp(-opposeRate*h));
  if(opposeCmd===0&&d.oppose<1e-4)d.oppose=0;
  const throttleRate=driveCmd*d.throttle<0?20:Math.abs(driveCmd)>=Math.abs(d.throttle)?16:18;
  d.throttle+=(driveCmd-d.throttle)*(1-Math.exp(-throttleRate*h));
  if(driveCmd===0&&Math.abs(d.throttle)<1e-4)d.throttle=0;

  const steerCurve=.34+.28*clamp(abs/22,0,1);
  const shapedSteer=Math.sign(rawSteer)*((1-steerCurve)*Math.abs(rawSteer)+steerCurve*rawSteer*rawSteer);
  const maxSteer=.58*steerScale/(1+.022*abs+.0102*abs*abs);
  const targetSteer=-shapedSteer*maxSteer,oldSteer=state.steer||0;
  const counter=targetSteer*oldSteer<-1e-5,returning=!counter&&Math.abs(targetSteer)<Math.abs(oldSteer);
  const steerRate=(counter?13.5+.16*abs:returning?11+.22*abs:8.8/(1+.028*abs))*steerResp;
  state.steer=oldSteer+(targetSteer-oldSteer)*(1-Math.exp(-steerRate*h));
  if(Math.abs(targetSteer)<1e-4&&Math.abs(state.steer)<1e-4)state.steer=0;

  const maxLat=12.2*grip,limitCur=maxLat/Math.max(1,abs);
  const satCur=softLimit(speed/wheelbase*Math.tan(state.steer),limitCur);
  const latUse=clamp(Math.abs(satCur*abs)/Math.max(1,maxLat),0,1);
  const slip=state.slip||0;

  let drive=0;
  if(d.throttle>0){
   drive=power*d.throttle*(1-.55*clamp(abs/maxSpeed,0,1));
   if(inp.boost&&rawThrottle>0&&speed>=0&&rawBrake<.05)drive*=1.65;
  }else if(d.throttle<0){
   const revRatio=clamp(abs/6,0,1);
   drive=3.4*d.throttle*(1-.72*revRatio*revRatio*revRatio);
  }
  const circle=Math.sqrt(Math.max(.52,1-.36*latUse*latUse));
  const longCap=9.2*grip;
  drive=clamp(drive*circle*(.88+.12*surfaceGrip),-longCap,longCap);

  const stopEase=.62+.38*clamp(abs/1.4,0,1);
  const brakeDecel=Math.max(d.brake*8.6,d.oppose*7.2)*brakePower*grip*stopEase;
  const coastInput=1-clamp(Math.abs(rawThrottle)/.08,0,1);
  const coastDecel=regen*coastInput*clamp(abs/.8,0,1);
  const drag=.12+.0024*speed*speed;
  const scrubDrag=(.42*latUse*latUse+3*slip*slip)*grip*clamp(abs/3,0,1);
  const accel=drive-sign*(drag+Math.max(coastDecel,brakeDecel)+scrubDrag);

  let next=clamp(speed+accel*h,-6,maxSpeed);
  if(abs<.03&&(rawBrake>.05||d.brake>.1||holding))next=0;
  if(speed*next<0&&(rawBrake>0||d.brake>.02||opposing||Math.abs(rawThrottle)<.02))next=0;
  if(Math.abs(next)<.03&&Math.abs(rawThrottle)<.02&&rawBrake<=0)next=0;

  // Limit lateral acceleration at speed. Sustained hard braking with steering
  // releases rear grip so the body rotates ahead of travel without changing the box.
  const fast=clamp((speed-5)/8,0,1),lock=clamp((d.brake-.62)/.32,0,1)*fast;
  const demand=next/wheelbase*Math.tan(state.steer),limit=maxLat/Math.max(1,abs);
  const satYaw=softLimit(demand,limit);
  yawRate=satYaw*(1+.58*lock);
  const absRatio=limit>1e-5?Math.abs(demand)/limit:0;
  const wheelFrac=maxSteer>1e-4?clamp(-state.steer/maxSteer,-1,1):0;
  const overDemand=clamp(absRatio-.75,0,1);
  const slide=wheelFrac*fast*(.04+.035*overDemand+(1-surfaceGrip)*.38+.42*lock);
  const slipRate=abs<1.5?12:(lock?8:5.5)*surfaceGrip;
  const targetSlip=abs<.4?0:slide*clamp((abs-.4)/1.2,0,1);
  state.slip=abs<.15&&Math.abs(slip)<.002?0:slip+(targetSlip-slip)*(1-Math.exp(-slipRate*h));

  const heading=state.heading+yawRate*h,path=heading+state.slip;
  const distance=next*h,x=state.x+Math.sin(path)*distance,z=state.z+Math.cos(path)*distance;
  // Steering still changes at rest, but there is no new footprint to sweep.
  const hit=distance!==0&&world?.hits(x,z,heading,cars,ignore);
  if(hit){
   let lo=0,hi=1;for(let n=0;n<7;n++){const t=(lo+hi)/2;if(world.hits(state.x+(x-state.x)*t,state.z+(z-state.z)*t,state.heading+angleDelta(state.heading,heading)*t,cars,ignore))hi=t;else lo=t;}
   state.x+=(x-state.x)*lo;state.z+=(z-state.z)*lo;state.heading+=angleDelta(state.heading,heading)*lo;
   impact=Math.max(impact,abs);impactDirection=Math.sign(distance);collision=hit;state.speed=state.slip=0;
   d.throttle=d.brake=d.oppose=d.reverseHold=d.holdDir=0;break;
  }
  state.x=x;state.z=z;state.heading=heading;state.speed=next;travel+=Math.abs(distance);
 }
 d.lastX=state.x;d.lastZ=state.z;d.lastSpeed=state.speed;
 state.acceleration=duration?(state.speed-startSpeed)/duration:0;
 state.lateral=(state.speed||0)*yawRate;
 return {impact,impactDirection,collision,travel,acceleration:state.acceleration,lateral:state.lateral};
}

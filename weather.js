import * as T from './vendor/three.module.js';
import {roadOverlay} from './wet-reflections.js';

const forecast={
 clear:{cloud:0,rain:0,fog:0},overcast:{cloud:.78,rain:0,fog:.1},
 rain:{cloud:1,rain:1,fog:.32},fog:{cloud:.88,rain:0,fog:1}
};
const RATES={cloud:.48,rain:.72,fog:.42,wetOn:.3,wetOff:.045};
const clamp=(v,lo,hi)=>v<lo?lo:v>hi?hi:v;
const clamp01=v=>clamp(v,0,1);
const wrap=(v,period)=>((v%period)+period)%period;

export function weatherAt(hour,override){
 if(typeof override==='string'&&Object.hasOwn(forecast,override))return override;
 const h=Number.isFinite(hour)?wrap(hour,24):12;
 if(h>=4&&h<8)return 'fog';
 // Leave the low western sun visible before the evening front rolls in.
 if(h>=18&&h<20)return 'rain';
 if(h>=8&&h<10||h>=17.75&&h<18||h>=20&&h<21)return 'overcast';
 return 'clear';
}

// Weather follows the game clock, but skipping time still brings fronts in
// gradually. Critically damped 2nd-order relaxation keeps onsets and mid-front
// reversals C1-smooth and exact across frame rates; roads dry more slowly.
function ease(a,b,rate,dt){return b+(a-b)*Math.exp(-rate*dt)}
function stepSmooth(state,key,stageKey,target,rate,dt){
 const e=Math.exp(-rate*dt);
 const stage=Number.isFinite(state[stageKey])?state[stageKey]:state[key];
 const dStage=stage-target;
 state[stageKey]=target+dStage*e;
 state[key]=target+((state[key]-target)+dStage*(rate*dt))*e;
}
export function stepWeather(state,name,dt=0){
 const valid=typeof name==='string'&&Object.hasOwn(forecast,name)?name
  :state&&typeof state.name==='string'&&Object.hasOwn(forecast,state.name)?state.name:'clear';
 const target=forecast[valid];
 if(!state){
  return {name:valid,...target,wet:target.rain,_cloud:target.cloud,_rain:target.rain,_fog:target.fog};
 }
 const step=Number.isFinite(dt)&&dt>0?dt:0;
 state.name=valid;
 const cStage=Number.isFinite(state._cloud)?state._cloud:state.cloud;
 const rStage=Number.isFinite(state._rain)?state._rain:state.rain;
 const fStage=Number.isFinite(state._fog)?state._fog:state.fog;
 if(step===0){
  state._cloud=cStage;state._rain=rStage;state._fog=fStage;
  return state;
 }
 stepSmooth(state,'cloud','_cloud',target.cloud,RATES.cloud,step);
 stepSmooth(state,'rain','_rain',target.rain,RATES.rain,step);
 stepSmooth(state,'fog','_fog',target.fog,RATES.fog,step);
 state.wet=ease(state.wet,target.rain,target.rain?RATES.wetOn:RATES.wetOff,step);
 return state;
}

export function visibility(out,far,day,fog){
 const target=out||{};
 const d=clamp01(Number.isFinite(day)?day:1);
 const f=clamp01(Number.isFinite(fog)?fog:0);
 const limit=Math.max(20,Number.isFinite(far)?far:900);
 // Clear-air horizon pulls in softly at night while staying inside camera.far.
 const range=limit*(.66+.34*d);
 // Dense coastal fog is slightly tighter at night than in bright morning mist,
 // and stays strictly below clear-air range even on very short draw settings.
 const dense=Math.min(range*.72,76+18*d);
 // Perceptual log-distance extinction with gentle onset and clearing.
 const curve=.72*f+.28*f*f*(3-2*f);
 const end=range*(dense/range)**curve;
 // Keep the immediate foreground (car and chase view) crisp even in full fog.
 const nearFrac=.23/(1+1.15*curve);
 target.near=Math.min(end*.85,Math.max(1,end*nearFrac));
 target.far=end;
 return target;
}

const counts={high:2600,balanced:1300,mobile:640};
const beadCounts={high:96,balanced:72,mobile:44};
const BOX_XZ=32,BOX_Y=14,WIND_WRAP=BOX_XZ*4,FALL_WRAP=BOX_Y*4,BASE_FALL=14.5;
const MAX_DRIVE_SPEED=42,SNAP_SPEED=58,VEL_DAMP=11;

function sampleWind(t,rain,out){
 const gust=.65+.35*Math.sin(t*.23+.4)+.22*Math.sin(t*.51+1.9)+.12*Math.sin(t*.89+4.1);
 const dir=.28+.26*Math.sin(t*.17+1.1)+.11*Math.cos(t*.37);
 const speed=(1.6+1.4*clamp01(rain))*Math.max(.25,gust);
 out.x=Math.cos(dir)*speed;
 out.y=Math.sin(dir)*speed;
 return out;
}

// One static buffer of camera-local rain streaks plus cockpit windshield beads.
// World-locked 3D wrapping, continuous phase integration and camera-motion
// tracking keep streaks and windshield runoff synced to driving with bounded draw calls.
export function makeRain(scene){
 let seed=7411;
 const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};

 const positions=new Float32Array(counts.high*6);
 const drops=new Float32Array(counts.high*8);
 for(let i=0;i<counts.high;i++){
  const x=rand()*BOX_XZ,y=rand()*BOX_Y,z=rand()*BOX_XZ;
  // Balanced 25% light / 50% medium / 25% heavy mix preserved across every tier prefix.
  const layer=i%4===0?0:i%4===3?2:1;
  const phase=rand();
  const pOff=i*6,aOff=i*8;
  positions.set([x,y,z,x,y,z],pOff);
  drops.set([0,layer,phase,i,1,layer,phase,i],aOff);
 }
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.BufferAttribute(positions,3));
 geometry.setAttribute('aDrop',new T.BufferAttribute(drops,4));

 const beadPos=new Float32Array(beadCounts.high*3);
 const beadMeta=new Float32Array(beadCounts.high*4);
 for(let i=0;i<beadCounts.high;i++){
  const x=rand()*1.92-.96,y=rand(),size=rand();
  // Quantized mobility {0.25, 0.50, 0.75, 1.00} guarantees seamless wrap on period 4 / 8.
  const mob=((i%4)+1)*.25;
  beadPos.set([x,y,size],i*3);
  beadMeta.set([mob,rand()*Math.PI*2,rand(),i],i*4);
 }
 const beadGeo=new T.BufferGeometry();
 beadGeo.setAttribute('position',new T.BufferAttribute(beadPos,3));
 beadGeo.setAttribute('aBead',new T.BufferAttribute(beadMeta,4));

 const uniforms={
  uStrength:{value:0},
  uWind:{value:new T.Vector2(1.9,.5)},
  uWindOffset:{value:new T.Vector2(0,0)},
  uFallOffset:{value:0},
  uCamVel:{value:new T.Vector3(0,0,0)},
  uRainColor:{value:new T.Color(.61,.75,.89)},
  uFogRange:{value:new T.Vector2(100,900)},
  uNearClear:{value:1.05},
  uCoverage:{value:0},
  uFadeBand:{value:100},
  uBeamPos:{value:new T.Vector3()},
  uBeamDir:{value:new T.Vector3(0,0,1)},
  uBeamPower:{value:0},
  uBeadFlow:{value:new T.Vector4(0,0,0,0)},
  uBeadStrength:{value:0},
  uBeadCoverage:{value:0},
  uBeadFade:{value:16},
  uPixelRatio:{value:1},
 };

 const streaks=new T.LineSegments(geometry,new T.ShaderMaterial({
  uniforms,...roadOverlay,
  vertexShader:`
   attribute vec4 aDrop;
   uniform vec2 uWind,uWindOffset,uFogRange;
   uniform vec3 uCamVel,uRainColor,uBeamPos,uBeamDir;
   uniform float uFallOffset,uStrength,uNearClear,uCoverage,uFadeBand,uBeamPower;
   varying float vAlpha;
   varying vec3 vColor;
   void main(){
    float tip=aDrop.x;
    float layer=aDrop.y;
    float phase=aDrop.z;
    float idx=aDrop.w;
    float fallScale=0.75+0.25*layer;
    float windScale=1.25-0.25*layer;
    float weight=0.68+0.27*layer;

    vec3 rel;
    rel.xz=mod(position.xz+uWindOffset*windScale-cameraPosition.xz,32.0)-16.0;
    rel.y=mod(position.y-uFallOffset*fallScale-cameraPosition.y,14.0)-3.5;

    vec3 dropVel=vec3(uWind.x*windScale,-14.5*fallScale,uWind.y*windScale);
    vec3 streak=(uCamVel-dropVel)*(0.025+0.005*phase);
    float rawLen=length(streak);
    float capLen=rawLen/(1.0+max(0.0,rawLen-0.85)*0.65);
    streak*=capLen/max(rawLen,1e-4);

    vec3 mid=rel+streak*0.5;
    vec3 p=rel+streak*tip;
    vec3 worldPos=p+cameraPosition;

    float d=length(mid.xz);
    float nearFade=smoothstep(uNearClear,uNearClear+1.5,d);
    float farFade=1.0-smoothstep(9.5,15.6,d);
    float boxY=smoothstep(-3.5,-1.9,mid.y)*(1.0-smoothstep(8.2,10.5,mid.y));
    float groundFade=smoothstep(-0.15,0.45,mid.y+cameraPosition.y);
    float fogFade=1.0-0.65*smoothstep(uFogRange.x,uFogRange.y,length(mid));
    float birth=clamp((uCoverage-idx)/max(uFadeBand,1.0),0.0,1.0);
    float blurDim=mix(1.0,clamp(0.45/max(capLen,0.35),0.55,1.0),0.45);
    float taper=0.52-0.40*tip;

    float alpha=uStrength*birth*weight*nearFade*farFade*boxY*groundFade*fogFade*blurDim*taper;
    vec3 col=uRainColor*(0.88+0.24*phase);

    if(uBeamPower>0.01){
     vec3 toDrop=worldPos-uBeamPos;
     float bDist=length(toDrop);
     if(bDist>0.8&&bDist<28.0){
      float cone=smoothstep(0.76,0.96,dot(toDrop/bDist,uBeamDir));
      float reach=smoothstep(0.8,2.8,bDist)*(1.0-smoothstep(9.0,26.0,bDist));
      float glint=cone*reach*uBeamPower;
      col+=vec3(0.72,0.62,0.46)*glint;
      alpha*=1.0+0.65*glint;
     }
    }

    vAlpha=clamp(alpha,0.0,0.88);
    vColor=col;
    gl_Position=projectionMatrix*viewMatrix*vec4(worldPos,1.0);
   }`,
  fragmentShader:`
   varying float vAlpha;
   varying vec3 vColor;
   void main(){
    gl_FragColor=vec4(vColor,vAlpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`
 }));

 // Small refractive highlights on the windshield, not a full-screen distortion pass.
 const beads=new T.Points(beadGeo,new T.ShaderMaterial({
  uniforms,...roadOverlay,depthTest:true,
  vertexShader:`
   attribute vec4 aBead;
   uniform vec4 uBeadFlow;
   uniform float uBeadStrength,uBeadCoverage,uBeadFade,uPixelRatio;
   varying float vAlpha;
   varying float vElong;
   void main(){
    float mob=aBead.x;
    float size=position.z;
    float yNorm=fract(position.y-uBeadFlow.x*mob+uBeadFlow.y*mob);
    float y=yNorm*1.42-0.42;
    float fan=position.x*0.14*yNorm*uBeadFlow.w;
    float weave=sin(yNorm*12.56637+aBead.y)*0.008*(1.0-0.7*uBeadFlow.w);
    float x=mod(position.x+uBeadFlow.z*mob+fan+weave+1.0,2.0)-1.0;
    float edgeY=smoothstep(0.0,0.14,yNorm)*(1.0-smoothstep(0.86,1.0,yNorm));
    float edgeX=1.0-smoothstep(0.84,0.98,abs(x));
    float birth=clamp((uBeadCoverage-aBead.w)/max(uBeadFade,1.0),0.0,1.0);
    vAlpha=uBeadStrength*birth*edgeY*edgeX*(0.42+0.42*size);
    vElong=uBeadFlow.w*(0.35+0.65*mob);
    // Keep the screen-space flow, but depth-test behind the mirrors,
    // dashboard and wheel, even with the portrait seat pulled back.
    vec4 glass=projectionMatrix*vec4(0.0,0.0,-1.9,1.0);
    gl_Position=vec4(x,y,glass.z/glass.w,1.0);
    gl_PointSize=(3.2+5.8*size)*uPixelRatio*(1.0+0.18*vElong);
   }`,
  fragmentShader:`
   varying float vAlpha;
   varying float vElong;
   uniform vec3 uRainColor;
   void main(){
    vec2 p=gl_PointCoord-0.5;
    p.x*=1.0+0.35*vElong;
    float r=length(p);
    if(r>0.48)discard;
    float rim=smoothstep(0.22,0.39,r)*(1.0-smoothstep(0.39,0.48,r));
    float lower=smoothstep(0.16,0.40,r)*smoothstep(-0.08,0.34,p.y)*(1.0-smoothstep(0.39,0.48,r));
    vec2 sp=p-vec2(-0.07,-0.15);
    float spec=exp(-dot(sp,sp)*38.0);
    float body=(1.0-smoothstep(0.0,0.44,r))*0.18;
    vec3 col=uRainColor*(0.55+0.55*lower+0.35*rim)+vec3(0.45,0.50,0.56)*spec;
    float a=(rim*0.44+lower*0.26+spec*0.48+body)*vAlpha;
    gl_FragColor=vec4(col,clamp(a,0.0,0.85));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`
 }));
 beads.layers.set(1);
 beads.renderOrder=1100;
 for(const mesh of [streaks,beads]){mesh.frustumCulled=false;mesh.visible=false;scene.add(mesh)}

 let clock=0,lastRain=0,pendingDt=0,pausedFrame=false;
 let hasPrev=false,anchorDirty=false,aeroBlend=0;
 let lamp=null,lastChildCount=-1;
 const prevPos=new T.Vector3(),currPos=new T.Vector3();
 const camVel=uniforms.uCamVel.value,wind=uniforms.uWind.value;
 const windOffset=uniforms.uWindOffset.value,beadFlow=uniforms.uBeadFlow.value;
 const beamPos=uniforms.uBeamPos.value,beamDir=uniforms.uBeamDir.value;

 function syncAtmosphere(renderer,scn){
  const pr=renderer?.getPixelRatio?.();
  if(Number.isFinite(pr)&&pr>0)uniforms.uPixelRatio.value=clamp(pr,1,2);
  const fog=scn?.fog;
  if(fog?.color){
   const fc=fog.color;
   const luma=.2126*fc.r+.7152*fc.g+.0722*fc.b;
   const lift=.14+.28*clamp01(luma*2.2);
   uniforms.uRainColor.value.setRGB(
    fc.r*.85+lift*.86,
    fc.g*.88+lift*.94,
    fc.b*.92+lift*1.04
   );
   if(Number.isFinite(fog.near)&&Number.isFinite(fog.far)&&fog.far>fog.near){
    uniforms.uFogRange.value.set(fog.near,fog.far);
   }
  }
  const kids=scn?.children;
  if(kids&&(!lamp||lamp.parent!==scn)&&kids.length!==lastChildCount){
   lastChildCount=kids.length;
   lamp=kids.find(o=>o.isSpotLight)||null;
  }
  if(lamp&&lamp.visible&&lamp.intensity>1){
   lamp.getWorldPosition(beamPos);
   if(lamp.target){
    lamp.target.getWorldPosition(currPos);
    beamDir.copy(currPos).sub(beamPos);
    if(beamDir.lengthSq()>1e-6)beamDir.normalize();
    else beamDir.set(0,0,1);
   }
   uniforms.uBeamPower.value=clamp01(lamp.intensity/1850);
  }else{
   uniforms.uBeamPower.value=0;
  }
 }

 function syncCamera(renderer,scn,camera){
  if(camera?.userData?.rearMirror)return;
  syncAtmosphere(renderer,scn);
  if(!camera)return;
  if(pausedFrame){
   anchorDirty=true;
   return;
  }
  const stepDt=pendingDt;
  if(stepDt<=0)return;
  pendingDt=0;

  camera.updateMatrixWorld();
  camera.getWorldPosition(currPos);
  if(!hasPrev||anchorDirty){
   prevPos.copy(currPos);
   hasPrev=true;anchorDirty=false;
   camVel.multiplyScalar(Math.exp(-VEL_DAMP*stepDt));
  }else{
   const dx=currPos.x-prevPos.x,dy=currPos.y-prevPos.y,dz=currPos.z-prevPos.z;
   const dist=Math.hypot(dx,dy,dz),instSpeed=dist/stepDt;
   prevPos.copy(currPos);
   if(dist>25){
    // World teleport (downtown / highway / tour): reset driving rain velocity cleanly.
    camVel.set(0,0,0);
   }else if(dist>1.5&&instSpeed>SNAP_SPEED){
    // Local camera toggle (chase <-> cockpit or rear view): preserve momentum without a spike.
    camVel.multiplyScalar(Math.exp(-3*stepDt));
   }else{
    let vx=dx/stepDt,vy=clamp(dy/stepDt,-12,12),vz=dz/stepDt;
    const hSpeed=Math.hypot(vx,vz);
    if(hSpeed>MAX_DRIVE_SPEED){const s=MAX_DRIVE_SPEED/hSpeed;vx*=s;vz*=s}
    const alpha=1-Math.exp(-VEL_DAMP*stepDt);
    camVel.x+=(vx-camVel.x)*alpha;
    camVel.y+=(vy-camVel.y)*alpha;
    camVel.z+=(vz-camVel.z)*alpha;
   }
  }
  if(camVel.lengthSq()<1e-4)camVel.set(0,0,0);

  if(lastRain<=.01){
   aeroBlend*=Math.exp(-6*stepDt);
   beadFlow.w=aeroBlend;
   return;
  }
  const e=camera.matrixWorld.elements;
  const rLen=Math.hypot(e[0],e[1],e[2])||1;
  const fLen=Math.hypot(e[8],e[9],e[10])||1;
  const rx=e[0]/rLen,ry=e[1]/rLen,rz=e[2]/rLen;
  const fx=-e[8]/fLen,fy=-e[9]/fLen,fz=-e[10]/fLen;

  const relAirX=camVel.x-wind.x,relAirY=camVel.y,relAirZ=camVel.z-wind.y;
  const forwardAir=relAirX*fx+relAirY*fy+relAirZ*fz;
  const lateralAir=(wind.x-camVel.x)*rx+(-camVel.y)*ry+(wind.y-camVel.z)*rz;

  const headwind=Math.max(0,forwardAir);
  const aeroNorm=clamp01((headwind-5.5)/22);
  const targetAero=aeroNorm*aeroNorm*(3-2*aeroNorm);
  aeroBlend+=(targetAero-aeroBlend)*(1-Math.exp(-8*stepDt));

  const gravityRate=(.014+.018*lastRain)*(1-.45*aeroBlend);
  const aeroRate=.19*aeroNorm*aeroNorm;
  const lateralRate=clamp(lateralAir*.0028,-.055,.055);

  beadFlow.x=wrap(beadFlow.x+gravityRate*stepDt,4);
  beadFlow.y=wrap(beadFlow.y+aeroRate*stepDt,4);
  beadFlow.z=wrap(beadFlow.z+lateralRate*stepDt,8);
  beadFlow.w=aeroBlend;
 }

 const prevSceneBeforeRender=scene.onBeforeRender;
 scene.onBeforeRender=(renderer,scn,camera,target)=>{
  if(typeof prevSceneBeforeRender==='function'&&prevSceneBeforeRender!==T.Object3D.prototype.onBeforeRender){
   prevSceneBeforeRender.call(scene,renderer,scn,camera,target);
  }
  syncCamera(renderer,scn,camera);
 };
 streaks.onBeforeRender=(renderer,scn,camera)=>syncCamera(renderer,scn,camera);

 return (dt,rain,tier,cockpit)=>{
  const safeDt=Number.isFinite(dt)&&dt>0?Math.min(dt,.25):0;
  const safeRain=Number.isFinite(rain)?clamp01(rain):0;
  lastRain=safeRain;
  if(safeDt>0){
   pausedFrame=false;
   pendingDt=Math.min(.25,pendingDt+safeDt);
  }else{
   pausedFrame=true;
   pendingDt=0;
  }

  const active=safeRain>.01;
  streaks.visible=active;
  beads.visible=active&&!!cockpit;
  if(!active){
   uniforms.uStrength.value=0;
   uniforms.uBeadStrength.value=0;
   return;
  }

  const activeTier=Object.hasOwn(counts,tier)?tier:'balanced';
  const smoothRain=clamp01((safeRain-.01)/.99);
  if(safeDt>0){
   clock+=safeDt;
   sampleWind(clock,smoothRain,wind);
   windOffset.x=wrap(windOffset.x+wind.x*safeDt,WIND_WRAP);
   windOffset.y=wrap(windOffset.y+wind.y*safeDt,WIND_WRAP);
   uniforms.uFallOffset.value=wrap(uniforms.uFallOffset.value+BASE_FALL*safeDt,FALL_WRAP);
  }

  uniforms.uStrength.value=smoothRain*(activeTier==='mobile'?1.35:1);
  uniforms.uBeadStrength.value=smoothRain;
  uniforms.uNearClear.value=cockpit?1.38:1.05;

  const maxDrops=counts[activeTier];
  const fadeBand=maxDrops*.12;
  const coverage=(.08+.92*smoothRain)*maxDrops+fadeBand*smoothRain*smoothRain;
  uniforms.uCoverage.value=coverage;
  uniforms.uFadeBand.value=fadeBand;
  geometry.setDrawRange(0,Math.min(maxDrops,Math.ceil(coverage))*2);

  const maxBeads=beadCounts[activeTier];
  const beadFade=maxBeads*.18;
  const beadCoverage=(.15+.85*smoothRain)*maxBeads+beadFade*smoothRain*smoothRain;
  uniforms.uBeadCoverage.value=beadCoverage;
  uniforms.uBeadFade.value=beadFade;
  beads.geometry.setDrawRange(0,Math.min(maxBeads,Math.ceil(beadCoverage)));
 };
}

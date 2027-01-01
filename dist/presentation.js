import {makeHeadlights,headlightShader} from './headlight-bounce.js';
import * as T from './vendor/three.module.js';
import {reflectionStrength,wetReflections} from './wet-reflections.js';
import {makeExposureMeter} from './eye-adaptation.js';
// Street View / real-world camera post-processing pass.
// `ao` drives horizon contact AO (1 = 12-tap, .5 = 6-tap, 0 = none), `optics` enables
// subtle wide-angle lens curvature + outer-edge chromatic aberration + micro-contrast.
// Preserves deferred screen-space night streetlights (`setLamps`, `setNight`) while
// adding HalfFloat HDR, calibrated ACES filmic tone mapping, coastal Rayleigh/Mie
// atmospheric haze (`setAtmosphere`), and dual-ring soft-knee HDR bloom.
const PRESETS={
 high:{ao:1,optics:1,samples:4,maxLamps:32,shadowSize:4096},
 balanced:{ao:.5,optics:.6,samples:2,maxLamps:16,shadowSize:2048},
 // Only desktop Auto keeps the HDR pass at its lowest world budget.
 mobile:{ao:0,optics:0,samples:2,maxLamps:0,shadowSize:1024},
};
const MAX_LAMPS=32,LAMP_RANGE_SQ=140*140;

export function makePresentation(renderer,scene,camera){
 const lightsDisabled=typeof location!=='undefined'&&new URLSearchParams(location.search).get('lights')==='off';
 const size=new T.Vector2();
 const isHalfFloatOk=renderer.extensions.has('EXT_color_buffer_float');
 const target=new T.WebGLRenderTarget(1,1,{
  samples:4,
  minFilter:T.LinearFilter,
  magFilter:T.LinearFilter,
  type:isHalfFloatOk?T.HalfFloatType:T.UnsignedByteType,
  depthBuffer:true,
 });
 target.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType);
 target.depthTexture.format=T.DepthFormat;

 const sunDirWorld=new T.Vector3(-0.48,0.68,-0.55).normalize();

 const headlights=makeHeadlights();
 const uniforms={
  ...headlights.uniforms,
  colorTex:{value:target.texture},
  depthTex:{value:target.depthTexture},
  resolution:{value:new T.Vector2()},
  inverseProjection:{value:camera.projectionMatrixInverse},
  fogColor:{value:new T.Color('#bfd2e2')},
  horizonColor:{value:new T.Color('#dce8f2')},
  sunColor:{value:new T.Color('#fff2d8')},
  sunDirView:{value:new T.Vector3(0.0,0.6,-0.8)},
  time:{value:0},
  exposure:{value:1.06},
  quality:{value:1},
  wetStrength:{value:0},
  viewToWorld:{value:camera.matrixWorld},
  optics:{value:1},
  dayFactor:{value:1},
  gold:{value:0},
  lampPos:{value:Array.from({length:MAX_LAMPS},()=>new T.Vector3())},
  lampCount:{value:0},
  night:{value:0},
  inCabin:{value:false},
 };

 const mat=new T.ShaderMaterial({
  uniforms,depthTest:false,depthWrite:false,toneMapped:false,
  vertexShader:'varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}',
  fragmentShader:`
varying vec2 vUv;
uniform sampler2D colorTex,depthTex;
uniform vec2 resolution;
uniform mat4 inverseProjection;
uniform vec3 fogColor,horizonColor,sunColor,sunDirView;
uniform float time,exposure,quality,optics,dayFactor,night,gold;
uniform vec3 lampPos[32];
uniform int lampCount;
uniform bool inCabin;

${wetReflections}

vec3 viewPosition(vec2 uv){
 float d=texture2D(depthTex,uv).r;
 vec4 p=inverseProjection*vec4(uv*2.0-1.0,d*2.0-1.0,1.0);
 return p.xyz/max(abs(p.w),1e-5)*sign(p.w);
}
float hash12(vec2 p){
 vec3 p3=fract(vec3(p.xyx)*0.1031);
 p3+=dot(p3,p3.yzx+33.33);
 return fract((p3.x+p3.y)*p3.z);
}
// Calibrated ACES filmic tone curve with gentle gamut inset/outset:
// sunlit granite, brick, coastal sky, and pearl-white paint stay rich and luminous
// with open shadow detail and natural highlight roll-off.
vec3 acesFilmic(vec3 x){
 x=max(x,vec3(0.0));
 mat3 inset=mat3(
  0.92,0.04,0.04,
  0.04,0.92,0.04,
  0.04,0.04,0.92
 );
 mat3 outset=mat3(
  1.0909,-0.0455,-0.0455,
  -0.0455,1.0909,-0.0455,
  -0.0455,-0.0455,1.0909
 );
 vec3 v=inset*x;
 vec3 mapped=(v*(2.51*v+0.03))/(v*(2.43*v+0.59)+0.14);
 mapped=clamp(outset*mapped,0.0,1.0);
 float peak=max(x.r,max(x.g,x.b));
 float hi=smoothstep(1.15,3.2,peak);
 float luma=dot(mapped,vec3(0.2126,0.7152,0.0722));
 return clamp(mix(mapped,vec3(luma),hi*0.22),0.0,1.0);
}
vec3 softBloomSample(vec2 sampleUv){
 vec3 s=texture2D(colorTex,clamp(sampleUv,vec2(0.001),vec2(0.999))).rgb;
 float br=max(s.r,max(s.g,s.b));
 float knee=0.22;
 // Keep sunlit paint out of bloom; at night let saturated lamps through.
 float chroma=br-min(s.r,min(s.g,s.b));
 float thresh=1.52-night*(.40+.54*smoothstep(.12,.55,chroma));
 float soft=clamp(br-thresh+knee,0.0,2.0*knee);
 soft=soft*soft/(4.0*knee+1e-5);
 float contrib=max(soft,br-thresh)/max(br,1e-5);
 return s*max(contrib,0.0);
}
vec3 srgb(vec3 c){return mix(c*12.92,1.055*pow(max(c,vec3(0.0)),vec3(1.0/2.4))-0.055,step(vec3(0.0031308),c));}

${headlightShader}

void main(){
 // Subtle wide-angle street-camera lens barrel distortion.
 vec2 centered=vUv-0.5;
 float r2=dot(centered,centered);
 vec2 uv=0.5+centered*(1.0+optics*0.012*r2)/(1.0+optics*0.006);
 uv=clamp(uv,vec2(0.0005),vec2(0.9995));

 // Subtle outer-corner chromatic aberration.
 vec2 ca=centered*(0.0009*optics*r2);
 vec4 surface=texture2D(colorTex,uv);
 vec3 color;
 if(optics>0.2){
  color.r=texture2D(colorTex,clamp(uv+ca,vec2(0.001),vec2(0.999))).r;
  color.g=surface.g;
  color.b=texture2D(colorTex,clamp(uv-ca,vec2(0.001),vec2(0.999))).b;
 }else{
  color=surface.rgb;
 }

 float depth=texture2D(depthTex,uv).r;
 float dist=9999.0;
 vec3 center=vec3(0.0);
 bool doLamps=night>0.001&&lampCount>0;
 float outsideGlass=1.0;
 if(depth<0.99998){
  center=viewPosition(uv);
  dist=length(center);
  // A close cabin surface occludes both the streetlight and its haze.
  // The passenger door can be over 1.5 m away in portrait.
  if(inCabin)outsideGlass=smoothstep(1.9,2.4,dist);
  vec3 viewDir=center/max(dist,1e-4);
  vec3 normal=vec3(0.0,1.0,0.0);
  if(quality>0.25||doLamps){
   vec3 cr=cross(dFdx(center),dFdy(center));
   float crLen=length(cr);
   if(crLen>1e-5)normal=cr/crLen;
   if(dot(normal,-center)<0.0)normal=-normal;
  }
  if(quality>0.25&&dist<155.0){
   float taps=quality>0.75&&outsideGlass>0.0?12.0:6.0;
   float radius=clamp(108.0/max(-center.z,1.6),3.0,11.0);
   float jitter=hash12(gl_FragCoord.xy)*6.2831853;
   float occ=0.0;
   for(int i=0;i<12;i++){
    if(float(i)>=taps)break;
    float angle=jitter+float(i)*6.2831853/taps;
    float ring=0.44+0.56*fract(float(i)*0.618034);
    vec2 offset=vec2(cos(angle),sin(angle))*(radius*ring)/resolution;
    vec3 delta=viewPosition(clamp(uv+offset,vec2(0.001),vec2(0.999)))-center;
    float d=length(delta);
    float hemisphere=max(0.0,dot(normal,delta/max(d,0.0001))-0.19);
    occ+=hemisphere*(1.0-smoothstep(0.14,1.5,d));
   }
   float nearSmooth=mix(0.32,1.0,smoothstep(2.4,8.5,dist));
   float distFade=(1.0-smoothstep(32.0,155.0,dist))*nearSmooth;
   float ao=1.0-clamp(occ*(12.0/taps)*0.12*distFade,0.0,0.34);
   vec3 shadowTint=mix(vec3(0.76,0.82,0.90),vec3(0.80,0.86,0.94),dayFactor);
   color*=mix(shadowTint,vec3(1.0),ao);
  }
  if(wetStrength>0.0&&surface.a<-.02&&dist<58.0&&outsideGlass>0.0){
   color=reflectStreet(color,center,viewDir,uv,-surface.a*outsideGlass);
  }
  float exterior=inCabin?outsideGlass:smoothstep(0.95,1.45,dist);
  if(doLamps&&exterior>0.0){
   const float LAMP_RADIUS=22.0;
   const float LAMP_R2=LAMP_RADIUS*LAMP_RADIUS;
   const float INV_R2=1.0/LAMP_R2;
   const vec3 LAMP_COL=vec3(1.0,0.74,0.42);
   vec3 albedo=clamp(color*3.2+vec3(0.08,0.076,0.082),vec3(0.07),vec3(0.85));
   vec3 lampLight=vec3(0.0);
   for(int i=0;i<32;i++){
    if(i>=lampCount)break;
    vec3 toL=lampPos[i]-center;
    float d2=dot(toL,toL);
    if(d2<LAMP_R2){
     float d=sqrt(d2);
     vec3 L=toL/max(d,0.001);
     float ndotl=max(dot(normal,L),0.0);
     float q=d2*INV_R2;
     float w=max(0.0,1.0-q*q);
     float atten=(w*w)/(d2+4.5);
     lampLight+=LAMP_COL*(atten*ndotl*42.0);
    }
   }
   color+=albedo*lampLight*(night*exterior);
  }
  if(headlight.x>0.&&exterior>0.&&dist<60.){
   color+=headlightFill(color,center,normal,quality>.75)*exterior;
  }
  // Coastal Rayleigh + Mie atmospheric perspective: crisp foreground, soft marine horizon.
  float aerial=1.0-exp(-max(dist-66.0,0.0)*0.00092);
  float sunAlign=max(0.0,dot(viewDir,normalize(sunDirView)));
  float mie=pow(sunAlign,7.0)*0.24*dayFactor;
  vec3 hazeCol=mix(fogColor,horizonColor,clamp(aerial*0.7,0.0,1.0))+sunColor*mie;
  color=mix(color,hazeCol,clamp(aerial*0.48,0.0,0.56));
 }
 // Streetlight halos and headlight scatter share the depth-clipped viewing ray.
 if((doLamps||headlight.y>0.)&&outsideGlass>0.0){
  vec3 rayDir;
  float maxT;
  if(depth<0.99998){
   rayDir=center/max(dist,0.0001);
   maxT=dist;
  }else{
   vec4 farP=inverseProjection*vec4(uv*2.0-1.0,1.0,1.0);
   rayDir=normalize(farP.xyz/max(abs(farP.w),1e-5)*sign(farP.w));
   maxT=160.0;
  }
  if(headlight.y>0.)color+=headlightHaze(rayDir,maxT,quality>.75)*outsideGlass;
  const vec3 HALO_COL=vec3(1.0,0.70,0.36);
  float haze=0.0;
  for(int i=0;i<32;i++){
   if(i>=lampCount)break;
   vec3 lp=lampPos[i];
   float lpDist=length(lp);
   float tProj=dot(lp,rayDir);
   if(tProj>-2.0&&lpDist<142.0){
    float tClamped=clamp(tProj,0.0,maxT);
    float h=length(lp-rayDir*tClamped);
    float perp=length(lp-rayDir*tProj);
    float a=max(perp,0.24);
    float scatter=max(0.0,(atan((maxT-tProj)/a)-atan((-tProj)/a))/a);
    float distFade=1.0-smoothstep(32.0,140.0,lpDist);
    haze+=scatter*exp(-h*0.24)*distFade;
   }
  }
  float fogScale=0.65+0.35*clamp(1.0-exp(-maxT*0.012),0.0,1.0);
  color+=HALO_COL*(haze*0.068*night*fogScale*outsideGlass);
 }

 // Crisp street-camera unsharp micro-contrast + dual-ring soft-knee HDR bloom.
 vec2 px=1.0/resolution;
 if(optics>0.2){
  vec3 cN=texture2D(colorTex,uv+vec2(0.0,px.y)).rgb;
  vec3 cS=texture2D(colorTex,uv-vec2(0.0,px.y)).rgb;
  vec3 cE=texture2D(colorTex,uv+vec2(px.x,0.0)).rgb;
  vec3 cW=texture2D(colorTex,uv-vec2(px.x,0.0)).rgb;
  vec3 blur=(cN+cS+cE+cW)*0.25;
  color+=clamp(color-blur,vec3(-0.075),vec3(0.075))*(0.24*optics);
 }
 // Balanced uses one short ring; high adds a diffuse outer lobe.
 vec3 glow=vec3(0.0);
 bool full=quality>.75&&outsideGlass>0.0;
 for(int i=0;i<8;i++){
  if(quality==0.0||(!full&&i>=4))break;
  float a=float(i)*(full?.785398:1.570796);
  vec2 d=vec2(cos(a),sin(a));
  glow+=softBloomSample(uv+d*px*2.6)*(full?.65:1.0);
  if(full)glow+=softBloomSample(uv+vec2(d.x-d.y,d.x+d.y)*px*4.1)*.35;
 }
 color+=glow*(full?.014:.028)*(1.0+.42*night);

 // Blue shadows, amber evening midtones. Preserve neutral whites and blacks.
 color=acesFilmic(color*exposure);
 float l=dot(color,vec3(.2126,.7152,.0722));
 color=mix(vec3(l),color,1.035);
 color*=mix(vec3(.96,.995,1.052),vec3(1.0),smoothstep(.03,.34,l));
 color+=vec3(.072,.007,-.052)*gold*(4.0*l*(1.0-l));
 color*=1.0-(.085+.045*night)*smoothstep(.115,.49,r2);
 float grain=(hash12(gl_FragCoord.xy+vec2(floor(time*24.0)*17.3,floor(time*24.0)*9.1))-0.5);
 color+=grain*(0.0048*(0.45+0.55*(1.0-l)));
 gl_FragColor=vec4(srgb(clamp(color,0.0,1.0)),1.0);
}`
 });

 let preset=PRESETS.high,post=false,wet=0,solarExposure=1.06,meter=null;
 renderer.domElement?.addEventListener('webglcontextlost',()=>{
  // A readback in flight at the time of loss belongs to the old meter.
  meter?.dispose();
  meter=null;
 });
 renderer.domElement?.addEventListener('webglcontextrestored',configureMeter);
 function configureMeter(){
  if(post&&isHalfFloatOk&&preset!==PRESETS.mobile&&renderer.readRenderTargetPixelsAsync){
   meter??=makeExposureMeter(renderer,target.texture);
  }else if(meter){
   meter.dispose();meter=null;
  }
 }
 const passScene=new T.Scene(),passCamera=new T.Camera();
 passScene.add(new T.Mesh(new T.PlaneGeometry(2,2),mat));
 function resize(){
  if(!post)return;
  renderer.getDrawingBufferSize(size);
  target.setSize(size.x,size.y);
  uniforms.resolution.value.copy(size);
  uniforms.inverseProjection.value=camera.projectionMatrixInverse;
 }
 addEventListener('resize',resize);
 let allLamps=[];
 const nearIdx=new Int32Array(MAX_LAMPS),nearDist=new Float32Array(MAX_LAMPS),camPos=new T.Vector3();
 function updateLamps(){
  if(lightsDisabled||uniforms.night.value<=0.001||!allLamps.length||!preset.maxLamps){
   uniforms.lampCount.value=0;return;
  }
  const k=Math.min(preset.maxLamps,MAX_LAMPS);
  camera.getWorldPosition(camPos);
  const cx=camPos.x,cy=camPos.y,cz=camPos.z;
  let count=0,maxD=LAMP_RANGE_SQ,maxSlot=0;
  for(let i=0;i<allLamps.length;i++){
   const p=allLamps[i],dx=p.x-cx,dy=p.y-cy,dz=p.z-cz,d2=dx*dx+dy*dy+dz*dz;
   if(d2>LAMP_RANGE_SQ)continue;
   if(count<k){
    nearIdx[count]=i;nearDist[count]=d2;
    if(count===0||d2>nearDist[maxSlot])maxSlot=count;
    count++;
    if(count===k)maxD=nearDist[maxSlot];
   }else if(d2<maxD){
    nearIdx[maxSlot]=i;nearDist[maxSlot]=d2;
    maxSlot=0;maxD=nearDist[0];
    for(let j=1;j<k;j++){if(nearDist[j]>maxD){maxD=nearDist[j];maxSlot=j}}
   }
  }
  const inv=camera.matrixWorldInverse,out=uniforms.lampPos.value;
  for(let i=0;i<count;i++){
   const p=allLamps[nearIdx[i]];
   out[i].set(p.x,p.y,p.z).applyMatrix4(inv);
  }
  uniforms.lampCount.value=count;
 }

 return{
  setAtmosphere(opts={}){
   if(opts.fogColor)uniforms.fogColor.value.copy(opts.fogColor);
   if(opts.horizonColor)uniforms.horizonColor.value.copy(opts.horizonColor);
   if(opts.sunColor)uniforms.sunColor.value.copy(opts.sunColor);
   if(opts.sunDir)sunDirWorld.copy(opts.sunDir).normalize();
   if(typeof opts.exposure==='number')solarExposure=opts.exposure;
   if(typeof opts.wet==='number')wet=opts.wet;
   if(typeof opts.gold==='number')uniforms.gold.value=opts.gold;
   if(typeof opts.dayFactor==='number')uniforms.dayFactor.value=opts.dayFactor;
  },
  render(time,meterEnabled=true){
   if(!post){
    renderer.toneMappingExposure=solarExposure;
    renderer.render(scene,camera);
    return;
   }
   renderer.getDrawingBufferSize(size);
   if(target.width!==size.x||target.height!==size.y)resize();
   uniforms.time.value=time;
   uniforms.inverseProjection.value=camera.projectionMatrixInverse;
   if(scene.fog?.color)uniforms.fogColor.value.copy(scene.fog.color);
   renderer.setRenderTarget(target);
   renderer.render(scene,camera);
   headlights.project(camera);
   uniforms.sunDirView.value.copy(sunDirWorld).transformDirection(camera.matrixWorldInverse);
   uniforms.wetStrength.value=isHalfFloatOk&&preset!==PRESETS.mobile?reflectionStrength(wet):0;
   updateLamps();
   // The first canvas draw uses solar exposure. Readbacks start once play is ready.
   const exposure=meterEnabled&&meter?meter.update(time,uniforms.dayFactor.value):1;
   uniforms.exposure.value=solarExposure*exposure;
   renderer.setRenderTarget(null);
   renderer.render(passScene,passCamera);
  },
  setHeadlights(g,night,weather){
   if(post)headlights.update(g,night,weather);
  },
  setLamps(points){
   // Keep live emitter references as nearby fixtures switch models.
   allLamps=Array.isArray(points)?points.map(p=>p.y==null?{...p,y:5.85}:p):[];
  },
  setNight(v,inCabin=false){
   uniforms.night.value=Math.max(0,Math.min(1,Number(v)||0));
   uniforms.inCabin.value=!!inCabin;
  },
  setQuality({tier,ratio,far,shadows,post:enabled},sun){
   preset=PRESETS[tier];
   const shadow=sun.shadow;
   if(shadow.mapSize.x!==preset.shadowSize||!shadows){
    shadow.map?.dispose();shadow.map=null;
    shadow.mapSize.setScalar(preset.shadowSize);
   }
   renderer.shadowMap.enabled=sun.castShadow=shadows;
   if(camera.far!==far){camera.far=far;camera.updateProjectionMatrix()}
   if(renderer.getPixelRatio()!==ratio)renderer.setPixelRatio(ratio);
   if(post&&!enabled)target.dispose();
   post=enabled;
   configureMeter();
   if(!post)return;
   uniforms.quality.value=preset.ao;
   uniforms.optics.value=preset.optics;
   if(target.samples!==preset.samples){target.samples=preset.samples;target.dispose()}
   resize();
  }
 };
}

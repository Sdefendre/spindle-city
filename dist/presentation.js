import * as T from './vendor/three.module.js';
// Street View / real-world camera post-processing pass.
// `ao` drives horizon contact AO (1 = 12-tap, .5 = 6-tap, 0 = none), `optics` enables
// subtle wide-angle lens curvature + outer-edge chromatic aberration + micro-contrast.
const PRESETS={
 high:{ao:1,optics:1,ratio:2,samples:4,adaptive:false,maxLamps:32},
 balanced:{ao:.5,optics:.6,ratio:1.5,samples:2,adaptive:false,maxLamps:16},
 mobile:{ao:0,optics:0,ratio:1.25,samples:2,adaptive:true,maxLamps:8},
};
const MIN_RATIO=.85,WINDOW=120,MAX_LAMPS=32,LAMP_RANGE_SQ=140*140;
export function makePresentation(renderer,scene,camera){
 const lightsDisabled=typeof location!=='undefined'&&new URLSearchParams(location.search).get('lights')==='off';
 const size=new T.Vector2();
 const target=new T.WebGLRenderTarget(1,1,{samples:4,minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:true});
 target.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType);
 target.depthTexture.format=T.DepthFormat;
 const uniforms={
  colorTex:{value:target.texture},
  depthTex:{value:target.depthTexture},
  resolution:{value:new T.Vector2()},
  inverseProjection:{value:camera.projectionMatrixInverse},
  fogColor:{value:new T.Color('#c9d8e7')},
  time:{value:0},
  exposure:{value:1.08},
  quality:{value:1},
  optics:{value:1},
  lampPos:{value:Array.from({length:MAX_LAMPS},()=>new T.Vector3())},
  lampCount:{value:0},
  night:{value:0},
 };
 const mat=new T.ShaderMaterial({
  uniforms,depthTest:false,depthWrite:false,toneMapped:false,
  vertexShader:'varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}',
  fragmentShader:`
varying vec2 vUv;
uniform sampler2D colorTex,depthTex;
uniform vec2 resolution;
uniform mat4 inverseProjection;
uniform vec3 fogColor;
uniform float time,exposure,quality,optics,night;
uniform vec3 lampPos[32];
uniform int lampCount;

vec3 viewPosition(vec2 uv){
 float d=texture2D(depthTex,uv).r;
 vec4 p=inverseProjection*vec4(uv*2.0-1.0,d*2.0-1.0,1.0);
 return p.xyz/p.w;
}
float hash12(vec2 p){
 vec3 p3=fract(vec3(p.xyx)*0.1031);
 p3+=dot(p3,p3.yzx+33.33);
 return fract((p3.x+p3.y)*p3.z);
}
// AgX-inspired neutral photographic curve: preserves crisp midtones while rolling
// bright daylight concrete, white paint and sky softly toward white like a CMOS sensor.
vec3 agxCurve(vec3 x){
 x=max(x,vec3(0.0));
 mat3 inset=mat3(
  0.84247906,0.04232824,0.04237565,
  0.07843360,0.87846864,0.07843360,
  0.07922375,0.07916613,0.87914297
 );
 mat3 outset=mat3(
  1.19687900,-0.05289685,-0.05297163,
  -0.09802088,1.15190313,-0.09804345,
  -0.09902974,-0.09896118,1.15107367
 );
 vec3 v=inset*x;
 v=v/(v+vec3(0.48+0.14*v));
 vec3 mapped=outset*v;
 // Photographic S-curve contrast for crisp sunlight & grounded dark shadows.
 mapped=clamp(mapped,0.0,1.0);
 mapped=pow(mapped,vec3(1.12));
 // Gentle highlight rolloff desaturation for natural outdoor CMOS footage.
 float hi=smoothstep(0.75,1.65,max(x.r,max(x.g,x.b)));
 float luma=dot(mapped,vec3(0.2126,0.7152,0.0722));
 return clamp(mix(mapped,vec3(luma),hi*0.24),0.0,1.0);
}
vec3 srgb(vec3 c){return mix(c*12.92,1.055*pow(max(c,vec3(0.0)),vec3(1.0/2.4))-0.055,step(vec3(0.0031308),c));}

void main(){
 // Subtle wide-angle street-camera lens barrel distortion.
 vec2 centered=vUv-0.5;
 float r2=dot(centered,centered);
 vec2 uv=0.5+centered*(1.0+optics*0.022*r2)/(1.0+optics*0.011);
 uv=clamp(uv,vec2(0.0005),vec2(0.9995));

 // Subtle outer-corner chromatic aberration (real wide-angle lens glass).
 vec2 ca=centered*(0.0016*optics*r2);
 vec3 color;
 if(optics>0.2){
  color.r=texture2D(colorTex,clamp(uv+ca,vec2(0.001),vec2(0.999))).r;
  color.g=texture2D(colorTex,uv).g;
  color.b=texture2D(colorTex,clamp(uv-ca,vec2(0.001),vec2(0.999))).b;
 }else{
  color=texture2D(colorTex,uv).rgb;
 }

 float depth=texture2D(depthTex,uv).r;
 float dist=9999.0;
 vec3 center=vec3(0.0);
 bool doLamps=night>0.001&&lampCount>0;
 if(depth<0.99998){
  center=viewPosition(uv);
  dist=length(center);
  vec3 normal=vec3(0.0,1.0,0.0);
  if(quality>0.25||doLamps){
   vec3 cr=cross(dFdx(center),dFdy(center));
   float crLen=length(cr);
   if(crLen>1e-6)normal=cr/crLen;
   if(dot(normal,-center)<0.0)normal=-normal;
  }
  if(quality>0.25){
   float taps=quality>0.75?12.0:6.0;
   float radius=clamp(135.0/max(-center.z,1.2),3.5,18.0);
   float jitter=hash12(gl_FragCoord.xy)*6.2831853;
   float occ=0.0;
   for(int i=0;i<12;i++){
    if(float(i)>=taps)break;
    float angle=jitter+float(i)*6.2831853/taps;
    float ring=0.45+0.55*fract(float(i)*0.618034);
    vec2 offset=vec2(cos(angle),sin(angle))*(radius*ring)/resolution;
    vec3 delta=viewPosition(clamp(uv+offset,vec2(0.001),vec2(0.999)))-center;
    float d=length(delta);
    float hemisphere=max(0.0,dot(normal,delta/max(d,0.0001))-0.10);
    occ+=hemisphere*(1.0-smoothstep(0.14,1.65,d));
   }
   float ao=1.0-clamp(occ*(12.0/taps)*0.15,0.0,0.42);
   color*=mix(vec3(0.78,0.84,0.92),vec3(1.0),ao);
  }
  // Deferred screen-space streetlight accumulation (skipped via uniform branch in daytime).
  if(doLamps){
   const float LAMP_RADIUS=22.0;
   const float LAMP_R2=LAMP_RADIUS*LAMP_RADIUS;
   const float INV_R2=1.0/LAMP_R2;
   const vec3 LAMP_COL=vec3(1.0,0.72,0.38);
   vec3 albedo=clamp(color*3.4+vec3(0.08,0.076,0.082),vec3(0.07),vec3(0.85));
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
     float atten=(w*w)/(d2+4.0);
     lampLight+=LAMP_COL*(atten*ndotl*48.0);
    }
   }
   float exterior=smoothstep(0.95,1.45,dist);
   color+=albedo*lampLight*(night*exterior);
  }
  // Real outdoor aerial perspective: keep foreground razor-crisp, soften distant blocks into daylight mist.
  float aerial=1.0-exp(-max(dist-62.0,0.0)*0.00105);
  color=mix(color,fogColor*1.02,clamp(aerial*0.52,0.0,0.55));
 }
 // Analytic in-scatter halo around streetlights in night haze (clipped at surface depth).
 if(doLamps){
  vec3 rayDir;
  float maxT;
  if(depth<0.99998){
   rayDir=center/max(dist,0.0001);
   maxT=dist;
  }else{
   vec4 farP=inverseProjection*vec4(uv*2.0-1.0,1.0,1.0);
   rayDir=normalize(farP.xyz/farP.w);
   maxT=160.0;
  }
  const vec3 HALO_COL=vec3(1.0,0.68,0.34);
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
    float a=max(perp,0.22);
    float scatter=max(0.0,(atan((maxT-tProj)/a)-atan((-tProj)/a))/a);
    float distFade=smoothstep(140.0,32.0,lpDist);
    haze+=scatter*exp(-h*0.24)*distFade;
   }
  }
  float fogScale=0.65+0.35*clamp(1.0-exp(-maxT*0.012),0.0,1.0);
  color+=HALO_COL*(haze*0.075*night*fogScale);
 }

 // Subtle daylight camera halation on very bright reflections / sky edges.
 vec2 px=1.0/resolution;
 if(optics>0.2){
  vec3 cN=texture2D(colorTex,uv+vec2(0.0,px.y)).rgb;
  vec3 cS=texture2D(colorTex,uv-vec2(0.0,px.y)).rgb;
  vec3 cE=texture2D(colorTex,uv+vec2(px.x,0.0)).rgb;
  vec3 cW=texture2D(colorTex,uv-vec2(px.x,0.0)).rgb;
  vec3 blur=(cN+cS+cE+cW)*0.25;
  // Crisp street-camera unsharp micro-contrast (clamped so edges never ring).
  color+=clamp(color-blur,vec3(-0.09),vec3(0.09))*(0.32*optics);
  vec3 hiGlow=max(cN-1.85,0.0)+max(cS-1.85,0.0)+max(cE-1.85,0.0)+max(cW-1.85,0.0);
  color+=hiGlow*0.02;
 }

 // Natural Street View photographic tone mapping & neutral-cool daylight balance.
 color=agxCurve(color*exposure);
 float l=dot(color,vec3(0.2126,0.7152,0.0722));
 color=mix(vec3(l),color,0.93);
 // Subtle daylight shadow cool tint without lifting blacks.
 color*=mix(vec3(0.97,0.99,1.03),vec3(1.0),smoothstep(0.04,0.38,l));
 float vignette=1.0-0.10*smoothstep(0.30,0.80,length(centered));
 color*=vignette;
 float grain=(hash12(gl_FragCoord.xy+vec2(floor(time*24.0)*17.3,floor(time*24.0)*9.1))-0.5);
 color+=grain*(0.0075*(0.5+0.5*(1.0-l)));
 gl_FragColor=vec4(srgb(clamp(color,0.0,1.0)),1.0);
}`
 });
 const passScene=new T.Scene(),passCamera=new T.Camera();
 passScene.add(new T.Mesh(new T.PlaneGeometry(2,2),mat));
 function resize(){
  renderer.getDrawingBufferSize(size);
  target.setSize(size.x,size.y);
  uniforms.resolution.value.copy(size);
  uniforms.inverseProjection.value=camera.projectionMatrixInverse;
 }
 resize();addEventListener('resize',resize);
 let preset=PRESETS.high,ratio=renderer.getPixelRatio(),lastTime=0,acc=0,frames=0,good=0,need=5;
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
 const cap=()=>Math.min(devicePixelRatio||1,preset.ratio);
 function adapt(time){
  const dt=time-lastTime;lastTime=time;
  if(!preset.adaptive)return;
  if(dt<=0||dt>.25){acc=frames=0;return}
  acc+=dt;if(++frames<WINDOW)return;
  const avg=acc/frames,top=cap(),floor=Math.min(top,MIN_RATIO);acc=frames=0;
  if(avg>1/42&&ratio>floor){ratio=Math.max(floor,ratio-.15);good=0;need=Math.min(need*2,40);renderer.setPixelRatio(ratio)}
  else if(avg<1/55&&ratio<top){if(++good>=need){ratio=Math.min(top,ratio+.1);good=0;renderer.setPixelRatio(ratio)}}
  else good=0;
 }
 return{
  render(time){
   adapt(time);
   renderer.getDrawingBufferSize(size);
   if(target.width!==size.x||target.height!==size.y)resize();
   uniforms.time.value=time;
   uniforms.inverseProjection.value=camera.projectionMatrixInverse;
   if(scene.fog?.color)uniforms.fogColor.value.copy(scene.fog.color);
   renderer.setRenderTarget(target);
   renderer.render(scene,camera);
   updateLamps();
   renderer.setRenderTarget(null);
   renderer.render(passScene,passCamera);
  },
  setLamps(points){
   allLamps=Array.isArray(points)?points.map(p=>({x:p.x,y:p.y??5.85,z:p.z})):[];
  },
  setNight(v){
   uniforms.night.value=Math.max(0,Math.min(1,Number(v)||0));
  },
  setQuality(mode){
   preset=PRESETS[mode]||PRESETS.high;
   uniforms.quality.value=preset.ao;
   uniforms.optics.value=preset.optics;
   acc=frames=good=0;need=5;ratio=cap();
   if(target.samples!==preset.samples){target.samples=preset.samples;target.dispose()}
   renderer.setPixelRatio(ratio);renderer.setSize(innerWidth,innerHeight);resize();
  }
 };
}

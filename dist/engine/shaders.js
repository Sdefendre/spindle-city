// GLSL for the forward renderer. Lighting is mostly per vertex; the fragment
// stage adds texture, shadow and fog.
import { K, L } from './layers.js';

const HEAD = `#version 300 es
precision highp float;
precision highp sampler2DArray;
precision highp sampler2DShadow;
`;
const defs = Object.entries(K).map(([k, v]) => `#define K_${k.toUpperCase()} ${v}`).join('\n') + `\n#define L_NOISE ${L.noise}.0\n#define L_ASPHALT ${L.asphalt}.0\n`;

const COMMON = `
uniform vec3 uEye, uLight, uSun, uAmbSky, uAmbGround, uFogCol;
uniform vec4 uFog;    // near, far, exposure, night
uniform vec4 uEnv;    // time, wet, day, lamp strength
uniform mat4 uViewProj, uShadowMat;
uniform vec4 uCar;    // x, z, forward x, forward z
uniform vec2 uBeam;   // headlight strength, enabled
uniform sampler2D uLampMap;
uniform vec4 uLampRect; // 1/width, 1/height, 0, 0

// Exposure is folded into the inputs.
vec3 tonemap(vec3 c){
  c=clamp((c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14),0.,1.);
  return sqrt(c);
}
// A light aerial haze starts well before the fog wall.
float fogAt(vec3 p){float d=distance(p,uEye);return max(smoothstep(uFog.x,uFog.y,d),.42*(1.-exp(-d/420.))*uEnv.z);}
vec3 ambient(vec3 n){return mix(uAmbGround,uAmbSky,n.y*.5+.5);}
vec3 localLight(vec3 p){
  vec3 l=vec3(0);
  if(uEnv.w>0.01){
    float m=textureLod(uLampMap,p.xz*uLampRect.xy,0.).r;
    l+=vec3(1.,.62,.3)*m*uEnv.w*(1.-smoothstep(4.,14.,p.y));
  }
  if(uBeam.x>0.01){
    vec2 d=p.xz-uCar.xy;
    float along=dot(d,uCar.zw),side=abs(dot(d,vec2(uCar.w,-uCar.z)));
    if(along>1.5&&along<40.){
      float cone=1.-smoothstep(.2,1.,side/(1.2+along*.38));
      float reach=smoothstep(1.8,4.,along)*(1.-smoothstep(6.,40.,along));
      l+=vec3(1.5,1.42,1.25)*cone*reach*uBeam.x*(1.-smoothstep(1.5,6.,p.y));
    }
  }
  return l;
}
`;

const SHADOW = `
uniform sampler2DShadow uShadow;
uniform float uShadowOn;
float shadowAt(vec3 c){
#ifdef NOSHADOW
  return 1.;
#else
  vec2 e=abs(c.xy-.5);
  float edge=max(e.x,e.y);
  if(edge>.5||c.z>1.)return 1.;
#ifdef SOFT
  vec2 t=vec2(uShadowOn);
  float v=texture(uShadow,c+vec3(t.x,t.y*.5,0.))+texture(uShadow,c+vec3(-t.x*.5,t.y,0.))+texture(uShadow,c+vec3(-t.x,-t.y*.5,0.))+texture(uShadow,c+vec3(t.x*.5,-t.y,0.));
  v*=.25;
#else
  float v=texture(uShadow,c);
#endif
  return max(v,clamp(edge*10.-4.,0.,1.));
#endif
}
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 lin(vec3 c){return c*c;}
`;

// ---------- ground ----------
// Road, pavement and grass share one branch-free shader. Night lighting and
// wet reflections are compiled in only while they are visible.
const GROUND_VS = `
layout(location=0) in vec3 aPos;
layout(location=1) in vec2 aUv;
layout(location=3) in float aLayer;
layout(location=4) in vec4 aCol;
out vec4 vAmb;   // ambient * tint, fog
out vec3 vSun;
out vec3 vUv;
out vec3 vRel;   // offset from the eye
#ifndef NOSHADOW
out vec3 vShadow;
#endif
void main(){
  int kind=int(aCol.a*255.+.5);
  bool road=kind==K_ROAD;
  vec3 col=aCol.rgb*aCol.rgb*uFog.z;
  vRel=aPos-uEye;
#ifdef MARKS
  // Each marking pattern maps onto one shared axis.
  float axis=kind==K_ZEBRA?aUv.x:kind==K_DASH?aUv.y/12.:kind==K_CENTER?aUv.x+.3:.1;
  float cut=kind==K_ZEBRA?.48:kind==K_DASH?.39:kind==K_CENTER?.6:2.;
  vUv=vec3(axis,cut,0.);
  col*=.75;
#else
  float scale=road||aLayer>${L.grass - 0.5}?.16:.32;
  vUv=vec3(aPos.xz*scale,aLayer);
#ifdef LITE
  // Broad tonal variation evaluated per vertex.
  col*=(road?.93:1.)*(.9+.1*sin(aPos.x*.071+aPos.z*.043)+.06*sin(aPos.z*.13-aPos.x*.05));
#else
  col*=road?.93:1.;
#endif
#endif
  vAmb=vec4(uAmbSky*col,0.);
  vSun=uSun*max(uLight.y,0.)*col;
#ifdef WET
  vAmb.w=road?1.:0.;
#endif
#ifndef NOSHADOW
  vShadow=(uShadowMat*vec4(aPos+vec3(0,.12,0),1.)).xyz;
#endif
  gl_Position=uViewProj*vec4(aPos,1.);
}`;
const GROUND_FS = `
in vec4 vAmb;in vec3 vSun;in vec3 vUv;in vec3 vRel;
#ifndef NOSHADOW
in vec3 vShadow;
#endif
uniform sampler2DArray uTex;
uniform vec3 uFogOut;
uniform vec3 uFogK; // offset, slope, haze
out vec4 o;
void main(){
#ifdef NOSHADOW
  vec3 light=vAmb.rgb;
#else
  vec3 light=vAmb.rgb+vSun*shadowAt(vShadow);
#endif
  float d=length(vRel);
  float fog=max(clamp(d*uFogK.y+uFogK.x,0.,1.),uFogK.z*min(d/700.,1.));
#ifdef MARKS
  if(fract(vUv.x)>vUv.y)discard;
  vec3 c=light;
#else
  vec3 t=texture(uTex,vUv).rgb;
  vec3 c=t*t*light;
#if !defined(LITE)||defined(WET)
  vec3 nz=texture(uTex,vec3((vRel.xz+uEye.xz)*.013,L_NOISE)).rgb;
  c*=.86+.28*nz.r;
#endif
#ifdef WET
  float puddle=uEnv.y*vAmb.w*(.4+.6*smoothstep(.35,.65,nz.b));
  float f=1.-clamp(-vRel.y/d,0.,1.);f*=f;f*=f;
  c*=1.-.45*uEnv.y*vAmb.w;
  c=mix(c,uFogCol*uFog.z*.6,clamp((.02+f*.4)*puddle,0.,.3));
#endif
#endif
#ifdef LAMPS
  vec3 l=localLight(vRel+uEye)*uFog.z;
#ifdef MARKS
  c+=l*.6;
#else
  c+=t*t*l;
#ifdef WET
  c+=l*.12*uEnv.y*vAmb.w;
#endif
#endif
#endif
  o=vec4(mix(tonemap(c),uFogOut,fog),1.);
}`;

// ---------- buildings ----------
const STATIC_VS = `
layout(location=0) in vec3 aPos;
layout(location=1) in vec2 aUv;
layout(location=2) in vec4 aNrm;
layout(location=3) in float aLayer;
layout(location=4) in vec4 aCol;
out vec4 vUvF;    // uv, layer, fog
out vec4 vAmb;    // ambient, glass reflection weight
out vec4 vSun;    // sun, window seed
out vec3 vTint;
out vec3 vRefl;
#ifndef NOSHADOW
out vec3 vShadow;
#endif
void main(){
  vec3 p=aPos,n=aNrm.xyz;
  int kind=int(aCol.a*255.+.5);
  vec3 col=aCol.rgb*aCol.rgb;
  float ao=mix(.7,1.,smoothstep(0.,2.5,p.y)),ex=uFog.z;
  vec3 sun=uSun*max(dot(n,uLight),0.)*ex,amb=(ambient(n)*ao+localLight(p))*ex;
  vec3 V=normalize(uEye-p);
  vec3 nn=dot(n,V)<0.?-n:n;
  vec3 r=reflect(-V,nn);
  float fr=.05+.95*pow(1.-max(dot(nn,V),0.),4.);
  vRefl=mix(uAmbGround*.45,mix(uFogCol,uAmbSky*1.5,clamp(r.y*1.5,0.,1.)),smoothstep(-.2,.2,r.y))*ex;
  vUvF=vec4(aUv.x,1.-aUv.y,aLayer,fogAt(p));
  vTint=col;
  float glass=0.,seed=0.;
  if(kind==K_FACADE||kind==K_SHOP){
    glass=.05+.22*fr;
    seed=floor(aLayer*7.+dot(aCol.rgb,vec3(91.,57.,33.)))+(kind==K_SHOP?1000.:0.);
  }else{
    sun*=col;amb*=col;vTint=vec3(1);
    if(kind==K_METAL){amb=mix(amb,vRefl*(amb+sun)*3.,.6);sun*=.4;}
#ifdef DETAIL
    if(kind==K_SIGN){glass=1.;amb+=uFog.w*.3;}
#endif
  }
  vAmb=vec4(amb,glass);vSun=vec4(sun,seed);
#ifndef NOSHADOW
  vShadow=(uShadowMat*vec4(p+n*.12,1.)).xyz;
#endif
  gl_Position=uViewProj*vec4(p,1.);
}`;
const STATIC_FS = `
in vec4 vUvF;in vec4 vAmb;in vec4 vSun;in vec3 vTint;in vec3 vRefl;
#ifndef NOSHADOW
in vec3 vShadow;
#endif
uniform sampler2DArray uTex,uMask;
uniform sampler2D uSigns;
uniform vec3 uFogOut;
out vec4 o;
void main(){
#ifdef NOSHADOW
  vec3 light=vAmb.rgb;
#else
  vec3 light=vAmb.rgb+vSun.rgb*shadowAt(vShadow);
#endif
  vec3 t=texture(uTex,vUvF.xyz).rgb;t*=t;
#ifdef DETAIL
  vec3 c=t*light;
  if(vAmb.w>.5){vec3 s=texture(uSigns,vUvF.xy).rgb;c=s*s*light;}
#else
  // Mask: 1 wall, .5 trim, 0 glass.
  float m=texture(uMask,vUvF.xyz).r;
  float wall=clamp(m*2.5-1.4,0.,1.),glass=clamp(1.1-m*2.5,0.,1.);
  vec3 c=mix(t*light*mix(vec3(1),vTint,wall),vRefl,glass*vAmb.w);
#ifdef NIGHT
  if(glass>.01&&vAmb.w>0.){
    bool shop=vSun.w>999.;
    float h=hash(floor(vUvF.xy*(shop?1.:2.))+floor(vSun.w+.5));
    float lit=step(shop?.35:.62,h);
    vec3 bulb=mix(vec3(1.,.5,.18),vec3(.62,.78,1.),step(.86,fract(h*7.7)));
    c+=(shop?t*2.2:bulb*(.3+.6*fract(h*13.1)))*lit*glass*uFog.w;
  }
#endif
#endif
  o=vec4(mix(tonemap(c),uFogOut,vUvF.w),1.);
}`;

// ---------- instanced props and vehicles ----------
// Lighting, fog and exposure are resolved per vertex. The fragment stage
// combines texture * (ambient + sun * shadow).
const XFORM = `
layout(location=0) in vec3 aPos;
layout(location=1) in vec2 aUv;
layout(location=2) in vec4 aNrm;
layout(location=3) in float aLayer;
layout(location=4) in vec4 aCol;
layout(location=5) in vec4 iPos;  // x,y,z,yaw
layout(location=6) in vec4 iCol;  // r,g,b,scale
layout(location=7) in vec4 iAux;  // pitch,roll,brake,spin
uniform vec4 uHubs;               // x,y,front z,rear z
uniform vec4 uStretch;            // scale xyz, front wheel steer
`;

const WORLD_VS = XFORM + `
out vec4 vUvF;   // uv, layer, fog
out vec3 vAmb;   // ambient * tint
out vec3 vSun;   // sun * tint
out vec4 vMisc;  // gloss, emissive seed / brake, height, extra
#ifndef NOSHADOW
out vec3 vShadow;
#endif
out vec3 vInst;
out vec3 vRefl;
flat out int vKind;

void main(){
  vec3 p=aPos,n=aNrm.xyz;
  int kind=int(aCol.a*255.+.5);
  vec3 col=aCol.rgb*aCol.rgb;
  float gloss=0.,extra=0.;
  int part=int(aLayer+.5);
  vec3 tint=iCol.rgb*iCol.rgb;
  vInst=tint;
#ifdef ATLAS
  vMisc=vec4(p,iAux.z);
  gloss=.3;
#else
  if(part>0){
    vec3 hub=vec3(part<3?-uHubs.x:uHubs.x,uHubs.y,(part&1)==1?uHubs.w:uHubs.z);
    vec3 q=p-hub;float c=cos(iAux.w),s=sin(iAux.w);
    mat2 W=mat2(c,s,-s,c);q=vec3(q.x,W*q.yz);n.yz=W*n.yz;
    if((part&1)==0&&uStretch.w!=0.){float k=cos(uStretch.w),j=sin(uStretch.w);mat2 T=mat2(k,-j,j,k);q.xz=T*q.xz;n.xz=T*n.xz;}
    p=hub+q;
  }else if(iAux.x!=0.||iAux.y!=0.){
    float cp=cos(iAux.x),sp=sin(iAux.x),cr=cos(iAux.y),sr=sin(iAux.y);
    p.y-=.45;p.xy=mat2(cr,sr,-sr,cr)*p.xy;p.yz=mat2(cp,sp,-sp,cp)*p.yz;p.y+=.45;
  }
  if(kind==K_PAINT)col*=tint*.72;else if(kind==K_LEAVES)col*=tint;
#ifdef TINTALL
  col*=tint;
#endif
  if(kind==K_PAINT)gloss=.45;else if(kind==K_GLASS)gloss=1.;else if(kind==K_METAL)gloss=.7;
  extra=iAux.z;
#endif
  float ao=mix(.72,1.,smoothstep(0.,1.2,p.y));
  p*=iCol.a*uStretch.xyz;
  float c=cos(iPos.w),s=sin(iPos.w);
  mat2 R=mat2(c,-s,s,c);
  p.xz=R*p.xz;n.xz=R*n.xz;p+=iPos.xyz;
  vUvF=vec4(aUv,${L.leaves}.,fogAt(p));
  vKind=kind;
  float ex=uFog.z;
  float ndl=dot(n,uLight);
  if(kind==K_LEAVES){ndl=.6+.4*ndl;ao=1.;}
  vec3 sun=uSun*max(ndl,0.)*ex,amb=(ambient(n)*ao+localLight(p))*ex;
  vSun=sun*col;vAmb=amb*col;
  vec3 V=normalize(uEye-p);
  vec3 nn=dot(n,V)<0.?-n:n;
  vec3 r=reflect(-V,nn);
  float fr=.05+.95*pow(1.-max(dot(nn,V),0.),4.);
  vec3 sky=mix(uAmbGround*.45,mix(uFogCol,uAmbSky*1.5,clamp(r.y*1.5,0.,1.)),smoothstep(-.2,.2,r.y));
  vRefl=sky*ex;
#ifndef ATLAS
  vMisc=vec4(gloss,fr,extra,0.);
#endif
#ifdef ATLAS
  vUvF.z=fr;
#endif
  gl_Position=uViewProj*vec4(p,1.);
#ifndef NOSHADOW
  vShadow=(uShadowMat*vec4(p+n*.12,1.)).xyz;
#endif
}`;

const WORLD_FS = `
in vec4 vUvF;in vec3 vAmb;in vec3 vSun;in vec4 vMisc;
#ifndef NOSHADOW
in vec3 vShadow;
#endif
in vec3 vInst;in vec3 vRefl;
uniform sampler2D uAtlas;
uniform float uCond;
flat in int vKind;
uniform sampler2DArray uTex,uMask;
uniform vec3 uFogOut;
out vec4 o;

void main(){
#ifdef NOSHADOW
  float sh=1.;
#else
  float sh=shadowAt(vShadow);
#endif
  vec3 light=vAmb+vSun*sh;
  vec3 c;
#if defined(ATLAS)
  vec3 t=lin(texture(uAtlas,vUvF.xy).rgb);
  float peak=max(t.r,max(t.g,t.b));
  float lamp=(1.-smoothstep(-2.06,-1.82,vMisc.z))*smoothstep(.45,.63,abs(vMisc.x))*smoothstep(.015,.085,t.r-max(t.g,t.b));
  if(vInst.r+vInst.g+vInst.b>.001){
    float pig=peak-min(t.r,min(t.g,t.b));
    float wheel=1.-smoothstep(.34,.48,length(vec2(abs(vMisc.z)-1.34,vMisc.y-.34)));
    float m=max(smoothstep(.025,.13,pig),smoothstep(.21,.54,peak))*(1.-wheel);
    t=mix(t,mix(vec3(dot(t,vec3(.3,.6,.1))),vInst*(.12+peak*1.04),m),1.-lamp);
  }
  c=mix(t*uCond*light,vRefl,clamp(vUvF.z*.3+.03,0.,.6))+vec3(1.,.05,.02)*lamp*(vMisc.w*3.+uFog.w*.8);
#else
  c=light;
#ifdef CUTOUT
  if(vKind==K_LEAVES){
    if(texture(uMask,vUvF.xyz).r<.42)discard;
    c*=lin(texture(uTex,vUvF.xyz).rgb);
  }
#else
  if(vMisc.x>0.)c=mix(c,vKind==K_METAL?vRefl*(light*2.+.15):vRefl,clamp(vMisc.y*vMisc.x+.1*vMisc.x,0.,.85));
  if(vKind==K_TAIL)c+=vec3(1.,.04,.02)*(.12+vMisc.z*2.5+uFog.w*.6);
  else if(vKind==K_HEAD)c+=vec3(.9,.95,1.)*(.15+uFog.w*2.5);
  else if(vKind==K_LAMP)c+=vec3(1.,.62,.22)*(.1+uFog.w*4.);
  else if(vKind==K_UNLIT)c+=vInst*.35;
  else if(vKind==K_GLOW){o=vec4(mix(sqrt(vInst),uFogOut,vUvF.w*.6),1.);return;}
#endif
#endif
  o=vec4(mix(tonemap(c),uFogOut,vUvF.w),1.);
}`;

const DEPTH_VS = `
layout(location=0) in vec3 aPos;
layout(location=1) in vec2 aUv;
layout(location=4) in vec4 aCol;
uniform mat4 uViewProj;
#ifdef INSTANCED
layout(location=5) in vec4 iPos;
layout(location=6) in vec4 iCol;
out vec3 vCut;
#endif
void main(){
  vec3 p=aPos;
#ifdef INSTANCED
  p*=iCol.a;float c=cos(iPos.w),s=sin(iPos.w);
  p.xz=mat2(c,-s,s,c)*p.xz;p+=iPos.xyz;
  vCut=vec3(aUv,int(aCol.a*255.+.5)==K_LEAVES?1.:0.);
#endif
  gl_Position=uViewProj*vec4(p,1.);
}`;
const DEPTH_FS = `
#ifdef INSTANCED
in vec3 vCut;uniform sampler2DArray uMask;
#endif
void main(){
#ifdef INSTANCED
  if(vCut.z>.5&&texture(uMask,vec3(vCut.xy,${L.leaves}.)).r<.42)discard;
#endif
}`;

// ---------- skinned characters ----------
const SKIN_VS = `
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aNrm;
layout(location=2) in vec2 aUv;
layout(location=3) in vec4 aJoint;
layout(location=4) in vec4 aWeight;
uniform vec3 uMin,uSize;
uniform vec4 uBones[66];
uniform vec4 uPlace;  // x,y,z,yaw
uniform vec4 uPose;   // scale, mouth drop, fall angle, fill
#define uFill uPose.w
out vec2 vUv;out vec3 vAmb;out vec3 vSun;out vec3 vShadow;out float vFog;
void main(){
  vec3 p=uMin+aPos*uSize;
  p.y-=aNrm.w*uPose.y;p.z-=aNrm.w*uPose.y*.16;
  vec4 h=vec4(p,1.);
  ivec4 j=ivec4(aJoint)*3;
  vec4 r0=uBones[j.x]*aWeight.x+uBones[j.y]*aWeight.y+uBones[j.z]*aWeight.z+uBones[j.w]*aWeight.w;
  vec4 r1=uBones[j.x+1]*aWeight.x+uBones[j.y+1]*aWeight.y+uBones[j.z+1]*aWeight.z+uBones[j.w+1]*aWeight.w;
  vec4 r2=uBones[j.x+2]*aWeight.x+uBones[j.y+2]*aWeight.y+uBones[j.z+2]*aWeight.z+uBones[j.w+2]*aWeight.w;
  vec3 q=vec3(dot(r0,h),dot(r1,h),dot(r2,h))*uPose.x;
  vec3 n=normalize(vec3(dot(r0.xyz,aNrm.xyz),dot(r1.xyz,aNrm.xyz),dot(r2.xyz,aNrm.xyz)));
  if(uPose.z!=0.){float c=cos(uPose.z),s=sin(uPose.z);mat2 F=mat2(c,s,-s,c);q.yz=F*q.yz;n.yz=F*n.yz;q.y+=.12*abs(s);}
  float c=cos(uPlace.w),s=sin(uPlace.w);mat2 R=mat2(c,-s,s,c);
  q.xz=R*q.xz;n.xz=R*n.xz;q+=uPlace.xyz;
  vUv=aUv;
  vAmb=(ambient(n)*1.5+localLight(q)+uFill)*uFog.z;
  vSun=uSun*clamp(dot(n,uLight)*.7+.3,0.,1.)*.7*uFog.z;
  vShadow=(uShadowMat*vec4(q+n*.1,1.)).xyz;
  vFog=fogAt(q);
  gl_Position=uViewProj*vec4(q,1.);
}`;
const SKIN_FS = `
in vec2 vUv;in vec3 vAmb;in vec3 vSun;in vec3 vShadow;in float vFog;
uniform sampler2D uAtlas;uniform float uCut;
out vec4 o;
void main(){
  vec4 t=texture(uAtlas,vUv);
  if(t.a<uCut)discard;
  vec3 c=lin(t.rgb)*(vAmb+vSun*shadowAt(vShadow));
  o=vec4(tonemap(mix(c,uFogCol*uFog.z,vFog)),1.);
}`;

// ---------- sky ----------
// The smooth gradient is evaluated on a coarse screen grid; only clouds and
// the sun and moon discs are resolved per pixel.
export const SKY_GRID = 12;
const SKY_VS = `
uniform mat4 uInvView;
uniform vec3 uSunPath;
uniform vec2 uSky; // gold, cover
out vec3 vRay;out vec3 vSky;out vec3 vCloud;out vec3 vGlow;
void main(){
  int cell=gl_VertexID/6,k=gl_VertexID%6;
  vec2 q=vec2(cell%${SKY_GRID},cell/${SKY_GRID})+vec2(k==1||k==2||k==4?1:0,k==2||k==4||k==5?1:0);
  vec2 p=q/${SKY_GRID}.*2.-1.;
  vec3 d=normalize((uInvView*vec4(p,1.,1.)).xyz);
  vRay=d;
  float day=uEnv.z,gold=uSky.x,cover=uSky.y,h=max(d.y,0.);
  float mu=dot(d,uSunPath),f=max(mu,0.),f2=f*f,f4=f2*f2,f8=f4*f4,f16=f8*f8,f64=f16*f16*f16*f16;
  float mf=max(-mu,0.),m2=mf*mf,m16=m2*m2;m16*=m16;m16*=m16;
  float above=smoothstep(-.16,.1,uSunPath.y),moon=smoothstep(-.08,.14,-uSunPath.y);
  float twi=clamp(gold*(1.-day*.55)+1.1*day*(1.-day),0.,1.);
  vec3 zen=mix(mix(vec3(.0025,.006,.022),vec3(.085,.225,.52),day),vec3(.032,.068,.195),twi*(1.-day*.7)*.65);
  vec3 mid=mix(mix(vec3(.010,.021,.052),vec3(.27,.49,.79),day),vec3(.14,.19,.37),twi*.62);
  vec3 glow=vec3(.022,.036,.068)*moon*(1.-day)*(.28+.72*m2);
  vec3 sky=mix(mid+glow,zen+glow*.45,1.-exp(-h*2.8));
  sky=mix(sky,uFogCol,clamp(exp(-h*5.8)*.55+exp(-h*16.)*.45,0.,1.));
  float ah=smoothstep(-.06,.02,d.y);
  sky=mix(sky,vec3(.68,.30,.44),smoothstep(.015,.14,h)*exp(-h*4.2)*(.28+.72*mf)*gold*.3);
  sky=mix(sky,mix(vec3(.78,.26,.34),vec3(.98,.38,.16),f),clamp(exp(-h*3.8)*(.16+.84*f2)*gold*ah*.68,0.,.85));
  sky=mix(sky,mix(vec3(.98,.34,.11),vec3(1.,.74,.36),f2*(.35+.65*above)),clamp(exp(-h*10.5)*(.14+.86*(.55*f+.45*f4))*gold*ah*.78,0.,.9));
  sky+=vec3(1.,.68,.3)*exp(-h*18.)*f8*gold*(.35+.65*above)*ah*.52;
  vec3 cc=mix(vec3(.032,.046,.084)+vec3(.16,.23,.36)*moon*(.22+.78*m2),vec3(.95,.97,1.),day);
  vec3 cs=mix(mix(vec3(.09,.08,.17),vec3(.42,.26,.35),day),mix(vec3(.88,.30,.32),vec3(1.,.68,.3),.35*f+.65*f2),clamp(.6+.2*f+.32*f4,0.,1.)*(.35+.65*above));
  cc=mix(cc,cs,gold*.86)+mix(vec3(1.,.96,.88),vec3(1.,.62,.24),gold)*f8*(.35+.55*gold)*(.25+.75*day)*above*.8;
  float hv=smoothstep(-.018,.028,d.y);
  vec3 halo=(vec3(1.,.85,.6)*f64*.58+mix(vec3(1.,.92,.78),vec3(1.,.48,.18),gold)*f16*(.14+.18*gold))*(1.-.62*cover)*hv;
  halo+=vec3(.66,.78,.96)*m16*.15*(1.-smoothstep(.18,.96,day))*hv;
  vec3 stratus=uFogCol*mix(1.,.68,smoothstep(0.,.42,h));
  vSky=mix(sky+halo,stratus,cover)*uFog.z;
  vCloud=mix(cc+halo*.6,stratus,cover)*uFog.z;
  vGlow=vec3(smoothstep(.015,.22,h)*.82*(1.-cover*.7),hv,0.);
  gl_Position=vec4(p,1.,1.);
}`;
const SKY_FS = `
in vec3 vRay;in vec3 vSky;in vec3 vCloud;in vec3 vGlow;
uniform sampler2D uClouds;
uniform vec3 uSunPath;
uniform vec2 uSky;
out vec4 o;
void main(){
  vec3 d=normalize(vRay);
  float h=max(d.y,0.);
  vec2 uv=vec2(fract(.5-atan(d.z,d.x)/6.2831853),clamp(1.-asin(min(h,1.))/1.5707963,0.,.995));
  float cl=textureLod(uClouds,uv,0.).g;
  vec3 sky=mix(vSky,vCloud*(.55+.45*cl),cl*vGlow.x);
  float mu=dot(d,uSunPath);
  sky+=vec3(5.,4.4,3.6)*smoothstep(.9997,.9999,mu)*(1.-.82*cl)*(1.-.92*uSky.y)*vGlow.y;
#ifdef NIGHT
  vec2 g=d.xz/(1.+h)*160.;
  float r=hash(floor(g));
  float star=step(.975,r)*(1.-smoothstep(0.,.18,length(fract(g)-.5)));
  sky+=vec3(.8,.88,1.)*star*(r-.975)*40.*(1.-uEnv.z)*(1.-cl)*smoothstep(.03,.3,h)*(1.-uSky.y);
  sky=mix(sky,vec3(1.05,1.07,1.12),smoothstep(.99975,.99982,-mu)*(1.-uEnv.z)*vGlow.y*(1.-.85*cl));
#endif
  o=vec4(tonemap(sky),1.);
}`;

// ---------- water ----------
const WATER_VS = `
layout(location=0) in vec3 aPos;
out vec3 vWorld;
void main(){vWorld=vec3(aPos.x,0.,aPos.z);gl_Position=uViewProj*vec4(vWorld,1.);}`;
const WATER_FS = `
in vec3 vWorld;
uniform sampler2DArray uTex;
out vec4 o;
void main(){
  vec2 p=vWorld.xz;float t=uEnv.x,day=uEnv.z;
  vec3 tc=uEye-vWorld;float dist=length(tc);vec3 V=tc/dist;
  vec2 a=texture(uTex,vec3(p*.045+vec2(t*.012,t*.008),L_NOISE)).gb-.5;
  vec2 b=texture(uTex,vec3(p*.13-vec2(t*.02,-t*.015),L_NOISE)).bg-.5;
  float fade=mix(1.,.25,smoothstep(40.,420.,dist));
  vec3 N=normalize(vec3((a.x+b.x)*.14*fade,1.,(a.y+b.y)*.14*fade));
  float ndv=max(dot(N,V),.001),fr=.025+.975*pow(1.-ndv,4.6);
  vec3 base=mix(mix(vec3(.012,.032,.055),vec3(.032,.105,.145),day),mix(vec3(.022,.055,.082),vec3(.068,.185,.225),day),.5+.3*a.x);
  vec3 R=reflect(-V,N);
  vec3 refl=mix(uFogCol*.85,mix(vec3(.08,.12,.25),vec3(.47,.68,.94),day)*(.3+.7*day),pow(clamp(R.y*1.45,0.,1.),.65));
  float sp=max(dot(R,uLight),0.);
  vec3 c=mix(base,refl,clamp(fr*.75+.06,0.,.8))+uSun*(pow(sp,220.)*2.+pow(sp,28.)*.15);
  o=vec4(tonemap(mix(c,uFogCol,smoothstep(uFog.x,uFog.y,dist))*uFog.z),1.);
}`;

// ---------- effects: blobs, glows, ribbons, billboards ----------
const FX_VS = `
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 iA; // x,y,z,mode
layout(location=2) in vec4 iB; // half width, half length, yaw, alpha
layout(location=3) in vec4 iC; // r,g,b, shape
uniform vec3 uRight,uUp;
out vec2 vQ;out vec4 vC;flat out vec2 vMode;out float vFog;
void main(){
  vec3 p=iA.xyz;int mode=int(iA.w+.5);
  vQ=aCorner;
  if(mode==0){ // flat on the ground
    float c=cos(iB.z),s=sin(iB.z);vec2 q=aCorner*iB.xy;
    p.xz+=vec2(q.x*c+q.y*s,-q.x*s+q.y*c);
  }else if(mode==1){ // camera facing
    p+=uRight*aCorner.x*iB.x+uUp*aCorner.y*iB.y;
  }else{ // upright, fixed yaw or cylindrical billboard
    vec3 r=mode==2?vec3(cos(iB.z),0.,-sin(iB.z)):normalize(vec3(uRight.x,0.,uRight.z));
    p+=r*aCorner.x*iB.x+vec3(0.,aCorner.y*iB.y,0.);
  }
  vC=vec4(iC.rgb,iB.w);vMode=vec2(iA.w,iC.a);vFog=fogAt(p);
  gl_Position=uViewProj*vec4(p,1.);
}`;
const FX_FS = `
in vec2 vQ;in vec4 vC;flat in vec2 vMode;in float vFog;
uniform sampler2D uLabels;
out vec4 o;
void main(){
  int s=int(vMode.y+.5);float a=vC.a;vec3 c=vC.rgb;
  if(s==0){float d=length(vQ);a*=1.-smoothstep(.35,1.,d);}                       // soft blob
  else if(s==1){float d=length(vQ);a*=max(0.,1.-d);a*=a;}                         // glow
  else if(s==2){float d=length(vQ);a*=smoothstep(.86,.9,d)*(1.-smoothstep(.97,1.,d));} // ring
  else if(s==3){o=vec4(c,a*(1.-smoothstep(.5,1.,abs(vQ.x))));return;}                                  // beam
  else if(s==4){vec2 q=abs(vQ);a*=1.-smoothstep(.5,1.,max(q.x,q.y)*.7+length(q)*.3);} // car shadow
  else if(s==5){float d=length(vQ);a*=smoothstep(.6,.64,d)*(1.-smoothstep(.96,1.,d));} // wide ring
  else if(s>=10){                                                                  // text label
    float i=vMode.y-10.;vec2 cell=vec2(mod(i,2.),floor(i/2.));
    vec4 t=texture(uLabels,(cell+vec2(vQ.x*.5+.5,.5-vQ.y*.5))/vec2(2.,16.));
    c=t.rgb*vC.rgb;a*=t.a;
  }
  if(a<.004)discard;
  o=vec4(c,a*(1.-vFog));
}`;

const LINE_VS = `
layout(location=0) in vec3 aPos;
out float vFog;
void main(){vFog=fogAt(aPos);gl_Position=uViewProj*vec4(aPos,1.);}`;
const LINE_FS = `
in float vFog;uniform vec4 uColor;out vec4 o;
void main(){o=vec4(uColor.rgb,uColor.a*(1.-vFog));}`;

const RAIN_VS = `
layout(location=0) in vec4 aDrop;
uniform float uFall;
out float vA;
void main(){
  vec3 box=vec3(32.,14.,32.);
  vec3 p=aDrop.xyz*box;
  p.x+=uFall*.12;
  p=mod(p-uEye,box)-box*.5+uEye;p.y=mod(aDrop.y*14.-uFall*(.85+.3*fract(aDrop.x*91.7)),14.);
  p+=vec3(.03,-.55,0.)*aDrop.w;
  vA=(1.-smoothstep(6.,16.,distance(p.xz,uEye.xz)))*smoothstep(.8,2.,distance(p,uEye));
  gl_Position=uViewProj*vec4(p,1.);
}`;
const RAIN_FS = `in float vA;uniform vec4 uColor;out vec4 o;void main(){o=vec4(uColor.rgb,uColor.a*vA);}`;

// ---------- cockpit ----------
const CABIN_VS = `
layout(location=0) in vec3 aPos;
layout(location=1) in vec2 aUv;
layout(location=2) in vec4 aNrm;
layout(location=3) in float aLayer;
layout(location=4) in vec4 aCol;
uniform mat4 uProj,uModel,uWheel;
uniform vec3 uSunLocal,uSun,uAmb;
uniform float uNight,uExposure;
out vec3 vCol;out vec3 vLocal;out vec2 vUv;flat out int vKind;
void main(){
  vec4 p=vec4(aPos,1.);vec3 n=aNrm.xyz;
  if(aLayer>.5){p=uWheel*p;n=mat3(uWheel)*n;}
  vKind=int(aCol.a*255.+.5);vLocal=p.xyz;vUv=aUv;
  vec3 alb=aCol.rgb*aCol.rgb;
  if(dot(n,-p.xyz)<0.)n=-n;
  float sky=.55+.45*n.y;
  float sun=max(dot(n,uSunLocal),0.)*.35;
  vec3 l=uAmb*sky*1.5+uSun*sun;
  if(vKind==K_METAL)l+=uAmb*pow(max(reflect(normalize(p.xyz),n).y,0.),3.)*1.5;
  // Dashboard screens spill a little light at night.
  vec3 d=p.xyz-vec3(.36,-.3,-.7);
  l+=vec3(.25,.35,.5)*uNight*.5/(1.+dot(d,d)*12.);
  vec3 c=(vKind==K_GLOW?alb*(.5+uNight*1.5):alb*l+alb*.04)*uExposure*1.6667;
  vCol=sqrt(clamp((c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14),0.,1.));
  gl_Position=uProj*uModel*p;
}`;
const CABIN_FS = `
in vec3 vCol;in vec3 vLocal;in vec2 vUv;flat in int vKind;
uniform sampler2D uScreen,uMirror;
out vec4 o;
void main(){
  if(vKind==K_SIGN){o=vec4(texture(uScreen,vUv).rgb,1.);return;}
  if(vKind==K_UNLIT){o=vec4(texture(uMirror,vUv).rgb*.82,1.);return;}
  vec3 c=vCol;
#ifndef LITE
  if(vKind==K_PAINT){float g=sin((vLocal.y+vLocal.z*.3)*420.+sin(vLocal.x*9.+vLocal.z*7.)*2.5);c*=.95+.06*g;}
#endif
  o=vec4(c,1.);
}`;

// ---------- post ----------
const POST_VS = `out vec2 vUv;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);vUv=p;gl_Position=vec4(p*2.-1.,0.,1.);}`;
const POST_FS = `
in vec2 vUv;uniform sampler2D uScene;uniform vec3 uPost; // vignette, grade, bloom
out vec4 o;
void main(){
  vec3 c=texture(uScene,vUv).rgb;
  if(uPost.z>0.){
    vec3 b=textureLod(uScene,vUv,3.).rgb*.5+textureLod(uScene,vUv,5.).rgb*.5;
    c+=max(b-.55,0.)*uPost.z;
  }
  float l=dot(c,vec3(.299,.587,.114));
  c=mix(vec3(l),c,1.+.08*uPost.y);
  c=mix(c,c*c*(3.-2.*c),.18*uPost.y);
  vec2 q=vUv-.5;
  c*=1.-uPost.x*smoothstep(.25,.85,length(q*vec2(1.,.85)));
  o=vec4(c,1.);
}`;

const build = (src, flags, pre) => HEAD + flags.map((f) => `#define ${f}\n`).join('') + defs + pre + src;
export const SHADERS = {
  world: (f = []) => [build(WORLD_VS, f, COMMON), build(WORLD_FS, f, COMMON + SHADOW)],
  ground: (f = []) => [build(GROUND_VS, f, COMMON), build(GROUND_FS, f, COMMON + SHADOW)],
  build: (f = []) => [build(STATIC_VS, f, COMMON), build(STATIC_FS, f, COMMON + SHADOW)],
  depth: (f = []) => [build(DEPTH_VS, f, ''), build(DEPTH_FS, f, '')],
  skin: (f = []) => [build(SKIN_VS, f, COMMON), build(SKIN_FS, f, COMMON + SHADOW)],
  sky: (f = []) => [build(SKY_VS, f, COMMON), build(SKY_FS, f, COMMON + SHADOW)],
  water: () => [build(WATER_VS, [], COMMON), build(WATER_FS, [], COMMON)],
  fx: () => [build(FX_VS, [], COMMON), build(FX_FS, [], COMMON)],
  line: () => [build(LINE_VS, [], COMMON), build(LINE_FS, [], COMMON)],
  rain: () => [build(RAIN_VS, [], COMMON), build(RAIN_FS, [], COMMON)],
  cabin: (f = []) => [build(CABIN_VS, f, ''), build(CABIN_FS, f, '')],
  post: () => [build(POST_VS, [], ''), build(POST_FS, [], '')],
};

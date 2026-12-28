import {CustomBlending,SrcAlphaFactor,OneMinusSrcAlphaFactor,ZeroFactor,OneFactor} from './vendor/three.module.js';

// Leave the last film of moisture to the asphalt's existing environment map.
const DRY_LIMIT=.08;
export function reflectionStrength(wet){
 const t=Math.max(0,Math.min(1,(wet-DRY_LIMIT)/(1-DRY_LIMIT)));
 return t*t*(3-2*t);
}

// Decals and rain shade the surface without replacing it. Use normal RGB
// blending but keep destination alpha intact, even under overlapping draws.
// NormalBlending would add source opacity to the signed puddle mask.
export const roadOverlay={
 transparent:true,depthWrite:false,blending:CustomBlending,
 blendSrc:SrcAlphaFactor,blendDst:OneMinusSrcAlphaFactor,
 blendSrcAlpha:ZeroFactor,blendDstAlpha:OneFactor
};

// Smoke and thin wires obscure part of the view. Scale the signed mask by
// the fraction we can still see and reconstruct the road from its own depth.
export const translucentForeground={...roadOverlay,blendDstAlpha:OneMinusSrcAlphaFactor};

// Reserve negative alpha in the linear HDR target for asphalt only.
// Direct output and the rear mirror need only the original RGB.
export const roadMask=`
#include <opaque_fragment>
#ifndef TONE_MAPPING
 if(wet>${DRY_LIMIT}){
  float pool=1.0-smoothstep(.24,.68,rPatch+.23*(rMicro-.5));
  gl_FragColor.a=-(.22+.78*pool)*(.76+.24*rMicro);
 }
#endif`;

export const wetReflections=`
uniform mat4 viewToWorld;
uniform float wetStrength;

// March in projected space. Reciprocal view depth interpolates linearly
// here, including for steep views down from the chase camera.
float depthGap(vec3 point){
 float z=texture2D(depthTex,point.xy).r*2.0-1.0;
 return inverseProjection[2].w*z+inverseProjection[3].w-point.z;
}
vec3 reflectStreet(vec3 base,vec3 origin,vec3 incident,vec2 uv,float pool){
 vec3 upView=vec3(viewToWorld[0].y,viewToWorld[1].y,viewToWorld[2].y);
 float cosine=clamp(-dot(incident,upView),0.0,1.0);
 vec3 ray=reflect(incident,upView);
 vec3 endPoint=origin+ray*60.0;
 if(ray.z>=0.0||cosine<=0.0)return base;
 vec2 scale=vec2(inverseProjection[0].x,inverseProjection[1].y);
 vec3 start=vec3(uv,-1.0/origin.z);
 vec3 endUV=vec3(.5-.5*endPoint.xy/(endPoint.z*scale),-1.0/endPoint.z);
 bool high=quality>.75;
 // Clip before stepping so even the last interval can find an on-screen hit.
 vec3 span=endUV-start;
 vec2 border=mix(uv,1.0-uv,step(vec2(0.0),span.xy))/max(abs(span.xy),vec2(.00001));
 float steps=high?20.0:10.0;
 vec3 stride=span*min(1.0,min(border.x,border.y))/steps;
 vec3 p=start;
 for(int i=0;i<20;i++){
  if(float(i)>=steps)break;
  p+=stride;
  float gap=depthGap(p);
  if(gap>=0.0){
   // Refine the first crossing. Reject jumps onto an unrelated foreground
   // silhouette instead of dragging it across the pavement.
   for(int j=0;j<4;j++){
    stride*=.5;
    float mid=depthGap(p-stride);
    if(mid>=0.0){p-=stride;gap=mid;}
   }
   float separation=gap/(p.z*(p.z+gap));
   // At grazing angles one final substep can span several metres.
   float tolerance=abs(stride.z)/(p.z*p.z);
   float trust=1.0-smoothstep(.12+tolerance,.45+.035/p.z+tolerance,separation);
   vec2 margin=min(p.xy,1.0-p.xy);
   trust*=smoothstep(.0,.065,min(margin.x,margin.y));
   vec3 hit=vec3((p.xy*2.0-1.0)*scale,-1.0)/p.z;
   trust*=1.0-smoothstep(32.0,58.0,length(hit));
   trust*=smoothstep(0.0,.15,-ray.z);
   float grazing=1.0-cosine;
   float fresnel=.20+.76*grazing*grazing*grazing;
   // Fixed footprint, softer across rough aggregate. No temporal jitter.
   vec2 blur=vec2(.85,1.6)*mix(3.0,1.0,pool)/resolution;
   // Small world-locked undulations break up straight window edges.
   vec2 road=(viewToWorld*vec4(origin,1.0)).xz;
   vec2 ripple=sin(vec2(dot(road,vec2(8.0,17.0)),dot(road,vec2(21.0,-12.0))));
   p.xy+=.65*blur*ripple*(1.0-smoothstep(4.0,14.0,-origin.z));
   vec3 reflected=texture2D(colorTex,p.xy).rgb*.4;
   reflected+=.15*(texture2D(colorTex,p.xy+blur).rgb+texture2D(colorTex,p.xy-blur).rgb
                  +texture2D(colorTex,p.xy+vec2(blur.x,-blur.y)).rgb
                  +texture2D(colorTex,p.xy+vec2(-blur.x,blur.y)).rgb);
   return mix(base,reflected*.88,wetStrength*pool*fresnel*trust);
  }
 }
 return base;
}`;

import {surfaceTextures} from './surface-textures.js';
import {addOpenCity} from './opencities.js';
import {shopMaterial,fasciaPanel} from './shopfronts.js';
import * as T from './vendor/three.module.js';
const S=1/1.5;

function sphereAt(positions,x,y,z){
 let radiusSq=0;
 for(let i=0;i<positions.length;i+=3){
  const dx=x-positions[i],dy=y-positions[i+1],dz=z-positions[i+2];
  radiusSq=Math.max(radiusSq,dx*dx+dy*dy+dz*dz);
 }
 return new T.Sphere(new T.Vector3(x,y,z),Math.sqrt(radiusSq));
}

// Expand the flat triangle colors alongside normals and position bounds.
function finishBatch(geometry,positions,triangleColors,collidable){
 const normals=new Float32Array(positions.length),colors=new Float32Array(positions.length);
 const round=Math.fround;
 let minX=Infinity,minY=Infinity,minZ=Infinity,maxX=-Infinity,maxY=-Infinity,maxZ=-Infinity;
 for(let i=0,face=0;i<positions.length;i+=9,face++){
  const {r,g,b}=triangleColors[face];
  colors[i]=colors[i+3]=colors[i+6]=r;
  colors[i+1]=colors[i+4]=colors[i+7]=g;
  colors[i+2]=colors[i+5]=colors[i+8]=b;
  const px=positions[i],py=positions[i+1],pz=positions[i+2];
  const bx=positions[i+3],by=positions[i+4],bz=positions[i+5];
  const qx=positions[i+6],qy=positions[i+7],qz=positions[i+8];
  minX=Math.min(minX,px,bx,qx);minY=Math.min(minY,py,by,qy);minZ=Math.min(minZ,pz,bz,qz);
  maxX=Math.max(maxX,px,bx,qx);maxY=Math.max(maxY,py,by,qy);maxZ=Math.max(maxZ,pz,bz,qz);
  const cx=qx-bx,cy=qy-by,cz=qz-bz;
  const ax=px-bx,ay=py-by,az=pz-bz;
  // Round the cross product as Three does when storing it before normalization.
  const x=round(cy*az-cz*ay),y=round(cz*ax-cx*az),z=round(cx*ay-cy*ax);
  const scale=1/(Math.sqrt(x*x+y*y+z*z)||1);
  normals[i]=normals[i+3]=normals[i+6]=x*scale;
  normals[i+1]=normals[i+4]=normals[i+7]=y*scale;
  normals[i+2]=normals[i+5]=normals[i+8]=z*scale;
 }
 geometry.setAttribute('color',new T.BufferAttribute(colors,3));
 geometry.setAttribute('normal',new T.BufferAttribute(normals,3));
 if(collidable)geometry.boundingBox=new T.Box3(new T.Vector3(minX,minY,minZ),new T.Vector3(maxX,maxY,maxZ));
 geometry.boundingSphere=sphereAt(positions,(minX+maxX)*.5,(minY+maxY)*.5,(minZ+maxZ)*.5);
}

function makeRoofTexture(renderer){
 const c=document.createElement('canvas');c.width=c.height=256;const ctx=c.getContext('2d');
 ctx.fillStyle='#4a4e52';ctx.fillRect(0,0,256,256);
 let seed=701;const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};
 for(let y=0;y<256;y+=32){ctx.fillStyle='rgba(20,24,28,0.28)';ctx.fillRect(0,y,256,2);ctx.fillStyle='rgba(255,255,255,0.06)';ctx.fillRect(0,y+2,256,1);}
 for(let i=0;i<4200;i++){
  const x=rnd()*256,y=rnd()*256,v=52+Math.floor(rnd()*46);
  ctx.fillStyle=`rgba(${v},${v+2},${v+4},0.35)`;ctx.fillRect(x,y,2,2);
 }
 const tex=new T.CanvasTexture(c);
 tex.colorSpace=T.SRGBColorSpace;tex.wrapS=tex.wrapT=T.RepeatWrapping;
 tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
 return tex;
}

// Fall River ashlar granite block masonry texture (warm gray-buff granite courses with mortar & feldspar grain)
function makeGraniteTexture(renderer){
 const c=document.createElement('canvas');c.width=c.height=512;const ctx=c.getContext('2d');
 ctx.fillStyle='#9e998c';ctx.fillRect(0,0,512,512);
 let seed=1871;const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};
 const rowH=32;
 for(let row=0;row<512/rowH;row++){
  const y=row*rowH;
  let x=(row%2)*42-42;
  while(x<512){
   const bw=62+Math.floor(rnd()*46);
   const base=148+Math.floor((rnd()-0.5)*30);
   const warm=Math.floor((rnd()-0.45)*14);
   ctx.fillStyle=`rgb(${base+warm+4},${base+warm},${base-6})`;
   ctx.fillRect(x+2,y+2,bw-3,rowH-3);
   ctx.fillStyle='rgba(255,252,244,0.16)';ctx.fillRect(x+2,y+2,bw-3,2);
   ctx.fillStyle='rgba(38,35,30,0.22)';ctx.fillRect(x+2,y+rowH-3,bw-3,2);
   ctx.fillStyle='#6d685d';ctx.fillRect(x,y,2,rowH);
   x+=bw;
  }
  ctx.fillStyle='#676359';ctx.fillRect(0,y,512,2);
 }
 for(let i=0;i<9000;i++){
  const px=rnd()*512,py=rnd()*512,v=rnd();
  ctx.fillStyle=v>0.65?'rgba(245,238,225,0.22)':v<0.3?'rgba(45,42,38,0.22)':'rgba(175,152,138,0.16)';
  ctx.fillRect(px,py,2,2);
 }
 const tex=new T.CanvasTexture(c);
 tex.colorSpace=T.SRGBColorSpace;tex.wrapS=tex.wrapT=T.RepeatWrapping;
 tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
 return tex;
}

// New England narrow clapboard siding texture
function makeSidingTexture(renderer){
 const c=document.createElement('canvas');c.width=c.height=256;const ctx=c.getContext('2d');
 ctx.fillStyle='#e2e0d6';ctx.fillRect(0,0,256,256);
 let seed=3109;const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};
 for(let y=0;y<256;y+=16){
  const g=ctx.createLinearGradient(0,y,0,y+16);
  g.addColorStop(0,'#f0eee6');g.addColorStop(0.78,'#d7d5cb');g.addColorStop(1,'#848379');
  ctx.fillStyle=g;ctx.fillRect(0,y,256,16);
  ctx.fillStyle='rgba(35,36,32,0.42)';ctx.fillRect(0,y+14,256,2);
 }
 for(let i=0;i<1800;i++){
  ctx.fillStyle=`rgba(60,58,52,${0.04+rnd()*0.06})`;
  ctx.fillRect(rnd()*256,rnd()*256,12+rnd()*24,1);
 }
 const tex=new T.CanvasTexture(c);
 tex.colorSpace=T.SRGBColorSpace;tex.wrapS=tex.wrapT=T.RepeatWrapping;
 tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
 return tex;
}

export function addArchitecture(scene,renderer,geo=window.Geo,sites=null,tex=surfaceTextures(renderer)){
 // These meshes are installed synchronously and never move relative to the city.
 // A plain Object3D keeps their traversal and renderer group order unchanged.
 const root=new T.Object3D();
 root.name='Static architecture';
 root.matrixAutoUpdate=false;
 root.matrixWorldNeedsUpdate=true;
 root.updateMatrixWorld=function(force){
  if(force||this.matrixWorldNeedsUpdate)T.Object3D.prototype.updateMatrixWorld.call(this,force);
 };
 scene.add(root);

 const Geo=geo,openCity=Boolean(Geo.data.upper);
 // OpenCities batches use their own façades, plus the shared stone, glass and roof.
 const brick=openCity?null:tex('brick-color.jpg'),normal=openCity?null:tex('brick-normal.jpg',false);
 const concrete=tex('concrete-color.jpg'),sidewalkNorm=tex('sidewalk-normal.jpg',false);
 const stores=tex('storefronts.jpg');
 const roofTex=makeRoofTexture(renderer);
 const graniteTex=openCity?null:makeGraniteTexture(renderer);
 const sidingTex=openCity?null:makeSidingTexture(renderer);

 // World-space architectural weathering: kills brick/siding repetition, adds sidewalk-level
 // splash/grime darkening and subtle masonry roughness variation.
 function addWeathering(m,grimeStrength=.24,macroStrength=.16,isStone=false){
  m.onBeforeCompile=shader=>{
   shader.vertexShader=shader.vertexShader
    .replace('#include <common>','#include <common>\nvarying vec3 vArchPos;\nvarying vec3 vArchNrm;')
    .replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvArchPos=(modelMatrix*vec4(transformed,1.0)).xyz;\nvArchNrm=normalize(mat3(modelMatrix)*objectNormal);');
   shader.fragmentShader=shader.fragmentShader
    .replace('#include <common>',`#include <common>
varying vec3 vArchPos;
varying vec3 vArchNrm;
float archHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float archNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(archHash(i),archHash(i+vec2(1,0)),f.x),mix(archHash(i+vec2(0,1)),archHash(i+vec2(1,1)),f.x),f.y);}`)
    .replace('#include <map_fragment>',`${isStone?`#ifdef USE_MAP
 vec4 surface=texture2D(map,vMapUv);
 vec4 surfaceFar=texture2D(map,vMapUv*0.23+vec2(0.37,0.19));
 diffuseColor*=mix(vec4(0.86,0.85,0.82,1.0),surface*0.68+surfaceFar*0.32,0.34);
#endif`:`#include <map_fragment>`}
 vec2 w2=vec2(vArchPos.x+vArchPos.z,vArchPos.y);
 float macro=archNoise(w2*0.16)*0.65+archNoise(w2*0.52+4.1)*0.35;
 float stain=archNoise(vec2((vArchPos.x+vArchPos.z)*0.45,vArchPos.y*0.14+2.3));
 float grime=1.0-${grimeStrength.toFixed(3)}*(1.0-smoothstep(0.0,1.45,vArchPos.y))*(0.55+0.45*stain);
 float tone=mix(1.0-${macroStrength.toFixed(3)},1.0+${(macroStrength*0.85).toFixed(3)},macro);
 float streak=0.95+0.05*archNoise(vec2((vArchPos.x+vArchPos.z)*1.8,vArchPos.y*0.18));
 diffuseColor.rgb*=grime*tone*streak;`)
    .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
 float rVar=archNoise(vec2(vArchPos.x+vArchPos.z,vArchPos.y)*0.35);
 roughnessFactor=clamp(roughnessFactor+(rVar-0.5)*0.16+(1.0-smoothstep(0.0,1.2,vArchPos.y))*0.06,0.45,0.99);`);
  };
  // Three caches compiled programs by onBeforeCompile.toString(), which is the
  // same closure for every variant. Key on the constants that change the GLSL so
  // stone keeps its concrete blend and each surface keeps its own grime.
  m.customProgramCacheKey=()=>`arch-weather-${grimeStrength.toFixed(3)}-${macroStrength.toFixed(3)}-${isStone?1:0}`;
  return m;
 }

 // Realistic Street View architectural glass: dark interior depth with blinds/curtains & Fresnel reflection
 function makeGlassMaterial(){
  const g=new T.MeshPhysicalMaterial({color:'#162028',emissive:'#ffffff',emissiveIntensity:0,metalness:.10,roughness:.04,envMapIntensity:2.3,vertexColors:true,side:T.DoubleSide,clearcoat:1,clearcoatRoughness:.03});
  g.onBeforeCompile=shader=>{
   shader.uniforms.stores={value:stores};
   shader.vertexShader=shader.vertexShader
    .replace('#include <common>','#include <common>\nvarying vec2 vStore;\nvarying vec3 vGlassWorld;\nvarying vec3 vGlassNrm;')
    .replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvStore=uv;vGlassWorld=(modelMatrix*vec4(transformed,1.0)).xyz;\nvGlassNrm=normalize(mat3(modelMatrix)*objectNormal);');
   shader.fragmentShader=shader.fragmentShader
    .replace('#include <common>',`#include <common>
uniform sampler2D stores;
varying vec2 vStore;
varying vec3 vGlassWorld;
varying vec3 vGlassNrm;
float gHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float gNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(gHash(i),gHash(i+vec2(1,0)),f.x),mix(gHash(i+vec2(0,1)),gHash(i+vec2(1,1)),f.x),f.y);}`)
    .replace('#include <color_fragment>',`#include <color_fragment>
 vec3 viewDir=normalize(cameraPosition-vGlassWorld);
 vec3 wn=normalize(vGlassNrm);
 if(!gl_FrontFacing)wn=-wn;
 float ndv=clamp(abs(dot(wn,viewDir)),0.0,1.0);
 float fresnel=pow(1.0-ndv,3.4);
 float horiz=abs(wn.x)>abs(wn.z)?vGlassWorld.z:vGlassWorld.x;
 vec2 cellId=floor(vec2(horiz/2.6,vGlassWorld.y/3.1));
 vec2 local=fract(vec2(horiz/2.6,vGlassWorld.y/3.1));
 float rnd=gHash(cellId);
 float rnd2=gHash(cellId+17.3);
 vec2 para=local+vec2(dot(viewDir,vec3(-wn.z,0.0,wn.x)),viewDir.y)*0.18;
 float groundFloor=1.0-smoothstep(3.2,3.9,vGlassWorld.y);
 vec3 roomDark=mix(vec3(0.014,0.018,0.022),vec3(0.048,0.050,0.046),smoothstep(0.18,0.95,para.y));
 float hasBlinds=step(0.46,rnd)*(1.0-groundFloor);
 float blindDrop=mix(0.28,0.78,rnd2);
 float inBlinds=hasBlinds*step(1.0-blindDrop,local.y);
 float slat=0.62+0.38*sin(vGlassWorld.y*72.0);
 vec3 blindCol=mix(vec3(0.16,0.17,0.16),vec3(0.32,0.30,0.26),rnd2)*slat;
 float hasCurtain=step(0.76,rnd2)*(1.0-hasBlinds)*(1.0-groundFloor);
 float curtainMask=hasCurtain*smoothstep(0.20,0.38,abs(local.x-0.5));
 vec3 curtainCol=mix(vec3(0.22,0.20,0.18),vec3(0.14,0.16,0.17),rnd);
 float shopGlow=smoothstep(0.42,0.92,para.y)*(0.25+0.75*rnd);
 vec3 shopHint=mix(vec3(0.015,0.018,0.022),vec3(0.095,0.085,0.068),shopGlow);
 vec3 interior=mix(roomDark,blindCol,inBlinds*0.72);
 interior=mix(interior,curtainCol,curtainMask*0.6);
 interior=mix(interior,shopHint,groundFloor*0.85);
 vec3 reflDir=reflect(-viewDir,wn);
 float skyT=clamp(reflDir.y*1.3+0.15,0.0,1.0);
 float clouds=gNoise(reflDir.xz/(abs(reflDir.y)+0.35)*1.5+vec2(2.1,0.7));
 vec3 reflSky=mix(vec3(0.38,0.48,0.58),vec3(0.18,0.34,0.58),skyT);
 reflSky=mix(reflSky,vec3(0.76,0.78,0.80),smoothstep(0.52,0.84,clouds)*0.55);
 vec3 reflStreet=vec3(0.06,0.065,0.07)*(0.65+0.35*gNoise(vec2(horiz*0.6,reflDir.y*6.0)));
 vec3 envRefl=mix(reflStreet,reflSky,smoothstep(-0.14,0.14,reflDir.y));
 // Stable occupancy per room; blinds and curtains catch the interior light.
 float occupied=step(.64-.22*groundFloor,rnd);
 vec3 bulb=mix(vec3(.98,.46,.16),vec3(.64,.79,1.0),step(.83,rnd2));
 float shade=(1.0-inBlinds*(1.0-.52*slat))*(1.0-.68*curtainMask);
 totalEmissiveRadiance*=bulb*occupied*shade*(.22+.48*rnd2+.42*shopGlow);
 // The lower shop panes carry a negative U. Clamp each view to its own
 // baked room and move the rear wall relative to the fixed window frames.
 if(vStore.x<0.0){
  vec2 packedUV=-vStore;
  vec2 room=floor(packedUV);
  vec2 pane=fract(packedUV);
  vec2 drift=vec2(dot(viewDir,vec3(-wn.z,0.0,wn.x)),viewDir.y);
  vec2 st=clamp(.5+(pane-.5)*.78-.13*drift,.035,.965);
  vec3 shop=texture2D(stores,(room+st)*.5).rgb;
  float bars=1.0-smoothstep(.006,.014,min(abs(pane.x-.5),abs(pane.y-.82)));
  float light=.30+.21*gHash(floor(vGlassWorld.xz*.15));
  interior=mix(shop*light,vec3(.014),bars);
  totalEmissiveRadiance*=shop*(1.0-bars)*2.2;
 }
 float paneTint=0.90+0.14*rnd;
 diffuseColor.rgb=mix(interior,envRefl*vec3(0.88,0.95,1.0),clamp(fresnel*0.58+0.06,0.0,0.68))*paneTint;`);
  };
  return g;
 }

 const mat={
  brick:openCity?null:addWeathering(new T.MeshStandardMaterial({map:brick,normalMap:normal,normalScale:new T.Vector2(.65,.65),color:'#dfd7cf',vertexColors:true,roughness:.92,side:T.DoubleSide}),.26,.18,false),
  granite:openCity?null:addWeathering(new T.MeshStandardMaterial({map:graniteTex,bumpMap:graniteTex,bumpScale:.08,color:'#eae6dc',vertexColors:true,roughness:.91,side:T.DoubleSide}),.26,.16,false),
  stone:addWeathering(new T.MeshStandardMaterial({map:concrete,normalMap:sidewalkNorm,normalScale:new T.Vector2(.28,.28),color:'#ebe8e1',vertexColors:true,roughness:.91,side:T.DoubleSide}),.22,.15,true),
  trim:openCity?null:addWeathering(new T.MeshStandardMaterial({map:concrete,bumpMap:concrete,bumpScale:.032,color:'#eceae3',vertexColors:true,roughness:.87,side:T.DoubleSide}),.16,.11,true),
  glass:makeGlassMaterial(),
  lettering:openCity?null:shopMaterial(),
  roof:addWeathering(new T.MeshStandardMaterial({map:roofTex,bumpMap:roofTex,bumpScale:.06,color:'#d8d8d4',vertexColors:true,roughness:.93,side:T.DoubleSide}),.08,.18,false),
  siding:openCity?null:addWeathering(new T.MeshStandardMaterial({map:sidingTex,bumpMap:sidingTex,bumpScale:.035,vertexColors:true,color:'#ecebe6',roughness:.84,side:T.DoubleSide}),.20,.14,false),
 };

 const batches=new Map(),wallMeshes=[],special=[];let count=0;
 const roofHvac=[],roofSkylight=[],roofPenthouse=[],smokestacks=[],stackCaps=[];
 let propSeed=9109;const pRnd=()=>{propSeed=(propSeed*1664525+1013904223)>>>0;return propSeed/4294967296};

 function b(key,type){let k=key+'|'+type;if(!batches.has(k))batches.set(k,{p:[],uv:[],triangleColors:[],type});return batches.get(k)}
 // Keep each flat color in triangle order. The builder never mutates it.
 // Vertex positions and UVs are still written in draw order.
 function writeTriangle(out,a,b,c,color,u0,v0,u1,v1,u2,v2){
  out.p.push(a[0],a[1],a[2],b[0],b[1],b[2],c[0],c[1],c[2]);
  out.triangleColors.push(color);
  out.uv.push(u0,v0,u1,v1,u2,v2);
 }
 const triangleUV=[[0,0],[1,0],[0,1]];
 function tri(out,a,b,c,color,uv=triangleUV){
  writeTriangle(out,a,b,c,color,uv[0][0],uv[0][1],uv[1][0],uv[1][1],uv[2][0],uv[2][1]);
 }
 function quad(out,a,b,c,d,color,u=1,v=1){
  writeTriangle(out,a,b,c,color,0,0,u,0,u,v);
  writeTriangle(out,a,c,d,color,0,0,u,v,0,v);
 }
 const C=x=>new T.Color(x),stone=C('#d4cab2'),graniteTrim=C('#c2baa6'),creamTrim=C('#ece8dc'),roofColor=C('#4a4e50');
 const awningPalette=[C('#6a292d'),C('#264c3b'),C('#24384e'),C('#363b40'),C('#755c3f'),C('#4b3042')];
 const signBandPalette=[C('#1f312c'),C('#2c2524'),C('#1e2b3c'),C('#382820'),C('#28332c')];

 function edges(p){let area=0;for(let i=0;i<p.length;i++){let a=p[i],e=p[(i+1)%p.length];area+=a[0]*e[1]-e[0]*a[1]}const sign=area>0?1:-1;return p.map((a,i)=>{let e=p[(i+1)%p.length],dx=e[0]-a[0],dz=e[1]-a[1],len=Math.hypot(dx,dz);return{a,e,dx:dx/len,dz:dz/len,nx:dz/len*sign,nz:-dx/len*sign,len}}).filter(e=>e.len>.05)}
 function pt(e,t,y,off=0){return[e.a[0]+e.dx*t+e.nx*off,y,e.a[1]+e.dz*t+e.nz*off]}
 function wall(out,e,bottom,top,col,off=0,uvScale=2){
  const a=pt(e,0,bottom,off),at=pt(e,0,top,off);
  const bt=pt(e,e.len,top,off),b=pt(e,e.len,bottom,off);
  const u=e.len/uvScale,v=(top-bottom)/uvScale;
  writeTriangle(out,a,at,bt,col,0,0,0,v,u,v);
  writeTriangle(out,a,bt,b,col,0,0,u,v,u,0);
 }
 function band(out,e,y,height,col,depth=.16){wall(out,e,y,y+height,col,depth);quad(out,pt(e,0,y+height,0),pt(e,e.len,y+height,0),pt(e,e.len,y+height,depth),pt(e,0,y+height,depth),col);quad(out,pt(e,0,y,depth),pt(e,e.len,y,depth),pt(e,e.len,y,0),pt(e,0,y,0),col)}

 function edgeBox(out,e,t0,t1,y0,y1,d0,d1,col,uvScale=2){
  const f00=pt(e,t0,y0,d1),f10=pt(e,t1,y0,d1),f11=pt(e,t1,y1,d1),f01=pt(e,t0,y1,d1);
  const b00=pt(e,t0,y0,d0),b10=pt(e,t1,y0,d0),b11=pt(e,t1,y1,d0),b01=pt(e,t0,y1,d0);
  const w=(t1-t0)/uvScale,hh=(y1-y0)/uvScale,dd=(d1-d0)/uvScale;
  quad(out,f00,f10,f11,f01,col,w,hh);
  quad(out,b10,b00,b01,b11,col,w,hh);
  quad(out,b00,f00,f01,b01,col,dd,hh);
  quad(out,f10,b10,b11,f11,col,dd,hh);
  quad(out,f01,f11,b11,b01,col,w,dd);
  quad(out,b00,b10,f10,f00,col,w,dd);
 }

 function planeWindow(outs,e,t,y,w,h,col,arched=false,shutters=false,muntins=false,trimCol=stone,store=-1){
  let l=t-w/2,r=t+w/2,off=.075,frame=.11;let points=[];
  if(arched){let base=Math.max(.2,h-w/2);points=[[l,y],[r,y],[r,y+base]];for(let a=0;a<=Math.PI+.001;a+=Math.PI/8)points.push([t+Math.cos(a)*w/2,y+base+Math.sin(a)*w/2]);points.push([l,y])}
  else points=[[l,y],[r,y],[r,y+h],[l,y+h]];
  if(!arched&&w>.25&&h>.25){let reveal=C('#32383c');quad(outs.trim,pt(e,l-.09,y-.07,.052),pt(e,r+.09,y-.07,.052),pt(e,r+.09,y+h+.07,.052),pt(e,l-.09,y+h+.07,.052),reveal)}
  const ps=points.map(v=>new T.Vector2(v[0],v[1]));
  for(const f of T.ShapeUtils.triangulateShape(ps,[])){
   const uv=store<0?undefined:f.map(i=>[
    -(store%2+.01+.98*(ps[i].x-l)/w),
    -(Math.floor(store/2)+.01+.98*(ps[i].y-y)/h)
   ]);
   tri(outs.glass,...f.map(i=>pt(e,ps[i].x,ps[i].y,off)),col,uv);
  }
  for(let i=0;i<points.length-1;i++){let a=points[i],z=points[i+1],dx=z[0]-a[0],dy=z[1]-a[1],len=Math.hypot(dx,dy)||1,nx=-dy/len*frame,ny=dx/len*frame;quad(outs.trim,pt(e,a[0],a[1],.12),pt(e,z[0],z[1],.12),pt(e,z[0]+nx,z[1]+ny,.12),pt(e,a[0]+nx,a[1]+ny,.12),trimCol)}
  quad(outs.trim,pt(e,l-.12,y-.13,.15),pt(e,r+.12,y-.13,.15),pt(e,r+.12,y,.15),pt(e,l-.12,y,.15),trimCol);
  quad(outs.trim,pt(e,l-.12,y,.05),pt(e,r+.12,y,.05),pt(e,r+.12,y,.23),pt(e,l-.12,y,.23),trimCol);
  if(!arched){
   quad(outs.trim,pt(e,l-.11,y+h,.15),pt(e,r+.11,y+h,.15),pt(e,r+.11,y+h+.14,.15),pt(e,l-.11,y+h+.14,.15),trimCol);
  }
  if(muntins){
   const topBar=arched?y+h-w*.38:y+h;
   for(const frac of [.28,.5,.72]){
    const mx=l+w*frac;
    quad(outs.trim,pt(e,mx-.024,y,.14),pt(e,mx+.024,y,.14),pt(e,mx+.024,topBar,.14),pt(e,mx-.024,topBar,.14),trimCol);
   }
   for(const frac of [.25,.5,.75]){
    const my=y+h*frac;
    if(my<topBar)quad(outs.trim,pt(e,l,my-.022,.14),pt(e,r,my-.022,.14),pt(e,r,my+.022,.14),pt(e,l,my+.022,.14),trimCol);
   }
  }else{
   quad(outs.trim,pt(e,t-.035,y,.14),pt(e,t+.035,y,.14),pt(e,t+.035,y+h-(arched?.25:0),.14),pt(e,t-.035,y+h-(arched?.25:0),.14),trimCol);
   quad(outs.trim,pt(e,l,y+h*.48,.14),pt(e,r,y+h*.48,.14),pt(e,r,y+h*.48+.035,.14),pt(e,l,y+h*.48+.035,.14),trimCol);
  }
  if(shutters)for(let side of [-1,1]){let s=t+side*(w/2+.24);quad(outs.trim,pt(e,s-.17,y,.11),pt(e,s+.17,y,.11),pt(e,s+.17,y+h,.11),pt(e,s-.17,y+h,.11),C('#1f3325'))}
 }

 function cap(out,p,y,color){
  const points=p.map(point=>new T.Vector2(...point));
  for(const face of T.ShapeUtils.triangulateShape(points,[])){
   const a=points[face[0]],b=points[face[1]],c=points[face[2]];
   out.p.push(a.x,y,a.y,b.x,y,b.y,c.x,y,c.y);
   out.triangleColors.push(color);
   out.uv.push(a.x/6,a.y/6,b.x/6,b.y/6,c.x/6,c.y/6);
  }
 }

 function textSign(text,x,y,z,angle,w=7){let ca=document.createElement('canvas');ca.width=1024;ca.height=128;let c=ca.getContext('2d');c.fillStyle='#1f352e';c.fillRect(0,0,1024,128);c.strokeStyle='#cfc49b';c.lineWidth=6;c.strokeRect(8,8,1008,112);c.fillStyle='#efe8cf';c.font='600 54px Georgia';c.textAlign='center';c.fillText(text,512,83,960);let tex=new T.CanvasTexture(ca);tex.colorSpace=T.SRGBColorSpace;let m=new T.Mesh(new T.PlaneGeometry(w,w/8),new T.MeshStandardMaterial({map:tex,roughness:.68,side:T.DoubleSide}));m.position.set(x,y,z);m.rotation.y=angle;root.add(m);return m}
 function landmarkBox(w,h,d,color,x,y,z,yaw=0){let m=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color,roughness:.74,metalness:color==='#30413f'?.32:0}));m.position.set(x,y,z);m.rotation.y=yaw;m.castShadow=m.receiveShadow=true;root.add(m);return m}
 function landmarkRoof(r,h,color,x,y,z,yaw=0){let m=new T.Mesh(new T.ConeGeometry(r,h,4),new T.MeshStandardMaterial({color,roughness:.82}));m.position.set(x,y,z);m.rotation.y=yaw+Math.PI/4;m.castShadow=m.receiveShadow=true;root.add(m);return m}
 function landmarkColumn(radius,height,color,x,y,z){let m=new T.Mesh(new T.CylinderGeometry(radius*.82,radius,height,12),new T.MeshStandardMaterial({color,roughness:.8}));m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;root.add(m);return m}
 const edgeYaw=e=>Math.atan2(-e.dz,e.dx);
 const isFallRiver=window.activeCity?.id!=='new-bedford';

 if(openCity){
  addOpenCity(Geo.data,{mat,b,edges,pt,tri,quad,wall,cap,writeTriangle,landmarkBox,landmarkColumn,planeWindow});
  count=Geo.buildings.length;
 }else for(let index=0;index<Geo.buildings.length;index++){
  const src=Geo.buildings[index];if(src.type==='ship'||src.box.r<0||src.box.b<0||src.box.x>Geo.W||src.box.y>Geo.H)continue;
  let p=src.p.map(v=>v.map(a=>a*S));if(p.length>2&&Math.hypot(p[0][0]-p.at(-1)[0],p[0][1]-p.at(-1)[1])<.01)p.pop();if(p.length<3)continue;
  const es=edges(p);if(!es.length)continue;
  const boxW=(src.box.r-src.box.x)*S,boxD=(src.box.b-src.box.y)*S,area=boxW*boxD;
  const aspect=Math.max(boxW,boxD)/(Math.min(boxW,boxD)||1);
  const center=[(src.box.x+src.box.r)*S/2,(src.box.y+src.box.b)*S/2],key=Math.floor(center[0]/180)+','+Math.floor(center[1]/180);
  // Skip plain box on St. Anne's Church footprint; fall-river-landmarks.js builds the Gothic shrine there
  if(isFallRiver&&Math.hypot(center[0]-1062*S,center[1]-5235*S)<28&&area>3500)continue;

  const isNewBedford=!isFallRiver;
  const academy=src.name==='Academy Building',hall=src.name==='Fall River City Hall',borden=src.name==='Lizzie Borden House',justice=src.name==='Fall River Justice Center',customHouse=src.name==='U.S. Custom House';
  const namedMill=src.name.includes('Mill')||src.name.includes('Narrows')||src.name.includes('Electric Light')||src.type==='industrial';
  const downtown=isNewBedford?src.box.x>1400&&src.box.x<3000&&src.box.y>1200&&src.box.y<2800:src.box.x>1580&&src.box.x<2450&&src.box.y>3300&&src.box.y<4600;
  const mill=namedMill||(isFallRiver&&!downtown&&!hall&&!justice&&!academy&&area>950&&aspect>1.55&&src.type!=='hospital'&&src.type!=='school');
  const isHouse=(!downtown&&area<280&&!mill)||borden;
  const isTripleDecker=isFallRiver&&isHouse&&!borden&&area>=75&&area<260&&(index%10<7);

  let floors=src.hasLevels?Math.max(1,parseFloat(src.height)||2):mill?(area>2200?5:4):isTripleDecker?3:downtown&&area>220?3:area>1200?3:2;
  let h=parseFloat(src.heightMeters)||floors*(mill?3.65:isTripleDecker?3.15:3.3);
  if(academy){h=17.4;floors=4}
  if(borden){h=6.8;floors=2}
  if(justice){h=21;floors=5}
  if(hall){h=22.5;floors=4}
  if(customHouse){h=8.2;floors=2}
  h=Math.min(75,Math.max(3.2,h));

  let type=isHouse?'siding':mill?(index%4===0&&!src.name.includes('Tecumseh')?'brick':'granite'):justice||hall||customHouse?'stone':'brick';
  const millGraniteColors=['#bdb6a4','#b3ab9a','#c6bdaa','#a8a294','#b7b2a5'];
  const houseColors=['#dcd5bf','#b5bdb0','#c8bba5','#a3b1b6','#cfc5ae','#9aa99e','#b9ac9e','#d3c9b5','#9ca4ab'];
  const downtownColors=['#b68c78','#c4a48b','#a57363','#c9bea9','#b08570','#bc9d86'];
  let color=C(
   borden?'#7d8f5d':
   academy?'#b87360':
   customHouse?'#c9c4b4':
   mill?(type==='brick'?'#a45f4f':millGraniteColors[index%millGraniteColors.length]):
   isHouse?houseColors[index%houseColors.length]:
   downtownColors[index%downtownColors.length]
  );
  if(src.colour&&CSS.supports('color',src.colour))color=C(src.colour);
  if(!academy&&!borden&&!hall&&!justice&&!customHouse&&!mill&&/concrete|stone|plaster/.test(src.material||''))type='stone';

  const outs={wall:b(key,type),trim:b(key,'trim'),glass:b(key,'glass'),roof:b(key,'roof')};
  const nearFocus=isNewBedford?Math.hypot(center[0]-1450,center[1]-1300)<600:Math.hypot(center[0]-1310,center[1]-2750)<880;
  const detail=academy||borden||hall||justice||customHouse||mill||nearFocus;
  const facade=detail||(downtown&&area>55)||(isTripleDecker&&nearFocus);

  if(hall){
   const cx=center[0],cz=center[1],inner=p.map(v=>[cx+(v[0]-cx)*.80,cz+(v[1]-cz)*.80]);
   for(let e of es){
    wall(outs.wall,e,0,5.2,C('#8a887d'),0,4);
    wall(outs.wall,e,5.2,8.4,C('#c7c3b2'),.15,4);
    band(outs.trim,e,7.8,.7,C('#d9d4bf'),.52);
    wall(outs.glass,e,15.2,21.4,C('#8da7ad'),.05);
    band(outs.trim,e,14.4,.95,C('#d5d0bc'),.55);
    band(outs.trim,e,21.4,1.1,C('#d5d0bc'),.55);
    for(let t=.8;t<e.len-.4;t+=2.4){
     edgeBox(outs.trim,e,t-.22,t+.22,14.5,22.3,.02,.65,C('#c3bfb0'));
    }
   }
   for(let e of edges(inner)){
    wall(outs.glass,e,8.4,14.5,C('#6c8d98'));
    for(let t=0;t<e.len;t+=2.0){
     quad(outs.trim,pt(e,t,8.4,.12),pt(e,t+.09,8.4,.12),pt(e,t+.09,14.5,.12),pt(e,t,14.5,.12),C('#31484e'));
    }
   }
   cap(outs.roof,p,22.5,roofColor);
   special.push({name:src.name,center,kind:'Brutalist concrete span, recessed glass and projecting sun fins'});
  }else{
   const trimCol=isHouse?creamTrim:mill?graniteTrim:stone;
   const isCommercial=downtown&&!isHouse&&!mill&&!justice;
   const awningCol=awningPalette[index%awningPalette.length];
   const signCol=signBandPalette[index%signBandPalette.length];

   for(let e of es){
    wall(outs.wall,e,0,h,color,0,mill?3.2:2.2);
    band(outs.trim,e,0,isHouse?.85:mill?1.1:.65,isHouse?C('#74776c'):mill?C('#7d796f'):C('#84877d'),.08);
    if(facade){
     band(outs.trim,e,h-.38,.38,trimCol,mill?.32:isCommercial?.28:.18);
     if(mill){
      band(outs.trim,e,h-.72,.20,graniteTrim,.22);
      const fh=h/floors;
      for(let fl=1;fl<floors;fl++)band(outs.trim,e,fl*fh-.12,.18,graniteTrim,.12);
     }else if(!isHouse){
      band(outs.trim,e,3.85,.22,trimCol,.16);
      if(isCommercial){
       band(outs.trim,e,3.30,.52,signCol,.12);
       if(e.len>5.6&&!src.name&&!academy&&!customHouse){
        const panels=Math.max(1,Math.floor(e.len/11));
        const signs=b('district','lettering'),ink=C('#ffffff');
        for(let i=0;i<panels;i++){
         const {left,right,lo,hi}=fasciaPanel(e,e.len*(i+.5)/panels,index+i);
         const a=pt(e,left,3.32,.135),d=pt(e,left,3.8,.135);
         const c=pt(e,right,3.8,.135),base=pt(e,right,3.32,.135);
         tri(signs,a,base,c,ink,[[0,lo],[1,lo],[1,hi]]);
         tri(signs,a,c,d,ink,[[0,lo],[1,hi],[0,hi]]);
        }
       }
       band(outs.trim,e,h-.70,.16,trimCol,.22);
      }
     }
     if(academy){
      band(outs.trim,e,7.2,.16,stone,.12);band(outs.trim,e,10.6,.16,stone,.12);
      band(outs.trim,e,14.0,.16,stone,.12);band(outs.trim,e,h-.75,.22,stone,.34);
     }
     let gap=academy?3.4:mill?3.25:isHouse?3.2:4.1,num=Math.floor(e.len/gap);
     if(e.len<2.1)continue;
     for(let floor=0;floor<floors;floor++){
      let floorH=h/floors,y=floor*floorH+(mill?.72:.88);
      let ww=academy?1.45:isHouse?1.02:mill?1.82:1.48;
      let wh=academy?2.4:isHouse?1.68:mill?2.45:1.95;
      if(y+wh>h-.55)wh=Math.max(.6,h-y-.6);
      for(let j=0;j<num;j++){
       let t=(j+.5)*e.len/num,windowTone=(index*19+floor*7+j*3)%13===0?C('#c8ad78'):(index+floor+j)%5===0?C('#6f98aa'):C('#8eabb8');
       if(!isHouse&&floor===0&&!mill){
        let width=Math.min(3.3,e.len/num-.38);
        const store=isCommercial&&width>1&&(index+j)%4!==0?(index*7+j*3+Math.floor(j/3))%4:-1;
        if(sites&&store<0&&isCommercial&&!academy&&!hall&&!customHouse&&width>=2.5){
         const [x,,z]=pt(e,t,0,.30);
         sites.entry.push({x,z,y:.045,angle:Math.atan2(e.nx,e.nz),w:width/2.62,h:1.12});
        }
        planeWindow(outs,e,t,.65,width,2.45,windowTone,false,false,false,trimCol,store);
        if(academy||(isCommercial&&e.len>5.5&&(index+j)%3!==0)){
         const aCol=academy?C('#2d5944'):awningCol;
         quad(outs.trim,pt(e,t-width/2,3.25,.05),pt(e,t+width/2,3.25,.05),pt(e,t+width/2,2.75,1.22),pt(e,t-width/2,2.75,1.22),aCol);
         wall(outs.trim,{...e,a:[e.a[0]+e.dx*(t-width/2),e.a[1]+e.dz*(t-width/2)],len:width},2.58,2.76,aCol,1.22);
        }
       }else{
        const isArched=mill||(academy&&floor>0);
        const hasMuntins=mill;
        const hasShutters=borden||(isHouse&&!isTripleDecker&&index%3===0);
        if(sites&&!isHouse&&!academy&&!hall&&!justice&&!customHouse&&wh>1.45&&floor<4){
         // Orient the imported frames along the outward footprint normal.
         const [x,,z]=pt(e,t,y,mill?.255:.215);
         const height=wh/(mill?1.74:2);
         sites[mill?'mill':'apartment'].push({x,z,y:y-height*(mill?.59:.30),angle:Math.atan2(e.nx,e.nz),w:ww/(mill?2.41:2.08),h:height});
        }
        planeWindow(outs,e,t,y,ww,wh,windowTone,isArched,hasShutters,hasMuntins,trimCol);
       }
      }
     }
     if(!isHouse&&e.len>5.5){
      const step=mill?6.5:5.2;
      for(let t=0;t<=e.len+.01;t+=step){
       let pil=mill?.22:.16;
       quad(outs.trim,pt(e,Math.max(0,t-pil),.65,.15),pt(e,Math.min(e.len,t+pil),.65,.15),pt(e,Math.min(e.len,t+pil),h-.45,.15),pt(e,Math.max(0,t-pil),h-.45,.15),academy?stone:mill?graniteTrim:C('#a89985'));
      }
     }
    }
   }

   // New England Triple-Decker stacked 3-story front porches (batched into trim)
   if(isTripleDecker&&facade&&es.length>=3){
    const front=es.reduce((best,e)=>{
     if(e.len<4.2)return best;
     let near=Geo.nearestRoad((e.a[0]+e.e[0])*.75,(e.a[1]+e.e[1])*.75,true);
     return !best||near.distance<best.dist?{e,dist:near.distance}:best;
    },null)?.e||es[0];
    if(front&&front.len>=4.2){
     const pw=Math.min(front.len*0.66,5.2),t0=(front.len-pw)*0.5,t1=t0+pw,pd=1.45,fh=h/floors;
     const railCol=creamTrim,deckCol=C('#6d6f6a');
     edgeBox(outs.trim,front,t0,t0+.28,0,.25,.05,pd,C('#74776c'));
     edgeBox(outs.trim,front,t1-.28,t1,0,.25,.05,pd,C('#74776c'));
     for(let fl=0;fl<floors;fl++){
      const fy=fl*fh+.18;
      edgeBox(outs.trim,front,t0,t1,fy,fy+.16,.02,pd,deckCol);
      edgeBox(outs.trim,front,t0,t1,fy+.16,fy+.92,pd-.10,pd,railCol);
      edgeBox(outs.trim,front,t0,t0+.10,fy+.16,fy+.92,.04,pd,railCol);
      edgeBox(outs.trim,front,t1-.10,t1,fy+.16,fy+.92,.04,pd,railCol);
      for(const ptPos of [t0+.09,(t0+t1)*.5,t1-.09]){
       edgeBox(outs.trim,front,ptPos-.07,ptPos+.07,fy+.16,fy+fh,pd-.14,pd,railCol);
      }
     }
     edgeBox(outs.trim,front,t0-.12,t1+.12,h-.12,h+.16,.0,pd+.18,C('#505658'));
    }
   }

   // Fall River Granite Textile Mill signature features: protruding stair/bell tower + brick smokestack
   if(mill&&es.length>=3){
    const longest=es.reduce((best,e)=>e.len>best.len?e:best,es[0]);
    if(longest.len>14){
     const tw=Math.min(5.2,Math.max(3.6,longest.len*0.12));
     const tMid=longest.len*0.24,t0=tMid-tw*0.5,t1=tMid+tw*0.5;
     const towerH=h+4.2,proj=2.1;
     edgeBox(outs.wall,longest,t0,t1,0,towerH,.0,proj,color,3.2);
     edgeBox(outs.trim,longest,t0-.18,t1+.18,towerH-.35,towerH+.08,-.05,proj+.18,graniteTrim);
     quad(outs.trim,pt(longest,tMid-.65,towerH-2.4,proj+.05),pt(longest,tMid+.65,towerH-2.4,proj+.05),pt(longest,tMid+.65,towerH-.75,proj+.05),pt(longest,tMid-.65,towerH-.75,proj+.05),C('#2b3033'));
     const apex=pt(longest,tMid,towerH+2.8,proj*0.5);
     const c0=pt(longest,t0-.2,towerH+.08,-.05),c1=pt(longest,t1+.2,towerH+.08,-.05),c2=pt(longest,t1+.2,towerH+.08,proj+.2),c3=pt(longest,t0-.2,towerH+.08,proj+.2);
     const slate=C('#444b4f');
     tri(outs.roof,c0,c1,apex,slate);tri(outs.roof,c1,c2,apex,slate);tri(outs.roof,c2,c3,apex,slate);tri(outs.roof,c3,c0,apex,slate);
    }
    if(area>1400&&smokestacks.length<45){
     const sp=pt(longest,longest.len*0.14,0,-2.6);
     const sh=h+11.5+(index%4)*2.2;
     smokestacks.push({x:sp[0],y:sh*0.5,z:sp[2],rBot:1.45,h:sh});
     stackCaps.push({x:sp[0],y:sh+0.45,z:sp[2],r:1.08});
    }
   }

   if(borden){
    let front=es.reduce((best,e)=>{let a=Geo.nearestRoad((e.a[0]+e.e[0])*.75,(e.a[1]+e.e[1])*.75,true);return !best||a.distance<best.dist?{e,dist:a.distance}:best},null).e;
    let t=front.len/2;
    quad(outs.trim,pt(front,t-.52,.15,.15),pt(front,t+.52,.15,.15),pt(front,t+.52,2.5,.15),pt(front,t-.52,2.5,.15),C('#2e3828'));
    for(let side of [-1,1])quad(outs.trim,pt(front,t+side*.62-.07,.1,.20),pt(front,t+side*.62+.07,.1,.20),pt(front,t+side*.62+.07,2.7,.20),pt(front,t+side*.62-.07,2.7,.20),creamTrim);
    quad(outs.trim,pt(front,t-.7,2.55,.23),pt(front,t+.7,2.55,.23),pt(front,t+.7,2.76,.23),pt(front,t-.7,2.76,.23),creamTrim);
    const yaw=edgeYaw(front),porch=pt(front,t,2.62,.73);
    landmarkBox(2.85,.14,1.40,'#e2dfd2',porch[0],porch[1],porch[2],yaw);
    landmarkRoof(1.34,.85,'#454d4a',porch[0],3.10,porch[2],yaw);
    for(let side of [-1,1]){
     for(let depth of [.30,1.05]){let q=pt(front,t+side*1.02,.95,depth);landmarkBox(.11,1.8,.11,'#ebe8dc',q[0],q[1],q[2],yaw)}
     let bracket=pt(front,t+side*1.12,2.22,.58);landmarkBox(.15,.22,.15,'#2a4230',bracket[0],bracket[1],bracket[2],yaw);
    }
    for(let step=0;step<3;step++){let q=pt(front,t,.08+step*.08,1.25+step*.16);landmarkBox(2.1+step*.22,.16,.44,'#8f9086',q[0],q[1],q[2],yaw)}
    let chimney=pt(front,t-front.len*.27,h+1.2,-.18);landmarkBox(.46,2.3,.46,'#8f4a3e',chimney[0],chimney[1],chimney[2],yaw);
   }
   if(academy){
    const front=es.reduce((best,e)=>{let near=Geo.nearestRoad((e.a[0]+e.e[0])*.75,(e.a[1]+e.e[1])*.75,true);return !best||near.distance<best.dist?{e,dist:near.distance}:best},null).e,t=front.len/2,yaw=edgeYaw(front);
    const entry=pt(front,t,2.05,.52);landmarkBox(3.15,.14,1.05,'#2c4a3c',entry[0],entry[1],entry[2],yaw);
    for(let side of [-1,1]){
     let door=pt(front,t+side*.53,1.42,.14);landmarkBox(1.0,2.18,.075,'#182326',door[0],door[1],door[2],yaw);
     let pull=pt(front,t+side*.16,1.36,.20);landmarkBox(.035,.42,.028,'#b6a672',pull[0],pull[1],pull[2],yaw);
     let pier=pt(front,t+side*1.34,1.15,.48);landmarkBox(.18,2.0,.23,'#bcb49f',pier[0],pier[1],pier[2],yaw);
    }
    let transom=pt(front,t,2.58,.15);landmarkBox(2.12,.24,.08,'#354951',transom[0],transom[1],transom[2],yaw);
    let mullion=pt(front,t,1.48,.205);landmarkBox(.055,2.05,.032,'#81775d',mullion[0],mullion[1],mullion[2],yaw);
    let keystone=pt(front,t,3.18,.17);landmarkBox(.44,.32,.13,'#d8cfb8',keystone[0],keystone[1],keystone[2],yaw);
    for(let side of [-1,1]){let q=pt(front,t+side*2.08,8.7,.12);landmarkBox(.18,14.2,.14,'#c9bea5',q[0],q[1],q[2],yaw)}
   }
   if(customHouse){
    const front=es.reduce((best,e)=>{let near=Geo.nearestRoad((e.a[0]+e.e[0])*.75,(e.a[1]+e.e[1])*.75,true);return !best||near.distance<best.dist?{e,dist:near.distance}:best},null).e,t=front.len/2,yaw=edgeYaw(front);
    for(let i=-1.5;i<=1.5;i++){let q=pt(front,t+i*.72,1.72,.7);landmarkColumn(.18,3.1,'#d8d2c1',q[0],q[1],q[2])}
    let ent=pt(front,t,3.32,.7);landmarkBox(3.25,.26,.75,'#d3cdbd',ent[0],ent[1],ent[2],yaw);
    let pediment=pt(front,t,3.9,.7);landmarkRoof(1.32,.72,'#d8d2c1',pediment[0],pediment[1],pediment[2],yaw);
    special.push({name:src.name,center,kind:'Granite Greek Revival portico with four Doric columns'});
   }

   const rcTint=src.roofColour&&CSS.supports('color',src.roofColour)?C(src.roofColour):C(['#6d7176','#5e6266','#75716a','#5a6065'][index%4]);
   cap(outs.roof,p,h,rcTint);
   if(facade&&!isHouse&&!hall)for(const e of es)band(outs.trim,e,h,.55,mill?C('#747067'):C('#7d7c78'),.24);
   if((isHouse||borden)&&p.length===4){
    let lengths=es.map(e=>e.len),short=lengths.indexOf(Math.min(...lengths)),a=es[short],op=es[(short+2)%4];
    const ridgeH=isTripleDecker&&index%2===0?1.85:2.55;
    let rc=C(['#494f52','#56504b','#3f474a','#5d5852'][index%4]);
    let corners=p.map(v=>[v[0],h,v[1]]);
    if(isTripleDecker&&index%3===0){
     const r1=[(a.a[0]+a.e[0])*.35+center[0]*.3,h+ridgeH,(a.a[1]+a.e[1])*.35+center[1]*.3];
     const r2=[(op.a[0]+op.e[0])*.35+center[0]*.3,h+ridgeH,(op.a[1]+op.e[1])*.35+center[1]*.3];
     tri(outs.roof,corners[short],corners[(short+1)%4],r1,rc);
     tri(outs.roof,corners[(short+2)%4],corners[(short+3)%4],r2,rc);
     quad(outs.roof,corners[(short+1)%4],corners[(short+2)%4],r2,r1,rc,es[(short+1)%4].len/2,2);
     quad(outs.roof,corners[(short+3)%4],corners[short],r1,r2,rc,es[(short+3)%4].len/2,2);
    }else{
     let r1=[(a.a[0]+a.e[0])/2,h+ridgeH,(a.a[1]+a.e[1])/2],r2=[(op.a[0]+op.e[0])/2,h+ridgeH,(op.a[1]+op.e[1])/2];
     tri(outs.roof,corners[short],corners[(short+1)%4],r1,color);
     tri(outs.roof,corners[(short+2)%4],corners[(short+3)%4],r2,color);
     quad(outs.roof,corners[(short+1)%4],corners[(short+2)%4],r2,r1,rc,es[(short+1)%4].len/2,2);
     quad(outs.roof,corners[(short+3)%4],corners[short],r1,r2,rc,es[(short+3)%4].len/2,2);
    }
   }

   if(!isHouse&&!borden&&area>120&&detail&&es.length>=3){
    const longest=es.reduce((best,e)=>e.len>best.len?e:best,es[0]);
    const ang=edgeYaw(longest);
    const inset=Math.min(3.5,Math.max(1.8,longest.len*0.18));
    const mid=pt(longest,longest.len*0.5,h,-inset);
    if(area>360){
     const ph=2.1+pRnd()*1.2;
     roofPenthouse.push({x:mid[0],y:h+ph*0.5,z:mid[2],w:Math.min(4.8,longest.len*0.22),h:ph,d:3.2,a:ang});
    }
    for(let k=0;k<2;k++){
     const t=(0.24+k*0.52)*longest.len;
     const hp=pt(longest,t,h,-inset);
     roofHvac.push({x:hp[0],y:h+0.62,z:hp[2],w:1.7+pRnd()*0.9,h:1.15+pRnd()*0.35,d:1.4+pRnd()*0.7,a:ang});
    }
    if(pRnd()<0.65){
     const sp=pt(longest,longest.len*0.36,h,-inset*1.3);
     roofSkylight.push({x:sp[0],y:h+0.3,z:sp[2],w:2.6+pRnd()*1.4,h:0.48,d:1.8+pRnd()*0.9,a:ang});
    }
   }
   if(academy||borden||justice||namedMill)special.push({name:src.name,center,kind:borden?'Sage-green Victorian clapboard, dark shutters and gabled porch':academy?'Four-story red brick, arched windows and green awnings':justice?'Modern courthouse glazing and stone':'Fall River granite textile mill with arched windows, bell tower and smokestack'});
  }
  if(detail){let e=es.reduce((a,z)=>z.len>a.len?z:a,es[0]);if(e&&src.name&&e.len>5){let q=pt(e,e.len/2,borden?2.6:4.1,.28);textSign(src.name.toUpperCase(),...q,Math.atan2(e.nx,e.nz),Math.min(academy?8:10,e.len*(academy?.43:.58)))}}
  count++;
 }

 for(let out of batches.values()){
  if(!out.p.length)continue;
  let g=new T.BufferGeometry();
  const position=new T.Float32BufferAttribute(out.p,3);
  g.setAttribute('position',position);
  g.setAttribute('uv',new T.Float32BufferAttribute(out.uv,2));
  const collidable=out.type!=='glass'&&out.type!=='lettering';
  finishBatch(g,position.array,out.triangleColors,collidable);
  let m=new T.Mesh(g,mat[out.type]);
  // The batch vertices are already in world coordinates.
  m.matrixAutoUpdate=false;
  m.matrixWorldNeedsUpdate=true;
  m.castShadow=['brick','granite','stone','siding','roof','masonry','tower'].includes(out.type);
  m.receiveShadow=true;
  root.add(m);
  if(collidable)wallMeshes.push(m);
 }

 const addInst=(items,m)=>{
  if(!items.length)return;
  const mesh=new T.InstancedMesh(new T.BoxGeometry(1,1,1),m,items.length);
  const o=new T.Object3D();
  for(let i=0;i<items.length;i++){const q=items[i];o.position.set(q.x,q.y,q.z);o.rotation.set(0,q.a||0,0);o.scale.set(q.w,q.h,q.d);o.updateMatrix();mesh.setMatrixAt(i,o.matrix)}
  mesh.castShadow=true;mesh.receiveShadow=true;root.add(mesh);
 };
 addInst(roofHvac,new T.MeshStandardMaterial({color:'#9ba2a8',roughness:.58,metalness:.45}));
 addInst(roofPenthouse,new T.MeshStandardMaterial({color:'#7d807e',roughness:.88}));
 addInst(roofSkylight,new T.MeshPhysicalMaterial({color:'#4c6578',roughness:.18,metalness:.3,clearcoat:1}));
 if(smokestacks.length){
  const stackMat=new T.MeshStandardMaterial({map:brick,normalMap:normal,normalScale:new T.Vector2(.4,.4),color:'#a45a4a',roughness:.88});
  const sMesh=new T.InstancedMesh(new T.CylinderGeometry(.62,1,1,10),stackMat,smokestacks.length);
  const cMesh=new T.InstancedMesh(new T.CylinderGeometry(1.08,1.0,1.0,10),new T.MeshStandardMaterial({color:'#6b4b42',roughness:.9}),stackCaps.length);
  const o=new T.Object3D();
  for(let i=0;i<smokestacks.length;i++){const s=smokestacks[i];o.position.set(s.x,s.y,s.z);o.rotation.set(0,0,0);o.scale.set(s.rBot,s.h,s.rBot);o.updateMatrix();sMesh.setMatrixAt(i,o.matrix)}
  for(let i=0;i<stackCaps.length;i++){const c=stackCaps[i];o.position.set(c.x,c.y,c.z);o.rotation.set(0,0,0);o.scale.set(c.r,1.1,c.r);o.updateMatrix();cMesh.setMatrixAt(i,o.matrix)}
  sMesh.castShadow=sMesh.receiveShadow=true;cMesh.castShadow=true;
  root.add(sMesh,cMesh);
 }

 return{wallMeshes,buildingCount:count,special,materials:mat};
}

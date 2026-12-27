import {background} from './background-assets.js';
import * as T from './vendor/three.module.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';

// Width and height in metres. fleet.js already scales length by class.
export const trafficModels={
 Compact:[['blue-hatchback-car',1.84,1.48],['silver-sedan-car',1.88,1.43]],
 Pickup:[['blue-pickup-truck',2,1.82],['single-cab-pickup-truck',1.94,1.72]],
 'Cargo van':[['plumber-work-van',2,2.24],['compact-cargo-van',1.93,1.96]],
 'Sports coupe':[['red-sports-car',1.99,1.27],['blue-sports-car',1.96,1.31]]
};
const sources=new Map();
export function fitTrafficGeometry(geometry,width,height){
 geometry.computeBoundingBox();
 const box=geometry.boundingBox,size=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());
 if(!(size.x>0&&size.y>0&&size.z>0))throw Error('Empty traffic mesh');
 geometry.translate(-center.x,-box.min.y,-center.z);
 geometry.scale(width/size.x,height/size.y,4.32/size.z);
 return geometry;
}
function source([name,width,height]){
 if(!sources.has(name)){
  const task=background(()=>new GLTFLoader().loadAsync('assets/models/traffic/'+name+'.glb')).then(({scene})=>{
   const mesh=scene.getObjectByProperty('isMesh',true);
   const map=mesh.material.map;
   map.anisotropy=4;
   return {geometry:fitTrafficGeometry(mesh.geometry,width,height),map};
  });
  sources.set(name,task);
 }
 return sources.get(name);
}

// The source files use a single painted atlas. Tint body pixels only, retaining
// the captured glass, wheels and trim. Each car owns its brake intensity.
function finishMaterial(paint,tail,map){
 paint.map=map;
 paint.roughness=.49;
 paint.metalness=.11;
 paint.envMapIntensity=.46;
 paint.clearcoat=.21;
 paint.clearcoatRoughness=.36;
 paint.side=T.FrontSide;
 const brake={value:tail.emissiveIntensity};
 paint.customProgramCacheKey=()=> 'civilian-atlas-v1';
 paint.onBeforeCompile=shader=>{
  shader.uniforms.trafficFinish=paint.userData.trafficFinish;
  shader.uniforms.brakeGlow=brake;
  shader.uniforms.lensGlow={value:tail.emissive};
  shader.vertexShader='varying vec3 fleetPos;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfleetPos=position;');
  shader.fragmentShader='varying vec3 fleetPos; uniform vec2 trafficFinish; uniform float brakeGlow; uniform vec3 lensGlow;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
   vec3 texel=texture2D(map,vMapUv).rgb;
   float peak=max(texel.r,max(texel.g,texel.b));
   float pigment=peak-min(texel.r,min(texel.g,texel.b));
   float mask=max(smoothstep(.025,.13,pigment),smoothstep(.21,.54,peak));
   float wheel=1.-smoothstep(.34,.48,length(vec2(abs(fleetPos.z)-1.34,fleetPos.y-.34)));
   mask*=1.-wheel;
   float rear=1.-smoothstep(-2.06,-1.82,fleetPos.z);
   float lamp=rear*smoothstep(.45,.63,abs(fleetPos.x))*smoothstep(.015,.085,texel.r-max(texel.g,texel.b));
   vec3 enamel=diffuse*(.12+peak*1.04);
   vec3 respray=mix(vec3(dot(texel,vec3(.3,.6,.1))),enamel,mask);
   diffuseColor.rgb=mix(texel*trafficFinish.y,respray,trafficFinish.x*(1.-lamp));
   totalEmissiveRadiance+=lensGlow*12.*lamp*brakeGlow;
  `).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
   roughnessFactor=mix(roughnessFactor,.88,wheel);
  `);
 };
 paint.needsUpdate=true;
 return brake;
}

export async function installTrafficModel(root,variant){
 // Garage changes can arrive before the shared model finishes loading.
 root.userData.paint.userData.trafficFinish={value:new T.Vector2(0,1)};
 const {geometry,map}=await source(variant);
 const {paint,tail,body,setBrake}=root.userData;
 const brake=finishMaterial(paint,tail,map);
 root.userData.setBrake=amount=>{
  setBrake(amount);
  brake.value=tail.emissiveIntensity;
 };
 const model=new T.Mesh(geometry,paint);
 model.name=variant[0];
 model.castShadow=model.receiveShadow=true;
 // Stop traversing the replaced parts. Keep the contact shadow and the
 // suspension pivot used by the detailed body when the player drives it.
 const fallbackParts=root.children.filter(part=>part.isMesh&&!part.material.transparent);
 root.remove(...fallbackParts);
 body.clear();
 body.add(model);
 return model;
}

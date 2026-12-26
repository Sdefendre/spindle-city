import * as T from './vendor/three.module.js';

// The tablet and the recessed trim are broad light sources. Evaluate their
// falloff in cabin metres, independent of the direction the driver looks.
// Only interior materials pay for this. No extra lights or render passes.
const bounce=`
#include <emissivemap_fragment>
if(cabinNight>0.0){
 vec3 p=(cabinFromView*vec4(-vViewPosition,1.0)).xyz;
 vec3 n=mat3(cabinFromView)*normal;
 vec3 screen=vec3(0.36,-0.29,-0.69)-p;
 float d2=dot(screen,screen)+0.035;
 float facing=max(0.0,dot(n,screen)*inversesqrt(d2));
 float spill=(0.1+facing)*smoothstep(-0.08,0.04,-screen.z)/(1.0+11.0*d2);
 // Soft grazing skylight picks out the rim and stitching. Keep metal
 // highlights controlled and leave the seams dark.
 vec3 sky=vec3(0.38,0.57,0.85)*(0.08+0.28*max(n.y,0.0));
 float edge=1.0-max(0.0,dot(normal,normalize(vViewPosition)));
 float reveal=0.05*edge*edge;
 vec3 fill=sky+vec3(0.47,0.79,1.0)*(1.8*spill);
 // The diffuser wraps from the dash to both door panels. Light falls
 // down the lower trim rather than washing across the windscreen.
 float panel=min(abs(p.z+0.815),abs(abs(p.x-0.36)-0.79));
 float dy=p.y+0.296;
 float band=(1.0-smoothstep(0.02,0.115,panel))/
            (1.0+dy*dy*(dy>0.0?1050.0:370.0));
 // A dim pool below each footwell lamp. It fades before the seat bases.
 vec2 foot=vec2(abs(p.x-0.36)-0.45,p.z+0.66);
 float floorGlow=smoothstep(0.44,0.92,-p.y)/(1.0+27.0*dot(foot,foot));
 vec3 surface=min(diffuseColor.rgb,vec3(0.12));
 totalEmissiveRadiance+=cabinNight*(fill*surface+sky*reveal+
                         cabinTint*(band*(0.009+surface*0.29)+0.009*floorGlow));
}
`;

export function cabinLighting(){
 const materials=new WeakMap();
 const cabinNight={value:0},cabinTint={value:new T.Color()},cabinFromView={value:new T.Matrix4()};
 const rotation=new T.Quaternion();
 function bind(root,tint){
  cabinTint.value.set(tint);
  root.traverse(o=>{
   const original=o.material;
   if(!original?.isMeshStandardMaterial)return;
   // Wheels share source materials. Each cockpit owns its own uniforms.
   if(!materials.has(original)){
    const mat=original.clone();
    mat.onBeforeCompile=shader=>{
     Object.assign(shader.uniforms,{cabinNight,cabinTint,cabinFromView});
     shader.fragmentShader='uniform float cabinNight; uniform vec3 cabinTint; uniform mat4 cabinFromView;\n'+
      shader.fragmentShader.replace('#include <emissivemap_fragment>',bounce);
    };
    materials.set(original,mat);
    materials.set(mat,mat);
   }
   o.material=materials.get(original);
  });
 }
 function update(level,camera,root,body){
  cabinNight.value=level;
  if(!level)return;
  // Both frames have the same origin. The seat offset is in car space.
  rotation.copy(root.quaternion).invert().multiply(camera.quaternion);
  const {x,y,z}=body.position;
  cabinFromView.value.makeRotationFromQuaternion(rotation).setPosition(-x,-y,-z);
 }
 return {bind,update};
}

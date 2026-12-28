import {Matrix4,Vector4} from './vendor/three.module.js';

// Metres from the front of the car. The dipped beam meets level pavement
// about 13 m away. Probe the map's spatial index, never the city meshes.
const reach=13;
function contact({Geo,S,cars,vehicle},x,z,fx,fz){
 let end=reach;
 for(let d=1;d<=reach;d++){
  if(Geo.blocked((x+d*fx)/S,(z+d*fz)/S)){
   // Refine only the hit interval to keep the fill stable in motion.
   end=d;
   for(let step=.5;step>=.0625;step*=.5){
    const t=end-step;
    if(Geo.blocked((x+t*fx)/S,(z+t*fz)/S))end=t;
   }
   break;
  }
 }
 // Intersect the same oriented rectangles as the driving solver. Transform
 // the ray into each nearby car's frame and clip against its width and length.
 for(const car of cars){
  if(car===vehicle)continue;
  const dx=car.x*S-x,dz=car.y*S-z;
  if(dx*dx+dz*dz>(end+3)**2)continue;
  const s=Math.sin(car.heading),c=Math.cos(car.heading);
  const u=dx*c-dz*s,v=dx*s+dz*c;
  const du=fx*c-fz*s||1e-8,dv=fx*s+fz*c||1e-8;
  const a=(u-.96)/du,b=(u+.96)/du,p=(v-2.38)/dv,q=(v+2.38)/dv;
  const enter=Math.max(0,Math.min(a,b),Math.min(p,q));
  if(enter<=Math.min(end,Math.max(a,b),Math.max(p,q)))end=enter;
 }
 return end;
}

export function makeHeadlights(){
 const worldToBeam=new Matrix4(),viewToBeam=new Matrix4(),beam=new Vector4(0,0,0,0);
 return {
  uniforms:{viewToBeam:{value:viewToBeam},headlight:{value:beam}},
  update(g,night){
   const {vehicle,quality,city,Geo}=g;
   beam.set(0,0,0,0);
   if(!vehicle||vehicle.destroyed||quality==='mobile'||night<=0)return;
   // Reuse the direct beam's current pose. The local axes are lateral, up
   // and forward, with the origin between the headlamps.
   const pose=city.vehicleLight.pose;
   const x=pose.x,z=pose.y,fx=pose.z,fz=pose.w;
   const height=(Geo.groundY?.(x,z)??0)+.92;
   worldToBeam.set(
    fz,0,-fx,fx*z-fz*x,
    0,1,0,-height,
    fx,0,fz,-fx*x-fz*z-2.2,
    0,0,0,1
   );
   const full=quality==='high',offset=full ? .72 : 0;
   const left=contact(g,x+fx*2.2-fz*offset,z+fz*2.2+fx*offset,fx,fz);
   const right=full?contact(g,x+fx*2.2+fz*offset,z+fz*2.2-fx*offset,fx,fz):left;
   beam.set(night*night*(full?1:.72),0,left,right);
  },
  project(camera){
   if(beam.x>0)viewToBeam.multiplyMatrices(worldToBeam,camera.matrixWorld);
  }
 };
}

export const headlightShader=`
uniform mat4 viewToBeam;
uniform vec4 headlight;

// A diffuse patch centred on the bright part of the asphalt becomes a
// smaller, raised emitter when the beam terminates at a facade or vehicle.
float spill(vec3 p,vec3 n,float side,float hit){
 float road=smoothstep(4.,13.,hit);
 vec3 emitter=vec3(side,mix(-.15,-.65,road),min(hit*.85,5.5));
 vec3 delta=emitter-p;
 float facing=max(0.,dot(n,delta)*inversesqrt(dot(delta,delta)+.5));
 vec3 q=delta/vec3(7.,3.5,mix(5.,11.,road));
 float falloff=max(0.,1.-dot(q,q));
 float stop=1.-smoothstep(hit,hit+1.,p.z);
 return falloff*falloff*stop*(.45+.55*facing);
}

vec3 headlightFill(vec3 color,vec3 center,vec3 normal,bool full){
 vec3 p=(viewToBeam*vec4(center,1.)).xyz;
 if(p.z< -2.||p.z>14.||abs(p.x)>8.||abs(p.y)>4.)return vec3(0.);
 vec3 n=mat3(viewToBeam)*normal;
 float bounce=full ? .5*(spill(p,n,-.72,headlight.z)+spill(p,n,.72,headlight.w))
                  :spill(p,n,0.,headlight.z);
 // Use scene color as an albedo proxy. Preserve texture and avoid pushing
 // already bright, directly lit pavement further into the tone curve.
 vec3 albedo=clamp(color*2.+.072,.072,.35);
 return vec3(1.,.61,.29)*albedo*(.52*bounce*headlight.x*smoothstep(-2.,1.,p.z));
}
`;

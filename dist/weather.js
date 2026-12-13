import * as T from './vendor/three.module.js';

const forecast={
 clear:{cloud:0,rain:0,fog:0},overcast:{cloud:.78,rain:0,fog:.1},
 rain:{cloud:1,rain:1,fog:.32},fog:{cloud:.88,rain:0,fog:1}
};
export function weatherAt(hour,override){
 if(Object.hasOwn(forecast,override))return override;
 if(hour>=4&&hour<8)return 'fog';
 // Leave the low western sun visible before the evening front rolls in.
 if(hour>=18&&hour<20)return 'rain';
 if(hour>=8&&hour<10||hour>=17.75&&hour<18||hour>=20&&hour<21)return 'overcast';
 return 'clear';
}
// Weather follows the game clock, but skipping time still brings fronts in
// gradually. The road dries more slowly than the last showers disappear.
function ease(a,b,rate,dt){return b+(a-b)*Math.exp(-rate*dt)}
export function stepWeather(state,name,dt){
 const target=forecast[name];
 if(!state)return {name,...target,wet:target.rain};
 dt=Math.max(0,dt);
 state.name=name;
 state.cloud=ease(state.cloud,target.cloud,.36,dt);
 state.rain=ease(state.rain,target.rain,.5,dt);
 state.fog=ease(state.fog,target.fog,.32,dt);
 state.wet=ease(state.wet,target.rain,target.rain?.3:.045,dt);
 return state;
}
export function visibility(out,far,day,fog){
 const range=far*(.65+.35*day);
 const end=range+(90-range)*(1-(1-fog)**3);
 out.near=end*(.22-.19*fog);out.far=end;
 return out;
}

const counts={high:2600,balanced:1300,mobile:640};
// One static buffer of camera-local rain streaks. World-locked horizontal
// wrapping keeps rain moving past the car rather than stuck to the camera.
export function makeRain(scene){
 const positions=new Float32Array(counts.high*6);
 for(let i=0;i<positions.length;i+=6){
  const x=Math.random()*32,y=Math.random()*12,z=Math.random()*32;
  positions.set([x,y,z,x,y,z],i);
 }
 const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.BufferAttribute(positions,3));
 const uniforms={clock:{value:0},strength:{value:0}};
 const streaks=new T.LineSegments(geometry,new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,
  vertexShader:`
   uniform float clock,strength;
   varying float alpha;
   void main(){
    vec3 p=position;
    p.xz=mod(p.xz+vec2(clock*1.9,0.0)-cameraPosition.xz,32.0)-16.0;
    p.y=mod(p.y-clock*15.0,12.0);
    float tip=float(gl_VertexID%2);
    p+=vec3(-.047,.37,0.0)*tip;
    float d=length(p.xz);
    alpha=strength*smoothstep(1.1,2.6,d)*(1.0-smoothstep(9.0,16.0,d))*(.49-.38*tip);
    p.xz+=cameraPosition.xz;
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0);
   }`,
  fragmentShader:`
   varying float alpha;
   void main(){
    gl_FragColor=vec4(.61,.75,.89,alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`}));
 // Small highlights on the windshield, not a full-screen distortion pass.
 const beads=new T.Points(new T.BufferGeometry(),new T.ShaderMaterial({uniforms,transparent:true,depthTest:false,depthWrite:false,
  vertexShader:`
   uniform float clock;
   void main(){
    float size=fract(position.y);
    vec2 p=vec2(position.x/16.0-1.0,fract(position.z-clock*(.008+.017*size))*1.42-.42);
    gl_Position=vec4(p,0.0,1.0);
    gl_PointSize=3.0+6.0*size;
   }`,
  fragmentShader:`
   uniform float strength;
   void main(){
    vec2 p=gl_PointCoord-.5;
    float rim=smoothstep(.22,.39,length(p))*(1.0-smoothstep(.39,.49,length(p)));
    gl_FragColor=vec4(vec3(.5+p.y),rim*strength*.54);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`}));
 beads.geometry.setAttribute('position',new T.BufferAttribute(positions.subarray(0,600).filter((_,i)=>i%6<3),3));
 beads.renderOrder=1100;
 for(const mesh of [streaks,beads]){mesh.frustumCulled=false;mesh.visible=false;scene.add(mesh)}
 return (dt,rain,tier,cockpit)=>{
  streaks.visible=rain>.01;beads.visible=streaks.visible&&cockpit;
  if(!streaks.visible)return;
  uniforms.clock.value+=dt;uniforms.strength.value=rain*(tier==='mobile'?1.4:1);
  geometry.setDrawRange(0,counts[tier]*2);
  beads.geometry.setDrawRange(0,tier==='mobile'?44:90);
 };
}

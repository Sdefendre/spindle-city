import * as T from './vendor/three.module.js';

// A tilted circle, with sunrise in the east (+x) and the moon opposite the sun.
// At the horizon direct light falls to zero before the shadow direction flips.
export function solarCycle(hour,out={}){
 const angle=(hour-6)*Math.PI/12,elevation=Math.sin(angle);
 const d=Math.max(0,Math.min(1,(elevation+.16)/.36));
 const day=d*d*(3-2*d),low=Math.max(0,1-Math.abs(elevation)/.55);
 const intensity=elevation>=0?4.15*Math.min(1,elevation*3):.36*Math.min(1,-elevation*4);
 out.x=Math.cos(angle);out.y=.8*elevation;out.z=.6*elevation;
 out.day=day;out.low=low;out.intensity=intensity;
 out.exposure=1.04+.24*(1-day)+.06*low;
 return out;
}

// Sky is drawn only where the depth buffer is still empty. Reuse the existing
// environment's cloud detail, but not its fixed noon light or horizon.
export function makeSky(scene){
 const uniforms={panorama:{value:null},sunPath:{value:new T.Vector3(0,1,0)},
  horizon:{value:new T.Color('#c9d8e7')},day:{value:1},gold:{value:0},cover:{value:0}};
 const mat=new T.ShaderMaterial({uniforms,side:T.BackSide,depthWrite:false,
  vertexShader:`
   varying vec3 ray;
   varying vec2 skyUV;
   void main(){
    ray=position;
    skyUV=vec2(1.0-uv.x,uv.y);
    vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.0);
    gl_Position=clip.xyww;
   }`,
  fragmentShader:`
   varying vec3 ray;
   varying vec2 skyUV;
   uniform sampler2D panorama;
   uniform vec3 sunPath,horizon;
   uniform float day,gold,cover;
   void main(){
    vec3 dir=normalize(ray);
    float height=max(0.0,dir.y);
    float facing=dot(dir,sunPath);
    vec3 zenith=mix(vec3(.002,.005,.022),vec3(.10,.24,.51),day);
    float cloud=smoothstep(.33,.98,texture2D(panorama,skyUV).g);
    vec3 sky=mix(zenith,mix(vec3(.026,.039,.076),vec3(.84,.89,.98),day),cloud*.8);
    sky=mix(horizon,sky,smoothstep(0.0,.52,height));
    float sunset=gold*exp(-height*5.0)*(.22+.78*max(facing,0.0));
    sky=mix(sky,vec3(1.0,.31,.095),sunset*.72);
    float disc=smoothstep(.99982,.99992,abs(facing));
    float halo=pow(abs(facing),85.0);
    vec3 light=facing>0.0?mix(vec3(1.0,.92,.72),vec3(1.0,.42,.13),gold):vec3(.6,.77,1.0);
    sky+=light*(disc*(facing>0.0?6.0:1.35)+halo*(facing>0.0?.65:.045))*(1.0-.65*cloud)*smoothstep(-.014,.024,dir.y);
    if(day<.99){
     vec2 p=skyUV*vec2(820.0,410.0);
     float seed=fract(sin(dot(floor(p),vec2(41.3,71.7)))*4521.3);
     float star=step(.993,seed)*(1.0-smoothstep(.05,.32,length(fract(p)-.5)));
     sky+=star*.75*(1.0-day)*(1.0-cloud)*smoothstep(.05,.3,height);
    }
    vec3 stratus=horizon*mix(1.0,.52+.33*cloud,smoothstep(0.0,.42,height));
    sky=mix(sky,stratus,cover);
    gl_FragColor=vec4(sky,1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`});
 const dome=new T.Mesh(new T.SphereGeometry(1,48,24),mat);
 dome.frustumCulled=false;dome.renderOrder=1000;scene.add(dome);
 return uniforms;
}

import * as T from './vendor/three.module.js';

// The meter measures scene light, before exposure and grading. Keep ordinary
// streets in a neutral band and let the solar cycle set the overall look.
export function exposureTarget(light,day){
 const low=.055+.22*day,high=.15+.30*day;
 if(light<low)return 1+.075*T.MathUtils.smoothstep(low-light,0,low);
 return 1-.12*T.MathUtils.smoothstep(light-high,0,.20+.12*day);
}

export function adaptExposure(current,target,dt){
 // A cut to sunlight closes the iris faster than it reopens in shade.
 const seconds=target<current?.22:1.25;
 return current+(target-current)*(1-Math.exp(-Math.max(0,Math.min(dt,.1))/seconds));
}

export function makeExposureMeter(renderer,colorTex){
 const width=16,height=10;
 const target=new T.WebGLRenderTarget(width,height,{depthBuffer:false});
 const pixels=new Uint8Array(width*height*4);
 const scene=new T.Scene(),camera=new T.Camera();
 const material=new T.ShaderMaterial({
  uniforms:{colorTex:{value:colorTex}},depthTest:false,depthWrite:false,toneMapped:false,
  vertexShader:'varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}',
  fragmentShader:`
   varying vec2 vUv;
   uniform sampler2D colorTex;
   float meter(vec2 uv){
    float l=max(0.0,dot(texture2D(colorTex,uv).rgb,vec3(.2126,.7152,.0722)));
    return l/(l+.18);
   }
   void main(){
    // Favour the view through the windshield over the dashboard. Pack
    // four bounded samples per pixel so a few headlights cannot dominate.
    vec2 uv=vec2(.07,.22)+vUv*vec2(.86,.70);
    vec2 d=vec2(.013,.017);
    gl_FragColor=vec4(meter(uv+d),meter(uv-d),meter(uv+vec2(d.x,-d.y)),meter(uv+vec2(-d.x,d.y)));
   }`
 });
 const quad=new T.Mesh(new T.PlaneGeometry(2,2),material);
 scene.add(quad);
 let gain=1,goal=1,last,next=0,pending=false;
 async function sample(day){
  pending=true;
  try{
   await renderer.readRenderTargetPixelsAsync(target,0,0,width,height,pixels);
   let sum=0;
   for(const value of pixels)sum+=value;
   goal=exposureTarget(sum/(255*pixels.length),day);
  }catch{
   // If asynchronous readback fails, ease back to the solar exposure.
   goal=1;next=Infinity;
  }finally{pending=false}
 }
 return {
  update(time,day){
   gain=adaptExposure(gain,goal,time-(last??time));
   last=time;
   if(!pending&&time>=next){
    next=time+.2;
    renderer.setRenderTarget(target);
    renderer.render(scene,camera);
    sample(day);
   }
   return gain;
  },
  dispose(){target.dispose();quad.geometry.dispose();material.dispose()}
 };
}

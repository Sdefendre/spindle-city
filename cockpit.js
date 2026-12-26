import * as T from './vendor/three.module.js';
import {makeCabinShell} from './cockpit-cabin.js';
import {makeWheel} from './cockpit-wheel.js';
import {makeDisplays,displayBuffers} from './cockpit-displays.js';
import {steeringInput} from './cockpit-view.js';
import {cabinLighting} from './cockpit-light.js';

// A small, horizontally reflected second camera. Only draw when the mirror is
// in view. Reuse the main pass's shadows and never render our own interior.
function makeMirror(body,scene,camera,renderer){
 const rear=new T.PerspectiveCamera(26,6,.2,240);
 rear.userData.rearMirror=true;
 const target=new T.WebGLRenderTarget(576,96);
 const frame=new T.MeshStandardMaterial({color:0x141719,roughness:.45});
 const holder=new T.Mesh(new T.BoxGeometry(.032,.19,.035),frame);
 holder.position.set(.327,.29,-.705);holder.rotation.x=.25;body.add(holder);
 // Crop three views from a single wide rear pass. A side mirror shows
 // the adjoining lane, with the driver side on the right of the rear camera.
 const mirrors=[];
 function addMirror(x,y,z,yaw,u,width,side=false){
  const mirror=new T.Group();
  mirror.position.set(x,y,z);mirror.rotation.y=yaw;body.add(mirror);mirrors.push(mirror);
  const w=side?.091:.12,h=side?.057:.036,r=side?.031:.017;
  const shape=new T.Shape();
  shape.moveTo(-w+r,-h).lineTo(w-r,-h).quadraticCurveTo(w,-h,w,-h+r)
   .lineTo(w+.004,h-r).quadraticCurveTo(w+.004,h,w-r,h).lineTo(-w+r,h)
   .quadraticCurveTo(-w-.004,h,-w-.004,h-r).lineTo(-w,-h+r).quadraticCurveTo(-w,-h,-w+r,-h);
  const rim=new T.Mesh(new T.ExtrudeGeometry(shape,{depth:side?.046:.018,bevelSize:side?.01:.005,bevelThickness:.004,bevelSegments:2,curveSegments:6}),frame);
  rim.position.z=side?-.046:-.018;mirror.add(rim);
  const glass=new T.ShapeGeometry(shape,6),p=glass.attributes.position,uv=glass.attributes.uv;
  for(let i=0;i<p.count;i++)uv.setXY(i,u-width*p.getX(i)/(2*w+.008),.5+p.getY(i)/(2*h));
  const view=new T.Mesh(glass,new T.MeshBasicMaterial({map:target.texture,color:0xabbfcd}));
  view.position.z=.005;mirror.add(view);
 }
 addMirror(.316,.216,-.644,-.24,.5,.58);
 for(const side of [-1,1]){
  const stem=new T.Mesh(new T.CylinderGeometry(.014,.024,.136,12),frame);
  stem.position.set(.36+side*.969,-.184,-.878);stem.rotation.z=-side*1.09;body.add(stem);
  addMirror(.36+side*1.046,-.106,-.85,-side*.52,.5-side*.362,.262,true);
 }
 let last=-Infinity;
 const pos=new T.Vector3();
 return function reflect(quality,heading){
  const now=performance.now();
  if(now-last<(quality==='high'?100:220))return;
  camera.updateMatrixWorld();
  if(!mirrors.some(mirror=>{
   mirror.getWorldPosition(pos).project(camera);
   return pos.z<=1&&pos.z>=0&&Math.abs(pos.x)<1.45&&Math.abs(pos.y)<1.15;
  }))return;
  last=now;
  rear.position.copy(camera.position);
  rear.rotation.set(-.055,heading,0,'YXZ');
  const prev=renderer.getRenderTarget(),shadows=renderer.shadowMap.autoUpdate;
  try{
   body.visible=false;
   renderer.shadowMap.autoUpdate=false;
   renderer.setRenderTarget(target);
   renderer.render(scene,rear);
  }finally{
   renderer.setRenderTarget(prev);
   renderer.shadowMap.autoUpdate=shadows;
   body.visible=true;
  }
 };
}

export function makeCockpit(scene,camera,renderer){
 camera.layers.enable(1); // Only the main view sees windshield droplets.
 const root=new T.Group(),body=new T.Group();
 root.visible=false;root.add(body);scene.add(root);
 const models=new Map(),lighting=cabinLighting();
 let shell,active,reflect,buffers;
 function update(state){
  root.visible=!!state;
  if(!state)return;
  const {id,shift,back}=state.seat;
  if(active?.id!==id){
   if(active)body.remove(active.wheel.root,active.displays.root);
   if(shell)shell.update(id);
   else shell=makeCabinShell(body,{model:id});
   buffers??=displayBuffers();
   if(!models.has(id))models.set(id,{id,wheel:makeWheel(id),displays:makeDisplays(id,buffers)});
   active=models.get(id);
   body.add(active.wheel.root,active.displays.root);
   reflect??=makeMirror(body,scene,camera,renderer);
   lighting.bind(body,shell.tint);
  }
  // World space keeps the dash facing the road as the player looks around.
  root.position.copy(camera.position);
  root.rotation.y=state.heading-Math.PI;
  body.position.set(shift,-back*.18,-back);
  lighting.update(state.darkness??(state.night?1:0),camera,root,body);
  const steer=steeringInput(state.steer);
  active.wheel.update(steer,state.dt);
  active.displays.update(state,steer);
  reflect(state.quality,state.heading);
 }
 return {root,update};
}

import * as T from './vendor/three.module.js';
import {speedValue} from './settings-core.js';
import {drawDrivingDisplay,drawNavigation} from './driving-view.js';

const screens={
 y:{w:.406,h:.254,x:.36,y:-.295,accent:'#007c6e'},
 three:{w:.396,h:.247,x:.36,y:-.294,accent:'#186cca'},
 x:{w:.420,h:.274,x:.355,y:-.294,accent:'#007a77'},
 truck:{w:.455,h:.246,x:.34,y:-.280,accent:'#a1460b'}
};

function canvas(width,height){
 const c=document.createElement('canvas');
 c.width=width;c.height=height;
 return c.getContext('2d');
}

// Sample the same geographic and traffic views as the full-size map. The
// canvases are shared by the different cars, only one of which is ever shown.
export function displayBuffers(){
 return {center:canvas(1024,640),drive:canvas(455,580),map:canvas(569,580),cluster:canvas(820,320)};
}

function screenMesh(w,h,ctx){
 const texture=new T.CanvasTexture(ctx.canvas);
 texture.colorSpace=T.SRGBColorSpace;
 const group=new T.Group();
 const r=.016,a=w/2,b=h/2;
 const shape=new T.Shape();
 shape.moveTo(-a+r,-b).lineTo(a-r,-b).quadraticCurveTo(a,-b,a,-b+r)
  .lineTo(a,b-r).quadraticCurveTo(a,b,a-r,b).lineTo(-a+r,b)
  .quadraticCurveTo(-a,b,-a,b-r).lineTo(-a,-b+r).quadraticCurveTo(-a,-b,-a+r,-b);
 const frame=new T.ExtrudeGeometry(shape,{depth:.012,bevelSize:.009,bevelThickness:.004,bevelSegments:2,curveSegments:6});
 const bezel=new T.Mesh(frame,new T.MeshStandardMaterial({color:0x242629,metalness:.49,roughness:.29,emissive:0x0b0d11}));
 bezel.position.z=-.012;group.add(bezel);
 const glass=new T.ShapeGeometry(shape,6),{position,uv}=glass.attributes;
 for(let i=0;i<position.count;i++)uv.setXY(i,.5+position.getX(i)/w,.5+position.getY(i)/h);
 const face=new T.Mesh(glass,new T.MeshBasicMaterial({map:texture,toneMapped:false}));
 face.position.z=.005;group.add(face);
 return {group,texture};
}

function gearFor(speed,reverse){return reverse?'R':Math.abs(speed)>.05?'D':'P'}

function dial(ctx,state,x,y,centered=false){
 const {speed,units,night,reverse}=state;
 const gear=gearFor(speed,reverse);
 ctx.textAlign=centered?'center':'left';
 ctx.fillStyle=night?'#deebfa':'#18212c';
 ctx.font='600 122px system-ui';
 ctx.fillText(String(speedValue(speed,units)),x,y);
 ctx.font='650 29px system-ui';
 ctx.fillStyle=night?'#a7bbcc':'#354757';
 ctx.fillText(units.toUpperCase(),x,y+38);
 ctx.textAlign='left';
 for(const [i,mode] of ['P','R','N','D'].entries()){
  ctx.fillStyle=gear===mode?(reverse?'#e34445':night?'#82ede2':'#111b23'):night?'#687281':'#677583';
  ctx.font=gear===mode?'800 34px system-ui':'600 30px system-ui';
  ctx.fillText(mode,30+i*43,47);
 }
}

function drawCenter(buffers,state,accent){
 const {center:ctx,drive,map}=buffers;
 const {night,assist,time,road}=state;
 drawDrivingDisplay(drive,455,580,{...state,compact:true,labels:false});
 // The centre screen is scaled down to about a quarter of its canvas size.
 drawNavigation(map,569,580,{...state,markerScale:night?4:3});
 ctx.drawImage(drive.canvas,0,0);
 ctx.drawImage(map.canvas,455,0);
 // Preserve road contrast on the small glass display in bright daylight.
 if(!night){
  ctx.globalCompositeOperation='multiply';
  ctx.drawImage(map.canvas,455,0);
  ctx.globalCompositeOperation='source-over';
 }
 dial(ctx,state,27,175);
 ctx.fillStyle=night?'#152026':'#f7f9fb';
 ctx.fillRect(455,0,569,68);
 ctx.fillStyle=night?'#394957':'#bdc6ce';ctx.fillRect(453,0,3,580);ctx.fillRect(455,68,569,3);
 ctx.fillStyle=night?'#d9e8f4':'#17232a';ctx.font='650 34px system-ui';
 ctx.fillText(road||'Navigation',482,46,360);
 ctx.textAlign='right';ctx.fillText(time,997,46,131);ctx.textAlign='left';
 // A dark status rail remains readable across both day and night exposures.
 ctx.fillStyle='#111820';ctx.fillRect(0,580,1024,60);
 ctx.fillStyle=assist?'#79e5cf':'#d9e3e9';ctx.font='600 30px system-ui';
 ctx.fillText(assist?'Auto drive':'Manual',28,622);
 ctx.fillStyle='#aebfcb';ctx.textAlign='right';ctx.fillText('Navigation',996,622);ctx.textAlign='left';
 ctx.fillStyle=night?'#73c9ee':accent;
 ctx.fillRect(455,577,569,5);
}

function drawCluster(ctx,state){
 ctx.fillStyle='#080d13';ctx.fillRect(0,0,820,320);
 dial(ctx,{...state,night:true},410,162,true);
 ctx.textAlign='right';ctx.fillStyle='#d8e2e3';ctx.font='600 25px system-ui';ctx.fillText(state.road,782,46,252);ctx.textAlign='left';
 const bend=state.steer*45;
 ctx.strokeStyle=state.assist?'#63c6b7':'#586471';ctx.lineWidth=4;
 ctx.beginPath();ctx.moveTo(251,320);ctx.lineTo(360+bend,218);ctx.moveTo(569,320);ctx.lineTo(460+bend,218);ctx.stroke();
 ctx.fillStyle='#b8d4dd';ctx.fillRect(398,258,24,43);
}

export function makeDisplays(id,buffers){
 const spec=screens[id]||{w:.284,h:.174,x:.34,y:-.32,accent:'#0b7175'},root=new T.Group();
 root.name='cockpit-displays-'+id;
 const center=screenMesh(spec.w,spec.h,buffers.center);
 center.group.position.set(spec.x,spec.y,-.71);
 center.group.rotation.set(-.085,-.073,0);
 root.add(center.group);
 const arm=new T.Mesh(new T.BoxGeometry(.045,.038,.108),new T.MeshStandardMaterial({color:0x111419,roughness:.46,metalness:.72}));
 arm.position.set(spec.x,spec.y-.085,-.766);root.add(arm);
 let cluster;
 if(id==='x'||!screens[id]){
  cluster=screenMesh(.310,.120,buffers.cluster);
  cluster.group.position.set(-.136,-.225,-.756);cluster.group.rotation.x=-.045;
  root.add(cluster.group);
 }
 let last=-Infinity,lastNight;
 function update(frame,steer){
  const now=performance.now();
  if(now-last<125&&lastNight===frame.night)return;
  last=now;lastNight=frame.night;
  const state={...frame.displayState(),reverse:frame.reverse,night:frame.night,time:frame.time,steer};
  drawCenter(buffers,state,spec.accent);center.texture.needsUpdate=true;
  if(!cluster)return;
  const {speed,units,reverse,road,assist}=state;
  const inputs=[speedValue(speed,units),gearFor(speed,reverse),units,road,assist,steer];
  const paint=buffers.clusterPaint;
  // Each cluster texture reads the shared canvas when its own upload is due.
  if(paint?.texture===cluster.texture&&inputs.every((value,i)=>Object.is(value,paint.inputs[i])))return;
  drawCluster(buffers.cluster,state);
  cluster.texture.needsUpdate=true;
  buffers.clusterPaint={texture:cluster.texture,inputs};
 }
 return {root,update};
}

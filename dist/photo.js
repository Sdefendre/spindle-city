import {Vector3,Euler,MathUtils} from './vendor/three.module.js';
const {clamp}=MathUtils;

// Borrow the presentation camera, not the chase controller. Only the subject and
// cockpit visibility change, even when detaching from the first-person view.
export function createPhotoCamera(camera,subject,cockpit,invalidate=()=>{}){
 const saved={position:camera.position.clone(),rotation:camera.quaternion.clone(),fov:camera.fov,
  subject:subject.visible,cockpit:cockpit.visible};
 const center=subject.getWorldPosition(new Vector3());center.y+=1.37;
 const angles=new Euler().setFromQuaternion(camera.quaternion,'YXZ');
 const offset=new Vector3();let orbit=true;
 subject.visible=true;cockpit.visible=false;
 function aim(){
  invalidate();
  camera.quaternion.setFromEuler(angles);
  if(orbit){
   camera.position.copy(center).add(offset.set(0,0,radius).applyQuaternion(camera.quaternion));
   camera.position.y=Math.max(.25,camera.position.y);
  }
 }
 let radius=clamp(camera.position.distanceTo(center),3,22);
 function reframe(){
  orbit=true;angles.x=-.16;angles.z=0;aim();
 }
 if(!saved.subject||saved.cockpit){radius=6.5;reframe()}
 return {
  get orbit(){return orbit},
  toggle(){if(orbit){orbit=false;invalidate()}else reframe()},
  look(dx,dy){
   angles.y-=dx;
   const limit=orbit?Math.asin(clamp((center.y-.25)/radius,0,1)):1.52;
   angles.x=clamp(angles.x-dy,-1.52,limit);aim();
  },
  fly(right,up,forward){
   orbit=false;invalidate();
   camera.position.add(offset.set(right,0,-forward).applyQuaternion(camera.quaternion));
   camera.position.y=clamp(camera.position.y+up,.25,150);
  },
  zoom(fov){camera.fov=clamp(fov,25,95);camera.updateProjectionMatrix();invalidate()},
  restore(){
   camera.position.copy(saved.position);camera.quaternion.copy(saved.rotation);camera.fov=saved.fov;
   camera.updateProjectionMatrix();camera.updateMatrixWorld();
   subject.visible=saved.subject;cockpit.visible=saved.cockpit;
  },
 };
}

// The preview uses compositor filters. Safari versions without canvas.filter
// use the corresponding sRGB transforms once, at shutter time only.
export const looks=[
 {name:'Natural',css:'none'},
 {name:'Noir',css:'grayscale(1) contrast(1.18)',saturation:0,contrast:1.18},
 {name:'Warm',css:'sepia(.35) saturate(1.4)',sepia:.35,saturation:1.4},
 {name:'Vivid',css:'saturate(1.65) contrast(1.08)',saturation:1.65,contrast:1.08},
 {name:'Vintage',css:'sepia(.72) contrast(.88)',sepia:.72,contrast:.88},
];
export function tint(data,{sepia=0,saturation=1,contrast=1}){
 for(let i=0;i<data.length;i+=4){
  let r=data[i],g=data[i+1],b=data[i+2];
  const sr=.393*r+.769*g+.189*b,sg=.349*r+.686*g+.168*b,sb=.272*r+.534*g+.131*b;
  r=Math.min(255,r+(sr-r)*sepia);g=Math.min(255,g+(sg-g)*sepia);b=Math.min(255,b+(sb-b)*sepia);
  const y=.2126*r+.7152*g+.0722*b;
  data[i]=(y+(r-y)*saturation-127.5)*contrast+127.5;
  data[i+1]=(y+(g-y)*saturation-127.5)*contrast+127.5;
  data[i+2]=(y+(b-y)*saturation-127.5)*contrast+127.5;
 }
}
export function capturePhoto(canvas,output,render,look){
 output.width=canvas.width;output.height=canvas.height;
 const ctx=output.getContext('2d');
 if('filter' in ctx)ctx.filter=look.css;
 render(); // drawImage must read WebGL synchronously, before the buffer is discarded.
 ctx.drawImage(canvas,0,0);
 if(look.css!=='none'&&(!ctx.filter||ctx.filter==='none')){
  const image=ctx.getImageData(0,0,output.width,output.height);
  tint(image.data,look);ctx.putImageData(image,0,0);
 }
 return new Promise((resolve,reject)=>output.toBlob(blob=>blob?resolve(blob):reject(new Error('PNG unavailable')),'image/png'));
}

export function initPhoto({camera,canvas,cockpit,getSubject,render,resetInput}){
 const $=id=>document.getElementById(id),dialog=$('photoMode'),stage=$('photoStage'),slider=$('photoFov');
 const filters=$('photoFilters'),keys=new Set(),points=new Map();
 let lens,previousCinema,previousFilter,time,index=0,busy=false,dirty=false;
 function invalidate(){dirty=true}
 function draw(){render(time);dirty=false}
 window.addEventListener('resize',invalidate);
 function filter(i){
  invalidate();
  index=(i+looks.length)%looks.length;canvas.style.filter=looks[index].css;
  for(const [j,b] of [...filters.children].entries())b.setAttribute('aria-pressed',String(index===j));
 }
 for(const [i,look] of looks.entries()){
  const b=document.createElement('button');b.textContent=look.name;b.onclick=()=>filter(i);filters.append(b);
 }
 function syncLens(){
  $('photoMove').textContent=lens.orbit?'Orbit':'Fly';
  slider.value=Math.round(camera.fov);$('photoDegrees').textContent=slider.value+'°';
 }
 function zoom(v){lens.zoom(v);syncLens()}
 function move(){lens.toggle();syncLens()}
 function fly(x,y,z){const wasOrbit=lens.orbit;lens.fly(x,y,z);if(wasOrbit)syncLens()}
 function clear(){keys.clear();points.clear()}
 function open(){
  if(dialog.open||$('bustedFade')?.style.pointerEvents==='auto')return;
  resetInput();clear();time=performance.now()/1000;
  previousCinema=document.body.classList.contains('cinematic');previousFilter=canvas.style.filter;
  document.body.classList.add('cinematic','taking-photo');
  lens=createPhotoCamera(camera,getSubject(),cockpit,invalidate);
  dialog.classList.remove('clean');$('photoStatus').textContent='';
  filter(0);syncLens();dialog.showModal();stage.focus();
 }
 function close(){
  if(!dialog.open)return;
  lens.restore();lens=null;canvas.style.filter=previousFilter;
  document.body.classList.toggle('cinematic',previousCinema);document.body.classList.remove('taking-photo');
  clear();resetInput();dialog.close();$('photoButton').blur();
 }
 function hide(){dialog.classList.toggle('clean');stage.focus()}
 async function save(){
  if(busy||!dialog.open)return;
  busy=true;$('savePhoto').disabled=true;$('photoStatus').textContent='Encoding…';
  const output=document.createElement('canvas');
  try{
   const blob=await capturePhoto(canvas,output,draw,looks[index]);
   const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='spindle-city-'+Date.now()+'.png';
   document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
   $('photoStatus').textContent='PNG ready';
  }catch{$('photoStatus').textContent='Could not save PNG'}
  finally{output.width=output.height=0;busy=false;$('savePhoto').disabled=false}
 }
 $('photoExit').onclick=close;$('photoHide').onclick=hide;$('photoMove').onclick=move;
 $('savePhoto').onclick=save;slider.oninput=()=>zoom(+slider.value);
 dialog.oncancel=e=>{e.preventDefault();close()};
 dialog.addEventListener('keydown',e=>{
  e.stopPropagation();if(e.ctrlKey||e.metaKey||e.altKey)return;
  const k=e.key.toLowerCase();
  if(k==='escape'||k==='p'){e.preventDefault();if(!e.repeat)close()}
  else if(!e.repeat&&k==='h')hide();
  else if(!e.repeat&&k==='o')move();
  else if(!e.repeat&&k==='f')filter(index+1);
  else if(k==='enter'&&e.target===stage){e.preventDefault();if(!e.repeat)save()}
  else keys.add(k);
 });
 dialog.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
 window.addEventListener('blur',clear);
 stage.onwheel=e=>{e.preventDefault();zoom(camera.fov+e.deltaY*.035)};
 stage.onpointerdown=e=>{
  stage.setPointerCapture(e.pointerId);points.set(e.pointerId,{x:e.clientX,y:e.clientY,tap:!points.size});
  if(points.size>1)for(const p of points.values())p.tap=false;
 };
 stage.onpointermove=e=>{
  const p=points.get(e.pointerId);if(!p)return;
  const x=e.clientX,y=e.clientY,dx=x-p.x,dy=y-p.y;
  if(!dx&&!dy)return;
  if(points.size===1){
   if(p.tap&&Math.hypot(dx,dy)<4)return;
   lens.look(dx*.005,dy*.005);
  }else if(points.size===2){
   const other=[...points.values()].find(q=>q!==p);
   const before=Math.hypot(p.x-other.x,p.y-other.y),after=Math.hypot(x-other.x,y-other.y);
   zoom(camera.fov+(before-after)*.13);
  }
  p.tap=false;p.x=x;p.y=y;
 };
 let tapped=false;
 stage.onpointerup=e=>{tapped=points.get(e.pointerId)?.tap;points.delete(e.pointerId)};
 stage.onclick=()=>{if(tapped&&dialog.classList.contains('clean'))hide();tapped=false};
 stage.onpointercancel=stage.onlostpointercapture=e=>points.delete(e.pointerId);
 for(const b of dialog.querySelectorAll('[data-fly]')){
  b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);keys.add(b.dataset.fly)};
  b.onlostpointercapture=b.onpointercancel=b.onpointerup=()=>keys.delete(b.dataset.fly);
 }
 function pad(frame,dt){
  const {pressed:p,look,move:stick,throttle,brake,reverse}=frame;
  if(p.photo||p.back){close();return}
  if(p.view)move();if(p.map)hide();if(p.confirm)save();
  if(p.left||p.right)filter(index+(p.right?1:-1));
  if(p.up||p.down)zoom(camera.fov+(p.up?-5:5));
  if(look.x||look.y)lens.look(look.x*dt*2,look.y*dt*2);
  if(stick.x||stick.y||throttle||brake||reverse)fly(stick.x*dt*8,(throttle-brake-reverse)*dt*8,-stick.y*dt*8);
 }
 function frame(dt){
  const axis=(a,b)=>(Number(keys.has(a))-Number(keys.has(b)))*dt*8;
  const x=axis('d','a'),y=axis('e','q'),z=axis('w','s');
  if(x||y||z)fly(x,y,z);
  if(dirty)draw();
 }
 return {open,pad,frame,clear,get active(){return dialog.open}};
}

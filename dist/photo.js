// Photo mode: an orbit or free-flying camera, colour looks and PNG capture.
// `camera` is {eye:[x,y,z], target:[x,y,z], fov}; `subject` is {at:[x,y,z], visible}.
const clamp=(v,a,b)=>v<a?a:v>b?b:v;

export function createPhotoCamera(camera,subject,cockpit,invalidate=()=>{}){
 const saved={eye:[...camera.eye],target:[...camera.target],fov:camera.fov,subject:subject.visible,cockpit:cockpit.visible};
 const center=[subject.at[0],subject.at[1]+1.37,subject.at[2]];
 const eye=[...camera.eye];
 // Yaw turns about Y, pitch tilts up; the camera looks down its local -Z.
 let dx=camera.target[0]-eye[0],dy=camera.target[1]-eye[1],dz=camera.target[2]-eye[2];
 let yaw=Math.atan2(-dx,-dz),pitch=Math.atan2(dy,Math.hypot(dx,dz)),orbit=true;
 let radius=clamp(Math.hypot(eye[0]-center[0],eye[1]-center[1],eye[2]-center[2]),3,22);
 subject.visible=true;cockpit.visible=false;
 // Rotate a camera-space offset into the world.
 function turn(x,y,z){
  const cp=Math.cos(pitch),sp=Math.sin(pitch),cy=Math.cos(yaw),sy=Math.sin(yaw);
  const y1=y*cp-z*sp,z1=y*sp+z*cp;
  return [x*cy+z1*sy,y1,-x*sy+z1*cy];
 }
 function aim(){
  invalidate();
  if(orbit){const o=turn(0,0,radius);eye[0]=center[0]+o[0];eye[1]=Math.max(.25,center[1]+o[1]);eye[2]=center[2]+o[2]}
  const f=turn(0,0,-10);
  camera.eye=[...eye];camera.target=[eye[0]+f[0],eye[1]+f[1],eye[2]+f[2]];
 }
 function reframe(){orbit=true;pitch=-.16;aim()}
 if(!saved.subject||saved.cockpit){radius=6.5;reframe()}
 return {
  get orbit(){return orbit},
  toggle(){if(orbit){orbit=false;invalidate()}else reframe()},
  look(x,y){
   yaw-=x;
   const limit=orbit?Math.asin(clamp((center[1]-.25)/radius,0,1)):1.52;
   pitch=clamp(pitch-y,-1.52,limit);aim();
  },
  fly(right,up,forward){
   orbit=false;
   const o=turn(right,0,-forward);
   eye[0]+=o[0];eye[2]+=o[2];eye[1]=clamp(eye[1]+o[1]+up,.25,150);aim();
  },
  zoom(fov){camera.fov=clamp(fov,25,95);invalidate()},
  restore(){camera.eye=saved.eye;camera.target=saved.target;camera.fov=saved.fov;subject.visible=saved.subject;cockpit.visible=saved.cockpit}
 };
}
export const looks=[
 {name:'Natural',css:'none'},
 {name:'Noir',css:'grayscale(1) contrast(1.18)',saturation:0,contrast:1.18},
 {name:'Warm',css:'sepia(.35) saturate(1.4)',sepia:.35,saturation:1.4},
 {name:'Vivid',css:'saturate(1.65) contrast(1.08)',saturation:1.65,contrast:1.08},
 {name:'Vintage',css:'sepia(.72) contrast(.88)',sepia:.72,contrast:.88},
 {name:'Portrait',css:'sepia(.18) saturate(1.12) contrast(.94) brightness(1.06)',sepia:.18,saturation:1.12,contrast:.94,brightness:1.06},
 {name:'Chrome',css:'sepia(.12) hue-rotate(-10deg) saturate(1.32) contrast(1.16) brightness(.98)',sepia:.12,hue:-10,saturation:1.32,contrast:1.16,brightness:.98},
 {name:'Cinema',css:'sepia(.08) hue-rotate(-16deg) saturate(.88) contrast(1.22) brightness(.94)',sepia:.08,hue:-16,saturation:.88,contrast:1.22,brightness:.94},
];
export function tint(data,{sepia=0,hue=0,saturation=1,contrast=1,brightness=1}){
 const rad=hue*Math.PI/180,c=Math.cos(rad),s=Math.sin(rad);
 const h00=.213+c*.787-s*.213,h01=.715-c*.715-s*.715,h02=.072-c*.072+s*.928;
 const h10=.213-c*.213+s*.143,h11=.715+c*.285+s*.140,h12=.072-c*.072-s*.283;
 const h20=.213-c*.213-s*.787,h21=.715-c*.715+s*.715,h22=.072+c*.928+s*.072;
 for(let i=0;i<data.length;i+=4){
  let r=data[i],g=data[i+1],b=data[i+2];
  if(sepia){
   const sr=.393*r+.769*g+.189*b,sg=.349*r+.686*g+.168*b,sb=.272*r+.534*g+.131*b;
   r=clamp(r+(sr-r)*sepia,0,255);g=clamp(g+(sg-g)*sepia,0,255);b=clamp(b+(sb-b)*sepia,0,255);
  }
  if(hue){
   const nr=h00*r+h01*g+h02*b,ng=h10*r+h11*g+h12*b,nb=h20*r+h21*g+h22*b;
   r=clamp(nr,0,255);g=clamp(ng,0,255);b=clamp(nb,0,255);
  }
  if(saturation!==1){
   const y=.2126*r+.7152*g+.0722*b;
   r=clamp(y+(r-y)*saturation,0,255);g=clamp(y+(g-y)*saturation,0,255);b=clamp(y+(b-y)*saturation,0,255);
  }
  if(contrast!==1){
   r=clamp((r-127.5)*contrast+127.5,0,255);g=clamp((g-127.5)*contrast+127.5,0,255);b=clamp((b-127.5)*contrast+127.5,0,255);
  }
  if(brightness!==1){
   r=clamp(r*brightness,0,255);g=clamp(g*brightness,0,255);b=clamp(b*brightness,0,255);
  }
  data[i]=r;data[i+1]=g;data[i+2]=b;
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
 const filters=$('photoFilters'),hideBtn=$('photoHide'),keys=new Set(),points=new Map();
 let lens,previousCinema,previousFilter,time,index=0,busy=false,dirty=false,gridOn=false;
 const gridBtn=$('photoGridToggle'),live=$('photoAnnouncement');
 function announce(msg){live.textContent=msg}
 function invalidate(){dirty=true}
 function draw(){render(time);dirty=false}
 window.addEventListener('resize',invalidate);
 function syncGrid(){
  dialog.classList.toggle('show-grid',gridOn);
  gridBtn.setAttribute('aria-pressed',String(gridOn));
 }
 function toggleGrid(){
  gridOn=!gridOn;syncGrid();
  const clean=dialog.classList.contains('clean');
  announce(gridOn?(clean?'Rule of thirds grid on, hidden in clean view':'Rule of thirds grid on'):'Rule of thirds grid off');
 }
 function filter(i,notify=true){
  invalidate();
  index=(i+looks.length)%looks.length;canvas.style.filter=looks[index].css;
  for(const [j,b] of [...filters.children].entries()){
   const active=index===j;b.setAttribute('aria-pressed',String(active));
   if(active&&dialog.open)b.scrollIntoView?.({block:'nearest',inline:'nearest'});
  }
  if(notify&&dialog.open)announce(looks[index].name+' color grade');
 }
 for(const [i,look] of looks.entries()){
  const b=document.createElement('button');b.type='button';b.textContent=look.name;
  b.setAttribute('aria-pressed','false');b.onclick=()=>filter(i);filters.append(b);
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
  dialog.classList.remove('clean');hideBtn.setAttribute('aria-pressed','false');
  syncGrid();$('photoStatus').textContent='';live.textContent='';
  filter(0,false);syncLens();dialog.showModal();stage.focus();
 }
 function close(){
  if(!dialog.open)return;
  lens.restore();lens=null;canvas.style.filter=previousFilter;
  document.body.classList.toggle('cinematic',previousCinema);document.body.classList.remove('taking-photo');
  clear();resetInput();dialog.close();$('photoButton').blur();
 }
 function hide(){
  const clean=dialog.classList.toggle('clean');
  hideBtn.setAttribute('aria-pressed',String(clean));
  announce(clean?'Clean view on':'Clean view off');
  stage.focus();
 }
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
 $('photoExit').onclick=close;hideBtn.onclick=hide;gridBtn.onclick=toggleGrid;$('photoMove').onclick=move;
 $('savePhoto').onclick=save;slider.oninput=()=>zoom(+slider.value);
 dialog.oncancel=e=>{e.preventDefault();close()};
 dialog.addEventListener('keydown',e=>{
  e.stopPropagation();if(e.ctrlKey||e.metaKey||e.altKey)return;
  const k=e.key.toLowerCase();
  if(k==='escape'||k==='p'){e.preventDefault();if(!e.repeat)close()}
  else if(k==='h'){if(!e.repeat)hide()}
  else if(k==='g'){if(!e.repeat)toggleGrid()}
  else if(k==='o'){if(!e.repeat)move()}
  else if(k==='f'){if(!e.repeat)filter(index+(e.shiftKey?-1:1))}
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

import {stations} from './radio.js';

// Replacing even identical text nodes can force layout on the next frame.
export function setText(el,text){
 text=text??'';
 if(el.textContent!==text)el.textContent=text;
}

// Keep Pause underneath the photo dialog so closing it cannot restart motion.
export function stopForSafety(photo,vehicle,cancelAuto,pause){
 if(photo.active)photo.clear();
 cancelAuto?.();
 if(vehicle){vehicle.velocity=0;vehicle.steer=0}
 pause();
}

// Cinematic is a HUD preference, not a pause. Keep normal look and driving input.
export function bindCinematic(body,canvas,button,resume,exit,resetTouch){
 let tap=null;
 function toggle(){
  if(body.classList.contains('taking-photo'))return;
  tap=null;
  const hidden=body.classList.toggle('cinematic');
  if(hidden)resetTouch();
  button.textContent=hidden?'Show HUD':'Cinematic · hide HUD';
 }
 button.onclick=()=>{toggle();resume()};
 exit.onclick=()=>{if(body.classList.contains('cinematic'))toggle();exit.blur()};
 canvas.addEventListener('pointerdown',e=>{
  tap=e.pointerType!=='mouse'&&body.classList.contains('cinematic')?e:null;
 });
 // Revealing controls on pointerup can retarget the same tap's click to Pause.
 canvas.addEventListener('click',e=>{
  if(!tap)return;
  if(Math.hypot(e.clientX-tap.clientX,e.clientY-tap.clientY)<8&&body.classList.contains('cinematic'))toggle();
  tap=null;
 });
 canvas.addEventListener('pointercancel',()=>tap=null);
 return toggle;
}

// Keep a single set of travel buttons and handlers, even after a rotation.
export function dockTravel(resume){
 const compact=matchMedia('(max-width:800px)'),tray=document.getElementById('pauseTravel');
 const bar=document.querySelector('.top-actions');
 const actions=['cityButton','highwayButton','autoButton'].map(id=>document.getElementById(id));
 function dock(){if(compact.matches)tray.append(...actions);else bar.prepend(...actions)}
 tray.addEventListener('click',e=>{if(e.target.closest('button'))resume()},true);
 compact.addEventListener('change',dock);dock();
}

export function bindHelp(audio,resetInput){
 const $=id=>document.getElementById(id),dialog=$('helpPanel'),select=$('stationSelect');
 const levels=dialog.querySelectorAll('[data-level]');
 for(const [id,station] of stations.entries())select.add(new Option(station.name,id));
 select.onchange=()=>audio.setMix({station:+select.value});
 for(const level of levels)level.oninput=()=>{
  level.nextElementSibling.value=level.value+'%';
  audio.setMix({[level.dataset.level]:level.value/100});
 };
 function open(){
  const mix=audio.mix;
  for(const level of levels){
   level.value=Math.round(mix[level.dataset.level]*100);
   level.nextElementSibling.value=level.value+'%';
  }
  select.value=mix.station;resetInput();dialog.showModal();dialog.scrollTop=0;
 }
 function close(){dialog.close();resetInput();$('helpButton').blur()}
 dialog.onkeydown=e=>{
  e.stopPropagation();
  if(e.key.toLowerCase()==='h'&&!e.repeat&&!e.metaKey&&!e.ctrlKey){e.preventDefault();close()}
 };
 dialog.oncancel=e=>{e.preventDefault();close()};
 $('helpButton').onclick=$('pauseHelp').onclick=open;$('closeHelp').onclick=close;
 return {dialog,open,close,get active(){return dialog.open}};
}

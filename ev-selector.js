import {loadEV,makePlayerSuv,upgradeEV,models} from './vehicles.js';
import {finish} from './garage.js';

const key='spindle-city-ev-v1';
export function savedEV(){
 try{
  const id=localStorage.getItem(key);
  if(Object.hasOwn(models,id))return id;
 }catch{}
 return 'y';
}

// Swap the visual root only. The driving solver, health, repair cost, active
// route and mission callbacks all continue to use the same car object.
export function replaceEV(car,id,city,quality){
 if(!car.evId||!Object.hasOwn(models,id)||car.evId===id)return false;
 const previous=car.root;
 if(previous.userData.placeholder&&upgradeEV(previous,city,quality,id)){car.evId=id;car.model=previous.name;finish(car);return true}
 const next=makePlayerSuv(city,quality,id);
 next.position.copy(previous.position);
 // The driving loop writes yaw only. Preserve the same Euler representation.
 next.rotation.copy(previous.rotation);
 next.visible=previous.visible;
 next.userData.setTilt(car.pitch||0,car.roll||0);
 next.userData.setBrake(car.drive?.braking||car.drive?.reversing?1:0);
 next.userData.updateWheels(0,car.steer||0,0);
 car.root=next;car.evId=id;car.model=next.name;
 finish(car);
 previous.removeFromParent();
 const resources=new Set();
 previous.traverse(o=>{
  if(!o.isMesh)return;
  resources.add(o.geometry);
  if(o.material!==city.contactShadowMat)resources.add(o.material);
 });
 for(const resource of resources)resource.dispose();
 return true;
}

export function bindEVSelector(car,city,settings,toast){
 const start=document.querySelector('#startEV'),hud=document.querySelector('#driveEV');
 for(const select of [start,hud]){
  for(const [id,name] of Object.entries(models))select.add(new Option(name,id));
  select.value=car.evId;
  select.onchange=async()=>{
   const id=select.value;
   if(id===car.evId)return;
   start.disabled=hud.disabled=true;
   try{
    await loadEV(id);
    if(replaceEV(car,id,city,settings.tier)){
     try{localStorage.setItem(key,car.evId)}catch{}
     if(select===hud)toast(car.model);
    }
   }catch{
    toast('Vehicle unavailable. Check your connection and try again.');
   }finally{
    start.value=hud.value=car.evId;
    start.disabled=hud.disabled=false;
    if(select===hud)select.blur();
   }
  };
 }
}

import {hit,service} from './vehicle-core.js';
import {navOverlays} from './driving-view.js';
import {translucentForeground} from './wet-reflections.js';
import {CanvasTexture,DoubleSide,Mesh,MeshBasicMaterial,RingGeometry,Sprite,SpriteMaterial} from './vendor/three.module.js';

const paints=[null,'#237995','#bc4435','#f4b843'];
export function finish(car){
 const {paint,tail}=car.root.userData,health=car.health??100;
 paint.userData.factory??=paint.color.clone();
 if(car.paint)paint.color.set(paints[car.paint]);else paint.color.copy(paint.userData.factory);
 const condition=.22+.0078*health;
 paint.color.multiplyScalar(condition);
 paint.userData.trafficFinish?.value.set(car.paint?1:0,condition);
 tail.userData.lens??=tail.color.clone();tail.userData.glow??=tail.emissive.clone();
 if(health<40){tail.color.set(0x221f23);tail.emissive.set(0)}
 else{tail.color.copy(tail.userData.lens);tail.emissive.copy(tail.userData.glow)}
}

function smoke({scene,S}){
 const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
 // A single shared soft-edged plume. Stagger the lobes so a four-sprite
 // mobile plume still has a distinct silhouette against the street.
 const ctx=canvas.getContext('2d');
 for(const [x,y,r] of [[31,34,27],[19,31,18],[41,23,21],[42,42,17],[22,19,14]]){
  const fade=ctx.createRadialGradient(x,y,0,x,y,r);
  fade.addColorStop(0,'#fff');fade.addColorStop(.45,'#ffffffbd');fade.addColorStop(1,'#ffffff00');
  ctx.fillStyle=fade;ctx.fillRect(0,0,64,64);
 }
 const map=new CanvasTexture(canvas),puffs=[],limits={mobile:4,balanced:7,high:10};
 return (v,t,tier)=>{
  const count=v&&v.health<=35?limits[tier]:0;
  while(puffs.length<count){
   const puff=new Sprite(new SpriteMaterial({map,color:puffs.length%2?0x66656a:0x141317,...translucentForeground}));scene.add(puff);puffs.push(puff);
  }
  for(let i=0;i<puffs.length;i++){
   const p=puffs[i];p.visible=i<count;if(!p.visible)continue;
   const a=(t*.46+i/count)%1,drift=1.75-a*(.7+Math.abs(v.velocity||0)*.28);
   const s=Math.sin(v.heading),c=Math.cos(v.heading),side=.5+a*(1.15+.28*Math.sin(i+t));
   p.position.set(v.x*S+s*drift+c*side,1.38+a*3.45,v.y*S+c*drift-s*side);
   p.scale.setScalar(1.38+1.75*a);p.material.opacity=(v.destroyed?1:.9)*(1-a*a);
  }
 };
}

export function createGarage(g){
 const {Geo,scene,S,player,toast}=g,emit=smoke(g);
 const shop=Geo.nearestRoad(player.x-90,player.y-100,true,true);
 const ring=new Mesh(new RingGeometry(4.4,5,32),new MeshBasicMaterial({color:0x35d6a5,side:DoubleSide}));
 ring.rotation.x=-Math.PI/2;ring.position.set(shop.x*S,.19,shop.y*S);scene.add(ring);
 navOverlays.add((c,t)=>{
  const x=t.ox+shop.x*t.scale,y=t.oy+shop.y*t.scale;
  c.save();c.fillStyle='#087354';c.fillRect(x-8,y-8,16,16);c.font='bold 12px system-ui';c.fillStyle='white';c.fillText('+',x-5,y+4);
  if(t.full){c.fillStyle='#073d31';c.fillText('Repair & respray',x+11,y+4)}c.restore();
 });
 const hud=document.createElement('div');hud.id='carHealth';hud.hidden=true;
 hud.style.cssText='background:#101820da;color:white;border-radius:6px;padding:6px 9px;margin:0 0 7px auto;width:fit-content;font:700 11px system-ui';
 hud.innerHTML='<div></div><progress aria-label="Vehicle health" max="100" style="width:100px;height:7px"></progress>';
 document.querySelector('.clock').prepend(hud);
 const selector=document.createElement('select');
 selector.id='driveEV';selector.setAttribute('aria-label','Switch Tesla model');
 hud.append(selector);
 const bar=hud.querySelector('progress'),button=document.createElement('button');button.type='button';button.id='garage';
 button.style.cssText='background:#087354;color:white;margin:6px 0;width:100%;min-height:44px';
 document.querySelector('.auto-route').after(button);
 const nearby=()=>Math.hypot(player.x-shop.x,player.y-shop.y)<14;
 function label(){
  const v=g.vehicle;
  button.textContent=v&&(nearby()||v.destroyed)?(nearby()?'Repair & respray':'Roadside repair'):'Route to garage';
 }
 new MutationObserver(label).observe(document.getElementById('mapOverlay'),{attributes:true,attributeFilter:['class']});label();
 button.onclick=()=>{
  const v=g.vehicle;
  if(!v||!nearby()&&!v.destroyed){
   g.extras?.setWaypoint(shop);g.closeMap();return;
  }
  const result=service(v,{respray:nearby()});
  if(!result)return;
  finish(v);g.closeMap();toast(result.resprayed?'Repaired & resprayed':'Roadside repair complete');
 };
 let lastCar=null,wasNear=false;
 return {shop,update(t){
  const v=g.vehicle;
  if(v&&hit(v,v.drive?.impact)){
   finish(v);if(v.destroyed)toast('Wrecked · exit for another ride or open the map for repairs');
  }
  if(v!==lastCar){hud.hidden=!v;lastCar=v}
  if(v){
   const health=v.health??100;
   if(bar.value!==health||!hud.firstChild.textContent||hud.dataset.model!==v.model){
    selector.hidden=!v.evId;
    hud.dataset.model=v.model;bar.value=health;bar.style.accentColor=health<=35?'#ff6851':'#41dfac';
    hud.firstChild.textContent=health?`${v.evId?'EV':v.spec?.name||'SUV'} · ${health}%`:'WRECKED';
   }
  }
  const inside=nearby();
  const near=!!v&&inside;if(near&&!wasNear)toast('Garage · open map to repair & respray');wasNear=near;
  emit(v,t,g.quality);
 }};
}

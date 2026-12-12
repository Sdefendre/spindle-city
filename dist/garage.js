import {hit,repairCost,service} from './vehicle-core.js';
import {navOverlays} from './driving-view.js';

const paints=[null,'#237995','#bc4435','#f4b843'];
export function finish(car){
 const root=car.root,u=root.userData,health=car.health??100;
 const tint=m=>{
  m.userData.factory??=m.color.clone();
  if(car.paint)m.color.set(paints[car.paint]);else m.color.copy(m.userData.factory);
  m.color.multiplyScalar(.22+.0078*health);
 };
 const lamp=m=>{
  m.userData.lens??=m.color.clone();m.userData.glow??=m.emissive.clone();
  if(health<40){m.color.set(0x221f23);m.emissive.set(0)}
  else{m.color.copy(m.userData.lens);m.emissive.copy(m.userData.glow)}
 };
 if(u.paint){tint(u.paint);lamp(u.tail);return}
 // The starter's fallback panels and asynchronously decoded body have different materials.
 const seen=new Set();root.traverse(n=>{
  if(!n.isMesh)return;
  for(const m of [].concat(n.material)){
   if(seen.has(m))continue;seen.add(m);
   if(/^body(\.\d+)?$/i.test(m.name))tint(m);
   if(/rear_lights|glass_lights/i.test(m.name)&&m.emissive)lamp(m);
  }
 });
}

function smoke({T,scene,S}){
 const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
 // A single shared soft-edged plume. Stagger the lobes so a four-sprite
 // mobile plume still has a distinct silhouette against the street.
 const ctx=canvas.getContext('2d');
 for(const [x,y,r] of [[31,34,27],[19,31,18],[41,23,21],[42,42,17],[22,19,14]]){
  const fade=ctx.createRadialGradient(x,y,0,x,y,r);
  fade.addColorStop(0,'#fff');fade.addColorStop(.45,'#ffffffbd');fade.addColorStop(1,'#ffffff00');
  ctx.fillStyle=fade;ctx.fillRect(0,0,64,64);
 }
 const map=new T.CanvasTexture(canvas),puffs=[],limits={mobile:4,balanced:7,high:10};
 return (v,t,tier)=>{
  const count=v&&v.health<=35?limits[tier]:0;
  while(puffs.length<count){
   const puff=new T.Sprite(new T.SpriteMaterial({map,color:puffs.length%2?0x66656a:0x141317,transparent:true,depthWrite:false}));scene.add(puff);puffs.push(puff);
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
 const {Geo,T,scene,S,player,toast}=g,emit=smoke(g);
 const starter=g.cars.find(c=>c.root.userData.assetReady);
 starter?.root.userData.assetReady.then(()=>{if(starter.health!=null)finish(starter)});
 const shop=Geo.nearestRoad(player.x-90,player.y-100,true,true);
 const ring=new T.Mesh(new T.RingGeometry(4.4,5,32),new T.MeshBasicMaterial({color:0x35d6a5,side:T.DoubleSide}));
 ring.rotation.x=-Math.PI/2;ring.position.set(shop.x*S,.19,shop.y*S);scene.add(ring);
 navOverlays.add((c,t)=>{
  const x=t.ox+shop.x*t.scale,y=t.oy+shop.y*t.scale;
  c.save();c.fillStyle='#087354';c.fillRect(x-8,y-8,16,16);c.font='bold 12px system-ui';c.fillStyle='white';c.fillText('+',x-5,y+4);
  if(t.full){c.fillStyle='#073d31';c.fillText('Repair & paint',x+11,y+4)}c.restore();
 });
 const hud=document.createElement('div');hud.id='carHealth';hud.hidden=true;
 hud.style.cssText='background:#101820da;color:white;border-radius:6px;padding:6px 9px;margin:0 0 7px auto;width:fit-content;font:700 11px system-ui';
 hud.innerHTML='<div></div><progress aria-label="Vehicle health" max="100" style="width:100px;height:7px"></progress>';
 document.querySelector('.clock').prepend(hud);
 const bar=hud.querySelector('progress'),button=document.createElement('button');button.type='button';button.id='garage';
 button.style.cssText='background:#087354;color:white;margin:6px 0;width:100%;min-height:44px';
 document.querySelector('.auto-route').after(button);
 const nearby=()=>Math.hypot(player.x-shop.x,player.y-shop.y)<14;
 function label(){
  const v=g.vehicle;
  button.textContent=v&&(nearby()||v.destroyed)?`${nearby()?'Repair & paint':'Roadside repair'} · $${repairCost}`:`Route to garage · $${repairCost}`;
 }
 new MutationObserver(label).observe(document.getElementById('mapOverlay'),{attributes:true,attributeFilter:['class']});label();
 button.onclick=()=>{
  const v=g.vehicle,w=g.wanted;
  if(!v||!nearby()&&!v.destroyed){
   if(!g.missions)return;
   g.missions.setWaypoint(shop);g.closeMap();return;
  }
  if(!w||w.state.busted||!g.extras)return;
  const result=service(v,g.extras.state.cash,w.state,nearby()?visit:null,g.missions?.activeId,clock);
  if(!result){button.textContent=`Need $${repairCost} · earn cash on a job`;return}
  g.extras.addCash(-result.cost);finish(v);
  if(result.stars<w.state.stars)w.relieve(w.state.stars-result.stars);
  g.closeMap();toast(`Repaired & resprayed · −$${result.cost}`);
 };
 const visit={};
 let lastCar=null,wasNear=false,clock=0;
 return {shop,update(t){
  const v=g.vehicle;
  if(v&&hit(v,v.drive?.impact)){
   finish(v);if(v.destroyed)toast('Wrecked · exit for another ride or open the map for repairs');
  }
  if(v!==lastCar){hud.hidden=!v;lastCar=v}
  if(v){
   const health=v.health??100;
   if(bar.value!==health||!hud.firstChild.textContent||hud.dataset.model!==v.model){
    hud.dataset.model=v.model;bar.value=health;bar.style.accentColor=health<=35?'#ff6851':'#41dfac';
    hud.firstChild.textContent=health?`${v.spec?.name||'SUV'} · ${health}%`:'WRECKED';
   }
  }
  clock=t;const inside=nearby();if(!inside)visit.cooled=false;
  const near=!!v&&inside;if(near&&!wasNear)toast(`Garage · open map to repair & respray for $${repairCost}`);wasNear=near;
  emit(v,t,g.quality);
 }};
}

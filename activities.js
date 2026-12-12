import {buildActivities,leaderboard,score} from './activities-core.js';
import {makeCharacter} from './character.js';

// Launch through normal map buttons so D-pad, keyboard and touch share focus
// and activation. Objectives, GPS, timers, retry and cash belong to missions.
export function initActivities(g,{begin,abandon,active}){
 const {scene,T,Geo,S,config}=g,defs=buildActivities(config.id,Geo.driving,g.garage.shop);
 const key='spindle-trial-v1:'+config.id;
 const panel=document.createElement('section');panel.className='auto-route';panel.id='activities';
 panel.innerHTML='<h3>Street jobs</h3><div></div><p role="status"></p><p></p>';
 const choices=panel.querySelector('div'),[status,records]=panel.querySelectorAll('p');
 document.getElementById('garage').after(panel);
 const buttons=[];
 for(const d of defs){
  const button=document.createElement('button');button.type='button';button.id='start-'+d.id;
  button.textContent=d.id==='escape'?'Getaway · 2 stars':d.kind;button.style.minHeight='44px';
  button.onclick=()=>{if(active())return;if(begin(d))g.closeMap()};choices.append(button);buttons.push(button);
 }
 const stop=document.createElement('button');stop.type='button';stop.textContent='Stop current job';stop.style.minHeight='44px';
 stop.onclick=()=>{abandon();g.closeMap()};panel.prepend(stop);
 let times=[];
 try{times=leaderboard(localStorage.getItem(key))}catch{}
 function displayTimes(){records.textContent='Local top 5 · '+(times.length?times.map((t,i)=>`${i+1}. ${t.toFixed(2)}s`).join('   '):'No times yet')}
 displayTimes();
 function refresh(){
  stop.hidden=!active();stop.style.display=active()?'block':'none';choices.hidden=!!active();
  status.textContent=active()?'In progress: '+active().title:'Use any working vehicle.';
 }
 new MutationObserver(refresh).observe(document.getElementById('mapOverlay'),{attributes:true,attributeFilter:['class']});refresh();
 let passenger=null,gate=null;
 function showPassenger(p){
  passenger??=makeCharacter(scene);
  const road=Geo.nearestRoad(p.x,p.y,true),side=road.r.width/2+1.45;
  for(const sign of [1,-1,.7,-.7]){
   const x=road.x-Math.sin(road.angle)*side*sign,y=road.y+Math.cos(road.angle)*side*sign;
   if(Geo.blocked(x,y))continue;
   passenger.root.position.set(x*S,.09,y*S);passenger.root.rotation.y=Math.atan2(p.x-x,p.y-y);passenger.root.visible=true;return;
  }
  passenger.root.visible=false;
 }
 function showGate(p){
  if(!gate){
   gate=new T.Group();scene.add(gate);
   const box=new T.BoxGeometry(),gold=new T.MeshBasicMaterial({color:0xffbd32}),ink=new T.MeshBasicMaterial({color:0x182333});
   for(const side of [-1,1]){
    const post=new T.Mesh(box,gold);post.position.set(side*4,2,0);post.scale.set(.17,4,.18);gate.add(post);
   }
   const top=new T.Mesh(box,ink);top.position.y=4;top.scale.set(8.3,.55,.18);gate.add(top);
   for(let i=-4;i<=4;i++){
    const stripe=new T.Mesh(box,gold);stripe.position.set(i*.86,4,0);stripe.scale.set(.42,.55,.2);gate.add(stripe);
   }
  }
  gate.visible=true;gate.position.set(p.x*S,.1,p.y*S);gate.rotation.y=Math.PI/2-Geo.nearestRoad(p.x,p.y,true).angle;
 }
 function start(d){
  if(!g.vehicle||g.vehicle.destroyed||!g.wanted||g.wanted.state.busted){
   const msg='Enter a working vehicle first.';status.textContent=msg;g.toast(msg);return false;
  }
  if(d.id==='escape')g.wanted.setStars(Math.max(2,g.wanted.state.stars));
  if(d.id==='taxi')showPassenger(d.objectives[0].pickup);
  return true;
 }
 function target(d,p){
  if(d?.id==='trial'&&p)showGate(p);else if(gate)gate.visible=false;
  if(passenger&&p!==d?.objectives[0].pickup)passenger.root.visible=false;
 }
 function reward(d,r){
  const {reward,tip}=score(d,r),lines=[`+$${reward}`];
  if(d.id==='trial'){
   const best=!times.length||r.split<times[0];times=leaderboard(JSON.stringify(times),r.split);
   try{localStorage.setItem(key,JSON.stringify(times))}catch{lines.push('Session only')}
   displayTimes();lines.push(`${r.split.toFixed(2)}s${best?' · new best':''}`);
  }else if(d.id==='taxi')lines.push(`Includes $${tip} tip`);
  return {reward,lines,unlocked:[]};
 }
 return {start,target,reward};
}

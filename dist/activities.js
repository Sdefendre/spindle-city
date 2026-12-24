import {activityTimeLimit,buildActivities,completeActivity,formatActivityTime,parseRecords,recordsKey,serializeRecords,trialKey} from './activities-core.js';
import {makeCharacter} from './character.js';

// Launch through normal map buttons so D-pad, keyboard and touch share focus
// and activation. Objectives, GPS, timers, retry and cash belong to missions.
export function initActivities(g,{begin,abandon,active}){
 const {scene,T,Geo,S,config}=g,defs=buildActivities(config.id,Geo.driving,g.garage.shop);
 const timedDefs=defs.filter(d=>activityTimeLimit(d)!==null);
 const key=recordsKey(config.id),legacyKey=trialKey(config.id);
 const panel=document.createElement('section');panel.className='auto-route';panel.id='activities';
 panel.innerHTML='<h3>Street jobs</h3><div></div><p role="status"></p><div id="activityRecords" aria-live="polite"><p></p><ul></ul><p></p></div>';
 const choices=panel.querySelector('div'),status=panel.querySelector('p[role="status"]');
 const recBox=panel.querySelector('#activityRecords'),[recHead,trialList]=recBox.querySelectorAll('p'),bestList=recBox.querySelector('ul');
 bestList.style.cssText='list-style:none;margin:4px 0 8px;padding:0;font-size:11px;line-height:1.5;color:var(--ink);font-variant-numeric:tabular-nums';
 recBox.hidden=!timedDefs.length;
 document.getElementById('garage')?.after(panel);
 const buttons=new Map(),baseLabel=d=>d.id==='escape'?'Getaway · 2 stars':d.kind;
 for(const d of defs){
  const button=document.createElement('button');button.type='button';button.id='start-'+d.id;
  button.style.minHeight='44px';
  button.onclick=()=>{if(active())return;if(begin(d))g.closeMap()};
  choices.append(button);buttons.set(d.id,button);
 }
 const stop=document.createElement('button');stop.type='button';stop.textContent='Stop current job';stop.style.minHeight='44px';
 stop.onclick=()=>{abandon();g.closeMap()};panel.prepend(stop);
 let raw=null,legacyRaw=null,storageOk=true;
 try{
  raw=localStorage.getItem(key);
  if(raw===null)legacyRaw=localStorage.getItem(legacyKey);
 }catch{storageOk=false}
 const records=parseRecords(raw,defs,legacyRaw);
 if(storageOk&&raw===null&&records.trialTimes.length){
  try{localStorage.setItem(key,serializeRecords(records))}catch{storageOk=false}
 }
 function displayRecords(){
  let cleared=0;
  bestList.replaceChildren(...timedDefs.map(d=>{
   const pb=records.best[d.id],runs=records.runs[d.id]||0;
   if(pb!=null)cleared++;
   const btn=buttons.get(d.id);
   if(btn){
    btn.textContent=pb!=null?`${baseLabel(d)} · Best ${formatActivityTime(pb)}`:baseLabel(d);
    btn.title=pb!=null?`Replay ${d.title} · Personal best ${formatActivityTime(pb)}`:`Start ${d.title}`;
   }
   const li=document.createElement('li');li.dataset.activity=d.id;
   li.style.cssText='display:flex;justify-content:space-between;align-items:baseline;gap:8px;padding:3px 0;border-bottom:1px solid var(--line)';
   const name=document.createElement('span');name.textContent=d.kind;
   const val=document.createElement('strong');
   val.style.cssText=pb!=null?'font-weight:650;color:var(--ink)':'font-weight:500;color:var(--muted)';
   val.textContent=pb!=null?`${formatActivityTime(pb)}${runs>1?` · ${runs}×`:''}`:'No best yet';
   li.append(name,val);return li;
  }));
  const cityLabel=config.name||config.id;
  recHead.textContent=`${cityLabel} personal bests · ${cleared}/${timedDefs.length}${storageOk?'':' · Session only'}`;
  const times=records.trialTimes;
  trialList.textContent='Time trial top 5 · '+(times.length?times.map((t,i)=>`${i+1}. ${formatActivityTime(t)}`).join('   '):'No times yet');
 }
 displayRecords();
 function refresh(){
  const cur=active();
  stop.hidden=!cur;stop.style.display=cur?'block':'none';choices.hidden=!!cur;
  if(cur){
   const pb=cur.activity?records.best[cur.id]:null;
   status.textContent=`In progress: ${cur.title}${pb!=null?' · Best '+formatActivityTime(pb):''}`;
  }else{
   const hasBest=timedDefs.some(d=>records.best[d.id]!=null);
   status.textContent=hasBest?'Use any working vehicle · Replay any job to beat your best.':'Use any working vehicle.';
  }
 }
 const mapOverlay=document.getElementById('mapOverlay');
 if(mapOverlay)new MutationObserver(refresh).observe(mapOverlay,{attributes:true,attributeFilter:['class']});
 refresh();
 const isAutoDriving=()=>g.autoDriving;
 let assisted=false;
 document.getElementById('startAuto')?.addEventListener('click',()=>{
  if(!active()?.activity)return;
  if(isAutoDriving()){assisted=true;abandon();g.toast('Street job cancelled · manual driving required')}
 });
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
  if(!g.vehicle||g.vehicle.destroyed){
   const msg='Enter a working vehicle first.';status.textContent=msg;g.toast(msg);return false;
  }
  if(!g.wanted){
   const msg='Street jobs are still loading.';status.textContent=msg;g.toast(msg);return false;
  }
  if(g.wanted.state.busted){
   const msg='Wait until released from custody.';status.textContent=msg;g.toast(msg);return false;
  }
  if(isAutoDriving())g.cancelAuto();
  assisted=false;
  if(d.id==='escape')g.wanted.setStars(Math.max(2,g.wanted.state.stars));
  if(d.id==='taxi')showPassenger(d.objectives[0].pickup);
  const pb=records.best[d.id];
  if(pb!=null)g.toast(`Personal best to beat · ${formatActivityTime(pb)}`);
  return true;
 }
 function target(d,p){
  if(d?.activity&&isAutoDriving())assisted=true;
  if(d?.id==='trial'&&p)showGate(p);else if(gate)gate.visible=false;
  if(passenger&&p!==d?.objectives[0].pickup)passenger.root.visible=false;
 }
 function reward(d,r){
  const usedAssist=assisted||isAutoDriving();
  assisted=false;
  const out=completeActivity(records,d,r,{assisted:usedAssist});
  if(!out.valid)return {reward:0,lines:usedAssist?['Assisted run · no record']:[],unlocked:[]};
  let saved=true;
  try{
   localStorage.setItem(key,serializeRecords(records));
   if(d.id==='trial')localStorage.setItem(legacyKey,JSON.stringify(records.trialTimes));
  }catch{saved=false}
  storageOk=saved;
  if(!saved)out.lines.push('Session only');
  displayRecords();refresh();
  return {reward:out.reward,lines:out.lines,unlocked:out.unlocked};
 }
 return {start,target,reward};
}

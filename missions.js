// Missions, objective HUD and map waypoints. The rules live in mission-core.js (pure,
// unit-tested) and the starter missions in mission-data.js; this module is the game glue:
// world markers, HUD, map overlay, input, sound and saving. Cash and the GPS ribbon are
// the ones extras.js already owns, so courier jobs and missions share one wallet.
// Map coordinates are 1.5 units per metre; world = map * S.
import {startRun,stepRun,objectiveInfo,createProgress,completeMission,serializeProgress,parseProgress,isUnlocked,saveKey,formatTime} from './mission-core.js';
import {initActivities} from './activities.js';
import {buildMissions} from './mission-data.js';
import {planRoadRoute} from './route-planner.js';
import {navOverlays} from './driving-view.js';
import {tone} from './radio.js';
import {setText} from './hud.js';

const REASONS={busted:'Busted',jump:'Route interrupted',timer:'Out of time',abandoned:'You left the vehicle behind',vehicle:'The vehicle was wrecked'};
const COLORS={start:'#ffc23d',objective:'#3fd0ff',waypoint:'#b58cff'};

export function initMissions(g,extras){
 const {Geo,scene,T,toast,S,places,config}=g,$=id=>document.getElementById(id);
 const isTouch=matchMedia('(pointer:coarse)').matches,dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
 const snap=p=>{const r=Geo.nearestRoad(p.x,p.y,true);return r&&Number.isFinite(r.distance)&&r.distance<120&&!Geo.blocked(r.x,r.y)?{x:r.x,y:r.y}:Geo.safePoint(p.x,p.y)};
 const defs=buildMissions(config.id,places,snap,(a,b,options)=>planRoadRoute(Geo,a,b,options));
 const KEY=saveKey(config.id);
 let progress;try{progress=parseProgress(localStorage.getItem(KEY),defs)}catch{progress=createProgress(defs)}
 const save=()=>{try{localStorage.setItem(KEY,serializeProgress(progress))}catch{}};
 let def=null,run=null,near=null,retry=null,waypoint=null,dialogUntil=0,bannerTimer=0,missionTime=0;

 // ---- styles (scoped to this module's elements)
 const style=document.createElement('style');style.textContent=`
#missionHud{width:100%;padding:13px 15px 14px;border-radius:12px;background:var(--panel);color:#f3f6f8;box-shadow:0 6px 26px #0004;font-size:12px;line-height:1.35;pointer-events:none;border-left:3px solid ${COLORS.start}}
#missionHud.active{border-left-color:${COLORS.objective}}#missionHud.failed{border-left-color:#ff6b5a}
#missionHud[hidden]{display:none}
#missionHud small{display:block;font-size:9px;letter-spacing:1.2px;color:#9fb0bd;font-weight:700}
#missionHud b{display:block;font-size:16px;letter-spacing:.2px;margin:3px 0 5px}
#missionHud p{margin:0 0 6px;color:#dfe6eb}
#missionHud .mh-obj{font-weight:600;color:#fff}
#missionHud .mh-row{display:flex;gap:12px;font:700 13px/1 -apple-system,system-ui,Arial;font-variant-numeric:tabular-nums}
#missionHud .mh-row span:empty{display:none}
#missionHud .mh-time.low{color:#ff8a7a}
#missionHud .mh-hint{color:#ffd57a;font-weight:600;margin:7px 0 0}
#missionHud .mh-hint:empty,#missionHud .mh-dialog:empty{display:none}
#missionHud .mh-dialog{font-style:italic;color:#b9c8d2;margin-top:7px}
#missionHud button{pointer-events:auto;margin-top:8px;width:100%;min-height:40px;border:0;border-radius:5px;background:${COLORS.start};color:#1b1405;font:700 13px -apple-system,system-ui,Arial;cursor:pointer}
#missionHud.failed button{background:#fff;color:#1b1f24}
#missionHud button kbd{font:inherit;opacity:.65;margin-left:6px}
#missionBanner{display:none;text-align:center;color:#fff;background:var(--panel);border-radius:14px;padding:14px;width:min(100%,450px)}
#missionBanner.show{display:block}
#missionBanner small{display:block;font:800 13px/1 -apple-system,system-ui,Arial;letter-spacing:3px;color:${COLORS.start}}
#missionBanner.fail small{color:#ff7d6e}
#missionBanner b{display:block;font:750 clamp(18px,3vw,32px)/1.1 system-ui,sans-serif;letter-spacing:1px;margin:8px 0}
#missionBanner span{display:block;font:700 18px -apple-system,system-ui,Arial}
#missionBanner p{font:500 13px/1.4 -apple-system,system-ui,Arial;margin:8px auto 0;max-width:420px}
#waypointClear{display:none}#waypointClear.on{display:inline-block}
.mission-admin{margin:14px 0;padding:12px 0;border-top:1px solid #0001;border-bottom:1px solid #0001}
.mission-admin p{margin:4px 0 8px;font-size:12px;color:#5f6873}.mission-admin button{margin:4px 6px 0 0}
.cinematic #missionHud,.cinematic #missionBanner{display:none!important}
@media(max-width:800px){#missionHud{padding:10px;font-size:11px}#missionBanner{padding:8px}#missionBanner b{font-size:18px;margin:3px 0}#missionBanner span,#missionBanner small{font-size:11px}#missionBanner p{font-size:11px}
 #missionHud b{font-size:14px}#missionHud .mh-intro{display:none}#missionHud .mh-dialog{display:none}#missionHud button{min-height:44px}}
@media(max-height:500px) and (orientation:landscape){#missionHud .mh-intro,#missionHud .mh-dialog{display:none}}`;
 document.head.append(style);

 // ---- HUD panel and banner
 const hud=document.createElement('div');hud.id='missionHud';hud.hidden=true;hud.setAttribute('role','status');
 hud.innerHTML='<small class="mh-kicker"></small><b class="mh-title"></b><p class="mh-intro"></p><p class="mh-obj"></p><div class="mh-row"><span class="mh-dist"></span><span class="mh-time"></span><span class="mh-count"></span></div><p class="mh-hint"></p><p class="mh-dialog"></p><button type="button" class="mh-btn"></button>';
 const banner=document.createElement('div');banner.id='missionBanner';banner.setAttribute('aria-live','polite');
 $('objectives').append(hud);$('bulletins').append(banner);
 const q=s=>hud.querySelector(s),el={kicker:q('.mh-kicker'),title:q('.mh-title'),intro:q('.mh-intro'),obj:q('.mh-obj'),dist:q('.mh-dist'),time:q('.mh-time'),count:q('.mh-count'),hint:q('.mh-hint'),dialog:q('.mh-dialog'),btn:q('.mh-btn')};

 el.btn.addEventListener('click',e=>{e.stopPropagation();e.currentTarget.blur();accept()});
 function showBanner(kind,title,line,body){
  banner.className=kind==='fail'?'fail':'';
  banner.innerHTML='';const k=document.createElement('small'),b=document.createElement('b'),s=document.createElement('span'),p=document.createElement('p');
  k.textContent=kind==='fail'?'MISSION FAILED':kind==='start'?'MISSION':'MISSION PASSED';b.textContent=title;s.textContent=line||'';p.textContent=body||'';banner.append(k,b,s,p);
  requestAnimationFrame(()=>banner.classList.add('show'));clearTimeout(bannerTimer);bannerTimer=setTimeout(()=>banner.classList.remove('show'),kind==='start'?2600:5200);
 }

 // ---- sound: short synthesized cues, muted when the game's sound is off
 function chime(notes,type='triangle',gain=.07){
  const bus=g.audio.effects;if(!bus||g.audio.muted)return;
  const now=bus.context.currentTime;
  notes.forEach((f,i)=>tone(bus,now+i*.11,f,.32,gain,type,f,.02));
 }

 // ---- world markers: cheap unlit, fog-free open cylinders plus a ground ring
 function marker(color,radius,height){
  const grp=new T.Group(),mat=new T.MeshBasicMaterial({color,transparent:true,opacity:.32,depthWrite:false,side:T.DoubleSide,fog:false});
  const pillar=new T.Mesh(new T.CylinderGeometry(radius,radius,height,20,1,true),mat);pillar.position.y=height/2;
  const ring=new T.Mesh(new T.RingGeometry(radius*1.05,radius*1.45,32),new T.MeshBasicMaterial({color,transparent:true,opacity:.5,depthWrite:false,side:T.DoubleSide,fog:false}));
  ring.rotation.x=-Math.PI/2;ring.position.y=.22;grp.add(pillar,ring);grp.visible=false;grp.renderOrder=3;scene.add(grp);
  return {grp,mat,ring,place(p){grp.position.set(p.x*S,0,p.y*S);grp.visible=true},hide(){grp.visible=false}};
 }
 const startMarkers=new Map(defs.map(d=>{const m=marker(COLORS.start,2.4,26);m.place(d.start);return [d.id,m]}));
 const objMarker=marker(COLORS.objective,3,30),nextMarker=marker(COLORS.objective,1.8,10),wpMarker=marker(COLORS.waypoint,.8,60);

 // ---- GPS: the active objective drives the route ribbon unless the player set their own waypoint
 const currentTarget=()=>run&&def?objectiveInfo(def,run)?.target:null;
 function refreshGps(){
  activities.target(def,currentTarget());
  if(waypoint){extras.setTarget(waypoint,'Waypoint',{onArrive:()=>{waypoint=null;refreshGps()}});return}
  const t=currentTarget();if(t){extras.setTarget(t,t.name||'Objective',{sticky:true});return}
  // no mission: hand the GPS back to a courier job in progress, if any
  const drop=extras.getJobDrop?.();extras.setTarget(drop||null,drop?'Drop-off':null);
 }
 function setWaypoint(p){waypoint=p?{x:p.x,y:p.y}:null;refreshGps();$('waypointClear')?.classList.toggle('on',!!waypoint);if(p)toast('Waypoint set · follow the route');}

 // ---- mission flow
 const activities=initActivities(g,{begin,abandon,active:()=>def});
 // Map shortcuts must not count as driving a route.
 let jumped=false;
 for(const id of ['home','highwayButton','architectureTour'])$(id)?.addEventListener('click',()=>{if(def?.activity)jumped=true});
 function begin(d){
  if(d.activity){
   if(!activities.start(d))return false;
   waypoint=null;$('waypointClear')?.classList.remove('on');
  }
  jumped=false;def=d;run=startRun(d);retry=null;near=null;dialogUntil=missionTime+9000;
  extras.setJobsEnabled(false);for(const m of startMarkers.values())m.hide();
  refreshGps();showBanner('start',d.title,d.kind);chime([523,659,784]);return true;
 }
 function finish(){def=null;run=null;objMarker.hide();nextMarker.hide();extras.setJobsEnabled(true);refreshGps();refreshMarkers()}
 function abandon(){if(!run)return;const t=def.title;finish();toast(t+' · mission abandoned')}
 function accept(){
  if(retry&&missionTime<retry.until){if(retry.def.activity&&(!g.vehicle||g.vehicle.destroyed))return false;return begin(retry.def)}
  if(near&&!run){begin(near);return true}
  return false;
 }
 g.onInteract=()=>accept();
 function refreshMarkers(){for(const d of defs){const m=startMarkers.get(d.id);if(!run&&isUnlocked(progress,d.id)){m.place(d.start);m.mat.color.set(progress.passed[d.id]?'#d8c79a':COLORS.start)}else m.hide()}}
 refreshMarkers();

 function handle(events){
  for(const e of events){
   if(e.type==='objective'){chime([660,880]);refreshGps()}
   else if(e.type==='pickup'){chime([660,880]);toast(def.id==='taxi'?'Passenger aboard · smooth driving earns a tip':'Bundle collected · the clock is running');refreshGps()}
   else if(e.type==='checkpoint'){chime([740+e.n*20],'sine',.06);if(e.n<e.total)refreshGps()}
   else if(e.type==='passed'){
    const d=def,r=run,out=d.activity?activities.reward(d,r):completeMission(progress,d,r);
     if(!d.activity)save();if(out.reward)extras.addCash(out.reward);
    const lines=out.lines||[out.reward?`+$${out.reward}`:'Replay complete',`Time ${formatTime(r.elapsed)}${out.best&&!out.firstTime?' · new best':''}`];
    const next=out.unlocked.map(id=>defs.find(x=>x.id===id)?.title).filter(Boolean);
    showBanner('pass',d.title,lines.join(' · '),d.passText+(next.length?` New mission unlocked: ${next.join(', ')}.`:''));chime([523,659,784,1047],'triangle',.09);finish();
   }else if(e.type==='failed'){
    const d=def;showBanner('fail',d.title,REASONS[e.reason]||'Mission failed',isTouch?'Tap Retry to try again.':'Press '+g.settings.key('e')+' (or A on a controller) to retry.');chime([392,330,262],'sawtooth',.04);
    finish();retry={def:d,reason:e.reason,until:missionTime+20000};
   }
  }
 }

 // ---- HUD render
 const metres=u=>{const m=u/1.5;return m>=1000?(m/1000).toFixed(1)+' km':Math.round(m/5)*5+' m'};
 function renderHud(now){
  const ctx={pos:g.player,inVehicle:!!g.vehicle};
  if(run){
   const info=objectiveInfo(def,run,ctx);
   hud.className='active';hud.hidden=false;
   setText(el.kicker,`MISSION · ${def.kind.toUpperCase()} · STEP ${info.index+1}/${info.total}`);setText(el.title,def.title);setText(el.intro,'');setText(el.obj,info.text);
   setText(el.dist,info.distance!=null?metres(info.distance):'');setText(el.time,info.timeLeft!=null?'⏱ '+formatTime(info.timeLeft):'');el.time.classList.toggle('low',info.timeLeft!=null&&info.timeLeft<15);
   setText(el.count,info.count?'◎ '+info.count:'');const hint=def.id==='trial'&&run.index===1?`Split · ${run.objElapsed.toFixed(1)}s`:def.id==='taxi'&&run.stage?`Ride damage · ${run.damage}%`:'';
    setText(el.hint,info.hint||hint);setText(el.dialog,now<dialogUntil?'“'+def.intro+'”':'');el.btn.hidden=true;
  }else if(retry&&now<retry.until&&(!retry.def.activity||g.vehicle&&!g.vehicle.destroyed)){
   hud.className='failed';hud.hidden=false;setText(el.kicker,'MISSION FAILED');setText(el.title,retry.def.title);setText(el.intro,'');setText(el.obj,REASONS[retry.reason]||'');
   for(const k of ['dist','time','count','hint','dialog'])setText(el[k],'');el.btn.hidden=false;el.btn.innerHTML=isTouch?'Retry':'Retry <kbd>'+g.settings.key('e')+'</kbd>';
  }else if(near){
   const best=progress.best[near.id];
   hud.className='';hud.hidden=false;setText(el.kicker,`${near.kind.toUpperCase()} · ${progress.rewarded[near.id]?'REPLAY':'$'+near.reward}`);setText(el.title,near.title);setText(el.intro,near.intro);
   setText(el.obj,'');for(const k of ['dist','time','count','dialog'])setText(el[k],'');setText(el.hint,best?'Best time '+formatTime(best):'');
   el.btn.hidden=false;el.btn.innerHTML=isTouch?'Start mission':'Start mission <kbd>'+g.settings.key('e')+'</kbd>';
  }else hud.hidden=true;
 }

 // ---- per frame (runs inside the render hook below, only while playing)
 function tick(dt,now){
  const ctx={pos:g.player,inVehicle:!!g.vehicle,vehicleDestroyed:!!g.vehicle?.destroyed,
   jumped,speed:g.vehicle?.velocity||0,damage:g.vehicle?.damageTotal||0,stars:g.wanted?.state.stars,busted:g.wanted?.state.busted};
  if(run)handle(stepRun(def,run,ctx,dt));
  // nearby mission start
  near=null;if(!run)for(const d of defs){if(isUnlocked(progress,d.id)&&dist(g.player,d.start)<(g.vehicle?26:20)){near=d;break}}
  if(retry&&now>=retry.until)retry=null;
  // the waypoint was replaced by the G key's landmark cycle
  if(waypoint&&extras.getTarget()?.label!=='Waypoint'){waypoint=null;$('waypointClear')?.classList.remove('on')}
  // markers
  const pulse=Math.sin(now/380)*.5+.5;
  const t=currentTarget();if(t)objMarker.place(t);else objMarker.hide();
  const o=run&&def.objectives[run.index],nxt=o?.type==='checkpoints'?o.points[run.stage+1]:null;if(nxt)nextMarker.place(nxt);else nextMarker.hide();
  if(waypoint)wpMarker.place(waypoint);else wpMarker.hide();
  // pillars fade out as the player reaches them, so standing inside one never tints the screen
  for(const m of [objMarker,nextMarker,wpMarker,...startMarkers.values()]){if(!m.grp.visible)continue;
   const d=Math.hypot(m.grp.position.x-g.player.x*S,m.grp.position.z-g.player.y*S),fade=Math.min(1,Math.max(0,(d-6)/22));
   m.mat.opacity=(.2+.18*pulse)*fade;const s=1+.12*pulse;m.ring.scale.set(s,s,1)}
  // interaction prompt (the game's own prompt pill)
  if(near||retry&&(!retry.def.activity||g.vehicle&&!g.vehicle.destroyed)){const p=$('prompt');if(p){const txt=retry?(isTouch?'Tap Retry':g.settings.key('e')+' · Retry '+retry.def.title):(isTouch?'Tap Start mission':g.settings.key('e')+' · Start mission: '+near.title);if(p.textContent!==txt)p.textContent=txt;if(p.style.display!=='block')p.style.display='block'}}
  renderHud(now);
 }

 // ---- map overlay: route, objective, checkpoints, start markers and the custom waypoint
 let bigT=null;
 navOverlays.add((c,t)=>{
  const P=p=>[t.ox+p.x*t.scale,t.oy+p.y*t.scale],clampEdge=([x,y],m=8)=>t.full?[x,y]:[Math.max(m,Math.min(t.w-m,x)),Math.max(m,Math.min(t.h-m,y))];
  if(t.full)bigT={...t,canvas:c.canvas};
  const route=extras.getRoute(),tgt=extras.getTarget();
  if(tgt&&route?.points?.length){c.beginPath();route.points.forEach((p,i)=>{const [x,y]=P(p);i?c.lineTo(x,y):c.moveTo(x,y)});c.strokeStyle=waypoint?COLORS.waypoint:'#17a9de';c.lineWidth=t.full?3.2:2.6;c.lineJoin='round';c.stroke()}
  const dot=(p,color,r,label)=>{const [x,y]=clampEdge(P(p));c.beginPath();c.arc(x,y,r,0,7);c.fillStyle=color;c.fill();c.lineWidth=2;c.strokeStyle='#fff';c.stroke();if(label&&t.full){c.font='700 11px -apple-system,Arial';c.fillStyle='#1d2630';c.fillText(label,Math.min(t.w-150,x+r+4),y+4)}};
  if(run){const o=def.objectives[run.index];if(o?.type==='checkpoints')for(let i=o.points.length-1;i>run.stage;i--)dot(o.points[i],'#8fdcf5',t.full?3.5:2.2);
   const target=currentTarget();if(target)dot(target,COLORS.objective,t.full?7:5,def.title)}
  else for(const d of defs)if(isUnlocked(progress,d.id)){const [x,y]=P(d.start);if(!t.full&&(x<0||y<0||x>t.w||y>t.h))continue;dot(d.start,progress.passed[d.id]?'#c9b98c':COLORS.start,t.full?7:4.5,d.title)}
  if(waypoint){const [x,y]=clampEdge(P(waypoint));c.save();c.translate(x,y);c.beginPath();c.moveTo(0,0);c.lineTo(-6,-11);c.arc(0,-13,6.4,Math.PI*.86,Math.PI*.14);c.closePath();c.fillStyle=COLORS.waypoint;c.fill();c.strokeStyle='#fff';c.lineWidth=2;c.stroke();c.restore()}
  if(t.full){c.font='600 11px -apple-system,Arial';c.fillStyle='#4f5a66';c.fillText(waypoint?(isTouch?'Tap the pin to clear the waypoint':'Click the pin to clear the waypoint'):(isTouch?'Tap the map to set a waypoint':'Click the map to set a waypoint'),12,t.h-12)}
 });

 // ---- click or tap the full map to set or clear a waypoint
 const big=$('bigmap'),toggle=$('mapViewToggle');
 if(big){
  big.style.cursor='crosshair';
  big.addEventListener('click',e=>{
   if(!g.started)return;
   if(toggle&&toggle.textContent.trim()!=='Driving visualization'){toggle.click();toast(isTouch?'Street map · tap to set a waypoint':'Street map · click to set a waypoint');return}
   if(!bigT)return;
   // the canvas is letterboxed with object-fit: contain
   const r=big.getBoundingClientRect(),k=Math.min(r.width/big.width,r.height/big.height),cx=(e.clientX-r.left-(r.width-big.width*k)/2)/k,cy=(e.clientY-r.top-(r.height-big.height*k)/2)/k;
   if(cx<0||cy<0||cx>big.width||cy>big.height)return;
   const m={x:(cx-bigT.ox)/bigT.scale,y:(cy-bigT.oy)/bigT.scale};
   if(waypoint&&Math.hypot((waypoint.x-m.x)*bigT.scale,(waypoint.y-m.y)*bigT.scale-10)<18){setWaypoint(null);toast('Waypoint cleared');return}
   if(m.x<0||m.y<0||m.x>Geo.W||m.y>Geo.H)return;
   // waypoints always land on the nearest drivable road, even when the tap was on water or a park
   const road=Geo.nearestRoad(m.x,m.y,true),s=road&&Number.isFinite(road.distance)?{x:road.x,y:road.y}:snap(m);setWaypoint({x:s.x,y:s.y});
  });
  const tabs=toggle?.parentElement;
  if(tabs){const b=document.createElement('button');b.id='waypointClear';b.type='button';b.textContent='Clear waypoint';b.onclick=()=>{setWaypoint(null);toast('Waypoint cleared')};tabs.prepend(b)}
  const cap=document.querySelector('.map-caption');if(cap)cap.textContent+=' · '+(isTouch?'tap':'click')+' the street map to set a waypoint';
 }

 // ---- pause menu: progress summary, abandon, reset
 const resume=$('resume');
 const admin=document.createElement('section');admin.className='mission-admin';
 admin.innerHTML='<small>MISSIONS</small><p class="mission-summary"></p><button type="button" id="missionAbandon">Abandon mission</button><button type="button" id="missionReset">Reset mission progress</button>';
 resume?.before(admin);
 const summary=admin.querySelector('.mission-summary'),abandonBtn=admin.querySelector('#missionAbandon'),resetBtn=admin.querySelector('#missionReset');let resetArmed=0;
 function refreshAdmin(){const n=defs.filter(d=>progress.passed[d.id]).length;summary.textContent=`${n} / ${defs.length} passed · $${extras.state.cash} · saved on this device for ${config.name}`;abandonBtn.hidden=!run;resetBtn.textContent='Reset mission progress';resetArmed=0}
 abandonBtn.onclick=()=>{abandon();refreshAdmin()};
 resetBtn.onclick=()=>{
  if(!resetArmed){resetArmed=1;resetBtn.textContent='Tap again to erase missions and cash';return}
  if(run)finish();retry=null;progress=createProgress(defs);save();extras.resetCash();refreshMarkers();refreshAdmin();toast('Mission progress and cash reset');
 };
 const pauseEl=$('pauseOverlay');if(pauseEl)new MutationObserver(()=>{if(!pauseEl.classList.contains('hidden'))refreshAdmin()}).observe(pauseEl,{attributes:true,attributeFilter:['class']});

 // Run after the game's frame update and before the render, like extras.js.
 const render=g.presentation.render.bind(g.presentation),cityOverlay=$('cityOverlay');let last=performance.now();
 g.presentation.render=time=>{const now=performance.now(),dt=Math.max(0,Math.min(.05,(now-last)/1000));last=now;
  // Same gate and the same 50 ms step cap as the game's own update, so the mission clock never outruns the player.
  try{if(g.started&&!g.paused&&!g.mapOpen&&cityOverlay?.classList.contains('hidden')!==false){missionTime+=dt*1000;tick(dt,missionTime)}}catch(e){console.error('missions',e)}render(time)};

 // Read-only snapshot for automated checks.
 window.spindleMissions={get state(){return{active:run?{id:def.id,index:run.index,stage:run.stage,status:run.status,elapsed:run.elapsed}:null,near:near?.id||null,waypoint,progress:JSON.parse(serializeProgress(progress)),cash:extras.state.cash,missions:defs.map(d=>({id:d.id,title:d.title,start:d.start,objectives:d.objectives.length}))}}};
 return {defs,get progress(){return progress},get activeId(){return def?.id},setWaypoint,abandon};
}

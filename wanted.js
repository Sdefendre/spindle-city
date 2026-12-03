// Wanted level and police pursuit. Self-contained like extras.js: play3d.js
// passes a context object, and this module hooks presentation.render so it runs
// once per drawn frame after the game update. Pure heat rules live in
// wanted-core.js (unit-tested). Map units are 1.5 per metre; world = map * S.
// Cruisers are an original procedural design (white/navy, generic text only).
import {planRoadRoute} from './route-planner.js';
import {makeCar} from './city3d.js';
import {makeCharacter} from './character.js';
import * as W from './wanted-core.js';

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),angleDelta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));

export function initWanted(g){
 const {Geo,scene,T,S,toast,cars,crowd,city,playerDriving,player}=g,$=id=>document.getElementById(id);
 const M=1/S; // metres -> map units
 const params=new URLSearchParams(location.search),startStars=clamp(Math.round(Number(params.get('wanted'))||0),0,5);
 const state=W.createWanted(0);let startApplied=false;
 const hardCap=()=>W.TIER_CAP[tier()]??W.TIER_CAP.high;
 const tier=()=>({high:'high',balanced:'balanced',mobile:'mobile'})[g.quality]||'high';

 // ---------- shared cruiser assets (built once)
 const navy=new T.MeshStandardMaterial({color:'#14213d',roughness:.45,metalness:.2});
 const black=new T.MeshStandardMaterial({color:'#101214',roughness:.7});
 const redOn=new T.MeshBasicMaterial({color:'#ff2a2a',toneMapped:false}),redOff=new T.MeshBasicMaterial({color:'#4a0b0b'});
 const blueOn=new T.MeshBasicMaterial({color:'#2a6bff',toneMapped:false}),blueOff=new T.MeshBasicMaterial({color:'#0b1a4a'});
 const sideTex=(()=>{const c=document.createElement('canvas');c.width=512;c.height=64;const x=c.getContext('2d');x.fillStyle='#14213d';x.fillRect(0,0,512,64);x.fillStyle='#ffffff';x.fillRect(0,4,512,4);x.font='800 40px Arial,Helvetica,sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillText('POLICE',256,36);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t})();
 const hoodTex=(()=>{const c=document.createElement('canvas');c.width=256;c.height=64;const x=c.getContext('2d');x.font='800 44px Arial,Helvetica,sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillStyle='#14213d';x.fillText('POLICE',128,34);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t})();
 const glowTex=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d'),r=x.createRadialGradient(32,32,0,32,32,32);r.addColorStop(0,'rgba(255,255,255,1)');r.addColorStop(.25,'rgba(255,255,255,.55)');r.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=r;x.fillRect(0,0,64,64);return new T.CanvasTexture(c)})();
 const sideMat=new T.MeshStandardMaterial({map:sideTex,roughness:.4,metalness:.1});
 const hoodMat=new T.MeshBasicMaterial({map:hoodTex,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
 const geo={side:new T.PlaneGeometry(2.7,.34),hood:new T.PlaneGeometry(1.1,.28),barBase:new T.BoxGeometry(1.18,.07,.26),lamp:new T.BoxGeometry(.52,.1,.22),push:new T.BoxGeometry(1.2,.32,.08),pushBar:new T.BoxGeometry(.07,.4,.2)};

 function makeCruiser(){
  const root=makeCar(city,'#f3f5f7');root.name='Police cruiser';
  const add=(g2,mat,x,y,z)=>{const m=new T.Mesh(g2,mat);m.position.set(x,y,z);root.add(m);return m};
  for(const s of [-1,1]){const p=add(geo.side,sideMat,s*.912,.7,-.1);p.rotation.y=s*Math.PI/2}
  const hood=add(geo.hood,hoodMat,0,.975,1.6);hood.rotation.x=-Math.PI/2+.29;
  add(geo.barBase,black,0,1.615,-.15);
  const red=add(geo.lamp,redOn,-.3,1.68,-.15),blue=add(geo.lamp,blueOn,.3,1.68,-.15);
  add(geo.push,black,0,.62,2.2);for(const s of [-1,1])add(geo.pushBar,black,s*.45,.68,2.2);
  const mk=c=>{const sp=new T.Sprite(new T.SpriteMaterial({map:glowTex,color:c,blending:T.AdditiveBlending,transparent:true,depthWrite:false,toneMapped:false}));sp.position.set(0,1.72,-.15);root.add(sp);return sp};
  const gr=mk('#ff3030'),gb=mk('#3070ff');gr.position.x=-.35;gb.position.x=.35;
  root.visible=false;
  return {root,red,blue,gr,gb,x:0,y:0,heading:0,velocity:0,speed:0,steer:0,police:true,parked:false,model:null,active:false,mode:'chase',path:null,pathIdx:0,replan:0,stuck:0,reverse:0,seen:false,losTimer:0,blockTimer:0,officer:null,phase:Math.random()*6};
 }
 const pool=[],active=[],officers=[],officerPool=[];
 function getCruiser(){return pool.find(c=>!c.active)||(pool.push(makeCruiser()),pool.at(-1))}
 function activate(c,x,y,heading,mode='chase'){
  Object.assign(c,{x,y,heading,velocity:mode==='block'?0:8,speed:0,steer:0,active:true,mode,path:null,pathIdx:0,replan:0,stuck:0,reverse:0,seen:false,losTimer:0,blockTimer:0,leaveTime:0,stuckTotal:0});
  c.root.visible=true;c.root.position.set(x*S,.08,y*S);c.root.rotation.y=heading;active.push(c);cars.push(c);
 }
 function deactivate(c){c.active=false;c.root.visible=false;const i=active.indexOf(c);if(i>=0)active.splice(i,1);const j=cars.indexOf(c);if(j>=0)cars.splice(j,1);if(c.officer)removeOfficer(c.officer)}

 // ---------- officers on foot (simple): leave a stopped cruiser beside a stopped player
 const officerVariant={shirt:'#1b2740',jacket:'#1b2740',pants:'#121a2a',shoes:'#0c0c0e',sole:'#0c0c0e',accent:'#d6b24a',hair:'#2b2118',hairStyle:'short'};
 const capGeo=new T.CylinderGeometry(.12,.13,.09,12),capMat=new T.MeshStandardMaterial({color:'#14213d',roughness:.6});
 function spawnOfficer(c){
  const maxOfficers=tier()==='mobile'?1:2;if(officers.length>=maxOfficers)return;
  // Officer models are pooled: creating one clones materials, so reuse instead of rebuilding.
  let body=officerPool.pop();
  if(!body){try{body=makeCharacter(scene,{variant:officerVariant})}catch(e){console.warn('officer model',e);return}
   const cap=new T.Mesh(capGeo,capMat);cap.position.y=1.8;body.root.add(cap)}
  body.root.visible=true;
  const s=Math.cos(c.heading),k=-Math.sin(c.heading);const o={body,car:c,x:c.x+s*1.6*M,y:c.y+k*1.6*M,heading:c.heading,state:'out'};
  c.officer=o;officers.push(o);
 }
 function removeOfficer(o){o.body.root.visible=false;officerPool.push(o.body);const i=officers.indexOf(o);if(i>=0)officers.splice(i,1);if(o.car.officer===o)o.car.officer=null}

 // ---------- spawning on the road graph, off-screen
 const distMap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
 function roadSpot(minM,maxM,preferBehind=true){
  const fx=Math.sin(player.heading),fy=Math.cos(player.heading);let best=null,bestScore=-Infinity;
  for(let i=0;i<40;i++){
   const ang=Math.random()*Math.PI*2,rad=(minM+Math.random()*(maxM-minM))*M,p=Geo.nearestRoad(player.x+Math.sin(ang)*rad,player.y+Math.cos(ang)*rad,true);
   if(!p?.r||p.r.type?.includes('motorway'))continue;const d=distMap(p,player)*S;
   if(d<minM||d>maxM||Geo.blocked(p.x,p.y))continue;
   const ahead=((p.x-player.x)*fx+(p.y-player.y)*fy)/(d*M);const score=(preferBehind?-ahead:ahead)+Math.random()*.3;
   if(score>bestScore){bestScore=score;const h=Math.PI/2-p.angle,toward=Math.atan2(player.x-p.x,player.y-p.y);best={x:p.x,y:p.y,heading:Math.abs(angleDelta(h,toward))<Math.PI/2?h:h+Math.PI}}
   if(bestScore>.6)break;
  }
  return best;
 }
 function spawnChase(){const p=roadSpot(70,140);if(!p)return false;activate(getCruiser(),p.x,p.y,p.heading,'chase');return true}
 // Roadblocks count toward the tier cap: at the cap, an unseen chasing cruiser is reassigned instead.
 function spawnRoadblock(want){
  const v=g.vehicle;if(!v||Math.abs(v.velocity||0)<6)return false;
  const live=active.filter(c=>c.mode!=='leave');let reuse=null;
  if(live.length>=want||active.length>=hardCap()){reuse=live.filter(c=>c.mode==='chase'&&!c.seen).sort((a,b)=>distMap(b,player)-distMap(a,player))[0];if(!reuse)return false}
  const fx=Math.sin(v.heading),fy=Math.cos(v.heading),dist=clamp(Math.abs(v.velocity)*7,90,150)*M;
  const near=Geo.nearestRoad(player.x+fx*dist,player.y+fy*dist,true);if(!near?.r||Geo.blocked(near.x,near.y))return false;
  if(Math.hypot(near.x-player.x-fx*dist,near.y-player.y-fy*dist)>40*M)return false;
  if(reuse)deactivate(reuse);activate(getCruiser(),near.x,near.y,Math.PI/2-near.angle+Math.PI/2,'block');return true;
 }

 // ---------- perception
 function los(a,b){const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy),n=Math.ceil(d/10);for(let i=1;i<n;i++){const t=i/n;if(Geo.blocked(a.x+dx*t,a.y+dy*t))return false}return true}

 // ---------- driving AI: shares the player's collision world (buildings, props, cars)
 function driveCruiser(c,dt,stars,playerSpeed){
  if(c.mode==='block'){c.velocity=0;c.speed=0;c.root.userData.setBrake?.(1);return}
  const dM=distMap(c,player)*S,v=g.vehicle;
  let tx,ty;
  if(c.mode==='leave'){tx=c.x+(c.x-player.x);ty=c.y+(c.y-player.y)}
  else if(dM<40&&c.seen){ // direct seek; lead a moving car so cruisers cut in and box
   const lead=v?clamp(dM/14,.2,1.2):0,vs=v?.velocity||0;tx=player.x+(v?Math.sin(v.heading)*vs*lead*M:0);ty=player.y+(v?Math.cos(v.heading)*vs*lead*M:0);
  }else{
   c.replan-=dt;if(c.replan<=0||!c.path){c.replan=1+Math.random()*.25;c.path=planRoadRoute(Geo,c,player);c.pathIdx=0}
   if(c.path){const pts=c.path.points;while(c.pathIdx<pts.length-1&&distMap(pts[c.pathIdx],c)<9*M)c.pathIdx++;
    // look one point further when the next one is close, for smoother corners
    const p=pts[Math.min(pts.length-1,c.pathIdx+(distMap(pts[c.pathIdx],c)<14*M?1:0))];tx=p.x;ty=p.y}
   else{tx=player.x;ty=player.y}
  }
  const desired=Math.atan2(tx-c.x,ty-c.y),err=angleDelta(c.heading,desired);
  let steer=clamp(-err*2.4,-1,1);
  // basic avoidance: a car in our lane just ahead -> swerve and ease off
  const fx=Math.sin(c.heading),fy=Math.cos(c.heading);let ahead=Infinity,side=0;
  for(const o of cars){if(o===c||o===v)continue;const dx=(o.x-c.x)*S,dy=(o.y-c.y)*S;if(dx>14||dx<-14||dy>14||dy<-14)continue;const f=dx*fx+dy*fy,l=dx*fy-dy*fx;if(f>0&&f<12&&Math.abs(l)<2.4&&f<ahead){ahead=f;side=l}}
  if(ahead<12)steer=clamp(steer+(side>0?-.7:.7),-1,1);
  const topSpeed=c.mode==='leave'?11:15+stars*1.6;
  let target=topSpeed*Math.max(.28,1-Math.abs(err)*.75);
  if(ahead<12)target=Math.min(target,ahead*1.2);
  if(c.mode!=='leave'&&dM<14&&playerSpeed<3)target=Math.min(target,Math.max(0,(dM-5)*.7)); // pull up beside a stopped player
  if(!v&&dM<10)target=0; // never run over the player on foot
  let throttle=c.velocity<target?1:0,brake=c.velocity>target+1.5?.7:0;
  // stuck: reverse out with opposite lock
  if(c.reverse>0){c.reverse-=dt;throttle=-1;brake=0;steer=-steer||1}
  else if(target>2&&Math.abs(c.velocity)<.7){c.stuck+=dt;if(c.stuck>1.1){c.stuck=0;c.stuckTotal=(c.stuckTotal||0)+1;
   // Off-screen and wedged on a corner: hop to the next route point instead of a long shuffle.
   if(dM>35&&c.path&&hopAlong(c))return;c.reverse=1.1}}else{c.stuck=Math.max(0,c.stuck-dt);if(Math.abs(c.velocity)>4)c.stuckTotal=0}
  playerDriving.step(c,{throttle,steer,brake,maxSpeed:topSpeed+2},dt,cars);
  c.speed=c.velocity;c.root.userData.setBrake?.(brake>0?1:0);
  c.root.position.set(c.x*S,.08,c.y*S);c.root.rotation.y=c.heading;
  if((c.stuckTotal||0)>5&&dM>60){deactivate(c);c.stuckTotal=0}
 }

 function hopAlong(c){const pts=c.path.points,i=Math.min(pts.length-1,c.pathIdx+1),a=pts[i],b=pts[Math.min(pts.length-1,i+1)];if(Geo.blocked(a.x,a.y))return false;
  c.x=a.x;c.y=a.y;if(b!==a)c.heading=Math.atan2(b.x-a.x,b.y-a.y);c.velocity=4;c.pathIdx=i;c.root.position.set(c.x*S,.08,c.y*S);c.root.rotation.y=c.heading;return true}

 // ---------- lightbar flash (+ cheap glow sprites; bigger at night)
 function nightAmount(){const h=g.extras?.state?.hour??12,elev=Math.sin((h-6)/12*Math.PI),d=clamp((elev+.1)/.35,0,1);return 1-d*d*(3-2*d)}
 function flash(c,t,night){
  const p=(t*2.6+c.phase)%2,redLit=p<1?(p%.5<.3):false,blueLit=p>=1?(p%.5<.3):false;
  c.red.material=redLit?redOn:redOff;c.blue.material=blueLit?blueOn:blueOff;
  const glow=tier()!=='mobile'||night>.4,sz=.9+night*2.6;
  c.gr.visible=glow&&redLit;c.gb.visible=glow&&blueLit;c.gr.scale.setScalar(sz);c.gb.scale.setScalar(sz);
  c.gr.material.opacity=c.gb.material.opacity=.45+night*.5;
 }

 // ---------- siren (WebAudio wail/yelp), distance attenuated, respects mute
 const siren=(()=>{let ctx=null,master,lfo,lfoGain,o1,o2,mode='',idle=0;
  function ensure(){if(ctx)return ctx.resume?.().catch(()=>{});const AC=globalThis.AudioContext||globalThis.webkitAudioContext;if(!AC)return;ctx=new AC();
   master=ctx.createGain();master.gain.value=0;const f=ctx.createBiquadFilter();f.type='lowpass';f.frequency.value=2600;const comp=ctx.createDynamicsCompressor();comp.threshold.value=-18;
   o1=ctx.createOscillator();o1.type='sawtooth';o2=ctx.createOscillator();o2.type='square';const g2=ctx.createGain();g2.gain.value=.25;
   lfo=ctx.createOscillator();lfoGain=ctx.createGain();lfo.connect(lfoGain);lfoGain.connect(o1.frequency);lfoGain.connect(o2.frequency);
   o1.connect(f);o2.connect(g2).connect(f);f.connect(master).connect(comp).connect(ctx.destination);
   o1.start();o2.start();lfo.start();setMode('wail');ctx.resume?.().catch(()=>{})}
  function setMode(m){if(!ctx||m===mode)return;mode=m;const now=ctx.currentTime;
   if(m==='wail'){lfo.type='sine';lfo.frequency.setValueAtTime(.3,now);lfoGain.gain.setValueAtTime(330,now);o1.frequency.setValueAtTime(930,now);o2.frequency.setValueAtTime(934,now)}
   else{lfo.type='triangle';lfo.frequency.setValueAtTime(3.4,now);lfoGain.gain.setValueAtTime(300,now);o1.frequency.setValueAtTime(1050,now);o2.frequency.setValueAtTime(1054,now)}}
  for(const ev of ['pointerdown','keydown','touchend'])addEventListener(ev,ensure,{passive:true});
  return {update(level,m,dt){if(!ctx)return;if(level>0){idle=0;if(ctx.state==='suspended')ctx.resume().catch(()=>{})}else if((idle+=dt)>3&&ctx.state==='running'){ctx.suspend().catch(()=>{});}
   setMode(m);master.gain.setTargetAtTime(level*.11,ctx.currentTime,.12)},get ctx(){return ctx}};
 })();

 // ---------- HUD: star row under the explore panel (top-right)
 const css=document.createElement('style');css.textContent=`#wantedHud{position:fixed;right:24px;top:250px;z-index:7;pointer-events:none;display:none;flex-direction:column;align-items:flex-end;gap:4px;font-family:-apple-system,BlinkMacSystemFont,'Helvetica Neue',Arial,sans-serif}
#wantedHud .stars{display:flex;gap:2px;padding:5px 9px;border-radius:5px;background:#ffffffed;border:1px solid #dce0e5;box-shadow:0 2px 10px #0000001f}
#wantedHud .star{font-size:20px;line-height:1;color:#cfd4da;transition:color .2s}#wantedHud .star.on{color:#e0a100;text-shadow:0 0 6px #ffcf4a99}
#wantedHud .label{font-size:10px;font-weight:700;letter-spacing:1.2px;color:#fff;background:#14213d;padding:3px 7px;border-radius:4px}
#wantedHud .label.search{background:#5b6573}#wantedHud .bust{width:100%;height:4px;border-radius:2px;background:#0000001f;overflow:hidden}#wantedHud .bust i{display:block;height:100%;width:0;background:#e82127}
body.cinematic #wantedHud{display:none!important}
#bustedFade{position:fixed;inset:0;z-index:30;background:#05070b;opacity:0;pointer-events:none;transition:opacity .6s;display:flex;align-items:center;justify-content:center;flex-direction:column;color:#fff;font-family:-apple-system,BlinkMacSystemFont,'Helvetica Neue',Arial,sans-serif}
#bustedFade b{font-size:44px;letter-spacing:10px}#bustedFade span{margin-top:10px;font-size:13px;letter-spacing:1px;color:#c9ced6}
@media(max-width:600px){#wantedHud{right:14px}#wantedHud .star{font-size:17px}}`;document.head.append(css);
 const hud=document.createElement('div');hud.id='wantedHud';hud.setAttribute('role','status');hud.setAttribute('aria-live','polite');
 hud.innerHTML='<div class="stars">'+'<span class="star">★</span>'.repeat(5)+'</div><div class="label">PURSUIT</div><div class="bust"><i></i></div>';document.body.append(hud);
 const starEls=[...hud.querySelectorAll('.star')],labelEl=hud.querySelector('.label'),bustEl=hud.querySelector('.bust i'),bustWrap=hud.querySelector('.bust');
 const fade=document.createElement('div');fade.id='bustedFade';fade.innerHTML='<b>BUSTED</b><span></span>';document.body.append(fade);
 let hudTop=0,hudTimer=0;
 function placeHud(){const m=$('mission'),r=m?.getBoundingClientRect(),vis=r&&r.height>0&&getComputedStyle(m).display!=='none'&&getComputedStyle(m).visibility!=='hidden';
  const top=vis?r.bottom+8:Math.max(70,($('sound')?.getBoundingClientRect().bottom||60)+10);if(Math.abs(top-hudTop)>1){hudTop=top;hud.style.top=top+'px'}
  if(vis){const right=innerWidth-r.right;hud.style.right=right+'px'}}
 function drawHud(t){
  const show=state.stars>0&&!state.busted;hud.style.display=show?'flex':'none';if(!show)return;
  const vis=W.starsVisible(state,t);starEls.forEach((el,i)=>el.classList.toggle('on',vis&&i<state.stars));
  labelEl.textContent=state.searching?'SEARCHING':'PURSUIT';labelEl.classList.toggle('search',state.searching);
  bustWrap.style.visibility=state.bust>.05?'visible':'hidden';bustEl.style.width=clamp(state.bust/W.BUST_TIME,0,1)*100+'%';
  hud.setAttribute('aria-label',`Wanted level ${state.stars} of 5${state.searching?', police searching':''}`);
 }

 // ---------- outcomes
 let bustSeq=0,maxStarsReached=0;
 function clearPursuit(){for(const c of [...active])deactivate(c);for(const o of [...officers])removeOfficer(o)}
 function busted(){
  const stars=Math.max(state.stars,1),cash=g.extras?.state?.cash||0,lose=W.bustPenalty(cash,stars),seq=++bustSeq;
  fade.querySelector('span').textContent=lose?`Fine paid · −$${lose}`:'Released with a warning';fade.style.opacity='1';fade.style.pointerEvents='auto';
  setTimeout(()=>{if(seq!==bustSeq)return;
   if(g.extras?.state){g.extras.state.cash=Math.max(0,cash-lose)}
   const station=nearestStation();clearPursuit();W.clearWanted(state);maxStarsReached=0;
   try{g.teleport(station.point,station.heading,`Busted · released at the ${station.name}${lose?` · fine −$${lose}`:''}`)}catch(e){console.error('wanted teleport',e)}
   setTimeout(()=>{if(seq!==bustSeq)return;fade.style.opacity='0';fade.style.pointerEvents='none'},700);
  },1500);
 }
 // A "station" is a fixed generic precinct spot beside the closest landmark (no real department is named).
 function nearestStation(){const places=g.places||[];let best=null,bd=Infinity;for(const p of places){const d=distMap(p,player);if(d<bd){bd=d;best=p}}
  const base=best||player,a=Math.random()*Math.PI*2,road=Geo.nearestRoad(base.x+Math.sin(a)*70,base.y+Math.cos(a)*70,true),point=Geo.safePoint(road?.x??base.x+70,road?.y??base.y);return {point,heading:player.heading,name:best?`precinct near ${best.name}`:'precinct'}}
 function evaded(){
  const reward=maxStarsReached>=2?maxStarsReached*15:0;if(reward&&g.extras?.state)g.extras.state.cash+=reward;
  toast(reward?`Evaded · the police lost your trail · +$${reward}`:'Evaded · the police lost your trail');maxStarsReached=0;
  for(const c of active){c.mode='leave';if(c.officer)removeOfficer(c.officer)}
 }

 // ---------- offences detected from game state (no play3d.js changes needed)
 const knocked=new Set();let lastHit=-9,lastSpeeding=-9,clock=0,lastPlayer={x:player.x,y:player.y},playerSpeed=0,roadblockTimer=8,spawnTimer=0;
 function detectOffenses(dt){
  for(const p of crowd.pedestrians){if(p.knocked){if(!knocked.has(p)){knocked.add(p);if(g.vehicle)offense('pedestrian','Pedestrian down · police alerted')}}else if(knocked.size&&knocked.has(p))knocked.delete(p)}
  const v=g.vehicle,d=v?.drive;
  if(d&&d.collision==='vehicle'&&d.impact>=4&&clock-lastHit>1.2){lastHit=clock;
   const hit=v.hitVehicle;
   if(hit?.police)offense('police','Rammed a police cruiser');else if(d.impact>=6)offense('traffic','Hard crash · police alerted');}
  if(v&&Math.abs(v.velocity||0)>25&&state.stars>0&&clock-lastSpeeding>5&&active.some(c=>c.seen&&distMap(c,player)*S<60)){lastSpeeding=clock;W.addOffense(state,'speeding')}
 }
 function offense(type,msg){const before=state.stars;W.addOffense(state,type);maxStarsReached=Math.max(maxStarsReached,state.stars);if(state.stars>before)toast(`${msg} · ${'★'.repeat(state.stars)}`)}

 // ---------- main tick
 function tick(dt){
  clock+=dt;
  if(!startApplied&&g.started){startApplied=true;if(startStars){api.setStars(startStars);toast(`Debug · wanted level ${startStars}`)}}
  playerSpeed=dt>0?distMap(player,lastPlayer)*S/dt:0;if(playerSpeed>60)playerSpeed=0;lastPlayer={x:player.x,y:player.y};
  detectOffenses(dt);
  const stars=state.stars,want=W.maxCruisers(stars,tier());
  // spawn / despawn toward the wanted count
  const chasing=active.filter(c=>c.mode!=='leave');
  spawnTimer-=dt;if(chasing.length<want&&active.length<hardCap()&&spawnTimer<=0){spawnTimer=1.4;spawnChase()}
  if(chasing.length>want){const far=chasing.filter(c=>!c.seen||state.stars===0).sort((a,b)=>distMap(b,player)-distMap(a,player))[0];if(far)far.mode='leave'}
  if(stars>=3){roadblockTimer-=dt;if(roadblockTimer<=0){roadblockTimer=spawnRoadblock(want)?22:3;}}
  // perception + driving
  let seen=false,nearest=Infinity,nearestCruiser=Infinity;
  for(const c of [...active]){
   const dM=distMap(c,player)*S;
   if(c.mode==='leave'){c.leaveTime=(c.leaveTime||0)+dt;if(dM>90||c.leaveTime>8&&dM>45){deactivate(c);continue}}
   c.losTimer-=dt;if(c.losTimer<=0){c.losTimer=.3;c.seen=c.mode!=='leave'&&(dM<22||dM<170&&los(c,player))}
   if(c.mode==='block'){c.blockTimer+=dt;if(c.blockTimer>35&&dM>60||dM>250)deactivate(c);else if(c.blockTimer>4&&dM<25&&playerSpeed<2)c.mode='chase'}
   if(!c.active)continue;
   if(c.seen&&c.mode!=='leave')seen=true;
   if(dM>420){deactivate(c);continue}
   if(c.mode!=='leave'){nearest=Math.min(nearest,dM);nearestCruiser=Math.min(nearestCruiser,dM)}
   driveCruiser(c,dt,stars,playerSpeed);
   // officers step out beside a stopped player
   if(stars>0&&c.mode==='chase'&&!c.officer&&dM<18&&Math.abs(c.velocity)<.6&&playerSpeed<1.2)spawnOfficer(c);
  }
  const t=performance.now()/1000;
  for(const o of [...officers]){
   const car=o.car,dx=player.x-o.x,dy=player.y-o.y,dM=Math.hypot(dx,dy)*S,goBack=state.stars===0||playerSpeed>4||dM>35;
   let tx=goBack?car.x:player.x,ty=goBack?car.y:player.y,ex=tx-o.x,ey=ty-o.y,ed=Math.hypot(ex,ey)*S,moving=false;
   if(goBack&&ed<1.2||!car.active){removeOfficer(o);continue}
   if(ed>1.3){const step=Math.min(ed-1.2,(goBack?3.2:2.4)*dt)*M,nx=o.x+ex/(ed*M)*step,ny=o.y+ey/(ed*M)*step;if(!Geo.blocked(nx,o.y))o.x=nx;if(!Geo.blocked(o.x,ny))o.y=ny;o.heading=Math.atan2(ex,ey);moving=true}
   o.body.root.position.set(o.x*S,.08,o.y*S);o.body.root.rotation.y=o.heading;o.body.update(t,moving,goBack);
   if(!goBack){nearest=Math.min(nearest,dM);if(dM<30)seen=true}
  }
  const events=W.stepWanted(state,{dt,seen,nearPolice:nearest,playerSpeed});
  for(const e of events){
   if(e==='busted')busted();
   else if(e==='evaded')evaded();
   else if(e==='searching')toast('Out of sight · police searching');
   else if(e==='spotted')toast('Spotted · pursuit resumed');
  }
  maxStarsReached=Math.max(maxStarsReached,state.stars);
  const night=nightAmount();for(const c of active)flash(c,t,night);
  const audible=!g.audio?.muted&&active.length&&isFinite(nearestCruiser)&&!state.busted;
  siren.update(audible?W.sirenGain(nearestCruiser):0,nearestCruiser<45?'yelp':'wail',dt);
 }

 // freeze everything (incl. siren) while paused, on the map or before start
 const render=g.presentation.render.bind(g.presentation);let last=performance.now(),lastLive=-1e9;
 g.presentation.render=time=>{const now=performance.now(),dt=Math.max(0,Math.min(.05,(now-last)/1000));last=now;
  try{
   const cityOpen=!$('cityOverlay')?.classList.contains('hidden'),live=g.started&&!g.paused&&!g.mapOpen&&!cityOpen&&!document.hidden;
   if(live){lastLive=now;const t0=performance.now();tick(dt);api.tickMs+=(performance.now()-t0-api.tickMs)*.05}else siren.update(0,'wail',dt);
   if((hudTimer-=dt)<=0){hudTimer=.5;placeHud()}drawHud(now/1000);
  }catch(e){console.error('wanted',e)}
  render(time)};
 addEventListener('resize',()=>{hudTimer=0});
 // play3d skips presentation.render while paused, so this hook alone cannot silence the siren:
 // a light watchdog mutes it whenever live pursuit frames stop arriving.
 setInterval(()=>{if(performance.now()-lastLive>150)siren.update(0,'wail',.25)},200);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)siren.update(0,'wail',.25)});

 const api={tickMs:0,state,active,officers,pool,player,peds:()=>crowd.pedestrians,traffic:()=>cars.filter(c=>!c.police&&!c.parked&&c!==g.vehicle),vehicle:()=>g.vehicle,
  setStars(n){n=clamp(Math.round(n),0,5);if(!n){W.clearWanted(state);clearPursuit();return}state.heat=W.heatForStars(n);state.stars=n;state.searching=false;state.unseen=0;state.alert=W.DISPATCH_TIME;maxStarsReached=Math.max(maxStarsReached,n)},
  spawnNow(){let n=0;while(active.filter(c=>c.mode!=='leave').length<W.maxCruisers(state.stars,tier())&&active.length<hardCap()&&n++<10)spawnChase();return active.length}};
 // Debug/test handle (used by the ?wanted= screenshots and the perf measurement).
 globalThis.spindleWanted=api;
 return api;
}

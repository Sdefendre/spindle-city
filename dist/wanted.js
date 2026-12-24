// Wanted level and police pursuit. Self-contained like extras.js: play3d.js
// passes a context object, and this module hooks presentation.render so it runs
// once per drawn frame after the game update. Pure heat and AI rules live in
// wanted-core.js (unit-tested). Map units are 1.5 per metre; world = map * S.
// Cruisers are an original procedural design (white/navy, generic text only).
import {planRoadRoute} from './route-planner.js';
import {makeCar} from './city3d.js';
import {makeCharacter} from './character.js';
import * as W from './wanted-core.js';
import {setText} from './hud.js';

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),angleDelta=W.angleDelta;

export function initWanted(g){
 const {Geo,scene,T,S,toast,cars,crowd,city,playerDriving,player}=g,$=id=>document.getElementById(id);
 const M=1/S; // metres -> map units
 const params=new URLSearchParams(location.search),startStars=clamp(Math.round(Number(params.get('wanted'))||0),0,5);
 const state=W.createWanted(0),searchMem=W.createSearchMemory(player);
 let startApplied=false,nextCruiserId=1;
 const tier=()=>({high:'high',balanced:'balanced',mobile:'mobile'})[g.quality]||'high';
 const hardCap=()=>W.TIER_CAP[tier()]??W.TIER_CAP.high;

 // ---------- shared cruiser assets (built once)
 const black=new T.MeshStandardMaterial({color:'#101214',roughness:.7});
 const redOn=new T.MeshBasicMaterial({color:'#ff2a2a',toneMapped:false}),redOff=new T.MeshBasicMaterial({color:'#4a0b0b'});
 const blueOn=new T.MeshBasicMaterial({color:'#2a6bff',toneMapped:false}),blueOff=new T.MeshBasicMaterial({color:'#0b1a4a'});
 const sideTex=(()=>{const c=document.createElement('canvas');c.width=512;c.height=64;const x=c.getContext('2d');x.fillStyle='#14213d';x.fillRect(0,0,512,64);x.fillStyle='#ffffff';x.fillRect(0,4,512,4);x.font='800 40px Arial,Helvetica,sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillText('POLICE',256,36);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t})();
 const hoodTex=(()=>{const c=document.createElement('canvas');c.width=256;c.height=64;const x=c.getContext('2d');x.font='800 44px Arial,Helvetica,sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillStyle='#14213d';x.fillText('POLICE',128,34);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t})();
 const glowTex=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d'),r=x.createRadialGradient(32,32,0,32,32,32);r.addColorStop(0,'rgba(255,255,255,1)');r.addColorStop(.25,'rgba(255,255,255,.55)');r.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=r;x.fillRect(0,0,64,64);return new T.CanvasTexture(c)})();
 const sideMat=new T.MeshStandardMaterial({map:sideTex,roughness:.4,metalness:.1});
 const hoodMat=new T.MeshBasicMaterial({map:hoodTex,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
 const geo={side:new T.PlaneGeometry(2.7,.34),hood:new T.PlaneGeometry(1.1,.28),barBase:new T.BoxGeometry(1.18,.07,.26),lamp:new T.BoxGeometry(.52,.1,.22),push:new T.BoxGeometry(1.2,.32,.08),pushBar:new T.BoxGeometry(.07,.4,.2)};
 const projVec=new T.Vector3();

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
  return {
   id:nextCruiserId++,root,red,blue,gr,gb,
   x:0,y:0,heading:0,velocity:0,speed:0,steer:0,slip:0,
   police:true,parked:false,model:null,active:false,
   mode:'chase',role:'primary',path:null,pathIdx:0,replan:0,
   seen:false,losTimer:0,blockTimer:0,ax:0,ay:0,bumped:false,
   officer:null,phase:Math.random()*6,leaveTime:0,leaveTarget:null,
   searchTarget:null,searchStep:0,searchTimer:0,
   recovery:W.createRecovery(),lastCollision:null,lastHitPlayer:false,
   tiltPitch:0,tiltRoll:0,roadType:''
  };
 }
 const pool=[],active=[],officers=[],officerPool=[];
 function getCruiser(){return pool.find(c=>!c.active)||(pool.push(makeCruiser()),pool.at(-1))}
 function activate(c,x,y,heading,mode='chase',extra=null){
  Object.assign(c,{
   x,y,heading,velocity:mode==='block'?0:7,speed:mode==='block'?0:7,steer:0,slip:0,
   active:true,mode,role:'primary',path:null,pathIdx:0,replan:0,
   seen:false,losTimer:0,blockTimer:0,ax:extra?.ax||0,ay:extra?.ay||0,bumped:false,
   leaveTime:0,leaveTarget:null,searchTarget:null,searchStep:0,searchTimer:0,
   recovery:W.createRecovery(),lastCollision:null,lastHitPlayer:false,
   tiltPitch:0,tiltRoll:0,roadType:extra?.roadType||''
  });
  c.root.visible=true;c.root.position.set(x*S,.08,y*S);c.root.rotation.y=heading;
  c.root.userData.setBrake?.(mode==='block'?1:0);c.root.userData.setTilt?.(0,0);
  active.push(c);cars.push(c);
 }
 function deactivate(c){
  c.active=false;c.root.visible=false;
  const i=active.indexOf(c);if(i>=0)active.splice(i,1);
  const j=cars.indexOf(c);if(j>=0)cars.splice(j,1);
  if(c.officer)removeOfficer(c.officer);
 }

 // ---------- geometry, clearance & perception helpers
 const distMap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
 function offscreen(x,y){
  const cam=city?.camera;if(!cam)return true;
  const p=projVec.set(x*S,1,y*S).project(cam);
  return p.z>1||Math.abs(p.x)>1.22||Math.abs(p.y)>1.22;
 }
 // Fine 3.5-unit (~2.3 m) ray march prevents seeing or arresting through building corners.
 function los(a,b){
  const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
  if(d<1)return true;
  const n=Math.max(2,Math.ceil(d/3.5));
  for(let i=1;i<n;i++){const t=i/n;if(Geo.blocked(a.x+dx*t,a.y+dy*t))return false}
  return true;
 }
 function footprintClear(x,y,heading,ignore=null){
  if(Geo.blocked(x,y))return false;
  if(!playerDriving?.world?.hits)return true;
  const near=[];
  for(const o of cars){
   if(o===ignore)continue;
   const dx=o.x-x,dy=o.y-y;
   if(dx*dx+dy*dy<400)near.push({x:o.x*S,z:o.y*S,heading:o.heading});
  }
  return !playerDriving.world.hits(x*S,y*S,heading,near);
 }
 function roadDirection(r,angle,towardX,towardY,px,py){
  const fwd=Math.PI/2-angle;
  if(r?.oneway==='-1')return fwd+Math.PI;
  if(r?.oneway==='yes'||r?.oneway==='1'||r?.oneway==='true')return fwd;
  const toward=Math.atan2(towardX-px,towardY-py);
  return Math.abs(angleDelta(fwd,toward))<Math.PI/2?fwd:fwd+Math.PI;
 }
 function laneOffsetPoint(p,heading){
  const widthM=(p.r?.width||18)*S,laneM=clamp(widthM/2-1.45,0,1.45);
  if(laneM<.25)return {x:p.x,y:p.y};
  const rx=-Math.cos(heading),ry=Math.sin(heading);
  const lx=p.x+rx*laneM*M,ly=p.y+ry*laneM*M;
  return Geo.blocked(lx,ly)?{x:p.x,y:p.y}:{x:lx,y:ly};
 }
 function nightAmount(){const h=g.extras?.state?.hour??12,elev=Math.sin((h-6)/12*Math.PI),d=clamp((elev+.1)/.35,0,1);return 1-d*d*(3-2*d)}
 function ambientVisibility(){return clamp(1-nightAmount()*.34-(city?.wet||0)*.16,.5,1)}

 // ---------- officers on foot: step out from a stopped cruiser with clear exit & LOS
 const officerVariant={shirt:'#1b2740',jacket:'#1b2740',pants:'#121a2a',shoes:'#0c0c0e',sole:'#0c0c0e',accent:'#d6b24a',hair:'#2b2118',hairStyle:'short'};
 const capGeo=new T.CylinderGeometry(.12,.13,.09,12),capMat=new T.MeshStandardMaterial({color:'#14213d',roughness:.6});
 function spawnOfficer(c){
  const maxOfficers=tier()==='mobile'?1:2;if(officers.length>=maxOfficers)return;
  const lx=Math.cos(c.heading),ly=-Math.sin(c.heading),fx=Math.sin(c.heading),fy=Math.cos(c.heading);
  let sx=null,sy=null;
  for(const [lat,fwd] of [[1.7,0],[-1.7,0],[1.7,-1.5],[-1.7,-1.5]]){
   const tx=c.x+(lx*lat+fx*fwd)*M,ty=c.y+(ly*lat+fy*fwd)*M;
   if(!Geo.blocked(tx,ty)){sx=tx;sy=ty;break}
  }
  if(sx===null)return;
  // Officer models are pooled: creating one clones materials, so reuse instead of rebuilding.
  let body=officerPool.pop();
  if(!body){try{body=makeCharacter(scene,{variant:officerVariant})}catch(e){console.warn('officer model',e);return}
   const cap=new T.Mesh(capGeo,capMat);cap.position.y=1.8;body.root.add(cap)}
  body.root.position.set(sx*S,.08,sy*S);body.root.rotation.y=c.heading;body.root.visible=true;
  const o={body,car:c,x:sx,y:sy,heading:c.heading,returning:false,returnTime:0};
  c.officer=o;officers.push(o);
 }
 function removeOfficer(o){
  o.body.root.visible=false;officerPool.push(o.body);
  const i=officers.indexOf(o);if(i>=0)officers.splice(i,1);
  if(o.car.officer===o)o.car.officer=null;
 }

 // ---------- fair spawning on the road graph (offscreen & footprint-checked)
 function roadSpot(anchor,minM,maxM,{preferBehind=true,requireOffscreen=true,avoidPlayerLos=false,allowMotorway=false,minPlayerM=72}={}){
  const fx=Math.sin(player.heading),fy=Math.cos(player.heading);
  let best=null,bestScore=-Infinity,fallback=null,fallbackScore=-Infinity;
  for(let i=0;i<48;i++){
   const ang=Math.random()*Math.PI*2,rad=(minM+Math.random()*(maxM-minM))*M;
   const p=Geo.nearestRoad(anchor.x+Math.sin(ang)*rad,anchor.y+Math.cos(ang)*rad,true);
   if(!p?.r||!Number.isFinite(p.x))continue;
   if(!allowMotorway&&p.r.type?.includes('motorway'))continue;
   const dAnchor=distMap(p,anchor)*S,dPlayer=distMap(p,player)*S;
   if(dAnchor<minM||dAnchor>maxM||dPlayer<minPlayerM)continue;
   const heading=roadDirection(p.r,p.angle,anchor.x,anchor.y,p.x,p.y);
   const lanePt=laneOffsetPoint(p,heading);
   if(!footprintClear(lanePt.x,lanePt.y,heading))continue;
   if(avoidPlayerLos&&los(lanePt,player))continue;
   const hidden=offscreen(lanePt.x,lanePt.y);
   const ahead=((lanePt.x-player.x)*fx+(lanePt.y-player.y)*fy)/(Math.max(1,dPlayer)*M);
   const score=(preferBehind?-ahead:ahead)+(hidden?1.4:0)+Math.random()*.25;
   if(score>fallbackScore){fallbackScore=score;fallback={x:lanePt.x,y:lanePt.y,heading,roadType:p.r.type||''}}
   if((!requireOffscreen||hidden)&&score>bestScore){bestScore=score;best={x:lanePt.x,y:lanePt.y,heading,roadType:p.r.type||''}}
   if(bestScore>1.8)break;
  }
  return best||fallback;
 }
 function spawnChase({force=false}={}){
  const allowMotorway=playerRoadType.includes('motorway');
  const searchingNow=state.searching&&state.alert<=0&&!force;
  const anchor=searchingNow&&searchMem.valid?searchMem:player;
  const p=roadSpot(anchor,searchingNow?95:80,searchingNow?175:150,{
   preferBehind:true,requireOffscreen:true,avoidPlayerLos:searchingNow,
   allowMotorway,minPlayerM:searchingNow?115:74
  });
  if(!p)return false;
  activate(getCruiser(),p.x,p.y,p.heading,'chase',{roadType:p.roadType});
  return true;
 }
 // Fair angled roadblocks: only on wide roads during active pursuit, leaving a navigable gap.
 function spawnRoadblock(want){
  const v=g.vehicle;
  if(!v||(v.velocity||0)<7||state.searching||state.busted)return false;
  if(!active.some(c=>c.mode!=='leave'&&c.seen))return false;
  const live=active.filter(c=>c.mode!=='leave');let reuse=null;
  if(live.length>=want||active.length>=hardCap()){
   reuse=live.filter(c=>c.mode==='chase'&&!c.seen&&!c.officer&&offscreen(c.x,c.y))
    .sort((a,b)=>distMap(b,player)-distMap(a,player))[0];
   if(!reuse)return false;
  }
  const fx=Math.sin(v.heading),fy=Math.cos(v.heading),dist=clamp(v.velocity*8.5,130,175)*M;
  const near=Geo.nearestRoad(player.x+fx*dist,player.y+fy*dist,true);
  if(!near?.r||!Number.isFinite(near.x)||near.r.type?.includes('motorway')||(near.r.width||0)<18)return false;
  if(Math.hypot(near.x-player.x-fx*dist,near.y-player.y-fy*dist)>38*M)return false;
  const roadHeading=Math.PI/2-near.angle;
  const sideSign=Math.random()<.5?1:-1;
  const offsetM=clamp((near.r.width*S)/2-2.7,.8,2.1)*sideSign;
  const bx=near.x-Math.cos(roadHeading)*offsetM*M,by=near.y+Math.sin(roadHeading)*offsetM*M;
  const blockHeading=roadHeading+sideSign*1.02;
  if(!footprintClear(bx,by,blockHeading,reuse))return false;
  const dx=bx-player.x,dy=by-player.y,dl=Math.hypot(dx,dy)||1;
  if(reuse)deactivate(reuse);
  activate(getCruiser(),bx,by,blockHeading,'block',{ax:dx/dl,ay:dy/dl,roadType:near.r.type||''});
  return true;
 }
 function pickRoadNear(x,y){
  const near=Geo.nearestRoad(x,y,true);
  if(near?.r&&Number.isFinite(near.x)&&!Geo.blocked(near.x,near.y))return {x:near.x,y:near.y};
  return Geo.safePoint(x,y);
 }
 function pickLeaveTarget(c){
  const away=Math.atan2(c.x-player.x,c.y-player.y),spread=(c.id%2?1:-1)*.45;
  const target=pickRoadNear(c.x+Math.sin(away+spread)*170*M,c.y+Math.cos(away+spread)*170*M);
  c.leaveTarget=target;c.path=planRoadRoute(Geo,c,target);c.pathIdx=0;c.replan=3;
 }
 function setCruiserLeaving(c){
  c.mode='leave';c.seen=false;c.searchTarget=null;
  if(c.officer)removeOfficer(c.officer);
  pickLeaveTarget(c);
 }

 // ---------- driving AI: pure-pursuit routing, corner braking, avoidance & physical recovery
 function driveCruiser(c,dt,stars,playerSpeed,slot){
  const v=g.vehicle,dM=distMap(c,player)*S;
  if(state.busted||c.officer){
   if(Math.abs(c.velocity)>.05){
    playerDriving.step(c,{throttle:0,steer:0,brake:1,maxSpeed:1,wet:city?.wet||0},dt,cars);
   }else{c.velocity=0;c.speed=0}
   c.speed=c.velocity;c.root.userData.setBrake?.(1);c.root.userData.setTilt?.(0,0);
   c.root.position.set(c.x*S,.08,c.y*S);c.root.rotation.y=c.heading;
   return;
  }
  if(c.mode==='block'){c.velocity=0;c.speed=0;c.root.userData.setBrake?.(1);c.root.userData.setTilt?.(0,0);return}

  const grip=1-.2*clamp(city?.wet||0,0,1);
  const searchingMode=c.mode!=='leave'&&state.searching&&state.alert<=0&&!c.seen;
  const aiMode=c.mode==='leave'?'leave':searchingMode?'search':'chase';
  const topSpeed=W.computeCruiserSpeedCap(stars,aiMode,c.roadType);

  let tx,ty,usingRoute=false;
  if(c.mode==='leave'){
   if(!c.leaveTarget||distMap(c,c.leaveTarget)*S<18)pickLeaveTarget(c);
   c.replan-=dt;
   if(c.replan<=0||!c.path){c.replan=2.5+Math.random()*.5;c.path=planRoadRoute(Geo,c,c.leaveTarget);c.pathIdx=0}
   usingRoute=!!c.path?.points?.length;
   if(!usingRoute){tx=c.leaveTarget.x;ty=c.leaveTarget.y}
  }else if(searchingMode){
   // Never read live player position while searching: sweep streets around Last Known Position.
   c.searchTimer+=dt;
   if(!c.searchTarget||distMap(c,c.searchTarget)*S<16||c.searchTimer>9.5){
    const raw=W.searchTargetPoint(searchMem,slot,c.searchStep,S);
    c.searchTarget=pickRoadNear(raw.x,raw.y);
    c.searchStep++;c.searchTimer=0;c.replan=0;
   }
   c.replan-=dt;
   if(c.replan<=0||!c.path){c.replan=1.8+Math.random()*.4;c.path=planRoadRoute(Geo,c,c.searchTarget);c.pathIdx=0}
   usingRoute=!!c.path?.points?.length;
   if(!usingRoute){tx=c.searchTarget.x;ty=c.searchTarget.y}
  }else{
   c.searchTarget=null;c.searchStep=0;c.searchTimer=0;
   let directPoint=null;
   if(dM<42&&c.seen){
    const vh=v?v.heading:player.heading,vs=v?(v.velocity||0):0;
    const vx=Math.sin(vh),vy=Math.cos(vh),rx=-Math.cos(vh),ry=Math.sin(vh);
    let ax=player.x,ay=player.y;
    if(c.role==='flank-left'||c.role==='flank-right'){
     const side=c.role==='flank-left'?-1:1;
     if(dM<30){
      const leadM=clamp(vs*.45,0,5);
      ax=player.x+(vx*leadM+rx*side*2.7)*M;ay=player.y+(vy*leadM+ry*side*2.7)*M;
     }else{
      const leadM=clamp(vs*1.05,0,18);
      ax=player.x+(vx*leadM+rx*side*2.2)*M;ay=player.y+(vy*leadM+ry*side*2.2)*M;
     }
    }else if(c.role==='intercept'){
     const leadM=v?clamp(vs*clamp(dM/14,.35,1.5),0,24):0;
     ax=player.x+vx*leadM*M;ay=player.y+vy*leadM*M;
    }else if(c.role==='support'){
     ax=player.x-vx*6*M;ay=player.y-vy*6*M;
    }else{
     const leadM=v&&vs>4?clamp(vs*clamp(dM/19,.1,.75),0,12):0;
     ax=player.x+vx*leadM*M;ay=player.y+vy*leadM*M;
    }
    if(!Geo.blocked(ax,ay)&&los(c,{x:ax,y:ay}))directPoint={x:ax,y:ay};
    else if(los(c,player))directPoint={x:player.x,y:player.y};
   }
   if(directPoint){
    tx=directPoint.x;ty=directPoint.y;
   }else{
    c.replan-=dt;
    if(c.replan<=0||!c.path){
     c.replan=.95+Math.random()*.3;
     let goal=searchMem.valid?searchMem:player;
     if(c.role==='intercept'&&v&&(v.velocity||0)>7&&dM>35){
      const leadM=clamp(v.velocity*2.2,14,42);
      goal=pickRoadNear(goal.x+Math.sin(v.heading)*leadM*M,goal.y+Math.cos(v.heading)*leadM*M);
     }
     c.path=planRoadRoute(Geo,c,goal);c.pathIdx=0;
    }
    usingRoute=!!c.path?.points?.length;
    if(!usingRoute){tx=searchMem.valid?searchMem.x:player.x;ty=searchMem.valid?searchMem.y:player.y}
   }
  }

  let cornerLimit=topSpeed;
  if(usingRoute){
   const pts=c.path.points;
   const lookM=clamp(7.5+Math.max(0,c.velocity)*.65,7.5,18);
   const sample=W.sampleRouteLookahead(pts,c.pathIdx,c,lookM*M);
   if(sample){
    c.pathIdx=sample.idx;
    // Gently hold the right-hand lane so cruisers flow cleanly past oncoming civilian traffic.
    const laneShift=c.mode==='leave'||searchingMode?1.45:1.15;
    const lx=sample.x+sample.rightX*laneShift*M,ly=sample.y+sample.rightY*laneShift*M;
    if(!Geo.blocked(lx,ly)){tx=lx;ty=ly}else{tx=sample.x;ty=sample.y}
    cornerLimit=W.routeCornerSpeed(pts,sample.idx,c,topSpeed,grip,S);
   }else{tx=pts[0].x;ty=pts[0].y}
  }

  const desired=Math.atan2(tx-c.x,ty-c.y),err=angleDelta(c.heading,desired);
  const fx=Math.sin(c.heading),fy=Math.cos(c.heading),lx=Math.cos(c.heading),ly=-Math.sin(c.heading);
  const probeFwd=4.2*M,probeSide=2.6*M;
  const clearLeft=!Geo.blocked(c.x+fx*probeFwd+lx*probeSide,c.y+fy*probeFwd+ly*probeSide);
  const clearRight=!Geo.blocked(c.x+fx*probeFwd-lx*probeSide,c.y+fy*probeFwd-ly*probeSide);

  const obstacles=[];
  const avoidPlayerCar=c.mode==='leave'||searchingMode;
  for(const o of cars){
   if(o===c||(!avoidPlayerCar&&o===v))continue;
   const dx=o.x-c.x,dy=o.y-c.y;
   if(dx*dx+dy*dy>1600)continue;
   obstacles.push({x:o.x,y:o.y,velocity:o.velocity??o.v??0,heading:o.heading,isPolice:!!o.police});
  }
  const avoid=W.computeAvoidance({x:c.x,y:c.y,heading:c.heading,scale:S},obstacles,err,c.velocity,{left:clearLeft,right:clearRight});

  let steer=clamp(-err*2.1+avoid.steerBias,-1,1);
  let target=Math.min(topSpeed,cornerLimit,avoid.speedCap,topSpeed*Math.max(.3,1-Math.abs(err)*.62));
  if(c.mode!=='leave'&&!searchingMode){
   if(!v&&dM<24)target=Math.min(target,Math.max(0,(dM-8.5)*.85)); // smooth stop before a player on foot
   else if(v&&dM<18&&playerSpeed<3)target=Math.min(target,Math.max(0,(dM-5.8)*.8)); // pull up beside a stopped car
   else if(c.role==='support'&&dM<16)target=Math.min(target,Math.max(5,playerSpeed*.92));
  }

  let throttle=target>c.velocity+.2?clamp((target-c.velocity)/3.2,.18,1):0;
  let brake=c.velocity>target+1.2?clamp((c.velocity-target)/5.5,.25,1):(target<.4&&Math.abs(c.velocity)>.1?.85:0);

  const rec=W.updateRecovery(c.recovery,{
   dt,x:c.x,y:c.y,speed:c.velocity,targetSpeed:target,
   collision:c.lastCollision,hitPlayer:c.lastHitPlayer,
   desiredErr:err,clearLeft,clearRight,unitId:c.id,scale:S
  });
  if(rec.requestReplan){c.replan=0;c.path=null}
  if(rec.active){throttle=rec.throttle;brake=rec.brake;steer=rec.steer}

  const res=playerDriving.step(c,{throttle,steer,brake,maxSpeed:topSpeed+1.5,wet:city?.wet||0},dt,cars);
  c.lastCollision=res.collision;c.lastHitPlayer=!!(v&&c.hitVehicle===v);
  c.speed=c.velocity;
  const braking=brake>.15||(throttle<0&&c.velocity>.2);
  c.root.userData.setBrake?.(braking?1:0);
  const k=1-Math.exp(-8*dt);
  c.tiltPitch+=(clamp(-res.acceleration*.0038,-.035,.035)-c.tiltPitch)*k;
  c.tiltRoll+=(clamp(res.lateral*.0045,-.045,.045)-c.tiltRoll)*k;
  c.root.userData.setTilt?.(c.tiltPitch,c.tiltRoll);
  c.root.position.set(c.x*S,.08,c.y*S);c.root.rotation.y=c.heading;

  // Never teleport or pop out in view: recycle hopelessly wedged units only offscreen/far.
  if(c.recovery.hopeless&&(dM>210||(dM>110&&offscreen(c.x,c.y)))){deactivate(c)}
 }

 // ---------- lightbar flash (+ cheap glow sprites; off when leaving)
 function flash(c,t,night){
  if(c.mode==='leave'){
   c.red.material=redOff;c.blue.material=blueOff;
   c.gr.visible=false;c.gb.visible=false;return;
  }
  const p=(t*2.6+c.phase)%2,redLit=p<1?(p%.5<.3):false,blueLit=p>=1?(p%.5<.3):false;
  c.red.material=redLit?redOn:redOff;c.blue.material=blueLit?blueOn:blueOff;
  const glow=tier()!=='mobile'||night>.4,sz=.9+night*2.6;
  c.gr.visible=glow&&redLit;c.gb.visible=glow&&blueLit;c.gr.scale.setScalar(sz);c.gb.scale.setScalar(sz);
  c.gr.material.opacity=c.gb.material.opacity=.45+night*.5;
 }

 // ---------- siren (WebAudio wail/yelp), distance attenuated, respects mute
 const siren=(()=>{let ctx=null,master,lfo,lfoGain,o1,o2,mode='';
  function ensure(bus){ctx=bus.context;
   master=ctx.createGain();master.gain.value=0;const f=ctx.createBiquadFilter();f.type='lowpass';f.frequency.value=2600;const comp=ctx.createDynamicsCompressor();comp.threshold.value=-18;
   o1=ctx.createOscillator();o1.type='sawtooth';o2=ctx.createOscillator();o2.type='square';const g2=ctx.createGain();g2.gain.value=.25;
   lfo=ctx.createOscillator();lfoGain=ctx.createGain();lfo.connect(lfoGain);lfoGain.connect(o1.frequency);lfoGain.connect(o2.frequency);
   o1.connect(f);o2.connect(g2).connect(f);f.connect(master).connect(comp).connect(bus);
   o1.start();o2.start();lfo.start();setMode('wail')}
  function setMode(m){if(!ctx||m===mode)return;mode=m;const now=ctx.currentTime;
   if(m==='wail'){lfo.type='sine';lfo.frequency.setValueAtTime(.3,now);lfoGain.gain.setValueAtTime(330,now);o1.frequency.setValueAtTime(930,now);o2.frequency.setValueAtTime(934,now)}
   else{lfo.type='triangle';lfo.frequency.setValueAtTime(3.4,now);lfoGain.gain.setValueAtTime(300,now);o1.frequency.setValueAtTime(1050,now);o2.frequency.setValueAtTime(1054,now)}}
  return {update(level,m){
   if(!ctx&&level>0&&g.audio.effects)ensure(g.audio.effects);
   if(!ctx||ctx.state!=='running')return;
   setMode(m);master.gain.setTargetAtTime(level*.11,ctx.currentTime,.12);
  }};
 })();

 // ---------- HUD: star row under the explore panel (top-right)
 const css=document.createElement('style');css.textContent=`#wantedHud{display:none;flex-direction:column;align-items:flex-end;gap:4px}
#wantedHud .stars{display:flex;gap:2px;padding:5px 9px;border-radius:5px;background:#ffffffed;border:1px solid #dce0e5;box-shadow:0 2px 10px #0000001f}
#wantedHud .star{font-size:20px;line-height:1;color:#cfd4da;transition:color .2s}#wantedHud .star.on{color:#e0a100;text-shadow:0 0 6px #ffcf4a99}
#wantedHud .label{font-size:10px;font-weight:700;letter-spacing:1.2px;color:#fff;background:#14213d;padding:3px 7px;border-radius:4px}
#wantedHud .label.search{background:#5b6573}#wantedHud .bust{width:100%;height:4px;border-radius:2px;background:#0000001f;overflow:hidden}#wantedHud .bust i{display:block;height:100%;width:0;background:#e82127}
body.cinematic #wantedHud{display:none!important}
#bustedFade{position:fixed;inset:0;z-index:30;background:#05070b;opacity:0;pointer-events:none;transition:opacity .6s;display:flex;align-items:center;justify-content:center;flex-direction:column;color:#fff;font-family:-apple-system,BlinkMacSystemFont,'Helvetica Neue',Arial,sans-serif}
#bustedFade b{font-size:44px;letter-spacing:10px}#bustedFade span{margin-top:10px;font-size:13px;letter-spacing:1px;color:#c9ced6}
@media(max-width:800px){#wantedHud .star{font-size:16px}}`;document.head.append(css);
 const hud=document.createElement('div');hud.id='wantedHud';hud.setAttribute('role','status');hud.setAttribute('aria-live','polite');
 hud.innerHTML='<div class="stars">'+'<span class="star">★</span>'.repeat(5)+'</div><div class="label">PURSUIT</div><div class="bust"><i></i></div>';$('cityStatus').append(hud);
 const starEls=[...hud.querySelectorAll('.star')],labelEl=hud.querySelector('.label'),bustEl=hud.querySelector('.bust i'),bustWrap=hud.querySelector('.bust');
 const fade=document.createElement('div');fade.id='bustedFade';fade.innerHTML='<b>BUSTED</b><span></span>';document.body.append(fade);

 function drawHud(t){
  const show=state.stars>0&&!state.busted;hud.style.display=show?'flex':'none';if(!show)return;
  const vis=W.starsVisible(state,t);starEls.forEach((el,i)=>el.classList.toggle('on',vis&&i<state.stars));
  setText(labelEl,state.searching?'SEARCHING':'PURSUIT');labelEl.classList.toggle('search',state.searching);
  bustWrap.style.visibility=state.bust>.05?'visible':'hidden';bustEl.style.width=clamp(state.bust/W.BUST_TIME,0,1)*100+'%';
  hud.setAttribute('aria-label',`Wanted level ${state.stars} of 5${state.searching?', police searching':''}`);
 }

 // ---------- outcomes
 let bustSeq=0,maxStarsReached=0;
 function clearPursuit(){for(const c of [...active])deactivate(c);for(const o of [...officers])removeOfficer(o)}
 function cancelBustFade(){bustSeq++;fade.style.opacity='0';fade.style.pointerEvents='none'}
 function busted(){
  const stars=Math.max(state.stars,1),cash=g.extras?.state?.cash||0,lose=W.bustPenalty(cash,stars),seq=++bustSeq;
  fade.querySelector('span').textContent=lose?`Fine paid · −$${lose}`:'Released with a warning';fade.style.opacity='1';fade.style.pointerEvents='auto';
  setTimeout(()=>{if(seq!==bustSeq)return;
   if(lose&&g.extras?.addCash)g.extras.addCash(-lose);
   else if(g.extras?.state)g.extras.state.cash=Math.max(0,cash-lose);
   const station=nearestStation();clearPursuit();W.clearWanted(state);maxStarsReached=0;
   try{g.teleport(station.point,station.heading,`Busted · released at the ${station.name}${lose?` · fine −$${lose}`:''}`)}catch(e){console.error('wanted teleport',e)}
   setTimeout(()=>{if(seq!==bustSeq)return;fade.style.opacity='0';fade.style.pointerEvents='none'},700);
  },1500);
 }
 // A "station" is a fixed generic precinct spot beside the closest landmark (never on a motorway).
 function nearestStation(){
  const places=g.places||[];let best=null,bd=Infinity;
  for(const p of places){const d=distMap(p,player);if(d<bd){bd=d;best=p}}
  const base=best||player;let chosen=null;
  for(let i=0;i<12;i++){
   const a=Math.random()*Math.PI*2,road=Geo.nearestRoad(base.x+Math.sin(a)*70,base.y+Math.cos(a)*70,true);
   if(road?.r&&Number.isFinite(road.x)&&!road.r.type?.includes('motorway')&&!Geo.blocked(road.x,road.y)){chosen=road;break}
  }
  const point=chosen?{x:chosen.x,y:chosen.y}:Geo.safePoint(base.x+70,base.y);
  const heading=chosen?Math.PI/2-chosen.angle:player.heading;
  return {point,heading,name:best?`precinct near ${best.name}`:'precinct'};
 }
 function evaded(){
  const reward=maxStarsReached>=2?maxStarsReached*15:0;
  if(reward){if(g.extras?.addCash)g.extras.addCash(reward);else if(g.extras?.state)g.extras.state.cash+=reward}
  toast(reward?`Evaded · the police lost your trail · +$${reward}`:'Evaded · the police lost your trail');maxStarsReached=0;
  for(const c of active)setCruiserLeaving(c);
 }

 // ---------- offences detected from game state (no play3d.js changes needed)
 const knocked=new Set();
 let lastHit=-9,lastPoliceHit=-9,lastSpeeding=-9,clock=0,lastPlayer={x:player.x,y:player.y},playerSpeed=0,playerRoadType='',roadTimer=0,roadblockTimer=8,spawnTimer=0;
 function detectOffenses(){
  for(const p of crowd.pedestrians){if(p.knocked){if(!knocked.has(p)){knocked.add(p);if(g.vehicle)offense('pedestrian','Pedestrian down · police alerted')}}else if(knocked.size&&knocked.has(p))knocked.delete(p)}
  const v=g.vehicle,d=v?.drive;
  if(d&&d.collision==='vehicle'&&!d.auto&&d.impact>=5){
   const hit=v.hitVehicle,isPolice=!!hit?.police;
   const cooldown=isPolice?clock-lastPoliceHit>2.4:clock-lastHit>1.4;
   if(cooldown){
    let approachDot=1;
    if(hit){
     const dx=hit.x-v.x,dy=hit.y-v.y,dl=Math.hypot(dx,dy);
     if(dl>1e-3){
      const travelSign=(v.velocity||0)<-.2?-1:1;
      approachDot=(dx*Math.sin(v.heading)*travelSign+dy*Math.cos(v.heading)*travelSign)/dl;
     }
    }
    const judged=W.evaluateCollisionOffense({impact:d.impact,isPolice,approachDot,stars:state.stars});
    if(judged){
     if(isPolice)lastPoliceHit=clock;else lastHit=clock;
     offense(judged.type,judged.message,judged.scale);
    }
   }
  }
  if(v&&state.stars>0&&clock-lastSpeeding>8&&W.isRecklessSpeeding(v.velocity,playerRoadType)&&active.some(c=>c.mode!=='leave'&&c.seen&&distMap(c,player)*S<65)){
   lastSpeeding=clock;offense('speeding','Reckless speeding · police alerted');
  }
 }
 function offense(type,msg,scale=1){
  const before=state.stars;W.addOffense(state,type,scale);maxStarsReached=Math.max(maxStarsReached,state.stars);
  W.updateSearchMemory(searchMem,{seen:true,alert:true,player,heading:g.vehicle?.heading??player.heading,speed:playerSpeed});
  if(state.stars>before)toast(`${msg} · ${'★'.repeat(state.stars)}`);
 }

 // ---------- main tick
 function tick(dt){
  clock+=dt;
  if(!startApplied&&g.started){startApplied=true;if(startStars){api.setStars(startStars);toast(`Debug · wanted level ${startStars}`)}}
  if(g.vehicle){
   playerSpeed=Math.abs(g.vehicle.velocity||0);
  }else{
   const raw=dt>0?distMap(player,lastPlayer)*S/dt:0;
   playerSpeed=raw>16?0:playerSpeed+(raw-playerSpeed)*Math.min(1,dt*12);
  }
  lastPlayer={x:player.x,y:player.y};
  roadTimer-=dt;
  if(roadTimer<=0){
   roadTimer=.5;
   playerRoadType=Geo.nearestRoad(player.x,player.y,true)?.r?.type||'';
   for(const c of active)if(c.mode!=='leave')c.roadType=Geo.nearestRoad(c.x,c.y,true)?.r?.type||'';
  }
  detectOffenses();
  const stars=state.stars,want=W.maxCruisers(stars,tier()),vis=ambientVisibility();

  // spawn / despawn toward the wanted count (respecting searching fairness)
  const chasing=active.filter(c=>c.mode!=='leave');
  spawnTimer-=dt;
  if(!state.busted&&chasing.length<want&&active.length<hardCap()&&spawnTimer<=0){
   const searchingNow=state.searching&&state.alert<=0;
   // While searching, never spawn reinforcements around the player unless zero units remain.
   if(!searchingNow||chasing.length===0){spawnTimer=searchingNow?4.5:1.6;spawnChase()}
  }
  if(chasing.length>want){
   const far=chasing.filter(c=>!c.officer&&(!c.seen||state.stars===0)).sort((a,b)=>distMap(b,player)-distMap(a,player))[0];
   if(far)setCruiserLeaving(far);
  }
  if(stars>=3&&!state.searching&&!state.busted){
   roadblockTimer-=dt;if(roadblockTimer<=0){roadblockTimer=spawnRoadblock(want)?24:3.5}
  }

  // Assign tactical roles across active pursuit units so they flank/space cleanly.
  const roleMap=W.assignPursuitRoles(active.filter(c=>c.mode==='chase'&&!c.officer),player);
  for(const [c,role] of roleMap)c.role=role;

  // perception + driving
  let seen=false,nearArrest=Infinity,nearestCruiser=Infinity,slot=0;
  for(const c of [...active]){
   const dM=distMap(c,player)*S;
   if(c.mode==='leave'){
    c.leaveTime=(c.leaveTime||0)+dt;
    if(dM>140||(c.leaveTime>6&&dM>65&&offscreen(c.x,c.y))){deactivate(c);continue}
   }
   c.losTimer-=dt;
   if(c.losTimer<=0){
    c.losTimer=.28;
    const hasLos=c.mode!=='leave'&&dM<140&&los(c,player);
    c.seen=hasLos&&W.canSpotPlayer(c,player,{hasLos,visibility:vis,playerSpeed,inVehicle:!!g.vehicle,scale:S});
   }
   if(c.mode==='block'){
    c.blockTimer+=dt;
    if(g.vehicle?.hitVehicle===c)c.bumped=true;
    if(dM>260||(c.blockTimer>35&&dM>90&&offscreen(c.x,c.y))){deactivate(c);continue}
    else if(W.shouldReleaseRoadblock(c,{x:player.x,y:player.y,speed:playerSpeed},{searching:state.searching,scale:S})){
     c.mode='chase';c.replan=0;c.path=null;
    }
   }
   if(!c.active)continue;
   if(c.seen&&c.mode!=='leave')seen=true;
   if(dM>420){deactivate(c);continue}
   if(c.mode!=='leave'){
    nearestCruiser=Math.min(nearestCruiser,dM);
    // Bust proximity requires clear line of sight and a cruiser moving slow enough to arrest.
    if(c.seen&&Math.abs(c.velocity)<W.ARREST_CRUISER_SPEED)nearArrest=Math.min(nearArrest,dM);
   }
   driveCruiser(c,dt,stars,playerSpeed,slot++);
   // Officers step out only when cruiser is stopped with clear line of sight to a stopped player.
   if(stars>0&&!state.busted&&c.mode==='chase'&&!c.officer&&c.seen&&dM<18&&Math.abs(c.velocity)<.65&&playerSpeed<1.2)spawnOfficer(c);
  }

  const t=performance.now()/1000;
  for(const o of [...officers]){
   const hasLos=los(o,player);
   const step=W.stepOfficerMotion(o,o.car,player,{dt,stars,playerSpeed,inVehicle:!!g.vehicle,hasLosToPlayer:hasLos,scale:S});
   if(step.remove){removeOfficer(o);continue}
   o.returning=step.returning;o.returnTime=step.returnTime;
   if(step.moving){
    if(!Geo.blocked(step.nextX,o.y))o.x=step.nextX;
    if(!Geo.blocked(o.x,step.nextY))o.y=step.nextY;
   }
   o.heading=step.heading;
   o.body.root.position.set(o.x*S,.08,o.y*S);o.body.root.rotation.y=o.heading;o.body.update(t,step.moving,step.running);
   if(step.canSpot)seen=true;
   nearArrest=Math.min(nearArrest,step.arrestDist);
  }

  // Update shared dispatch Last Known Position only while spotted or in active dispatch window.
  W.updateSearchMemory(searchMem,{dt,seen,alert:(state.alert||0)>0,player,heading:g.vehicle?.heading??player.heading,speed:playerSpeed});

  const events=W.stepWanted(state,{dt,seen,nearPolice:nearArrest,playerSpeed});
  for(const e of events){
   if(e==='busted')busted();
   else if(e==='evaded')evaded();
   else if(e==='searching')toast('Out of sight · police searching');
   else if(e==='spotted')toast('Spotted · pursuit resumed');
  }
  maxStarsReached=Math.max(maxStarsReached,state.stars);
  const night=nightAmount();for(const c of active)flash(c,t,night);
  const audible=!g.audio?.muted&&active.length&&isFinite(nearestCruiser)&&!state.busted;
  const sirenMode=!state.searching&&nearestCruiser<45?'yelp':'wail';
  const sirenScale=state.searching?.65:1;
  siren.update(audible?W.sirenGain(nearestCruiser)*sirenScale:0,sirenMode);
 }

 // freeze everything (incl. siren) while paused, on the map or before start
 const render=g.presentation.render.bind(g.presentation);let last=performance.now(),lastLive=-1e9;
 g.presentation.render=time=>{const now=performance.now(),dt=Math.max(0,Math.min(.05,(now-last)/1000));last=now;
  try{
   const cityOpen=$('cityOverlay')?.classList.contains('hidden')===false;
   const live=g.started&&!g.paused&&!g.mapOpen&&!cityOpen&&!document.hidden;
   if(live){lastLive=now;const t0=performance.now();tick(dt);api.tickMs+=(performance.now()-t0-api.tickMs)*.05}else siren.update(0,'wail');
   drawHud(now/1000);
  }catch(e){console.error('wanted',e)}
  render(time)};
 // play3d skips presentation.render while paused, so this hook alone cannot silence the siren:
 // a light watchdog mutes it whenever live pursuit frames stop arriving.
 setInterval(()=>{if(performance.now()-lastLive>150)siren.update(0,'wail')},200);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)siren.update(0,'wail')});

 const api={
  tickMs:0,state,active,officers,pool,player,
  peds:()=>crowd.pedestrians,
  traffic:()=>cars.filter(c=>!c.police&&!c.parked&&c!==g.vehicle),
  vehicle:()=>g.vehicle,
  relieve(n){
   W.relieve(state,n);
   if(!state.stars){cancelBustFade();clearPursuit();maxStarsReached=0}
  },
  setStars(n){
   n=clamp(Math.round(n),0,5);
   if(!n){cancelBustFade();W.clearWanted(state);clearPursuit();maxStarsReached=0;return}
   cancelBustFade();
   state.heat=W.heatForStars(n);state.stars=n;state.searching=false;state.unseen=0;state.bust=0;state.busted=false;state.alert=W.DISPATCH_TIME;
   W.updateSearchMemory(searchMem,{seen:true,alert:true,player,heading:g.vehicle?.heading??player.heading,speed:playerSpeed});
   maxStarsReached=Math.max(maxStarsReached,n);
  },
  spawnNow(){
   let n=0;
   while(active.filter(c=>c.mode!=='leave').length<W.maxCruisers(state.stars,tier())&&active.length<hardCap()&&n++<10)spawnChase({force:true});
   return active.length;
  }
 };
 // Debug/test handle (used by the ?wanted= screenshots and the perf measurement).
 globalThis.spindleWanted=api;
 return api;
}

// Pure heat / wanted-level and tactical police pursuit logic (no DOM, no Three.js).
// wanted.js feeds it offences and per-frame observations; it returns events and
// deterministic AI decisions for perception, corner braking, avoidance, search
// memory, stuck recovery, roadblocks and officers on foot.

export const MAX_STARS=5;
// Minimum heat for 1..5 stars.
export const STAR_HEAT=[0,8,30,52,72,90];
// Heat added per offence (capped at 100).
export const OFFENSES={
 pedestrian:24,   // knocking down a pedestrian
 traffic:7,       // hard collision with a civilian car
 police:22,       // ramming a police cruiser
 speeding:9,      // excessive speed seen by police
 resist:4         // per second of pursuit while seen (keeps a chase alive)
};
// Active cruisers wanted at each star level, before the quality-tier cap.
export const CRUISERS_BY_STARS=[0,1,2,3,4,6];
export const TIER_CAP={mobile:3,balanced:4,high:6};
export const SEARCH_GRACE=5;      // seconds unseen before heat starts to cool
export const DISPATCH_TIME=8;     // seconds after an offence when police know where you are
export const BUST_TIME=3;         // seconds stopped beside police before BUSTED
export const BUST_RANGE=10;       // metres
export const BUST_SPEED=1.6;      // m/s: "stopped or crawling"
export const ARREST_CRUISER_SPEED=7.5; // m/s: flyby cruisers cannot bust at highway speed
export const OFFICER_BOARD_RANGE=2.1;  // metres: distance where returning officer boards cruiser

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const angleDelta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));

export function starsFor(heat){let s=0;for(let i=1;i<=MAX_STARS;i++)if(heat>=STAR_HEAT[i])s=i;return s}
export function heatForStars(stars){return STAR_HEAT[clamp(Math.round(stars),0,MAX_STARS)]}
export function maxCruisers(stars,tier='high'){const want=CRUISERS_BY_STARS[clamp(stars|0,0,MAX_STARS)];return Math.min(want,TIER_CAP[tier]??TIER_CAP.high)}
// Heat cools faster at low levels so one bump is easy to shake, five stars is not.
export function coolRate(stars){return [0,4,3.2,2.6,2.2,1.8][clamp(stars|0,0,MAX_STARS)]}

export function createWanted(stars=0){
 const heat=heatForStars(stars);
 return {heat,stars:starsFor(heat),unseen:0,searching:false,bust:0,busted:false,alert:stars>0?DISPATCH_TIME:0};
}

// Unlike dispatch, a garage discount must leave the search clock alone.
export function relieve(state,n){
 if(!Number.isInteger(n)||n<=0||state.busted||!state.stars)return;
 state.stars=Math.max(0,state.stars-n);
 state.heat=Math.min(state.heat,heatForStars(state.stars));
}

/** Add an offence. Returns the new star count. A star level never drops on an offence. */
export function addOffense(state,type,scale=1){
 if(state.busted)return state.stars;
 const amount=(OFFENSES[type]??0)*scale;if(!(amount>0))return state.stars;
 // Any offence lifts at least to the next star threshold when currently clean.
 state.heat=clamp(Math.max(state.heat+amount,state.stars===0?STAR_HEAT[1]:0),0,100);
 // An offence never lowers the level (heat can sit just under a threshold while cooling).
 state.stars=Math.max(state.stars,starsFor(state.heat),1);
 if(type!=='resist'){state.unseen=0;state.searching=false;state.alert=DISPATCH_TIME}
 return state.stars;
}

/**
 * Advance one frame.
 * obs: {dt, seen:boolean (any cruiser/officer has line of sight),
 *       nearPolice:metres to the closest visible arresting unit, playerSpeed:m/s}
 * Returns an array of events: 'stars-up','stars-down','searching','spotted','evaded','busted'.
 */
export function stepWanted(state,{dt=0,seen=false,nearPolice=Infinity,playerSpeed=0}={}){
 const events=[];if(state.busted||state.stars===0){state.bust=0;return events}
 dt=clamp(Number.isFinite(dt)?dt:0,0,.25);const before=state.stars;
 // Dispatch window: right after an offence the police know where the player is.
 state.alert=Math.max(0,(state.alert||0)-dt);if(state.alert>0)seen=true;
 if(seen){
  if(state.searching)events.push('spotted');
  state.unseen=0;state.searching=false;
  // Fleeing in sight tops heat up toward (never past) the next star threshold.
  const ceiling=state.stars<MAX_STARS?STAR_HEAT[state.stars+1]-.5:100;
  if(state.heat<ceiling)state.heat=Math.min(ceiling,state.heat+OFFENSES.resist*dt*(Math.abs(playerSpeed)>BUST_SPEED?1:.25));
 }else{
  state.unseen+=dt;
  if(!state.searching&&state.unseen>.6){state.searching=true;events.push('searching')}
  if(state.unseen>SEARCH_GRACE)state.heat=Math.max(0,state.heat-coolRate(state.stars)*dt);
 }
 // BUSTED: stopped (or crawling) close to police with sight for BUST_TIME seconds.
 if(seen&&nearPolice<BUST_RANGE&&Math.abs(playerSpeed)<BUST_SPEED){state.bust+=dt;if(state.bust>=BUST_TIME){state.busted=true;events.push('busted');return events}}
 else state.bust=Math.max(0,state.bust-dt*2);
 state.stars=state.heat<=0?0:Math.max(1,starsFor(state.heat));
 if(state.heat<=0){state.stars=0;state.searching=false;state.unseen=0;state.bust=0;events.push('evaded')}
 else if(state.stars>before)events.push('stars-up');
 else if(state.stars<before)events.push('stars-down');
 return events;
}

/** Reset after BUSTED or a city change. */
export function clearWanted(state){Object.assign(state,createWanted(0))}

/** Blink pattern for the HUD while searching: true = draw the stars this instant. */
export function starsVisible(state,timeSeconds){return !state.searching||Math.floor(timeSeconds*3)%2===0}

/** Fraction of cash lost on BUSTED: 10% + 2% per star, max 20%. */
export function bustPenalty(cash,stars){const c=Math.max(0,Math.floor(cash||0));return Math.min(c,Math.floor(c*Math.min(.2,.1+.02*clamp(stars,0,MAX_STARS))))}

/** Siren gain from distance in metres: full within 12 m, silent past 220 m. */
export function sirenGain(distanceMetres){const d=Math.max(0,distanceMetres);if(d<=12)return 1;if(d>=220)return 0;return clamp(Math.pow(12/d,1.1)*(1-(d-12)/208*.3),0,1)}

// ---------- perception & offense fairness

/**
 * Realistic visual acquisition: always requires clear line of sight (never sees
 * through buildings), respects observer facing cone, ambient visibility and
 * whether the player is speeding in a vehicle vs tucked quietly on foot/parked.
 */
export function canSpotPlayer(observer,player,{hasLos=true,visibility=1,playerSpeed=0,inVehicle=true,scale=1/1.5}={}){
 if(!hasLos||!observer||!player)return false;
 const dx=(player.x-observer.x)*scale,dy=(player.y-observer.y)*scale,dist=Math.hypot(dx,dy);
 const vis=clamp(Number.isFinite(visibility)?visibility:1,.45,1);
 const closeRange=14*(.75+.25*vis);
 if(dist<=closeRange)return true;
 let baseRange=55;
 if(Number.isFinite(observer.heading)){
  const bearing=Math.abs(angleDelta(observer.heading,Math.atan2(dx,dy)));
  baseRange=bearing<=1.22?115:bearing<=2.15?58:32;
 }
 const absSpeed=Math.abs(playerSpeed||0);
 const stealth=inVehicle?(absSpeed<1.2?.82:absSpeed>14?1.1:1):(absSpeed>3.5?.78:.62);
 return dist<=Math.max(closeRange,baseRange*vis*stealth);
}

// The swept collision has already stopped the car when offenses are checked.
export function collisionApproach(car,hit,direction){
 if(!hit)return 1;
 const dx=hit.x-car.x,dy=hit.y-car.y,distance=Math.hypot(dx,dy);
 return distance>1e-3?(dx*Math.sin(car.heading)+dy*Math.cos(car.heading))*direction/distance:1;
}

/**
 * Fair vehicle collision classifier: distinguishes intentional ramming from
 * low-speed scrapes or getting boxed in by police.
 */
export function evaluateCollisionOffense({impact=0,isPolice=false,approachDot=1,stars=0}={}){
 const imp=Number.isFinite(impact)?impact:0,dot=Number.isFinite(approachDot)?approachDot:1;
 if(isPolice){
  if(imp>=7.5&&dot>.25)return {type:'police',scale:1,message:'Rammed a police cruiser'};
  if(imp>=5.5&&dot>.45)return {type:'police',scale:stars>0?.45:.5,message:stars>0?'Clipped a police cruiser':'Hit a police cruiser'};
  return null;
 }
 if(imp>=6.5&&dot>.2)return {type:'traffic',scale:1,message:'Hard crash · police alerted'};
 return null;
}

/** Reckless speeding relative to road class (normal highway cruising is not punished). */
export function isRecklessSpeeding(speed,roadType=''){
 const fastRoad=roadType==='motorway'||roadType==='motorway_link'||roadType==='trunk'||roadType==='trunk_link';
 return Math.abs(speed||0)>(fastRoad?30:23);
}

// ---------- last-known-position (LKP) search memory

export function createSearchMemory(pos=null){
 return {x:pos?.x??0,y:pos?.y??0,heading:pos?.heading??0,speed:0,valid:!!pos,age:0};
}

export function updateSearchMemory(memory,{dt=0,seen=false,alert=false,player=null,heading=0,speed=0}={}){
 if((seen||alert)&&player){
  memory.x=player.x;memory.y=player.y;
  memory.heading=Number.isFinite(heading)?heading:0;
  memory.speed=Number.isFinite(speed)?speed:0;
  memory.valid=true;memory.age=0;
 }else if(memory.valid){
  memory.age+=Math.max(0,Number.isFinite(dt)?dt:0);
 }
 return memory;
}

/**
 * Deterministic search target around the Last Known Position (never reads live player).
 * Step 0 heads along the player's last travel vector; later steps fan out by unit slot.
 */
export function searchTargetPoint(memory,slot=0,sweepStep=0,scale=1/1.5){
 const M=1/scale,h=memory.heading||0,fx=Math.sin(h),fy=Math.cos(h),rx=-Math.cos(h),ry=Math.sin(h);
 if(sweepStep<=0){
  const proj=clamp(Math.abs(memory.speed||0)*2.2,8,38);
  const side=slot===0?0:(slot%2?1:-1)*(22+Math.floor((slot-1)/2)*16);
  const ahead=slot===0?proj:Math.max(10,proj*.75);
  return {x:memory.x+(fx*ahead+rx*side)*M,y:memory.y+(fy*ahead+ry*side)*M};
 }
 const radius=clamp(34+sweepStep*24,34,120);
 const sectorAngle=h+(slot*1.25+sweepStep*1.95)*((slot%2)?-1:1);
 return {x:memory.x+Math.sin(sectorAngle)*radius*M,y:memory.y+Math.cos(sectorAngle)*radius*M};
}

// ---------- tactical pursuit roles & fair speed scaling

/** Assign distinct pursuit roles so cruisers flank and space out instead of clumping. */
export function assignPursuitRoles(units,player){
 const roles=new Map();
 if(!units?.length||!player)return roles;
 const ordered=[...units].sort((a,b)=>{
  if(!!a.seen!==!!b.seen)return a.seen?-1:1;
  return Math.hypot(a.x-player.x,a.y-player.y)-Math.hypot(b.x-player.x,b.y-player.y);
 });
 const order=['primary','flank-left','flank-right','intercept'];
 for(let i=0;i<ordered.length;i++)roles.set(ordered[i],order[i]||'support');
 return roles;
}

/** Fair top speed (m/s) by star level, pursuit mode and road class. */
export function computeCruiserSpeedCap(stars,mode='chase',roadType=''){
 if(mode==='leave')return 11;
 if(mode==='search')return 11.5+clamp(stars|0,1,MAX_STARS)*.55;
 const fastRoad=roadType==='motorway'||roadType==='motorway_link'||roadType==='trunk'||roadType==='trunk_link';
 return 15.8+clamp(stars|0,0,MAX_STARS)*1.35+(fastRoad?3.5:0);
}

// ---------- route pure-pursuit lookahead & corner braking

/**
 * Project pos onto the route polyline near startIdx and sample a smooth
 * pure-pursuit lookahead point along the road, plus the right-hand lane normal.
 */
export function sampleRouteLookahead(points,startIdx,pos,lookaheadMap=16){
 if(!points?.length)return null;
 if(points.length===1)return {x:points[0].x,y:points[0].y,idx:0,dirX:0,dirY:1,rightX:-1,rightY:0,remainingMap:0};
 const lastSeg=points.length-2;
 const from=clamp(startIdx|0,0,lastSeg),to=Math.min(lastSeg,from+8);
 let bestSeg=from,bestT=0,bestD2=Infinity,px=points[from].x,py=points[from].y;
 for(let i=from;i<=to;i++){
  const a=points[i],b=points[i+1],dx=b.x-a.x,dy=b.y-a.y,len2=dx*dx+dy*dy||1;
  const t=clamp(((pos.x-a.x)*dx+(pos.y-a.y)*dy)/len2,0,1);
  const cx=a.x+dx*t,cy=a.y+dy*t,d2=(pos.x-cx)*(pos.x-cx)+(pos.y-cy)*(pos.y-cy);
  if(d2<bestD2){bestD2=d2;bestSeg=i;bestT=t;px=cx;py=cy}
 }
 let left=Math.max(.5,lookaheadMap),tx=px,ty=py,dirX=0,dirY=1,seg=bestSeg;
 const a0=points[bestSeg],b0=points[bestSeg+1],d0x=b0.x-a0.x,d0y=b0.y-a0.y,l0=Math.hypot(d0x,d0y);
 if(l0>1e-4){dirX=d0x/l0;dirY=d0y/l0}
 let remSeg=l0*(1-bestT);
 if(remSeg>=left&&l0>1e-4){
  const f=bestT+left/l0;tx=a0.x+d0x*f;ty=a0.y+d0y*f;
 }else{
  left-=remSeg;tx=b0.x;ty=b0.y;
  for(let i=bestSeg+1;i<=lastSeg;i++){
   const a=points[i],b=points[i+1],dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
   if(len<1e-4)continue;
   dirX=dx/len;dirY=dy/len;seg=i;
   if(len>=left){const f=left/len;tx=a.x+dx*f;ty=a.y+dy*f;left=0;break}
   left-=len;tx=b.x;ty=b.y;
  }
 }
 let remainingMap=l0*(1-bestT);
 for(let i=bestSeg+1;i<=lastSeg;i++)remainingMap+=Math.hypot(points[i+1].x-points[i].x,points[i+1].y-points[i].y);
 // Right-hand lane normal matches play3d/lanes convention: (-cos h, sin h) = (-dirY, dirX).
 return {x:tx,y:ty,idx:bestSeg,seg,dirX,dirY,rightX:-dirY,rightY:dirX,remainingMap};
}

/**
 * Kinematic braking preview for upcoming turns along the route polyline.
 * Computes both single-vertex corners and cumulative curvature across short
 * multi-vertex bends so cruisers slow BEFORE intersections instead of plowing walls.
 */
export function routeCornerSpeed(points,startIdx,pos,topSpeed,grip=1,scale=1/1.5){
 if(!points||points.length<3)return topSpeed;
 const safeGrip=clamp(Number.isFinite(grip)?grip:1,.5,1);
 const idx=clamp(startIdx|0,0,points.length-2);
 const segs=[];let distM=0,prevX=pos.x,prevY=pos.y;
 for(let i=idx;i<points.length-1;i++){
  const a=i===idx?{x:prevX,y:prevY}:points[i],b=points[i+1];
  const dx=b.x-a.x,dy=b.y-a.y,lenM=Math.hypot(dx,dy)*scale;
  if(lenM<.8)continue;
  segs.push({startM:distM,endM:distM+lenM,heading:Math.atan2(dx,dy)});
  distM+=lenM;
  if(distM>55)break;
 }
 if(segs.length<2)return topSpeed;
 let best=topSpeed;
 const aBrake=5.6*safeGrip,sqrtGrip=Math.sqrt(safeGrip);
 for(let i=0;i<segs.length-1;i++){
  let maxTurn=Math.abs(angleDelta(segs[i].heading,segs[i+1].heading));
  // Also catch gradual tight curves built from 2-3 consecutive vertices within 18 m.
  for(let j=i+2;j<segs.length&&segs[j].startM-segs[i].endM<=18;j++){
   maxTurn=Math.max(maxTurn,Math.abs(angleDelta(segs[i].heading,segs[j].heading)));
  }
  if(maxTurn<.22)continue;
  const cornerV=clamp((16.5-maxTurn*5.2)*sqrtGrip,4.8,topSpeed);
  const brakeDist=Math.max(0,segs[i].endM-4.5);
  best=Math.min(best,Math.sqrt(cornerV*cornerV+2*aBrake*brakeDist));
 }
 return best;
}

// ---------- obstacle avoidance (corrected driving.js steering sign!)

/**
 * Compute steering bias and speed cap to swerve cleanly around cars ahead.
 * Coordinate & steering convention (matches driving.js):
 *   forward = (sin h, cos h), left = (cos h, -sin h)
 *   steer > 0 turns RIGHT, steer < 0 turns LEFT.
 * Therefore an obstacle on the LEFT (l > 0) requires POSITIVE steerBias (+right).
 */
export function computeAvoidance(cruiser,obstacles,desiredErr=0,speed=0,clearSides=null){
 const scale=cruiser.scale??(1/1.5);
 const h=cruiser.heading||0,fx=Math.sin(h),fy=Math.cos(h);
 const lookaheadM=clamp(12+Math.max(0,speed)*.55,12,24);
 let ahead=Infinity,aheadSide=0,aheadFwdVel=0,aheadPolice=false;
 let leftBlocked=clearSides?.left===false,rightBlocked=clearSides?.right===false;
 let sideNudge=0;

 for(const o of obstacles||[]){
  const dx=(o.x-cruiser.x)*scale,dy=(o.y-cruiser.y)*scale;
  if(Math.abs(dx)>lookaheadM+4||Math.abs(dy)>lookaheadM+4)continue;
  const f=dx*fx+dy*fy,l=dx*fy-dy*fx; // l > 0: obstacle is to our LEFT
  if(f>-2&&f<lookaheadM){
   if(l>1.3&&l<4.8&&f<Math.min(lookaheadM,15))leftBlocked=true;
   if(l<-1.3&&l>-4.8&&f<Math.min(lookaheadM,15))rightBlocked=true;
  }
  // Gentle side-by-side separation so parallel cruisers do not rub doors.
  if(f>-2.6&&f<=1.2&&Math.abs(l)<2.5&&Math.abs(l)>.1){
   sideNudge+=(l>0?1:-1)*clamp((2.5-Math.abs(l))/2.5,0,1)*.35;
  }
  if(f>0&&f<lookaheadM&&Math.abs(l)<2.55&&f<ahead){
   ahead=f;aheadSide=l;aheadPolice=!!o.isPolice;
   aheadFwdVel=(o.velocity||0)*Math.cos(angleDelta(h,o.heading??h));
  }
 }

 let steerBias=clamp(sideNudge,-.45,.45),speedCap=Infinity;
 if(ahead<lookaheadM){
  // +1 steers RIGHT, -1 steers LEFT.
  let swerveSign;
  if(Math.abs(aheadSide)>=.35){
   swerveSign=aheadSide>0?1:-1;
   if(swerveSign>0&&rightBlocked&&!leftBlocked&&Math.abs(aheadSide)<1.35)swerveSign=-1;
   else if(swerveSign<0&&leftBlocked&&!rightBlocked&&Math.abs(aheadSide)<1.35)swerveSign=1;
  }else if(leftBlocked!==rightBlocked){
   swerveSign=leftBlocked?1:-1;
  }else{
   // Dead-center obstacle: prefer the side we already want to turn toward, else pass left.
   swerveSign=desiredErr<-.1?1:-1;
  }
  const urgency=clamp(1-(ahead-3)/Math.max(4,lookaheadM-3),.18,1);
  // Only swerve strongly if the escape side is not also walled off.
  const escapeClear=swerveSign>0?!rightBlocked:!leftBlocked;
  steerBias=clamp(steerBias+swerveSign*urgency*(escapeClear?.85:.35),-1,1);
  const gap=aheadPolice?7.5:5;
  if(!escapeClear||ahead<gap+2){
   speedCap=Math.max(0,Math.max(0,aheadFwdVel)+Math.max(0,ahead-gap)*1.15);
  }else{
   speedCap=Math.max(Math.max(7,aheadFwdVel+3),ahead*1.25);
  }
 }
 return {steerBias,speedCap,blockedAhead:ahead<lookaheadM,ahead};
}

// ---------- realistic physical stuck recovery (no teleportation)

export function createRecovery(){
 return {phase:'drive',timer:0,elapsed:0,stuck:0,attempts:0,revSteer:.85,anchorX:null,anchorY:null,anchorTime:0,hopeless:false};
}

/**
 * Multi-phase recovery: detects wall/prop impacts and lack of forward progress
 * (oscillation), reverses with clear-side lock (aborting early on rear impact),
 * then pulls out cleanly and triggers a route replan.
 */
export function updateRecovery(rec,{dt=0,x=0,y=0,speed=0,targetSpeed=0,collision=null,hitPlayer=false,desiredErr=0,clearLeft=true,clearRight=true,unitId=0,scale=1/1.5}={}){
 const wantMove=targetSpeed>1.2;
 const blockedHit=!!collision&&!hitPlayer;

 if(!wantMove){
  rec.stuck=Math.max(0,rec.stuck-dt*1.5);
  if(rec.phase!=='drive'){rec.phase='drive';rec.timer=0;rec.elapsed=0}
  rec.anchorX=x;rec.anchorY=y;rec.anchorTime=0;
  return {active:false,throttle:0,brake:0,steer:0,requestReplan:false};
 }

 if(rec.phase==='reverse'){
  rec.timer-=dt;rec.elapsed+=dt;
  const rearHit=blockedHit&&rec.elapsed>.18;
  const rearWedged=rec.elapsed>.4&&Math.abs(speed)<.25;
  if(rec.timer<=0||rearHit||rearWedged){
   rec.phase='pullout';rec.timer=.55;rec.elapsed=0;
   return {active:true,throttle:.85,brake:0,steer:-rec.revSteer,requestReplan:true};
  }
  return {active:true,throttle:-1,brake:0,steer:rec.revSteer,requestReplan:false};
 }

 if(rec.phase==='pullout'){
  rec.timer-=dt;rec.elapsed+=dt;
  if(blockedHit&&rec.elapsed>.18){
   rec.phase='drive';rec.stuck=.65;rec.elapsed=0;
   return {active:false,throttle:0,brake:0,steer:0,requestReplan:true};
  }
  if(rec.timer<=0){
   rec.phase='drive';rec.stuck=0;rec.elapsed=0;rec.anchorX=x;rec.anchorY=y;rec.anchorTime=0;
   return {active:false,throttle:0,brake:0,steer:0,requestReplan:true};
  }
  return {active:true,throttle:.85,brake:0,steer:-rec.revSteer*.9,requestReplan:false};
 }

 // Drive phase: check real progress so forward/back oscillation cannot hide a jam.
 if(rec.anchorX===null){rec.anchorX=x;rec.anchorY=y;rec.anchorTime=0}
 const movedM=Math.hypot(x-rec.anchorX,y-rec.anchorY)*scale;
 if(movedM>=4.5){rec.anchorX=x;rec.anchorY=y;rec.anchorTime=0;rec.attempts=0;rec.hopeless=false}
 else rec.anchorTime+=dt;

 if(blockedHit||Math.abs(speed)<.75)rec.stuck+=dt*(blockedHit?2.6:1);
 else rec.stuck=Math.max(0,rec.stuck-dt*1.5);

 if(rec.stuck>=.9||rec.anchorTime>=3.6){
  rec.stuck=0;rec.attempts+=1;rec.anchorX=x;rec.anchorY=y;rec.anchorTime=0;
  if(rec.attempts>=4)rec.hopeless=true;
  // In driving.js, reversing with steer > 0 swings the nose LEFT; steer < 0 swings RIGHT.
  let sign;
  if(clearLeft&&!clearRight)sign=1;
  else if(clearRight&&!clearLeft)sign=-1;
  else if(Math.abs(desiredErr)>.15)sign=desiredErr>0?1:-1;
  else sign=(unitId%2===0)?1:-1;
  if(rec.attempts%2===0)sign=-sign;
  rec.revSteer=sign*.85;
  rec.phase='reverse';rec.timer=Math.min(1.5,.9+(rec.attempts-1)*.18);rec.elapsed=0;
  return {active:true,throttle:-1,brake:0,steer:rec.revSteer,requestReplan:false};
 }
 return {active:false,throttle:0,brake:0,steer:0,requestReplan:false};
}

// ---------- roadblock engagement lifecycle

/**
 * Decide whether a stationary roadblock cruiser should peel out into chase/search
 * (player drove past it, stopped near it, bumped it, or chase entered searching).
 */
export function shouldReleaseRoadblock(block,player,{searching=false,scale=1/1.5}={}){
 const dx=(player.x-block.x)*scale,dy=(player.y-block.y)*scale,dM=Math.hypot(dx,dy);
 const ax=block.ax||0,ay=block.ay||0;
 const passed=(ax||ay)?(dx*ax+dy*ay)>6:false;
 if(block.bumped)return true;
 if(passed&&dM<95)return true;
 if(block.blockTimer>2.5&&dM<26&&Math.abs(player.speed||0)<3)return true;
 if(searching&&block.blockTimer>4)return true;
 if(block.blockTimer>20&&dM<120)return true;
 return false;
}

// ---------- officer on-foot state machine (fixes 1.2m vs 1.3m return deadlock)

export function stepOfficerMotion(officer,car,player,{dt=0,stars=0,playerSpeed=0,inVehicle=false,hasLosToPlayer=true,scale=1/1.5}={}){
 if(!car?.active)return {remove:true,nextX:officer.x,nextY:officer.y,heading:officer.heading||0,moving:false,running:false,returning:true,canSpot:false,arrestDist:Infinity};
 const M=1/scale;
 const dPlayerM=Math.hypot(player.x-officer.x,player.y-officer.y)*scale;
 const dCarM=Math.hypot(car.x-officer.x,car.y-officer.y)*scale;
 const absSpeed=Math.abs(playerSpeed||0);
 const shouldReturn=stars===0||absSpeed>4.2||dPlayerM>30||(!hasLosToPlayer&&dPlayerM>14)||dCarM>42;
 const resumePursue=stars>0&&absSpeed<1.2&&dPlayerM<10&&hasLosToPlayer&&dCarM<24;
 const returning=shouldReturn||(!!officer.returning&&!resumePursue);

 if(returning){
  const returnTime=(officer.returnTime||0)+dt;
  if(dCarM<=OFFICER_BOARD_RANGE||returnTime>7.5){
   return {remove:true,nextX:officer.x,nextY:officer.y,heading:officer.heading||0,moving:false,running:true,returning:true,returnTime,canSpot:false,arrestDist:Infinity};
  }
  const ex=car.x-officer.x,ey=car.y-officer.y,ed=Math.hypot(ex,ey)*scale;
  const stepM=Math.min(Math.max(0,ed-OFFICER_BOARD_RANGE*.5),3.8*dt);
  const ratio=ed>1e-4?(stepM*M)/(ed*M):0;
  return {
   remove:false,
   nextX:officer.x+ex*ratio,
   nextY:officer.y+ey*ratio,
   heading:Math.atan2(ex,ey),
   moving:stepM>.001,
   running:true,
   returning:true,
   returnTime,
   canSpot:false,
   arrestDist:Infinity
  };
 }

 const standoff=inVehicle?3.2:1.8;
 const ex=player.x-officer.x,ey=player.y-officer.y,ed=dPlayerM;
 const moveSpeed=absSpeed>1.8?3.0:2.4;
 let nextX=officer.x,nextY=officer.y,moving=false;
 if(ed>standoff){
  const stepM=Math.min(ed-standoff,moveSpeed*dt);
  const ratio=ed>1e-4?stepM/ed:0;
  nextX=officer.x+ex*ratio;nextY=officer.y+ey*ratio;moving=stepM>.001;
 }
 return {
  remove:false,
  nextX,nextY,
  heading:ed>1e-4?Math.atan2(ex,ey):(officer.heading||0),
  moving,
  running:moving&&absSpeed>1.8,
  returning:false,
  returnTime:0,
  canSpot:hasLosToPlayer&&dPlayerM<32,
  arrestDist:hasLosToPlayer?dPlayerM:Infinity
 };
}

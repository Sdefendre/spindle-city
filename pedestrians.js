import {network,walkReaction,curbWait,aspect,density,nearestFirst} from './traffic-core.js';
import {makeCharacter} from './character.js';
import {Group} from './vendor/three.module.js';

// Kept intentionally lightweight: detailed NPCs can later replace individual
// `person.c` entries through replaceCharacter() without changing routing.
const WORLD_SCALE=1/1.5;
const ACTIVE_RADIUS=470;
const CLOSE_VIEW_RADIUS=180;
const RECYCLE_RADIUS=660;
const LOCAL_CROWD=8;
const RECYCLE_INTERVAL=3.5;
const MAX_PEDESTRIANS=density.high.people;

// Sidewalk band & personal-space constants (map units; 1.5 map units = 1 m).
const SIDEWALK_MIN=.82;
const SIDEWALK_MAX=2.28;
const SIDEWALK_INNER=.98;
const SIDEWALK_OUTER=1.98;
const SIDEWALK_FLEE=2.20;
const CLEAR_RADIUS=.95;
const MIN_PED_SEPARATION=1.38;
const MIN_PLAYER_SEPARATION=1.28;
const CAR_HALF_W=.96*1.5;
const CAR_HALF_L=2.38*1.5;
const CAR_PAD=.55;
const SPAWN_PEER_GAP=12;
const MIN_SPAWN_PEER_GAP=5.5;

const CIVILIANS=[
 {jacket:'#263d58',shirt:'#e3ded1',pants:'#27313a',shoes:'#d8d9d4',sole:'#9ba3a5',skin:'#75452d',hair:'#161514',beard:'#2a1a14',hairStyle:'short',scale:.90},
 {jacket:'#8b4037',shirt:'#eee2cf',pants:'#202c38',shoes:'#eff0ea',sole:'#abb1ae',skin:'#b87955',hair:'#40251c',beard:'#40251c',hairStyle:'cap',scale:.94},
 {jacket:'#3d6045',shirt:'#d9d7c8',pants:'#39332f',shoes:'#25282a',sole:'#6e7574',skin:'#5c3627',hair:'#171411',beard:'#171411',hairStyle:'mohawk',headWidth:1.05,scale:.98},
 {jacket:'#b08a5e',shirt:'#fbf6e8',pants:'#4b5865',shoes:'#e2ded7',sole:'#979da0',skin:'#d5a17c',hair:'#7a4a30',beard:'#7a4a30',hairStyle:'ponytail',beardStyle:'none',headHeight:1.04,scale:.89},
 {jacket:'#5b485f',shirt:'#ded6d1',pants:'#20242a',shoes:'#d0d0ca',sole:'#83898a',skin:'#8a5538',hair:'#211712',beard:'#211712',hairStyle:'short',headWidth:.94,scale:.86},
 {jacket:'#354a62',shirt:'#d2e0e8',pants:'#50624b',shoes:'#292a29',sole:'#6f7370',skin:'#c58b67',hair:'#c59b62',beard:'#c59b62',hairStyle:'short',beardStyle:'none',scale:.96},
 {jacket:'#6a332d',shirt:'#eadbc5',pants:'#2d3634',shoes:'#eee9e0',sole:'#a1a7a5',skin:'#43291f',hair:'#121110',beard:'#121110',hairStyle:'bald',headWidth:1.08,scale:1.00},
 {jacket:'#58605c',shirt:'#ece6d7',pants:'#56657a',shoes:'#d3d7d6',sole:'#929999',skin:'#e0ad85',hair:'#6d5847',beard:'#6d5847',hairStyle:'cap',beardStyle:'none',headHeight:.96,scale:.91},
 {jacket:'#294d52',shirt:'#d8dfdb',pants:'#33333a',shoes:'#222326',sole:'#6d7172',skin:'#a96f50',hair:'#34221a',beard:'#34221a',hairStyle:'ponytail',beardStyle:'none',scale:.93},
 {jacket:'#8a6b3d',shirt:'#f4eadc',pants:'#4a4540',shoes:'#e9e5dc',sole:'#a0a09a',skin:'#6d422d',hair:'#2c1c17',beard:'#2c1c17',hairStyle:'short',scale:.97},
];

const geomCache=new WeakMap();
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));

export function routeGeometry(route){
 if(geomCache.has(route))return geomCache.get(route);
 const segments=[];let total=0;
 const pts=route.p||[];
 for(let i=1;i<pts.length;i++){
  const a=pts[i-1],b=pts[i],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
  if(len<1e-6)continue;
  const tx=dx/len,ty=dy/len;
  segments.push({ax:a[0],ay:a[1],bx:b[0],by:b[1],len,start:total,end:total+len,tx,ty,nx:-ty,ny:tx,angle:Math.atan2(dy,dx)});
  total+=len;
 }
 const geom={route,width:route.width||18,hw:(route.width||18)/2,segments,total};
 geomCache.set(route,geom);
 return geom;
}

const routeLength=route=>routeGeometry(route).total;

function pointSegmentDistance(px,py,ax,ay,bx,by){
 const dx=bx-ax,dy=by-ay,lenSq=dx*dx+dy*dy;
 const t=lenSq>1e-12?clamp(((px-ax)*dx+(py-ay)*dy)/lenSq,0,1):0;
 return Math.hypot(px-(ax+dx*t),py-(ay+dy*t));
}

function segmentsIntersect(ax,ay,bx,by,cx,cy,dx,dy){
 const cross=(ux,uy,vx,vy)=>ux*vy-uy*vx;
 const d1=cross(dx-cx,dy-cy,ax-cx,ay-cy),d2=cross(dx-cx,dy-cy,bx-cx,by-cy);
 const d3=cross(bx-ax,by-ay,cx-ax,cy-ay),d4=cross(bx-ax,by-ay,dx-ax,dy-ay);
 return ((d1>0&&d2<0)||(d1<0&&d2>0))&&((d3>0&&d4<0)||(d3<0&&d4>0));
}

function segmentSegmentDistance(ax,ay,bx,by,cx,cy,dx,dy){
 if(segmentsIntersect(ax,ay,bx,by,cx,cy,dx,dy))return 0;
 return Math.min(
  pointSegmentDistance(ax,ay,cx,cy,dx,dy),
  pointSegmentDistance(bx,by,cx,cy,dx,dy),
  pointSegmentDistance(cx,cy,ax,ay,bx,by),
  pointSegmentDistance(dx,dy,ax,ay,bx,by)
 );
}

export function minDistToRoute(geom,x,y){
 let best=Infinity;
 for(const seg of geom.segments){
  const d=pointSegmentDistance(x,y,seg.ax,seg.ay,seg.bx,seg.by);
  if(d<best)best=d;
 }
 return best;
}

function segmentIndexAt(segs,pos){
 for(let i=0;i<segs.length;i++)if(pos<=segs[i].end)return i;
 return segs.length-1;
}

export function roadCenterDistance(geom,pos,x,y){
 const segs=geom.segments;
 if(!segs.length)return Infinity;
 const clampedPos=clamp(pos,0,geom.total);
 const seg=segs[segmentIndexAt(segs,clampedPos)],s=clampedPos-seg.start;
 const cx=seg.ax+seg.tx*s,cy=seg.ay+seg.ty*s;
 return Math.hypot(cx-x,cy-y);
}

/**
 * Computes a smooth sidewalk point and local tangent/normal frame at distance
 * `pos` along `geom`, avoiding teleport jumps and asphalt corner-cutting at bends.
 */
export function sidewalkFrame(geom,pos,side,extra=1.45){
 const segs=geom.segments;
 if(!segs.length)return null;
 const clampedPos=clamp(pos,0,geom.total);
 const index=segmentIndexAt(segs,clampedPos);
 const seg=segs[index],s=clampedPos-seg.start;
 const cx=seg.ax+seg.tx*s,cy=seg.ay+seg.ty*s;
 const prev=index>0?segs[index-1]:null,next=index<segs.length-1?segs[index+1]:null;
 const rStart=prev?Math.min(4.8,seg.len*.45,prev.len*.45):0;
 const rEnd=next?Math.min(4.8,seg.len*.45,next.len*.45):0;
 const wPrev=rStart>.01?.5*Math.max(0,1-s/rStart):0;
 const wNext=rEnd>.01?.5*Math.max(0,1-(seg.len-s)/rEnd):0;
 const btx=seg.tx*(1-wPrev-wNext)+(prev?prev.tx*wPrev:0)+(next?next.tx*wNext:0);
 const bty=seg.ty*(1-wPrev-wNext)+(prev?prev.ty*wPrev:0)+(next?next.ty*wNext:0);
 const blen=Math.hypot(btx,bty);
 const tx=blen>.08?btx/blen:seg.tx,ty=blen>.08?bty/blen:seg.ty;
 const nx=-ty*side,ny=tx*side;
 const offset=geom.hw+extra;
 // Mild miter compensation keeps outer bends clear of the curb without spikes.
 const dotSeg=Math.abs((-ty)*seg.nx+tx*seg.ny);
 const miter=dotSeg>.72?Math.min(1.38,1/dotSeg):1.38;
 let x=cx+nx*offset*miter,y=cy+ny*offset*miter;
 // On the inside of a turn, prevent the offset point from intruding into the
 // adjacent segment's asphalt by pushing out along that segment's sidewalk normal.
 for(const adj of [prev,next]){
  if(!adj)continue;
  const dist=pointSegmentDistance(x,y,adj.ax,adj.ay,adj.bx,adj.by);
  if(dist<offset-.04){
   const anx=adj.nx*side,any=adj.ny*side;
   const signed=(x-adj.ax)*anx+(y-adj.ay)*any;
   const push=offset-signed;
   if(push>0&&push<offset*1.6){x+=anx*push;y+=any*push}
  }
 }
 return{x,y,cx,cy,tx,ty,nx,ny,angle:Math.atan2(ty,tx),segAngle:seg.angle};
}

export function safeRouteBounds(route,stops=[],totalLen=routeLength(route)){
 let minPos=Math.min(2,totalLen*.25),maxPos=Math.max(minPos,totalLen-2);
 for(const stop of stops){
  const margin=stop.j.half+1.6;
  if(stop.pos<=stop.j.half+2.5){
   stop.endpoint=true;
   minPos=Math.max(minPos,stop.pos+margin);
  }else if(totalLen-stop.pos<=stop.j.half+2.5){
   stop.endpoint=true;
   maxPos=Math.min(maxPos,stop.pos-margin);
  }else{
   stop.endpoint=false;
  }
 }
 if(minPos>=maxPos-2){
  minPos=Math.min(2,totalLen*.25);
  maxPos=Math.max(minPos,totalLen-2);
 }
 return{minPos,maxPos};
}

export function sidewalkClear(Geo,x,y,radius=CLEAR_RADIUS){
 if(!Number.isFinite(x)||!Number.isFinite(y))return false;
 const d=radius*.71;
 if(Geo.blocked(x,y))return false;
 if(Geo.blocked(x+radius,y)||Geo.blocked(x-radius,y)||Geo.blocked(x,y+radius)||Geo.blocked(x,y-radius))return false;
 if(Geo.blocked(x+d,y+d)||Geo.blocked(x-d,y+d)||Geo.blocked(x+d,y-d)||Geo.blocked(x-d,y-d))return false;
 return true;
}

export function segmentClear(Geo,x0,y0,x1,y1,radius=CLEAR_RADIUS){
 if(!sidewalkClear(Geo,x1,y1,radius))return false;
 const dist=Math.hypot(x1-x0,y1-y0);
 if(dist<=.55)return true;
 const steps=Math.min(12,Math.ceil(dist/.5));
 for(let i=1;i<steps;i++){
  const f=i/steps;
  if(!sidewalkClear(Geo,x0+(x1-x0)*f,y0+(y1-y0)*f,radius))return false;
 }
 return true;
}

export function carOccupiesPoint(x,y,car,pad=CAR_PAD){
 if(!car||!Number.isFinite(car.x)||!Number.isFinite(car.y))return false;
 const dx=x-car.x,dy=y-car.y;
 if(dx*dx+dy*dy>(CAR_HALF_L+pad)**2+(CAR_HALF_W+pad)**2)return false;
 const h=Number.isFinite(car.heading)?car.heading:0,ch=Math.cos(h),sh=Math.sin(h);
 const side=dx*ch-dy*sh,fwd=dx*sh+dy*ch;
 return Math.abs(side)<CAR_HALF_W+pad&&Math.abs(fwd)<CAR_HALF_L+pad;
}

function blockedByStaticCar(x,y,cars){
 for(const car of cars){
  const speed=car?.velocity??car?.v??0;
  if(Math.abs(speed)>1.8)continue;
  if(carOccupiesPoint(x,y,car,CAR_PAD))return true;
 }
 return false;
}

export function preferredLane(direction,side,running=false){
 if(running)return SIDEWALK_FLEE;
 // Right-hand sidewalk convention: opposing walkers naturally pass on opposite halves.
 return direction*side>0?SIDEWALK_OUTER:SIDEWALK_INNER;
}

function activeCrossingStop(pos,stops){
 if(!stops)return null;
 for(const s of stops){
  if(s.endpoint)continue;
  if(Math.abs(pos-s.pos)<=s.j.half+.6)return s;
 }
 return null;
}

function approachingCurbStop(pos,direction,stops,step=0){
 if(!stops)return null;
 let best=null,bestDist=Infinity;
 const maxWindow=Math.max(2.3,step+.95);
 for(const s of stops){
  if(s.endpoint)continue;
  const dist=(s.pos-pos)*direction-s.j.half;
  if(dist>.6&&dist<=maxWindow&&dist<bestDist){best=s;bestDist=dist}
 }
 return best;
}

function isInsideAnyCrossing(pos,stops,margin=2.2){
 if(!stops)return false;
 for(const s of stops)if(Math.abs(pos-s.pos)<=s.j.half+margin)return true;
 return false;
}

/**
 * Evaluates whether stepping off the curb at `stop` is unsafe due to signals,
 * approaching/exiting vehicles, or a car physically blocking the crosswalk.
 */
export function crossingHazard(person,stop,cars,phase,geom){
 if(!stop||stop.endpoint)return false;
 const stops=[stop];
 if(curbWait(person,stops,cars,phase))return true;
 // Do not step off the curb with less than 1.5 s of green remaining.
 if(stop.j.signal&&(aspect(stop.j,stop.axis,phase)!=='green'||aspect(stop.j,stop.axis,phase+1.5)!=='green'))return true;
 const mid=sidewalkFrame(geom,stop.pos,person.side,person.laneOffset??1.45);
 if(!mid)return false;
 const fx=mid.tx*person.direction,fy=mid.ty*person.direction;
 const span=stop.j.half+.6;
 const ax=mid.x-fx*span,ay=mid.y-fy*span,bx=mid.x+fx*span,by=mid.y+fy*span;
 for(const car of cars){
  if(!car||!Number.isFinite(car.x)||!Number.isFinite(car.y))continue;
  const speed=car.velocity??car.v??0,absSpeed=Math.abs(speed);
  const h=Number.isFinite(car.heading)?car.heading:0,ch=Math.cos(h),sh=Math.sin(h);
  const checkR=span+CAR_HALF_L+6+absSpeed*3.8;
  const dmx=car.x-mid.x,dmy=car.y-mid.y;
  if(dmx*dmx+dmy*dmy>checkR*checkR)continue;
  // Car body currently sitting inside the crosswalk corridor.
  const c0x=car.x-sh*CAR_HALF_L,c0y=car.y-ch*CAR_HALF_L;
  const c1x=car.x+sh*CAR_HALF_L,c1y=car.y+ch*CAR_HALF_L;
  if(segmentSegmentDistance(ax,ay,bx,by,c0x,c0y,c1x,c1y)<CAR_HALF_W+.55)return true;
  // Moving car (approaching, turning, or exiting junction) whose near-term path crosses the crosswalk.
  if(absSpeed>=.8){
   const sign=speed>=0?1:-1;
   const vx=sh*sign,vy=ch*sign;
   const horizon=CAR_HALF_L+3.5+absSpeed*3.6;
   if(segmentSegmentDistance(ax,ay,bx,by,car.x,car.y,car.x+vx*horizon,car.y+vy*horizon)<CAR_HALF_W+.75)return true;
  }
 }
 return false;
}

function vehicleThreateningWalk(person,cars,player,vehicle,stars){
 const dx=person.x-player.x,dy=person.y-player.y;
 const playerDistM=Math.hypot(dx,dy)*WORLD_SCALE;
 if(walkReaction(playerDistM,vehicle?.velocity||0,stars))return{x:player.x,y:player.y,urgent:true};
 // Also react if a fast car leaves the roadway and heads straight toward this walker.
 for(const car of cars){
  if(!car||!Number.isFinite(car.x)||!Number.isFinite(car.y))continue;
  const speed=car.velocity??car.v??0,absSpeed=Math.abs(speed);
  if(absSpeed<4.5)continue;
  const rx=person.x-car.x,ry=person.y-car.y,dist=Math.hypot(rx,ry);
  if(dist>15)continue;
  const h=Number.isFinite(car.heading)?car.heading:0,sign=speed>=0?1:-1;
  const vx=Math.sin(h)*sign,vy=Math.cos(h)*sign;
  const fwd=rx*vx+ry*vy,lat=Math.abs(rx*vy-ry*vx);
  if(fwd>0&&fwd<absSpeed*2.1+3.5&&lat<2.7)return{x:car.x,y:car.y,urgent:true};
 }
 return null;
}

/**
 * Pure fleeing direction & curb policy:
 * - Runs away from the threat along the sidewalk with hysteresis to prevent jitter.
 * - Never freezes mid-crosswalk; clears the street toward the quicker safe curb.
 * - Never charges blindly off an unsafe curb into oncoming traffic.
 */
export function fleeDecision(person,threat,frame,crossing,unsafeAhead){
 let direction=person.direction,holdAtCurb=false;
 if(!threat&&!(person.flee>0))return{direction,holdAtCurb};
 const tx=frame.tx,ty=frame.ty;
 const awayDot=threat?(person.x-threat.x)*tx+(person.y-threat.y)*ty:direction;
 if(crossing){
  const aheadCurb=(crossing.pos+direction*(crossing.j.half+.9)-person.pos)*direction;
  const behindCurb=(person.pos-(crossing.pos-direction*(crossing.j.half+.9)))*direction;
  // Only turn back mid-crosswalk when barely off the entry curb and reversing moves away from threat.
  if(threat&&behindCurb<aheadCurb*.55&&awayDot*(-direction)>1.2){
   direction=-direction;
  }
  return{direction,holdAtCurb:false};
 }
 if(threat){
  if(!(person.flee>0)){
   direction=awayDot>=0?1:-1;
  }else if(awayDot*direction<-2.0){
   direction=awayDot>=0?1:-1;
  }
 }
 if(unsafeAhead){
  // Threat behind us pushing into an unsafe crossing: reverse if threat is not directly blocking the back;
  // otherwise wait safely back behind the curb on the outer sidewalk.
  if(!threat||awayDot*(-direction)>-1.5){
   direction=-direction;
  }else{
   holdAtCurb=true;
  }
 }
 return{direction,holdAtCurb};
}

/**
 * Computes lateral lane adjustment and speed factor for a pedestrian relative to
 * nearby walkers and an on-foot player so crowds pass cleanly without bunching.
 */
export function computeCrowdSteering(person,neighbors,player,vehicle,frame,baseLane){
 const fx=frame.tx*person.direction,fy=frame.ty*person.direction;
 const nx=frame.nx,ny=frame.ny;
 const curLane=person.laneOffset??baseLane;
 let targetLane=baseLane,speedScale=1,yieldToCurb=false;
 let lateralPush=0;

 const consider=(ox,oy,oDir,oWait,oCrossing,oFlee,oId,isPlayer)=>{
  const rx=ox-person.x,ry=oy-person.y,dist=Math.hypot(rx,ry);
  if(dist>4.6||dist<1e-6)return;
  const ahead=rx*fx+ry*fy,lat=rx*nx+ry*ny;
  if(ahead<-.45||ahead>4.4)return;
  const absLat=Math.abs(lat);
  if(absLat>1.85)return;
  const sameDir=!isPlayer&&oDir!==0&&(oDir===person.direction);
  // Queue smoothly behind a curb-waiter instead of stacking or overtaking into the street.
  if(oWait&&ahead>0&&ahead<3.2&&absLat<1.45){
   yieldToCurb=true;
   if(ahead<2.35)speedScale=Math.min(speedScale,clamp((ahead-1.65)/.7,0,1));
   return;
  }
  const urgency=clamp((4.4-ahead)/3.6,0,1);
  if(absLat<1.55){
   let sideSign;
   if(absLat>.18){
    sideSign=lat>0?-1:1;
   }else if(sameDir){
    // Overtake toward whichever sidewalk half has more clearance.
    sideSign=curLane<1.55?1:-1;
   }else{
    sideSign=person.direction*person.side>0?1:-1;
   }
   lateralPush+=sideSign*(1.55-absLat)*.85*urgency;
  }
  const predictedGap=Math.abs(lat-clamp(lateralPush,-.75,.75));
  if(ahead>0&&ahead<2.85&&predictedGap<1.38){
   if(isPlayer){
    speedScale=Math.min(speedScale,clamp((ahead-1.45)/1.2,0,1));
   }else if(sameDir){
    // Follow at a clean gap when the sidewalk is too tight to pass.
    speedScale=Math.min(speedScale,clamp((ahead-1.75)/1.1,0,1));
   }else{
    // Head-on tight spot: deterministic priority avoids mutual deadlock.
    const selfPriority=(person.crossing?4:0)+(person.flee>0?2:0);
    const otherPriority=(oCrossing?4:0)+(oFlee?2:0);
    const yieldNow=selfPriority<otherPriority||(selfPriority===otherPriority&&person.id>oId);
    if(yieldNow&&ahead<2.15)speedScale=Math.min(speedScale,clamp((ahead-1.45)/.7,0,1));
   }
  }
 };

 for(const other of neighbors){
  if(other===person||other.knocked||!other.active)continue;
  const sameRoute=other.route===person.route;
  const oDir=sameRoute?other.direction:0;
  consider(other.x,other.y,oDir,!!other.waitingCurb,!!other.crossing,other.flee||0,other.id,false);
 }
 if(!vehicle&&player&&Number.isFinite(player.x)&&Number.isFinite(player.y)){
  consider(player.x,player.y,0,false,false,0,-1,true);
 }
 targetLane=clamp(baseLane+clamp(lateralPush,-.8,.8),SIDEWALK_MIN,SIDEWALK_MAX);
 return{targetLane,speedScale,yieldToCurb};
}

function validWalkSpot(Geo,person,x,y,cars){
 if(!sidewalkClear(Geo,x,y,CLEAR_RADIUS))return false;
 if(blockedByStaticCar(x,y,cars))return false;
 if(!person.crossing&&person.route){
  const geom=routeGeometry(person.route);
  if(minDistToRoute(geom,x,y)<geom.hw+.38)return false;
 }
 return true;
}

/**
 * Post-step non-overlap solver guaranteeing active pedestrians never clip into
 * each other or into an on-foot player, while staying inside clear sidewalks.
 */
export function resolveCrowdSeparation(pedestrians,Geo,cars,player,vehicle){
 const active=pedestrians.filter(p=>p.active&&!p.knocked);
 if(!active.length)return;
 for(let iter=0;iter<3;iter++){
  let adjusted=false;
  for(let i=0;i<active.length;i++){
   const a=active[i];
   for(let j=i+1;j<active.length;j++){
    const b=active[j];
    const dx=b.x-a.x,dy=b.y-a.y,dist=Math.hypot(dx,dy);
    if(dist>=MIN_PED_SEPARATION)continue;
    const need=(MIN_PED_SEPARATION-dist)+.03;
    let ux,uy;
    if(dist>1e-4){ux=dx/dist;uy=dy/dist}
    else{ux=a.tx||1;uy=a.ty||0}
    const ax=a.x-ux*need*.5,ay=a.y-uy*need*.5;
    const bx=b.x+ux*need*.5,by=b.y+uy*need*.5;
    const aHalf=validWalkSpot(Geo,a,ax,ay,cars);
    const bHalf=validWalkSpot(Geo,b,bx,by,cars);
    if(aHalf&&bHalf){
     a.x=ax;a.y=ay;b.x=bx;b.y=by;syncSeparatedPos(a,-ux*need*.5,-uy*need*.5);syncSeparatedPos(b,ux*need*.5,uy*need*.5);adjusted=true;
    }else if(validWalkSpot(Geo,b,b.x+ux*need,b.y+uy*need,cars)){
     b.x+=ux*need;b.y+=uy*need;syncSeparatedPos(b,ux*need,uy*need);adjusted=true;
    }else if(validWalkSpot(Geo,a,a.x-ux*need,a.y-uy*need,cars)){
     a.x-=ux*need;a.y-=uy*need;syncSeparatedPos(a,-ux*need,-uy*need);adjusted=true;
    }else{
     // Fallback: slide along each pedestrian's sidewalk tangent so neither enters asphalt or walls.
     const sign=(dx*(b.tx||1)+dy*(b.ty||0))>=0?1:-1;
     const tbX=b.x+(b.tx||1)*sign*need,tbY=b.y+(b.ty||0)*sign*need;
     const taX=a.x-(a.tx||1)*sign*need,taY=a.y-(a.ty||0)*sign*need;
     if(validWalkSpot(Geo,b,tbX,tbY,cars)){
      b.x=tbX;b.y=tbY;syncSeparatedPos(b,(b.tx||1)*sign*need,(b.ty||0)*sign*need);adjusted=true;
     }else if(validWalkSpot(Geo,a,taX,taY,cars)){
      a.x=taX;a.y=taY;syncSeparatedPos(a,-(a.tx||1)*sign*need,-(a.ty||0)*sign*need);adjusted=true;
     }else if(a.prevX!==undefined&&Math.hypot(b.x-a.prevX,b.y-a.prevY)>=dist){
      a.x=a.prevX;a.y=a.prevY;a.pos=a.prevPos;adjusted=true;
     }else if(b.prevX!==undefined&&Math.hypot(b.prevX-a.x,b.prevY-a.y)>=dist){
      b.x=b.prevX;b.y=b.prevY;b.pos=b.prevPos;adjusted=true;
     }
    }
   }
  }
  // Keep pedestrians clear of the player on foot without moving the player.
  if(!vehicle&&player&&Number.isFinite(player.x)&&Number.isFinite(player.y)){
   for(const a of active){
    const dx=a.x-player.x,dy=a.y-player.y,dist=Math.hypot(dx,dy);
    if(dist>=MIN_PLAYER_SEPARATION)continue;
    const need=(MIN_PLAYER_SEPARATION-dist)+.03;
    const ux=dist>1e-4?dx/dist:(a.tx||1),uy=dist>1e-4?dy/dist:(a.ty||0);
    const nx=a.x+ux*need,ny=a.y+uy*need;
    if(validWalkSpot(Geo,a,nx,ny,cars)){
     a.x=nx;a.y=ny;syncSeparatedPos(a,ux*need,uy*need);adjusted=true;
    }else if(a.prevX!==undefined&&Math.hypot(a.prevX-player.x,a.prevY-player.y)>dist){
     a.x=a.prevX;a.y=a.prevY;a.pos=a.prevPos;adjusted=true;
    }
   }
  }
  if(!adjusted)break;
 }
}

function syncSeparatedPos(person,dx,dy){
 if(!Number.isFinite(person.tx)||!Number.isFinite(person.ty))return;
 const dPos=dx*person.tx+dy*person.ty;
 const minPos=person.minPos??2,maxPos=person.maxPos??(person.routeLen||100)-2;
 person.pos=clamp(person.pos+dPos,minPos,maxPos);
}

function eligibleRoutes(Geo){
 // Pedestrians keep away from motorways, trunk corridors, tunnels, and bridges;
 // Geo.blocked() supplies the final building/water rejection for each sidewalk point.
 return Geo.driving.filter(route=>route.name&&route.type!=='service'&&!route.type.includes('trunk')&&route.bridge==='no'&&route.tunnel==='no'&&route.p.length>1&&routeLength(route)>48);
}

function selectRoutes(Geo,random,candidates){
 const buckets=new Map();
 for(const route of candidates){
  const x=(route.box.x+route.box.r)/2,y=(route.box.y+route.box.b)/2;
  const key=`${Math.min(3,Math.floor(x/Geo.W*4))}:${Math.min(3,Math.floor(y/Geo.H*4))}`;
  const bucket=buckets.get(key)||[];bucket.push(route);buckets.set(key,bucket);
 }
 const routes=[];
 for(const bucket of buckets.values()){if(routes.length>=MAX_PEDESTRIANS)break;routes.push(bucket[Math.floor(random()*bucket.length)])}
 const target=Math.min(MAX_PEDESTRIANS,candidates.length);
 while(routes.length<target){const route=candidates[Math.floor(random()*candidates.length)];if(!routes.includes(route))routes.push(route)}
 return routes;
}

function boxDistanceSquared(box,x,y){const dx=x<box.x?box.x-x:x>box.r?x-box.r:0,dy=y<box.y?box.y-y:y>box.b?y-box.b:0;return dx*dx+dy*dy}

// Skip hidden walkers on ordinary scene passes. Keep forced refreshes and explicit world queries.
function updateWalkerMatrixWorld(force){
 if(force||this.visible!==false)Group.prototype.updateMatrixWorld.call(this,force);
}

function defaultFactory(scene,person){
 const character=makeCharacter(scene,{detail:false,variant:person.variant});
 character.root.updateMatrixWorld=updateWalkerMatrixWorld;
 return character;
}

function dampAngle(current,target,maxDelta){
 const diff=Math.atan2(Math.sin(target-current),Math.cos(target-current));
 return current+clamp(diff,-maxDelta,maxDelta);
}

/**
 * Creates a low-cost, route-following civilian population.
 * Returned people retain their route/state, so a detailed model factory can
 * replace only the nearest few later via replaceCharacter(person, factory).
 */
export function createPedestrians(scene,Geo,random=Math.random){
 const rand=typeof random==='function'?random:Math.random;
 const allEligibleRoutes=eligibleRoutes(Geo),routes=selectRoutes(Geo,rand,allEligibleRoutes);
 const pedestrians=[],resting=[],zones=new Map(),boundsMap=new Map();
 for(const [road,nodes] of network(Geo).crossings){
  let pos=0;const stops=[];
  for(const [i,[x,y]] of road.p.entries()){
   if(i)pos+=Math.hypot(x-road.p[i-1][0],y-road.p[i-1][1]);
   const j=nodes.get(`${Math.round(x*10)},${Math.round(y*10)}`);
   const arm=j?.arms.find(a=>a.road===road);
   if(j&&arm)stops.push({pos,j,axis:arm.axis,endpoint:false});
  }
  zones.set(road,stops);
 }
 function getBounds(route){
  if(!boundsMap.has(route)){
   boundsMap.set(route,safeRouteBounds(route,zones.get(route)||[],routeLength(route)));
  }
  return boundsMap.get(route);
 }

 function findSidewalkPos(route,pos,preferredSide,preferredExtra=1.45,fixed=false,cars=[],crossing=false){
  const geom=routeGeometry(route);
  const clampedPref=clamp(preferredExtra,SIDEWALK_MIN,SIDEWALK_MAX);
  const extras=[clampedPref,clamp(clampedPref-.3,SIDEWALK_MIN,SIDEWALK_MAX),clamp(clampedPref+.3,SIDEWALK_MIN,SIDEWALK_MAX),1.45,1.05,1.95,SIDEWALK_MIN,SIDEWALK_MAX];
  const tried=new Set();
  for(const extra of extras){
   const key=Math.round(extra*100);
   if(tried.has(key))continue;
   tried.add(key);
   for(const side of fixed?[preferredSide]:[preferredSide,-preferredSide]){
    const frame=sidewalkFrame(geom,pos,side,extra);
    if(!frame)continue;
    if(!crossing&&minDistToRoute(geom,frame.x,frame.y)<geom.hw+.38)continue;
    if(!sidewalkClear(Geo,frame.x,frame.y,CLEAR_RADIUS))continue;
    if(cars.length&&blockedByStaticCar(frame.x,frame.y,cars))continue;
    return{...frame,side,extra};
   }
  }
  return null;
 }

 function clearOfPeers(x,y,ignore,minGap){
  const minSq=minGap*minGap;
  for(const other of pedestrians){
   if(other===ignore||other.knocked)continue;
   if(!Number.isFinite(other.x)||!Number.isFinite(other.y))continue;
   const dx=other.x-x,dy=other.y-y;
   if(dx*dx+dy*dy<minSq)return false;
  }
  return true;
 }

 function sampleRouteSpawn(route,ignore,preferredSide,minGap=MIN_SPAWN_PEER_GAP,cars=[]){
  const stops=zones.get(route)||[],b=getBounds(route),span=Math.max(0,b.maxPos-b.minPos);
  for(let attempt=0;attempt<18;attempt++){
   const pos=b.minPos+rand()*span;
   if(isInsideAnyCrossing(pos,stops,2.2))continue;
   const side=attempt===0?preferredSide:(rand()<.5?-1:1);
   const clear=findSidewalkPos(route,pos,side,1.45,false,cars,false);
   if(!clear)continue;
   if(!clearOfPeers(clear.x,clear.y,ignore,minGap))continue;
   return{route,pos,side:clear.side,extra:clear.extra,x:clear.x,y:clear.y,tx:clear.tx,ty:clear.ty,angle:clear.angle,bounds:b};
  }
  return null;
 }

 for(const [index,route] of routes.entries()){
  const routeDistance=routeLength(route),b=getBounds(route);
  const direction=rand()<.5?-1:1;
  let spawn=sampleRouteSpawn(route,null,rand()<.5?-1:1,MIN_SPAWN_PEER_GAP);
  if(!spawn){
   for(let retry=0;retry<8&&!spawn;retry++){
    const alt=allEligibleRoutes[Math.floor(rand()*allEligibleRoutes.length)];
    if(alt)spawn=sampleRouteSpawn(alt,null,rand()<.5?-1:1,MIN_SPAWN_PEER_GAP);
   }
  }
  const useRoute=spawn?spawn.route:route;
  const useBounds=spawn?spawn.bounds:b;
  const usePos=spawn?spawn.pos:clamp(useBounds.minPos+rand()*Math.max(0,useBounds.maxPos-useBounds.minPos),useBounds.minPos,useBounds.maxPos);
  const useSide=spawn?spawn.side:(rand()<.5?-1:1);
  const fallbackFrame=spawn||sidewalkFrame(routeGeometry(useRoute),usePos,useSide,1.45)||{x:useRoute.p[0][0],y:useRoute.p[0][1],tx:1,ty:0,angle:0};
  const variant=CIVILIANS[index%CIVILIANS.length],person={
   id:index,route:useRoute,routeLen:routeLength(useRoute),minPos:useBounds.minPos,maxPos:useBounds.maxPos,
   pos:usePos,side:useSide,direction,speed:.82+rand()*.68,
   laneOffset:spawn?spawn.extra:preferredLane(direction,useSide,false),
   variant,gaitOffset:rand()*9,pauseOffset:rand()*12,pauseCycle:8+rand()*11,pauseDuration:.45+rand()*1.35,
   scale:variant.scale*(.96+rand()*.08),
   x:fallbackFrame.x,y:fallbackFrame.y,tx:fallbackFrame.tx,ty:fallbackFrame.ty,
   heading:(direction>0?Math.PI/2:-Math.PI/2)-fallbackFrame.angle,
   flee:0,blockedTime:0,active:false,crossing:false,waitingCurb:false,wasKnocked:false,c:null,
  };
  person.c=defaultFactory(scene,person);person.c.root.scale.setScalar(person.scale);person.c.root.visible=false;pedestrians.push(person);
 }

 function place(person,targetExtra,cars,crossing,allowSnap){
  const clear=findSidewalkPos(person.route,person.pos,person.side,targetExtra,true,cars,crossing);
  if(!clear)return null;
  if(allowSnap){
   person.x=clear.x;person.y=clear.y;person.laneOffset=clear.extra;person.tx=clear.tx;person.ty=clear.ty;
   return clear;
  }
  const dx=clear.x-person.x,dy=clear.y-person.y,d=Math.hypot(dx,dy);
  const maxMove=Math.max(person.step*1.35,.22);
  const fraction=d>0?Math.min(1,maxMove/d):1;
  const nx=person.x+dx*fraction,ny=person.y+dy*fraction;
  const geom=routeGeometry(person.route);
  if(!segmentClear(Geo,person.x,person.y,nx,ny,CLEAR_RADIUS))return null;
  if(!crossing&&minDistToRoute(geom,nx,ny)<geom.hw+.35)return null;
  if(cars.length&&blockedByStaticCar(nx,ny,cars))return null;
  person.x=nx;person.y=ny;person.laneOffset=clear.extra;person.tx=clear.tx;person.ty=clear.ty;
  return clear;
 }

 function suitablePlacement(player,minDistance,maxDistance,ignore=null,initial=false,forward=false,cars=[]){
  const limitSquared=maxDistance*maxDistance,nearbyRoutes=allEligibleRoutes.filter(route=>boxDistanceSquared(route.box,player.x,player.y)<=limitSquared);
  if(!nearbyRoutes.length)return null;
  // Count existing walkers per route so recycled crowds spread across blocks instead of bunching.
  const routeLoad=new Map();
  for(const p of pedestrians)if(p!==ignore&&!p.knocked)routeLoad.set(p.route,(routeLoad.get(p.route)||0)+1);
  for(let attempt=0;attempt<96;attempt++){
   const route=nearbyRoutes[Math.floor(rand()*nearbyRoutes.length)];
   if(attempt<64&&(routeLoad.get(route)||0)>=2)continue;
   const stops=zones.get(route)||[],b=getBounds(route),span=Math.max(0,b.maxPos-b.minPos);
   if(span<6)continue;
   const pos=b.minPos+rand()*span;
   if(isInsideAnyCrossing(pos,stops,2.4))continue;
   const clear=findSidewalkPos(route,pos,rand()<.5?-1:1,1.45,false,cars,false);
   if(!clear)continue;
   const {x,y,side,extra}=clear,distance=Math.hypot(x-player.x,y-player.y);
   if(distance<minDistance||distance>maxDistance)continue;
   const peerGap=attempt<72?SPAWN_PEER_GAP:MIN_SPAWN_PEER_GAP;
   if(!clearOfPeers(x,y,ignore,peerGap))continue;
   // Prefer a side or rear approach when a heading is available, so recycled
   // walkers do not visibly materialize in the player’s immediate view.
   if(Number.isFinite(player.heading)){
    const forwardX=Math.sin(player.heading),forwardY=Math.cos(player.heading);
    const dot=((x-player.x)*forwardX+(y-player.y)*forwardY)/distance;
    if(forward&&dot<.25)continue;
    if(!initial&&distance<CLOSE_VIEW_RADIUS*2.4&&dot>.45)continue;
   }
   return{route,pos,side,extra,x,y,tx:clear.tx,ty:clear.ty,angle:clear.angle,bounds:b};
  }
  return null;
 }

 function relocate(person,placement){
  const dir=rand()<.5?-1:1;
  person.route=placement.route;person.routeLen=routeLength(placement.route);
  person.minPos=placement.bounds.minPos;person.maxPos=placement.bounds.maxPos;
  person.pos=placement.pos;person.side=placement.side;person.direction=dir;
  person.laneOffset=placement.extra??preferredLane(dir,placement.side,false);
  person.x=placement.x;person.y=placement.y;person.tx=placement.tx;person.ty=placement.ty;
  person.heading=(dir>0?Math.PI/2:-Math.PI/2)-placement.angle;
  person.flee=0;person.blockedTime=0;person.active=false;person.crossing=false;person.waitingCurb=false;
  person.c.root.visible=false;
 }

 let initialized=false,recycleTimer=0;
 function seedLocalCrowd(player,cars=[]){
  for(const [index,person] of pedestrians.slice(0,LOCAL_CROWD).entries()){
   const placement=(index<3&&suitablePlacement(player,35,130,person,true,true,cars))||suitablePlacement(player,50,210,person,true,false,cars);
   if(placement)relocate(person,placement);
  }
 }

 function update(phase,dt,player,cars=[],vehicle=null,stars=0,tier='high'){
  const limit=(density[tier]||density.high).people;
  if(pedestrians.length>limit)nearestFirst(pedestrians,player);
  while(pedestrians.length>limit){const p=pedestrians.pop();p.c.root.visible=false;p.active=false;resting.push(p)}
  while(pedestrians.length<limit&&resting.length)pedestrians.push(resting.pop());
  const step=Number.isFinite(dt)&&dt>0?Math.min(dt,.1):0;
  const allCars=vehicle&&!cars.includes(vehicle)?[...cars,vehicle]:cars;
  if(!initialized){seedLocalCrowd(player,allCars);initialized=true}
  recycleTimer+=step;
  if(recycleTimer>=RECYCLE_INTERVAL){
   recycleTimer=0;
   // One hidden, far-away walker is recycled per interval to keep exploration
   // populated without a burst of models appearing around the player.
   const distant=pedestrians.filter(person=>!person.knocked&&Math.hypot(person.x-player.x,person.y-player.y)>RECYCLE_RADIUS&&!person.c.root.visible).sort((a,b)=>Math.hypot(b.x-player.x,b.y-player.y)-Math.hypot(a.x-player.x,a.y-player.y))[0];
   const placement=distant&&suitablePlacement(player,CLOSE_VIEW_RADIUS*1.35,ACTIVE_RADIUS*.96,distant,false,false,allCars);
   if(placement)relocate(distant,placement);
  }

  for(const person of pedestrians){
   if(person.knocked){person.wasKnocked=true;person.c.root.visible=false;person.active=false;continue}
   if(person.wasKnocked){
    person.wasKnocked=false;person.flee=0;person.blockedTime=0;person.active=false;person.crossing=false;person.waitingCurb=false;
   }
   person.prevX=person.x;person.prevY=person.y;person.prevPos=person.pos;
   const geom=routeGeometry(person.route),stops=zones.get(person.route)||[];
   const curFrame=sidewalkFrame(geom,person.pos,person.side,person.laneOffset??1.45);
   if(!curFrame){person.c.root.visible=false;person.active=false;continue}

   const crossingStop=activeCrossingStop(person.pos,stops);
   const crossing=!!crossingStop;
   person.crossing=crossing;

   const threat=vehicleThreateningWalk(person,allCars,player,vehicle,stars||0);
   const estSpeed=threat||person.flee>0?4.6:person.speed;
   const estStep=estSpeed*step*1.5;
   const nearCurb=crossing?null:approachingCurbStop(person.pos,person.direction,stops,estStep);
   const unsafeAhead=nearCurb?crossingHazard(person,nearCurb,allCars,phase,geom):false;

   const fleeAction=fleeDecision(person,threat,curFrame,crossingStop,unsafeAhead);
   person.direction=fleeAction.direction;
   person.flee=threat?1.8:Math.max(0,(person.flee||0)-step);
   const running=person.flee>0;

   // Re-evaluate approaching curb if fleeing changed our direction.
   const curbStop=crossing?null:approachingCurbStop(person.pos,person.direction,stops,running?4.6*step*1.5:person.speed*step*1.5);
   const curbBlocked=fleeAction.holdAtCurb||(curbStop?crossingHazard(person,curbStop,allCars,phase,geom):false);
   person.waitingCurb=curbBlocked;

   // Hustle to clear the intersection if the light changed or traffic approaches while mid-crossing.
   const crossingUrgent=crossing&&crossingHazard(person,crossingStop,allCars,phase,geom);
   const baseSpeed=running?4.6:crossingUrgent?Math.max(person.speed,2.35):person.speed;

   const idlePause=!running&&!crossing&&!curbBlocked&&(phase+person.pauseOffset)%person.pauseCycle<person.pauseDuration;
   const baseLane=preferredLane(person.direction,person.side,running&&!crossing);
   const steering=computeCrowdSteering(person,pedestrians,player,vehicle,curFrame,baseLane);
   const targetLane=crossing?clamp(person.laneOffset??1.45,SIDEWALK_MIN,SIDEWALK_MAX):steering.targetLane;
   const smoothLane=step>0?person.laneOffset+clamp(targetLane-person.laneOffset,-2.4*step,2.4*step):targetLane;

   const pause=curbBlocked||idlePause||steering.speedScale<=.02||(!vehicle&&!running&&!crossing&&phase<person.until);
   person.step=baseSpeed*steering.speedScale*step*1.5;

   const prevPos=person.pos;
   if(!pause&&step>0){
    let nextPos=person.pos+person.direction*person.step;
    // Clamp behind an unsafe curb so a single step can never cross into traffic.
    if(curbStop&&curbBlocked){
     const curbLimit=curbStop.pos-person.direction*(curbStop.j.half+.85);
     nextPos=person.direction>0?Math.min(nextPos,curbLimit):Math.max(nextPos,curbLimit);
    }
    const minPos=person.minPos??2,maxPos=person.maxPos??Math.max(2,geom.total-2);
    if(nextPos<=minPos){
     nextPos=minPos;
     if(!running||curbBlocked)person.direction=1;
     else if(person.direction<0)person.direction=1;
    }else if(nextPos>=maxPos){
     nextPos=maxPos;
     if(!running||curbBlocked)person.direction=-1;
     else if(person.direction>0)person.direction=-1;
    }
    person.pos=nextPos;
   }

   // Most walkers are offscreen. Avoid the more expensive building/water path
   // test until their road segment is close enough to matter.
   const roadDistance=roadCenterDistance(geom,person.pos,player.x,player.y);
   if(roadDistance>ACTIVE_RADIUS+geom.hw+4){person.c.root.visible=false;person.active=false;continue}

   const allowSnap=!person.active||step===0;
   let placed=place(person,smoothLane,allCars,crossing,allowSnap);
   if(!placed&&!allowSnap){
    // Try keeping current position if path ahead is momentarily blocked by a car or corner.
    person.pos=prevPos;
    placed=place(person,person.laneOffset??1.45,allCars,crossing,false);
    if(!placed){
     person.direction*=-1;
     placed=place(person,person.laneOffset??1.45,allCars,crossing,true);
    }
   }
   const near=placed&&Math.hypot(person.x-player.x,person.y-player.y)<ACTIVE_RADIUS;
   person.active=!!near;
   person.c.root.visible=!!near;
   if(!near)continue;

   const movedDist=Math.hypot(person.x-person.prevX,person.y-person.prevY);
   if(!curbBlocked&&!idlePause&&step>0){
    if(movedDist<person.step*.15&&!steering.yieldToCurb){
     person.blockedTime=(person.blockedTime||0)+step;
     if(person.blockedTime>1.25&&!crossing){person.direction*=-1;person.blockedTime=0}
    }else{
     person.blockedTime=0;
    }
   }else{
    person.blockedTime=0;
   }
   person._pause=pause;
   person._running=running||crossingUrgent;
   person._placedAngle=placed.angle;
  }

  // Enforce hard non-overlap across all active pedestrians and on-foot player.
  if(step>0)resolveCrowdSeparation(pedestrians,Geo,allCars,player,vehicle);

  for(const person of pedestrians){
   if(!person.active||person.knocked)continue;
   const wx=person.x*WORLD_SCALE,wz=person.y*WORLD_SCALE;
   if(!Number.isFinite(wx)||!Number.isFinite(wz)){person.c.root.visible=false;person.active=false;continue}
   const mdx=person.x-person.prevX,mdy=person.y-person.prevY,moved=Math.hypot(mdx,mdy);
   const walking=!person._pause&&moved>Math.max(.004,step*.18);
   const targetHeading=!vehicle&&phase<person.until&&!person._running?Math.atan2(player.x-person.x,player.y-person.y):walking&&moved>.02?Math.atan2(mdx,mdy):(person.direction>0?Math.PI/2:-Math.PI/2)-(person._placedAngle||0);
   person.heading=step>0&&Number.isFinite(person.heading)?dampAngle(person.heading,targetHeading,11*step):targetHeading;
   person.c.root.position.set(wx,.05,wz);
   person.c.root.rotation.y=person.heading;
   person.c.update(phase+person.gaitOffset,walking,person._running&&walking);
  }
 }

 function nearest(player,count=6){return nearestFirst(pedestrians.slice(),player).slice(0,count)}

 function replaceCharacter(person,factory=defaultFactory){
  const next=factory(scene,person);
  if(!next?.root||typeof next.update!=='function')throw new TypeError('NPC factory must return { root, update }.');
  person.c.root.removeFromParent();person.c=next;person.c.root.scale.setScalar(person.scale);
  return person;
 }

 return{pedestrians,update,nearest,replaceCharacter};
}

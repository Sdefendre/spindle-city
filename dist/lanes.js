import {network,chooseExit,aspect,mayEnter,density,nearestFirst,stopOffset,exitOffset} from './traffic-core.js';

// pos is distance on the first directed edge in map units. Keep enough of
// the route queued to see a stop line even across many short map segments.
function extend(c){
 let remaining=-c.pos;
 for(const e of c.path)remaining+=e.cost;
 while(remaining<100&&c.path.length<64){
  const next=chooseExit(c.path.at(-1),c.random());if(!next)break;
  c.path.push(next);remaining+=next.cost;
 }
}
export function followLane(c){
 if(c.path[0].cost-c.pos<100)extend(c);
 while(c.pos>=c.path[0].cost&&c.path.length>1){
  c.prev=c.path.shift();c.pos-=c.prev.cost;
 }
 const [e,next]=c.path,t=Math.min(c.pos,e.cost),before=c.prev||e,after=next||e;
 // Blend the two lane normals across a turn instead of snapping sideways.
 const a=.5*Math.max(0,1-t/Math.min(7,e.cost/2)),b=.5*Math.max(0,1-(e.cost-t)/Math.min(7,e.cost/2));
 const dx=e.dx*(1-a-b)+before.dx*a+after.dx*b,dy=e.dy*(1-a-b)+before.dy*a+after.dy*b;
 c.heading=Math.atan2(dx,dy);c.x=e.from.x+t*e.dx-2.4*dy;c.y=e.from.y+t*e.dy+2.4*dx;
 // A blended normal cuts the inside of a turn. Keep the lane tangent
 // clear of the junction center, except on a reversing (U-turn) blend.
 if((b&&e.junction||a&&c.prev?.junction)&&dx*dx+dy*dy>.01){
  const node=b?e.to:e.from,nx=-Math.cos(c.heading),ny=Math.sin(c.heading);
  const shift=Math.max(0,2.4-(c.x-node.x)*nx-(c.y-node.y)*ny);
  c.x+=shift*nx;c.y+=shift*ny;
 }
 c.route=e.road;
}
export function startLane(c,edge,pos,random){
 Object.assign(c,{path:[edge],prev:null,pos,random,pass:null,blocker:null,junctionBlocker:null,stopped:0,waiting:0,v:0});
 extend(c);followLane(c);
}

// Reserve the box only as the lead vehicle enters it. Once committed, finish
// crossing even if the phase changes. The next driver must wait for clearance.
export function junctionRoom(c,cars,time,dt,vehicle){
 c.junctionBlocker=null;
 // Never hold the whole group indefinitely behind a stationary obstacle.
 if(c.waiting>4&&c.clear<=.25)c.pass=null;
 let left=-c.pos;
 for(const e of c.path){
  left+=e.cost;if(left>85)break;
  const j=e.junction;if(!j)continue;
  // Extend the reservation as new shape points come into view. Still look
  // ahead for the first independent stop so we can brake before its line.
  if(c.pass===j.group&&left<=c.releaseIn+j.half+stopOffset){
   c.releaseIn=Math.max(c.releaseIn,left+j.half+exitOffset);continue;
  }
  const room=(left-j.half-stopOffset)/1.5;
  const light=aspect(j,e.axis,time);
  if(room<.4&&c.v<.15)c.stopped+=dt;
  // Track the actual occupant for a stopped queue even across opposite
  // signal phases. A cycle can waive occupancy, never a red or a stop.
  const go=mayEnter(light,false,c.stopped);
  if(go||room<.4&&c.waiting>2)c.junctionBlocker=occupied(j.group,c,cars,vehicle,go);
  if(!go||c.junctionBlocker)return Math.max(0,room);
  // Passing the new stop line transfers the one reservation immediately,
  // even if the tail is finishing its clearance of the preceding box.
  if(room<=.8&&c.clear>.25){
   c.pass=j.group;c.stopped=0;c.releaseIn=left+j.half+exitOffset;
  }
  return Infinity;
 }
 return c.path.length<64&&left<85?Math.max(0,left/1.5):Infinity;
}

function occupied(group,driver,cars,vehicle,go){
 for(const car of cars){
  if(car===driver||car.parked&&car!==vehicle)continue;
  for(const box of group){
   const dx=car.x-box.x,dy=car.y-box.y,r=box.half+3;
   if(car.pass!==group&&dx*dx+dy*dy>=r*r)continue;
   if(!go||car===vehicle||!car.waiting)return car;
   if(car.waiting>4&&behindParked(car,vehicle,cars.length))break;
   if(!waitsOn(car,driver,cars.length))return car;
   break;
  }
 }
 return null;
}

// Break only a cycle back to this driver. Traffic's physical gap check
// still applies, and unrelated cycles are bounded by the fleet size.
function waitsOn(car,driver,limit){
 for(let i=0;i<limit;i++){
  car=car.blocker==='junction'?car.junctionBlocker:car.blocker;
  if(car===driver)return true;
  if(!car?.waiting||car.parked)break;
 }
 return false;
}

// Follow the actual queue, bounding the walk in case two drivers face off.
function behindParked(c,vehicle,limit){
 for(let o=c.blocker;o&&limit>0;o=o.blocker,limit--){
  if(o.parked)return o!==vehicle;
  if(!o.waiting)break;
 }
 return false;
}

export function createFleet(Geo,cars,make,random,finish){
 const streets=network(Geo).edges.filter(e=>e.cost>36&&e.road.name);
 const fleet=[],pool=[],sweepInterval=.6;
 let allocated=0,timer=0,near=[],px=Infinity,py=Infinity;
 function spawn(c,player,initial){
  if(Math.hypot(px-player.x,py-player.y)>100){
   px=player.x;py=player.y;
   near=streets.filter(e=>Math.abs(e.to.x-px)<460&&Math.abs(e.to.y-py)<460);
  }
  const options=near.length?near:streets;
  for(let k=0;k<60&&options.length;k++){
   const e=options[Math.floor(random()*options.length)],t=6+random()*(e.cost-34);
   const x=e.from.x+t*e.dx-2.4*e.dy,y=e.from.y+t*e.dy+2.4*e.dx;
   if(Math.hypot(x-player.x,y-player.y)<(initial?22:210)||Geo.blocked(x,y)||cars.some(o=>o!==c&&Math.hypot(o.x-x,o.y-y)<11))continue;
   startLane(c,e,t,random);return true;
  }
  return false;
 }
 function poolCar(c){
  cars.splice(cars.indexOf(c),1);c.root.visible=false;pool.push(c);
 }
 return (player,tier,dt,vehicle,offscreen)=>{
  for(let i=fleet.length-1;i>=0;i--)if(fleet[i].parked){fleet[i].pass=null;fleet.splice(i,1)}
  const sweep=(timer-=dt)<=0;
  if(sweep){
   timer=sweepInterval;
   for(let i=cars.length-1;i>=0;i--){
    const c=cars[i];
    if(!c.parked||!c.spec||c===vehicle||Math.hypot(c.x-player.x,c.y-player.y)<=250)continue;
    poolCar(c);
    Object.assign(c,{parked:false,health:100,damageTotal:0,destroyed:false,paint:0,
     drive:null,hitVehicle:null,velocity:undefined,braking:false,blocker:null,pass:null});
    c.root.userData?.setBrake?.(0);finish?.(c);
   }
  }
  const count=(density[tier]||density.high).cars;
  if(fleet.length>count)nearestFirst(fleet,player);
  while(fleet.length>count)poolCar(fleet.pop());
  // Keep a small reserve for nearby swaps without allocating forever if
  // every car is parked in one block. Reuse distant cars first.
  while(fleet.length<count&&(pool.length||allocated<count+4)){
   const c=pool.pop()||{...make(allocated++),cruise:8+random()*6};
   if(!spawn(c,player,!dt)){c.root.visible=false;pool.push(c);break}
   c.root.visible=true;fleet.push(c);cars.push(c);
  }
  if(!sweep)return;
  // Clear one vehicle per sweep, never popping a visible nearby queue.
  const far=fleet.find(c=>{
   const d=Math.hypot(c.x-player.x,c.y-player.y);
   if(d>620||c.waiting>15&&d>220)return true;
   // Act on the last sweep before the queue would exceed 30 seconds.
   const stalled=c.waiting+sweepInterval>30||c.waiting>8&&behindParked(c,vehicle,cars.length);
   return stalled&&(d>60||offscreen?.(c));
  });
  if(far)spawn(far,player,false);
 };
}

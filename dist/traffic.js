import {followLane,junctionRoom} from './lanes.js';
const S=1/1.5,LANE=1.6,ACCEL=2.2,DECEL=7,EMERGENCY=18,COMFORT=3.5;
export function placeTrafficCar(Geo,c){const p=Geo.routePoint(c.route,Number.isFinite(c.pos)?c.pos:0);if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y))return;const h=Math.PI/2-(Number.isFinite(p.angle)?p.angle:0);c.heading=h;c.x=p.x-Math.cos(h)*LANE/S;c.y=p.y+Math.sin(h)*LANE/S}
// Start braking on the approach, then hold the lower speed through the bend.
export function cornerSpeed(c){
 const path=c.path;
 if(!path?.length)return Infinity;
 let cap=Infinity,distance=-c.pos;
 for(let i=0;i<path.length&&distance<60;i++){
  const edge=path[i],prev=i?path[i-1]:c.prev;
  if(prev&&distance>=-7){
   const dot=prev.dx*edge.dx+prev.dy*edge.dy;
   if(dot<.7){
    const turn=dot<-.5?3.6:6.2+Math.max(0,dot)*5;
    cap=Math.min(cap,Math.sqrt(turn*turn+2*COMFORT*Math.max(0,(distance-5)*S)));
   }
  }
  distance+=edge.cost;
 }
 return cap;
}
export function updateTraffic(Geo,cars,player,vehicle,dt,people=[],time=0,honk){
 const step=Number.isFinite(dt)&&dt>0?Math.min(dt,.1):0;
 const moving=[];for(let i=0;i<cars.length;i++){const c=cars[i];if(c===vehicle||c.parked||!c.route)continue;if(c.v===undefined||!Number.isFinite(c.v)){c.cruise=Number.isFinite(c.speed)&&c.speed>0?c.speed:10;c.v=c.cruise;c.waiting=0;c.braking=false}moving.push(c)}
 // Resolve competing green approaches in arrival order, not fleet index order.
 moving.sort((a,b)=>b.waiting-a.waiting);
 for(const c of moving){
  const s=Math.sin(c.heading),k=Math.cos(c.heading),look=9+c.v*1.5,range=look/S;let clear=Infinity,blocker=null;
  // Forward distance (metres) past the stop gap for an obstacle inside this car's lane ahead.
  const test=(ox,oy,half,gap,who)=>{const dx=ox-c.x,dy=oy-c.y;if(dx>range||dx< -range||dy>range||dy< -range)return;const f=(dx*s+dy*k)*S;if(f<=0||f>look)return;const side=(dx*k-dy*s)*S;if(side>half||side< -half)return;if(f-gap<clear){clear=f-gap;blocker=who}};
  test(player.x,player.y,vehicle?1.9:1.3,vehicle?6:4,'player');
  const edge=c.path?.[0];
  for(const o of cars)if(o!==c&&o!==vehicle){
   // Reject distant cars before comparing lane edges or projecting the gap.
   const dx=o.x-c.x,dy=o.y-c.y;
   if(dx>range||dx< -range||dy>range||dy< -range)continue;
   // Drivers already on opposite edges must finish a hairpin without yielding mutually.
   if(edge&&!o.parked){
    const opposite=o.path?.[0];
    if(opposite?.from===edge.to&&opposite.to===edge.from)continue;
   }
   test(o.x,o.y,1.85,6,o);
  }
  for(const p of people)if(!p.knocked&&p.c.root.visible)test(p.x,p.y,1.65,4,'walker');
  c.clear=clear;
  if(c.path){
   const stop=junctionRoom(c,cars,time,step,vehicle);
   // A red light can overlap a stopped queue. Keep the physical blocker so
   // a wreck remains traceable even when the signal changes underneath it.
   if(stop<clear){c.clear=stop;if(clear>.25)blocker='junction'}
  }
  c.blocker=blocker;
 }
 for(const c of moving){
  const room=Math.max(0,c.clear),limit=Math.min(c.cruise,cornerSpeed(c)),target=c.blocker?(room<.25?0:Math.min(limit,Math.sqrt(2*COMFORT*room))):limit;
  if(target>c.v)c.v=Math.min(target,c.v+(c.pass?3.6:ACCEL)*step);else c.v=Math.max(target,c.v-(room<2&&c.blocker?EMERGENCY:DECEL)*step);
  c.waiting=c.v<.1&&c.blocker?c.waiting+step:0;
  if(c.waiting>=2.5&&c.waiting-step<2.5&&c.blocker!=='junction'&&Math.hypot(c.x-player.x,c.y-player.y)<55)honk?.();
  const braking=c.v>target+.2||!!c.blocker&&c.v<.1;if(braking!==c.braking){c.braking=braking;c.root.userData.setBrake?.(braking?1:0)}
  const travel=Math.min(c.v*step,room)*1.5;
  c.speed=c.v;c.pos+=travel;
  if(c.pass&&(c.releaseIn-=travel)<=0)c.pass=null;
  if(c.path)followLane(c);else placeTrafficCar(Geo,c);
 }
}

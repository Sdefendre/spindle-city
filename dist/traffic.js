// Ambient traffic that eases to a cruise speed and stops for whatever is in its
// lane ahead: the player (on foot or driving) or another car. Deterministic, no
// randomness per frame. Cars still follow road centrelines, offset into the
// right-hand lane so oncoming cars on the same road pass beside each other.
const S=1/1.5,LANE=1.6,ACCEL=2.2,DECEL=7,EMERGENCY=18,COMFORT=3.5;
export function placeTrafficCar(Geo,c){const p=Geo.routePoint(c.route,Number.isFinite(c.pos)?c.pos:0);if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y))return;const h=Math.PI/2-(Number.isFinite(p.angle)?p.angle:0);c.heading=h;c.x=p.x-Math.cos(h)*LANE/S;c.y=p.y+Math.sin(h)*LANE/S}
export function updateTraffic(Geo,cars,player,vehicle,dt){
 const step=Number.isFinite(dt)&&dt>0?Math.min(dt,.1):0;
 const moving=[];for(let i=0;i<cars.length;i++){const c=cars[i];if(c===vehicle||c.parked||!c.route)continue;if(c.v===undefined||!Number.isFinite(c.v)){c.cruise=Number.isFinite(c.speed)&&c.speed>0?c.speed:10;c.v=c.cruise;c.waiting=0;c.braking=false}c.index=i;moving.push(c)}
 for(const c of moving){
  const s=Math.sin(c.heading),k=Math.cos(c.heading),look=9+c.v*1.5,range=look/S;let clear=Infinity,blocker=null;
  // Forward distance (metres) past the stop gap for an obstacle inside this car's lane ahead.
  const test=(ox,oy,half,gap,who)=>{const dx=ox-c.x,dy=oy-c.y;if(dx>range||dx< -range||dy>range||dy< -range)return;const f=(dx*s+dy*k)*S;if(f<=0||f>look)return;const side=(dx*k-dy*s)*S;if(side>half||side< -half)return;if(f-gap<clear){clear=f-gap;blocker=who}};
  test(player.x,player.y,vehicle?1.9:1.3,vehicle?6:4,'player');
  for(const o of cars)if(o!==c&&o!==vehicle)test(o.x,o.y,1.85,6,o);
  c.blocker=blocker;c.clear=clear;
 }
 // Break 2-car or multi-car deadlock cycles: lowest index in any cycle goes first.
 for(const c of moving){
  let cur=c.blocker,hops=0,minIdx=c.index;
  while(cur&&cur!=='player'&&hops<8){if(cur===c){if(c.index===minIdx){c.blocker=null;c.clear=Infinity}break}if(cur.index<minIdx)minIdx=cur.index;cur=cur.blocker;hops++}
 }
 for(const c of moving){
  const room=Math.max(0,c.clear),target=c.blocker?(room<.25?0:Math.min(c.cruise,Math.sqrt(2*COMFORT*room))):c.cruise;
  if(target>c.v)c.v=Math.min(target,c.v+ACCEL*step);else c.v=Math.max(target,c.v-(room<2&&c.blocker?EMERGENCY:DECEL)*step);
  c.waiting=c.v<.1&&c.blocker?c.waiting+step:0; // hook for a future horn: seconds spent stopped behind something
  const braking=!!c.blocker&&(c.v>target+.2||c.v<.1);if(braking!==c.braking){c.braking=braking;c.root.userData.setBrake?.(braking?1:0)}
  c.speed=c.v;c.pos+=c.v*step*1.5;placeTrafficCar(Geo,c);
 }
}

// Approach distances are in map units (1.5 per metre). A wider departure
// threshold prevents repeated hellos as someone moves around a local.
export function encounters(){
 const visits=new Map(),inside=new Set();
 let talkingTo=null,nextGreeting=0;
 function update(people,player,time,blocked,warmVoice=false,fastCheck=false){
  const focusRange=5.5;
  // A placement gap is bridged for a moment, not indefinitely. Past this the
  // resident really is gone and the encounter must release.
  const GRACE=1;
  let near=null,best=4.9,approaching=null,approachDistance=10;
  for(const p of people){
   const distance=Math.hypot(player.x-p.x,player.y-p.y);
   // Keep a greeted resident in focus while passersby cross the view.
   const focused=p===talkingTo&&inside.has(p.id);
   // A briefly unplaced resident can still finish an ongoing greeting. The HUD
   // refresh runs every ~0.18 s, so a gap that lands on one of those frames
   // would otherwise cut the hello off and replay it later. Track the gap on
   // the resident so a new greeting never inherits an older one.
   if(p===talkingTo&&!p.active)p.unplacedSince??=time;
   else p.unplacedSince=null;
   const keepFocus=focused&&!p.active&&distance<=focusRange&&time-p.unplacedSince<GRACE;
   // Injury, departure and blocked sight stay decisive.
   if((!p.active&&!keepFocus)||p.knocked||distance>10){inside.delete(p.id);continue}
   if(p.crossing||p.flee>0)continue;
   const outside=distance>(focused?focusRange:best);
   if(outside&&(!warmVoice||near||distance>=approachDistance))continue;
   let clear=true;
   for(const t of [.25,.5,.75])if(blocked(player.x+(p.x-player.x)*t,player.y+(p.y-player.y)*t)){clear=false;break}
   if(!clear)continue;
   if(outside){approaching=p;approachDistance=distance}
   else{near=p;best=focused?-1:distance}
  }
  const greet=!!near&&!inside.has(near.id)&&time>=nextGreeting;
  if(greet){
   inside.add(near.id);nextGreeting=time+5;
   near.visit=visits.get(near.id)||0;visits.set(near.id,near.visit+1);
  }
  talkingTo=near;
  return {near,greet,approaching:near?null:approaching};
 }
 return {update,get near(){return talkingTo},leave(){talkingTo=null}};
}

// One step outside greeting range. Start the clearance checks
// outside the walker’s own collision radius and include the spawn point.
export function walkStart(people,player,blocked){
 const ordered=people.filter(p=>p.active&&!p.crossing&&!p.knocked).sort((a,b)=>
  Math.hypot(a.x-player.x,a.y-player.y)-Math.hypot(b.x-player.x,b.y-player.y));
 for(const p of ordered){
  for(const side of [p.direction,-p.direction]){
   const dx=p.tx*side,dy=p.ty*side;
   const distance=6;
   let clear=true;
   for(let i=3;i<=10;i++){
    const d=distance*i/10;
    if(blocked(p.x+d*dx,p.y+d*dy)){clear=false;break}
   }
   if(clear)return {x:p.x+distance*dx,y:p.y+distance*dy,heading:Math.atan2(-dx,-dy),ped:p};
  }
 }
 return null;
}

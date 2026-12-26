// Approach distances are in map units (1.5 per metre). A wider departure
// threshold prevents repeated hellos as someone moves around a local.
export function encounters(){
 const visits=new Map(),inside=new Set();
 let talkingTo=null,nextGreeting=0;
 function update(people,player,time,blocked){
  let near=null,best=4.9;
  for(const p of people){
   const distance=Math.hypot(player.x-p.x,player.y-p.y);
   if(!p.active||p.knocked||distance>10){inside.delete(p.id);continue}
   // Keep a greeted resident in focus while passersby cross the view.
   const focused=p===talkingTo&&inside.has(p.id);
   if(p.crossing||p.flee>0||distance>(focused?5.5:best))continue;
   let clear=true;
   for(const t of [.25,.5,.75])if(blocked(player.x+(p.x-player.x)*t,player.y+(p.y-player.y)*t)){clear=false;break}
   if(clear){near=p;best=focused?-1:distance}
  }
  const greet=!!near&&!inside.has(near.id)&&time>=nextGreeting;
  if(greet){
   inside.add(near.id);nextGreeting=time+5;
   near.visit=visits.get(near.id)||0;visits.set(near.id,near.visit+1);
  }
  talkingTo=near;
  return {near,greet};
 }
 return {update,get near(){return talkingTo},leave(){talkingTo=null}};
}

// Spawn a short stroll from a real walker on a clear stretch of sidewalk.
export function walkStart(people,player,blocked){
 const ordered=people.filter(p=>p.active&&!p.crossing&&!p.knocked).sort((a,b)=>
  Math.hypot(a.x-player.x,a.y-player.y)-Math.hypot(b.x-player.x,b.y-player.y));
 for(const p of ordered){
  for(const side of [p.direction,-p.direction]){
   const dx=p.tx*side,dy=p.ty*side;
   let clear=true;
   for(let d=1.8;d<=8.6;d+=.6)if(blocked(p.x+d*dx,p.y+d*dy)){clear=false;break}
   if(clear)return {x:p.x+8.4*dx,y:p.y+8.4*dy,heading:Math.atan2(-dx,-dy),ped:p};
  }
 }
 return null;
}

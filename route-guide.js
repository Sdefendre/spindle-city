// Coordinates grow east and south, at 1.5 map units per metre.
export function formatDistance(metres,units){
 if(units==='mph'){
  const feet=metres/.3048;
  return feet<1000?Math.round(feet/10)*10+' ft':(feet/5280).toFixed(1)+' mi';
 }
 return metres<1000?Math.round(metres)+' m':(metres/1000).toFixed(1)+' km';
}

export function routeCue({points,index},player,units){
 let distance=0,prev=player;
 for(let i=index;i<points.length;i++){
  const p=points[i],a=points[i-1],b=points[i+1];
  distance+=Math.hypot(p.x-prev.x,p.y-prev.y)/1.5;
  prev=p;
  if(!a||!b)continue;
  const x=p.x-a.x,y=p.y-a.y,u=b.x-p.x,v=b.y-p.y;
  const angle=Math.atan2(x*v-y*u,x*u+y*v);
  if(Math.abs(angle)<Math.PI/5)continue;
  const turn=Math.abs(angle)>2.62?'U-turn':angle>0?'Right':'Left';
  return distance<5?turn+' now':turn+' in '+formatDistance(distance,units);
 }
 return distance<5?'Arriving':formatDistance(distance,units)+' to go';
}

// Limit speed for upcoming bends and the final stop. Route vertices stay on
// their mapped segments, while the nose looks ahead through the corner.
export function assistedMotion({points,index},player,speed,dt){
 const next=points[index];
 const dx=next.x-player.x,dy=next.y-player.y,length=Math.hypot(dx,dy);
 let target=10,d=length/1.5,ux=dx/length,uy=dy/length;
 let lookX=dx,lookY=dy;
 for(let i=index;d<22&&i<points.length;i++){
  const a=points[i],b=points[i+1];
  if(!b){target=Math.min(target,Math.sqrt(5*d));break}
  const x=b.x-a.x,y=b.y-a.y,len=Math.hypot(x,y);
  if(!len)continue;
  const dot=(ux*x+uy*y)/len;
  if(dot<.92)target=Math.min(target,Math.sqrt((dot<0?3:9)+5*d));
  const extra=Math.min(len,Math.max(0,3-d*1.5));
  lookX+=x/len*extra;lookY+=y/len*extra;
  ux=x/len;uy=y/len;d+=len/1.5;
 }
 const velocity=Math.max(speed-3*dt,Math.min(speed+2.6*dt,target));
 const step=Math.min(length,velocity*dt*1.5);
 const heading=lookX*dx+lookY*dy>0?Math.atan2(lookX,lookY):Math.atan2(dx,dy);
 return {x:dx/length*step,y:dy/length*step,heading,velocity,braking:velocity<speed-.001};
}

// Rejoin the same route just past a pole or a stopped vehicle. Only accept
// short, swept, on-road paths. Leave the original route intact if boxed in.
export function bypassObstacle(route,player,blocked,roadAt){
 const {points,index}=route;
 const clear=(a,b)=>{
  const n=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/.45);
  for(let i=1;i<=n;i++)if(blocked(a.x+(b.x-a.x)*i/n,a.y+(b.y-a.y)*i/n,.85))return false;
  return true;
 };
 let a=player,d=0;
 for(let i=index;i<points.length&&d<24;i++){
  const b=points[i],length=Math.hypot(b.x-a.x,b.y-a.y);
  if(!length)continue;
  for(let l=Math.max(0,7-d);l<=length&&l+d<=24;l+=3){
   const target={x:a.x+(b.x-a.x)*l/length,y:a.y+(b.y-a.y)*l/length};
   if(blocked(target.x,target.y,.85))continue;
   const dx=target.x-player.x,dy=target.y-player.y,len=Math.hypot(dx,dy);
   if(len<4)continue;
   for(const offset of [2.5,-2.5,4,-4,5.5,-5.5,7,-7]){
    const shift={x:-dy*offset/len,y:dx*offset/len};
    const enter={x:player.x+shift.x,y:player.y+shift.y};
    const leave={x:target.x+shift.x,y:target.y+shift.y};
    if(!clear(player,enter)||!clear(enter,leave)||!clear(leave,target))continue;
    if(![enter,leave].every(p=>{const road=roadAt(p.x,p.y,true);return road.r&&road.distance<=road.r.width/2-1.275}))continue;
    points.splice(index,i-index,enter,leave,target);
    return true;
   }
  }
  d+=length;a=b;
 }
 return false;
}

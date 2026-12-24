// Small directed road graph built from the mapped street geometry.
// Distances use the same map coordinates as Geo and preserve OSM one-way tags.
const graphs=new WeakMap(),pointKey=p=>`${Math.round(p[0]*10)},${Math.round(p[1]*10)}`;
function roadDirections(r){return r.oneway==='-1'?[false,true]:r.oneway==='yes'||r.oneway==='1'||r.oneway==='true'?[true,false]:[true,true]}
export function roadGraph(Geo){if(graphs.has(Geo))return graphs.get(Geo);const graph=new Map();
 const vertex=p=>{const key=pointKey(p);if(!graph.has(key))graph.set(key,{key,x:p[0],y:p[1],edges:[]});return graph.get(key)};
 for(const road of Geo.roads){if(!road.drive||road.p.length<2)continue;const [forward,back]=roadDirections(road);for(let i=1;i<road.p.length;i++){const a=vertex(road.p[i-1]),b=vertex(road.p[i]),distance=Math.hypot(a.x-b.x,a.y-b.y);if(!distance)continue;if(forward)a.edges.push({from:a,to:b,cost:distance,road});if(back)b.edges.push({from:b,to:a,cost:distance,road})}}graphs.set(Geo,graph);return graph}
const connection=(a,b)=>(a.key??pointKey([a.x,a.y]))+'>'+(b.key??pointKey([b.x,b.y]));

// Only inspect segments on candidate paths. Most city edges are never traversed
// during a trip, and checking every building and water crossing up front is costly.
function obstruction(Geo,points){
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],steps=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y));
  for(let j=1;j<=steps;j++){
   const x=a.x+(b.x-a.x)*j/steps,y=a.y+(b.y-a.y)*j/steps,r=1.275;
   if(Geo.blocked(x,y)||Geo.blocked(x-r,y)||Geo.blocked(x+r,y)||Geo.blocked(x,y-r)||Geo.blocked(x,y+r)){
    return {i,a,b,t:Math.max(0,j-5)/steps};
   }
  }
 }
 return null;
}

export function planRoadRoute(Geo,start,end,{approach=false}={}){
 const closed=new Set();
 for(let attempt=0;attempt<10;attempt++){
  const route=search(Geo,start,end,approach,closed);
  if(!route||!approach||!Geo.blocked)return route;
  const hit=obstruction(Geo,route.points);
  if(!hit)return route;
  const {i,a,b,t}=hit;
  // A pier or waterfront POI can project onto a road beyond the shoreline.
  // End on the approach side and include the remaining straight-line distance.
  const last=route.points.at(-1);
  if(Geo.blocked(last.x,last.y)||i===route.points.length-1){
   const stop={x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};
   const gap=Math.hypot(end.x-stop.x,end.y-stop.y);
   if(gap<=450){
    const points=route.points.slice(0,i);
    if(t>0)points.push(stop);
    const distance=points.reduce((d,p,k)=>k?d+Math.hypot(p.x-points[k-1].x,p.y-points[k-1].y):0,0);
    return {points,distance,walk:gap/1.5};
   }
  }
  const key=connection(a,b);
  if(closed.has(key))break;
  closed.add(key);
 }
 return null;
}

function search(Geo,start,end,approach,closed){
 const graph=roadGraph(Geo);
 function locate(p){const near=Geo.nearestRoad(p.x,p.y,true);if(!near.r||!Number.isFinite(near.distance))return null;const road=near.r;let best=null;for(let i=1;i<road.p.length;i++){const a=road.p[i-1],b=road.p[i],dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);if(!length)continue;const t=Math.max(0,Math.min(1,((p.x-a[0])*dx+(p.y-a[1])*dy)/(length*length))),x=a[0]+dx*t,y=a[1]+dy*t,distance=Math.hypot(p.x-x,p.y-y);if(!best||distance<best.distance)best={road,a:graph.get(pointKey(a)),b:graph.get(pointKey(b)),x,y,t,length,distance}}return best}
 const source=locate(start),dest=locate(end);if(!source||!dest||source.distance>source.road.width/2+12||dest.distance>(approach?450:100))return null;
 const [sf,sb]=roadDirections(source.road),[df,db]=roadDirections(dest.road),starts=[];if(sf)starts.push([source.b,(1-source.t)*source.length]);if(sb)starts.push([source.a,source.t*source.length]);const ends=new Map();if(df)ends.set(dest.a.key,dest.t*dest.length);if(db)ends.set(dest.b.key,(1-dest.t)*dest.length);
 // A landmark beside a viaduct needs a local street stop, not a motorway
 // shoulder where the only legal continuation can lead out of the map.
 const localStop=approach&&Geo.blocked?.(dest.x,dest.y)&&/^(motorway|trunk)/.test(dest.road.type);
 if(localStop)ends.clear();
 const costs=new Map(),previous=new Map(),queue=[];function push(item){queue.push(item);let i=queue.length-1;while(i){let p=(i-1)>>1;if(queue[p].cost<=item.cost)break;queue[i]=queue[p];i=p}queue[i]=item}function pop(){let top=queue[0],last=queue.pop();if(queue.length){let i=0;while(true){let l=2*i+1,r=l+1;if(l>=queue.length)break;let c=r<queue.length&&queue[r].cost<queue[l].cost?r:l;if(queue[c].cost>=last.cost)break;queue[i]=queue[c];i=c}queue[i]=last}return top}
 for(const [node,cost] of starts){if(closed.has(connection(source,node)))continue;if(cost<(costs.get(node.key)??Infinity)){costs.set(node.key,cost);push({node,cost})}}
 let winner=null,winnerCost=Infinity;
 while(queue.length){const item=pop();if(item.cost!==costs.get(item.node.key)||item.cost>=winnerCost)continue;const tail=closed.size&&closed.has(connection(item.node,dest))?undefined:ends.get(item.node.key);if(tail!==undefined&&item.cost+tail<winnerCost){winner=item.node;winnerCost=item.cost+tail}for(const edge of item.node.edges){if(closed.size&&closed.has(connection(item.node,edge.to)))continue;const cost=item.cost+edge.cost;if(cost<(costs.get(edge.to.key)??Infinity)&&cost<winnerCost){costs.set(edge.to.key,cost);previous.set(edge.to.key,item.node.key);push({node:edge.to,cost})}}}
 // Both anchors can lie on the same directed road segment.
 const same=source.road===dest.road&&source.a===dest.a&&source.b===dest.b;const direct=!localStop&&same&&!closed.has(connection(source,dest))&&((sf&&dest.t>=source.t)||(sb&&dest.t<=source.t))?Math.abs(dest.t-source.t)*source.length:Infinity;
 if(direct<winnerCost)return{points:[{x:source.x,y:source.y},{x:dest.x,y:dest.y}],distance:direct,...(approach&&dest.distance>28?{walk:dest.distance/1.5}:{})};
 // Parks and trails can be closest to an isolated service road. The
 // navigator and missions can request a reachable landmark approach.
 let endpoint=dest;
 if(!winner&&approach){
  let closest=450;
  for(const [key,cost] of costs){
   const node=graph.get(key),distance=Math.hypot(node.x-end.x,node.y-end.y);
   if(distance>=closest||!node.edges.some(e=>!/^motorway|^trunk/.test(e.road.type)))continue;
   closest=distance;winner=node;winnerCost=cost;endpoint={...node,distance};
  }
 }
 if(!winner)return null;const path=[];for(let key=winner.key;key;key=previous.get(key)){const n=graph.get(key);path.push({x:n.x,y:n.y})}path.reverse();const points=[{x:source.x,y:source.y},...path,{x:endpoint.x,y:endpoint.y}].filter((p,i,a)=>!i||Math.hypot(p.x-a[i-1].x,p.y-a[i-1].y)>.1);return{points,distance:winnerCost,...(approach&&endpoint.distance>28?{walk:endpoint.distance/1.5}:{})};
}

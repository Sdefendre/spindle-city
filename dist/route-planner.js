// Small directed road graph built from the mapped street geometry.
// Distances use the same map coordinates as Geo and preserve OSM one-way tags.
const graphs=new WeakMap(),pointKey=p=>`${Math.round(p[0]*10)},${Math.round(p[1]*10)}`;
function roadDirections(r){return r.oneway==='-1'?[false,true]:r.oneway==='yes'||r.oneway==='1'||r.oneway==='true'?[true,false]:[true,true]}
export function roadGraph(Geo){
 if(graphs.has(Geo))return graphs.get(Geo);
 const graph=new Map();
 const vertex=p=>{
  const key=pointKey(p),existing=graph.get(key);
  if(existing)return existing;
  const node={key,index:graph.size,x:p[0],y:p[1],edges:[]};
  graph.set(key,node);
  return node;
 };
 for(const road of Geo.roads){
  const points=road.p;
  if(!road.drive||points.length<2)continue;
  const [forward,back]=roadDirections(road);
  let from=vertex(points[0]);
  for(let i=1;i<points.length;i++){
   const to=vertex(points[i]),cost=Math.hypot(from.x-to.x,from.y-to.y);
   if(cost){
    if(forward)from.edges.push({from,to,cost,road});
    if(back)to.edges.push({from:to,to:from,cost,road});
   }
   from=to;
  }
 }
 graphs.set(Geo,graph);
 return graph;
}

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

function locate(Geo,graph,p){
 const near=Geo.nearestRoad(p.x,p.y,true);
 if(!near.r||!Number.isFinite(near.distance))return null;
 const road=near.r;
 let best=null;
 for(let i=1;i<road.p.length;i++){
  const a=road.p[i-1],b=road.p[i],dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);
  if(!length)continue;
  const t=Math.max(0,Math.min(1,((p.x-a[0])*dx+(p.y-a[1])*dy)/(length*length)));
  const x=a[0]+dx*t,y=a[1]+dy*t,distance=Math.hypot(p.x-x,p.y-y);
  if(!best||distance<best.distance)best={road,a,b,x,y,t,length,distance};
 }
 if(best){
  best.a=graph.get(pointKey(best.a));
  best.b=graph.get(pointKey(best.b));
 }
 return best;
}

export function planRoadRoute(Geo,start,end,{approach=false}={}){
 // A retry closes a connection, but the two projections stay the same.
 const graph=roadGraph(Geo),source=locate(Geo,graph,start),dest=locate(Geo,graph,end);
 if(!source||!dest||source.distance>source.road.width/2+12||dest.distance>(approach?450:100))return null;
 // A landmark beside a viaduct needs a local street stop, not a motorway
 // shoulder where the only legal continuation can lead out of the map.
 const localStop=approach&&/^(motorway|trunk)/.test(dest.road.type)&&Geo.blocked?.(dest.x,dest.y);
 // Snapped endpoints can coincide with graph nodes. Use the same rounded
 // keys for both, and keep each blocked direction local to this request.
 function id(p){
  if(p.index!=null)return p.index;
  const key=pointKey([p.x,p.y]);
  return graph.get(key)?.index??key;
 }
 const closed=new Map();
 for(let attempt=0;attempt<10;attempt++){
  const route=search(graph,source,dest,end,approach,localStop,closed,id);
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
  const from=id(a),to=id(b);
  if(!closed.has(from))closed.set(from,new Set());
  const exits=closed.get(from);
  if(exits.has(to))break;
  exits.add(to);
 }
 return null;
}

// Traffic shares these vertices, but search state belongs only to the planner.
// Each synchronous search resets distances and overwrites the predecessor on
// first discovery. No paths or closures are cached between requests.
const workspaces=new WeakMap();
function workspace(graph){
 if(workspaces.has(graph))return workspaces.get(graph);
 // Pack the static adjacency list once in original edge order. Live
 // traffic continues to use the same objects with its own lane metadata.
 const nodes=[...graph.values()],count=nodes.length;
 const offsets=new Uint32Array(count+1);
 for(let i=0;i<count;i++)offsets[i+1]=offsets[i]+nodes[i].edges.length;
 const targets=new Uint32Array(offsets[count]),weights=new Float64Array(targets.length);
 let j=0;
 for(const node of nodes)for(const edge of node.edges){
  targets[j]=edge.to.index;weights[j++]=edge.cost;
 }
 const state={nodes,offsets,targets,weights,costs:new Float64Array(count),
  previous:new Int32Array(count),order:new Uint32Array(count),heap:[],priorities:[]};
 workspaces.set(graph,state);
 return state;
}

function search(graph,source,dest,end,approach,localStop,closed,id){
 const [sf,sb]=roadDirections(source.road),[df,db]=roadDirections(dest.road);
 const {nodes,offsets,targets,weights,costs,previous,order,heap,priorities}=workspace(graph);
 costs.fill(Infinity);
 let size=0,discovered=0;
 // Keep the original heap's tie order. A cheaper path can replace the
 // recorded cost while its older queue entry is still waiting to be popped.
 function push(index,cost,parent){
  if(cost>=costs[index])return;
  if(approach&&costs[index]===Infinity)order[discovered++]=index;
  costs[index]=cost;
  previous[index]=parent;
  let i=size++;
  while(i){
   const p=(i-1)>>1;
   if(priorities[p]<=cost)break;
   heap[i]=heap[p];priorities[i]=priorities[p];i=p;
  }
  heap[i]=index;priorities[i]=cost;
 }
 function pop(){
  const top=heap[0],last=heap[--size],cost=priorities[size];
  let i=0;
  while(2*i+1<size){
   const l=2*i+1,r=l+1;
   const child=r<size&&priorities[r]<priorities[l]?r:l;
   if(priorities[child]>=cost)break;
   heap[i]=heap[child];priorities[i]=priorities[child];i=child;
  }
  heap[i]=last;priorities[i]=cost;
  return top;
 }
 const open=(a,b)=>!closed.size||!closed.get(id(a))?.has(id(b));
 if(sf&&open(source,source.b))push(source.b.index,(1-source.t)*source.length,-1);
 if(sb&&open(source,source.a))push(source.a.index,source.t*source.length,-1);
 const endA=df&&!localStop&&open(dest.a,dest)?dest.a.index:-1;
 const endB=db&&!localStop&&open(dest.b,dest)?dest.b.index:-1;
 let winner=-1,winnerCost=Infinity;
 while(size&&priorities[0]<winnerCost){
  const cost=priorities[0],node=pop();
  if(cost!==costs[node])continue;
  const tail=node===endB?(1-dest.t)*dest.length:node===endA?dest.t*dest.length:Infinity;
  if(cost+tail<winnerCost){winner=node;winnerCost=cost+tail}
  const skip=closed.size?closed.get(node):null;
  for(let j=offsets[node];j<offsets[node+1];j++){
   const next=cost+weights[j],to=targets[j];
   if(next<winnerCost&&(!skip||!skip.has(to)))push(to,next,node);
  }
 }
 // Both anchors can lie on the same directed road segment.
 const same=source.road===dest.road&&source.a===dest.a&&source.b===dest.b;
 const direct=!localStop&&same&&open(source,dest)&&((sf&&dest.t>=source.t)||(sb&&dest.t<=source.t))?Math.abs(dest.t-source.t)*source.length:Infinity;
 if(direct<winnerCost)return{points:[{x:source.x,y:source.y},{x:dest.x,y:dest.y}],distance:direct,...(approach&&dest.distance>28?{walk:dest.distance/1.5}:{})};
 // Parks and trails can be closest to an isolated service road. The
 // navigator can request a reachable landmark approach.
 let endpoint=dest;
 if(winner<0&&approach){
  let closest=450;
  // Equal gaps keep the first discovered node, as in the original Map.
  for(let i=0;i<discovered;i++){
   const node=nodes[order[i]],dx=node.x-end.x,dy=node.y-end.y;
   if(Math.abs(dx)>=closest||Math.abs(dy)>=closest)continue;
   const distance=Math.hypot(dx,dy);
   if(distance>=closest||!node.edges.some(e=>!/^motorway|^trunk/.test(e.road.type)))continue;
   closest=distance;winner=node.index;winnerCost=costs[node.index];endpoint={...node,distance};
  }
 }
 if(winner<0)return null;
 const path=[];
 for(let n=winner;n>=0;n=previous[n])path.push({x:nodes[n].x,y:nodes[n].y});
 path.reverse();
 const points=[{x:source.x,y:source.y},...path,{x:endpoint.x,y:endpoint.y}].filter((p,i,a)=>!i||Math.hypot(p.x-a[i-1].x,p.y-a[i-1].y)>.1);
 return{points,distance:winnerCost,...(approach&&endpoint.distance>28?{walk:endpoint.distance/1.5}:{})};
}

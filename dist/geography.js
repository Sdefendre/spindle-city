'use strict';
// A geography instance is deliberately data-driven so a city change can reload
// a different real-map extract without pretending the two municipalities join.
window.createGeography=(d=>{
 const W=d.width,H=d.height,min=Math.min,max=Math.max;
 // Trace the original coordinates and collect their map bounds in one pass.
 function outline(points,close,trace=true){
  const path=trace?new Path2D():null;
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(let i=0;i<points.length;i++){
   const point=points[i],x=point[0],y=point[1];
   if(path){if(i)path.lineTo(x,y);else path.moveTo(x,y)}
   left=min(left,x);top=min(top,y);
   right=max(right,x);bottom=max(bottom,y);
  }
  if(close)path.closePath();
  return {box:{x:left,y:top,r:right,b:bottom},path};
 }
 const prepare=(items,close)=>items.map(item=>{
  const {box,path}=outline(item.p,close);
  return {...item,box,path};
 });
 const widths={motorway:29,motorway_link:18,trunk:28,trunk_link:18,primary:26,secondary:23,tertiary:21,residential:18,unclassified:18,living_street:15,service:12,pedestrian:12,footway:6,path:5,cycleway:7,steps:5};
 // Only the legacy canvas renderer needs road and stream paths. Routing
 // and the 3D street map use the coordinates and bounds directly.
 const openPath=item=>{
  const {box}=outline(item.p,false,false);
  let path;
  return {...item,box,get path(){return path??=outline(item.p,false).path}};
 };
 const roads=d.roads.filter(r=>widths[r.type]).map(r=>Object.assign(openPath(r),{
  width:widths[r.type],drive:!['footway','path','cycleway','steps','pedestrian'].includes(r.type),
 })).sort((a,b)=>Number(a.layer)-Number(b.layer));
 const buildings=prepare(d.buildings,true),areas=prepare(d.areas,true),water=prepare(d.water,true),streams=d.streams.map(openPath);
 let coast=d.coast.map(p=>p.slice());while(coast.length>1){let joined=false;outer:for(let i=0;i<coast.length;i++)for(let j=i+1;j<coast.length;j++){let a=coast[i],b=coast[j];const eq=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])<1;if(eq(a.at(-1),b[0]))a=a.concat(b.slice(1));else if(eq(b.at(-1),a[0]))a=b.concat(a.slice(1));else if(eq(a.at(-1),b.at(-1)))a=a.concat(b.reverse().slice(1));else if(eq(a[0],b[0]))a=b.reverse().concat(a.slice(1));else continue;coast[i]=a;coast.splice(j,1);joined=true;break outer}if(!joined)break}
 // OpenStreetMap coastlines keep the sea on their right. Extend both ends
 // straight out to a frame well beyond the map, then follow that frame
 // clockwise from the last point back to the first to enclose the water.
 function seaEdge(points){
  const {box}=outline(points,false,false),margin=4000;
  const left=min(0,box.x)-margin,top=min(0,box.y)-margin,right=max(W,box.r)+margin,bottom=max(H,box.b)+margin;
  const corners=[[left,top],[right,top],[right,bottom],[left,bottom]];
  const turn=(a,b,c)=>Math.sign((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]));
  const crosses=(a,b,c,d)=>turn(a,b,c)*turn(a,b,d)<0&&turn(c,d,a)*turn(c,d,b)<0;
  // Sides run clockwise: north, east, south, west. Take the shortest way out
  // that does not cut back across the shore.
  function exit(end,taken){
   const [x,y]=end;
   const ways=[[x,top],[right,y],[x,bottom],[left,y]].map((point,side)=>({side,point,
    along:[x,y,-x,-y][side],length:Math.abs(point[0]-x)+Math.abs(point[1]-y)}));
   ways.sort((a,b)=>a.length-b.length);
   return ways.find(({point})=>!(taken&&crosses(end,point,...taken))&&
    !points.some((p,i)=>i&&crosses(end,point,points[i-1],p)))||ways[0];
  }
  const from=exit(points.at(-1)),to=exit(points[0],[points.at(-1),from.point]),edge=[from.point];
  let turns=(to.side-from.side+4)%4;
  if(!turns&&to.along<from.along)turns=4;
  for(let i=1;i<=turns;i++)edge.push(corners[(from.side+i)%4]);
  edge.push(to.point);
  return edge;
 }
 // Southbound coasts, like Fall River's, keep their original westward closure.
 const coastWater=coast.map(p=>{let a=p.slice();if(a[0][1]>a.at(-1)[1])a.push(...seaEdge(a));else a.push([-7000,a.at(-1)[1]],[-7000,a[0][1]]);const {path,box}=outline(a,true);return{p:a,coastPoints:p.length,path,box}});
 const waterAll=[...water,...coastWater];const hit=document.createElement('canvas').getContext('2d');
 // Keep the original order for roads at equal distances. Prefix sums
 // give each cell a slice of one shared array, including empty cells.
 function grid(items,size,margin){
  const cols=Math.ceil(W/size),rows=Math.ceil(H/size);
  const offsets=new Uint32Array(cols*rows+1);
  function visit(box,add){
   const left=Math.max(0,Math.floor((box.x-margin)/size));
   const right=Math.min(cols-1,Math.floor((box.r+margin)/size));
   const top=Math.max(0,Math.floor((box.y-margin)/size));
   const bottom=Math.min(rows-1,Math.floor((box.b+margin)/size));
   for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++)add(y*cols+x);
  }
  const count=i=>offsets[i]++;
  for(const item of items)visit(item.box,count);
  for(let i=1;i<offsets.length;i++)offsets[i]+=offsets[i-1];
  // Count backwards from cumulative ends to obtain the starting offsets.
  const ids=new Uint32Array(offsets.at(-1));
  for(let i=items.length-1;i>=0;i--)visit(items[i].box,k=>{ids[--offsets[k]]=i});
  return {index:(x,y)=>Math.floor(y/size)*cols+Math.floor(x/size),offsets,ids};
 }
 const pad=.01,blocks=grid(buildings,32,pad);
 // A water polygon can have thousands of vertices. Its fill is constant in
 // cells untouched by any boundary. Mark even the implicit closing segment
 // and allow for Canvas rounding coordinates to floats on cell boundaries.
 const cell=16,waterCols=Math.ceil(W/cell),waterRows=Math.ceil(H/cell);
 const waterCells=new Uint8Array(waterCols*waterRows),shore=1,dry=2,wet=3;
 for(const {p} of waterAll){
  for(let i=0,j=p.length-1;i<p.length;j=i++){
   const [ax,ay]=p[j],[bx,by]=p[i];
   const left=Math.max(0,Math.floor((Math.min(ax,bx)-pad)/cell));
   const right=Math.min(waterCols-1,Math.floor((Math.max(ax,bx)+pad)/cell));
   const top=Math.max(0,Math.floor((Math.min(ay,by)-pad)/cell));
   const bottom=Math.min(waterRows-1,Math.floor((Math.max(ay,by)+pad)/cell));
   for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++)waterCells[y*waterCols+x]=shore;
  }
 }
 const waterGrid=grid(waterAll,128,0);
 function inWater(x,y){
  const i=Math.floor(y/cell)*waterCols+Math.floor(x/cell),state=waterCells[i];
  if(state===dry||state===wet)return state===wet;
  let inside=false;
  const k=waterGrid.index(x,y);
  for(let j=waterGrid.offsets[k];j<waterGrid.offsets[k+1];j++){
   const w=waterAll[waterGrid.ids[j]];
   if(x>=w.box.x&&x<=w.box.r&&y>=w.box.y&&y<=w.box.b&&hit.isPointInPath(w.path,x,y)){inside=true;break}
  }
  if(state!==shore)waterCells[i]=inside?wet:dry;
  return inside;
 }
 const tunnels=roads.filter(r=>r.tunnel!=='no'),bridges=roads.filter(r=>r.bridge!=='no');
 const bridgeMargin=30,crossings=grid(bridges,128,bridgeMargin);
 const visible=(o,v)=>!v||o.box.r>v.x&&o.box.x<v.r&&o.box.b>v.y&&o.box.y<v.b;
 function projectRoad(x,y,r,hit={distance:Infinity}){
  const points=r.p;
  let best=hit.distance,bestX,bestY,bestDx,bestDy;
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i],dx=b[0]-a[0],dy=b[1]-a[1];
   const t=max(0,min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1)));
   const px=a[0]+dx*t,py=a[1]+dy*t;
   const ox=px-x,oy=py-y;
   // Distance cannot be smaller than either axis separation.
   if(ox>best||ox< -best||oy>best||oy< -best)continue;
   const dist=Math.hypot(ox,oy);
   if(dist<best){best=dist;bestX=px;bestY=py;bestDx=dx;bestDy=dy}
  }
  if(best<hit.distance){
   hit.distance=best;hit.x=bestX;hit.y=bestY;hit.dx=bestDx;hit.dy=bestDy;hit.r=r;
  }
  return hit;
 }
 // Compute the heading once, after the road and segment are chosen.
 function roadResult(hit){
  if(!hit.r)return hit;
  return {distance:hit.distance,x:hit.x,y:hit.y,angle:Math.atan2(hit.dy,hit.dx),r:hit.r};
 }
 // A road within reach of a point must intersect its expanded cell.
 // Fall back to the full map when no nearby road meets the filters.
 const reach=48,streets=grid(roads,128,reach);
 function nearestRoad(x,y,drive=false,named=false){
  function find(start,end,ids,limit){
   const best={distance:Infinity};
   for(let j=start;j<end;j++){
    const r=roads[ids?ids[j]:j];
    if(drive&&!r.drive||named&&!r.name)continue;
    const d=Math.min(limit,best.distance);
    if(x<r.box.x-d||x>r.box.r+d||y<r.box.y-d||y>r.box.b+d)continue;
    projectRoad(x,y,r,best);
   }
   return best;
  }
  if(x>=0&&y>=0&&x<W&&y<H){
   const i=streets.index(x,y);
   const near=find(streets.offsets[i],streets.offsets[i+1],streets.ids,reach);
   if(near.distance<=reach)return roadResult(near);
  }
  return roadResult(find(0,roads.length,null,Infinity));
 }
 // Light can cross water and the driving boundary. Share only the indexed
 // building test and its tunnel clearance with movement.
 function inBuilding(x,y){
  if(x<0||y<0||x>=W||y>=H)return false;
  const i=blocks.index(x,y);
  for(let j=blocks.offsets[i];j<blocks.offsets[i+1];j++){
   const b=buildings[blocks.ids[j]],box=b.box;
   if(x<box.x-pad||x>box.r+pad||y<box.y-pad||y>box.b+pad)continue;
   if(hit.isPointInPath(b.path,x,y))return !tunnels.some(r=>projectRoad(x,y,r).distance<r.width/2);
  }
  return false;
 }
 function blocked(x,y){
  if(x<20||y<20||x>W-20||y>H-20)return true;
  if(inBuilding(x,y))return true;
  // Bridge clearance varies inside a cell, so only cache the water fill.
  if(!inWater(x,y))return false;
  const k=crossings.index(x,y);
  for(let j=crossings.offsets[k];j<crossings.offsets[k+1];j++){
   const r=bridges[crossings.ids[j]];
   if(x>r.box.x-bridgeMargin&&x<r.box.r+bridgeMargin&&y>r.box.y-bridgeMargin&&y<r.box.b+bridgeMargin&&
      projectRoad(x,y,r).distance<r.width/2+3)return false;
  }
  return true;
 }
 function safePoint(x,y){if(!blocked(x,y))return{x,y};let r=nearestRoad(x,y);if(!blocked(r.x,r.y))return{x:r.x,y:r.y};for(let rad=10;rad<200;rad+=10)for(let a=0;a<6.3;a+=.4){let px=x+Math.cos(a)*rad,py=y+Math.sin(a)*rad;if(!blocked(px,py))return{x:px,y:py}}return{x,y}}
 function draw(c,v=null,detail=true){c.fillStyle='#829078';c.fillRect(v?v.x:0,v?v.y:0,v?v.r-v.x:W,v?v.b-v.y:H);for(const a of areas){if(!visible(a,v))continue;c.fillStyle=a.type==='pitch'?'#62825c':'#52794f';c.fill(a.path);if(detail){c.strokeStyle='#9cab7a';c.lineWidth=2;c.stroke(a.path)}}for(const w of waterAll){if(!visible(w,v))continue;c.fillStyle='#366e71';c.fill(w.path);c.strokeStyle='#a6b39a';c.lineWidth=4;c.stroke(w.path)}for(const s of streams){if(!visible(s,v)||s.tunnel!=='no')continue;c.strokeStyle='#397772';c.lineWidth=s.type==='river'?13:7;c.stroke(s.path)}
 for(const r of roads){if(!visible(r,v))continue;c.lineCap='round';c.lineJoin='round';c.strokeStyle=r.bridge!=='no'?'#c4bca2':'#b4b19e';c.lineWidth=r.width+(r.drive?9:3);c.stroke(r.path)}
 for(const r of roads){if(!visible(r,v))continue;c.strokeStyle=r.drive?'#555f5c':'#bfb89a';c.lineWidth=r.width;c.stroke(r.path);if(detail&&r.drive&&r.width>18){c.strokeStyle='#d1c491';c.setLineDash([12,15]);c.lineWidth=1;c.stroke(r.path);c.setLineDash([])}}
 for(let i=0;i<buildings.length;i++){let b=buildings[i];if(!visible(b,v))continue;if(detail){c.save();c.translate(4,6);c.fillStyle='#172b2545';c.fill(b.path);c.restore()}let large=(b.box.r-b.box.x)*(b.box.b-b.box.y)>5000;c.fillStyle=large?'#8e725b':['#a09a84','#b09f85','#939788','#a38a74'][i%4];c.fill(b.path);c.strokeStyle=large?'#645548':'#6e7567';c.lineWidth=detail?2:1;c.stroke(b.path);if(detail&&b.box.r-b.box.x>16&&b.box.b-b.box.y>16){let x=(b.box.x+b.box.r)/2,y=(b.box.y+b.box.b)/2;if(hit.isPointInPath(b.path,x,y)){c.fillStyle='#626d63';c.fillRect(x-3,y-3,6,6)}}}
 if(detail){const used=new Set();for(const r of roads){if(!visible(r,v)||!r.name||used.has(r.name)||!r.drive||r.type==='service')continue;const segs=r.p.map((p,i)=>i?{a:r.p[i-1],b:p,len:Math.hypot(p[0]-r.p[i-1][0],p[1]-r.p[i-1][1])}:null).filter(Boolean).sort((a,b)=>b.len-a.len);let s=segs[0];if(!s||s.len<65)continue;let x=(s.a[0]+s.b[0])/2,y=(s.a[1]+s.b[1])/2;if(v&&(x<v.x||x>v.r||y<v.y||y>v.b))continue;used.add(r.name);let a=Math.atan2(s.b[1]-s.a[1],s.b[0]-s.a[0]);if(a>Math.PI/2||a< -Math.PI/2)a+=Math.PI;c.save();c.translate(x,y);c.rotate(a);c.font='600 8px sans-serif';c.textAlign='center';c.fillStyle='#ebe9d0';c.strokeStyle='#4b5750';c.lineWidth=3;c.strokeText(r.name.toUpperCase(),0,-r.width/2-7);c.fillText(r.name.toUpperCase(),0,-r.width/2-7);c.restore()}}}
 let map;
 function overview(){
  if(!map){
   const canvas=document.createElement('canvas');canvas.width=700;canvas.height=Math.round(700*H/W);
   const mc=canvas.getContext('2d');mc.scale(700/W,700/W);draw(mc,null,false);
   map=canvas;
  }
  return map;
 }
 const driving=roads.filter(r=>r.drive&&!r.type.includes('motorway')&&r.p.length>1);
 function routePoint(route,t){const p=route.p;let total=0;const lens=[];for(let i=1;i<p.length;i++){let l=Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]);lens.push(l);total+=l}let dist=((t%total)+total)%total;for(let i=0;i<lens.length;i++){if(dist<=lens[i]){let f=dist/(lens[i]||1),a=p[i],b=p[i+1],angle=Math.atan2(b[1]-a[1],b[0]-a[0]);return{x:a[0]+(b[0]-a[0])*f,y:a[1]+(b[1]-a[1])*f,angle}}dist-=lens[i]}return{x:p[0][0],y:p[0][1],angle:0}}
 return{W,H,roads,buildings,areas,waterAll,streams,draw,get map(){return overview()},blocked,inBuilding,safePoint,nearestRoad,routePoint,driving,data:d};
});
// Some callers preload a map. The game normally waits for the selected city.
if(window.CITY_DATA)window.Geo=window.createGeography(window.CITY_DATA);

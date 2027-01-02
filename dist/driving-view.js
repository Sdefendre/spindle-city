// Canvas driving display and navigation map using the city's roads and live actors.
import {reliefLayer} from './navigation-terrain.js';
import {speedValue} from './settings-core.js';

const S=1/1.5,INV_S=1.5,CELL_SIZE=256,MAX_SPAN_CELLS=16,TILE_SIZE=256,MAX_TILES=32;
const EMPTY_DASH=[];

// Reusable scratch buffers for zero-allocation per-frame projection and sorting.
const geoCache=new WeakMap();
const displayCtxCache=new WeakMap();
let roadSegBuf=new Float64Array(256*12);
const carCornerX=new Float64Array(4);
const carCornerBotY=new Float64Array(4);
const carCornerTopY=new Float64Array(4);
const actorPool=[];
const actorList=[];

function ensureRoadSegCapacity(needed){
 if(needed<=roadSegBuf.length)return;
 let cap=roadSegBuf.length;
 while(cap<needed)cap*=2;
 roadSegBuf=new Float64Array(cap);
}

function computeBox(points){
 let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;
 for(let i=0;i<points.length;i++){
  const px=points[i][0],py=points[i][1];
  if(px<x)x=px;
  if(py<y)y=py;
  if(px>r)r=px;
  if(py>b)b=py;
 }
 return {x,y,r,b};
}

function getBox(item){
 const b=item.box;
 if(b&&Number.isFinite(b.x)&&Number.isFinite(b.y)&&Number.isFinite(b.r)&&Number.isFinite(b.b))return b;
 return item.p?.length?computeBox(item.p):{x:Infinity,y:Infinity,r:-Infinity,b:-Infinity};
}

// Compute twice the signed area in screen/map coordinates (+x right, +y down).
// Positive means clockwise; flipping negative polygons ensures consistent nonzero winding when batched.
function signedArea2(points){
 const n=points.length;
 if(n<3)return 0;
 let area=0;
 for(let i=0,j=n-1;i<n;j=i++)area+=points[j][0]*points[i][1]-points[i][0]*points[j][1];
 return area;
}

function createSpatialIndex(items,cellSize=CELL_SIZE){
 const n=items.length;
 const boxes=new Array(n);
 let allMinX=Infinity,allMinY=Infinity,allMaxX=-Infinity,allMaxY=-Infinity;
 for(let i=0;i<n;i++){
  const box=getBox(items[i]);
  boxes[i]=box;
  if(box.x<allMinX)allMinX=box.x;
  if(box.y<allMinY)allMinY=box.y;
  if(box.r>allMaxX)allMaxX=box.r;
  if(box.b>allMaxY)allMaxY=box.b;
 }
 const large=[];
 if(n<=32||!Number.isFinite(allMinX)){
  for(let i=0;i<n;i++)if(Number.isFinite(boxes[i].x))large.push(i);
  return {
   n,boxes,large,cells:null,cols:0,rows:0,gx0:0,gy0:0,invCell:0,
   marks:null,stamp:0,out:[],
   bounds:{x:allMinX,y:allMinY,r:allMaxX,b:allMaxY},
  };
 }
 let step=cellSize;
 const spanX=allMaxX-allMinX,spanY=allMaxY-allMinY;
 const maxCells=Math.max(4096,n*4);
 if((Math.ceil(spanX/step)+1)*(Math.ceil(spanY/step)+1)>maxCells){
  step=Math.max(step,Math.ceil(Math.max(spanX,spanY)/64)||step);
 }
 const invCell=1/step;
 let gx0=Infinity,gy0=Infinity,gx1=-Infinity,gy1=-Infinity;
 const isLarge=new Uint8Array(n);
 for(let i=0;i<n;i++){
  const box=boxes[i];
  if(!Number.isFinite(box.x)){isLarge[i]=1;continue}
  const c0=Math.floor(box.x*invCell),c1=Math.floor(box.r*invCell);
  const r0=Math.floor(box.y*invCell),r1=Math.floor(box.b*invCell);
  if((c1-c0+1)*(r1-r0+1)>MAX_SPAN_CELLS){
   isLarge[i]=1;
   large.push(i);
  }else{
   if(c0<gx0)gx0=c0;
   if(c1>gx1)gx1=c1;
   if(r0<gy0)gy0=r0;
   if(r1>gy1)gy1=r1;
  }
 }
 let cols=0,rows=0,cells=null;
 if(gx0<=gx1&&gy0<=gy1){
  cols=gx1-gx0+1;
  rows=gy1-gy0+1;
  if(cols*rows>maxCells){
   // Extreme coordinate outlier: fall back to a compact list without a huge grid.
   cols=0;rows=0;large.length=0;
   for(let i=0;i<n;i++)if(Number.isFinite(boxes[i].x))large.push(i);
  }else{
   cells=new Array(cols*rows);
   for(let i=0;i<n;i++){
    if(isLarge[i])continue;
    const box=boxes[i];
    const c0=Math.floor(box.x*invCell)-gx0,c1=Math.floor(box.r*invCell)-gx0;
    const r0=Math.floor(box.y*invCell)-gy0,r1=Math.floor(box.b*invCell)-gy0;
    for(let gy=r0;gy<=r1;gy++){
     const rowOff=gy*cols;
     for(let gx=c0;gx<=c1;gx++){
      const k=rowOff+gx;
      let cell=cells[k];
      if(!cell)cells[k]=cell=[];
      cell.push(i);
     }
    }
   }
  }
 }
 return {
  n,boxes,large,cells,cols,rows,gx0,gy0,invCell,
  marks:cells?new Uint32Array(n):null,stamp:0,out:[],
  bounds:{x:allMinX,y:allMinY,r:allMaxX,b:allMaxY},
 };
}

function querySpatialIndex(index,minX,minY,maxX,maxY,out=index.out){
 out.length=0;
 const {n,bounds}=index;
 if(!n||maxX<bounds.x||minX>bounds.r||maxY<bounds.y||minY>bounds.b)return out;
 if(minX<=bounds.x&&maxX>=bounds.r&&minY<=bounds.y&&maxY>=bounds.b){
  for(let i=0;i<n;i++)out.push(i);
  return out;
 }
 const {boxes,cells,cols,rows,gx0,gy0,invCell,large}=index;
 if(cells){
  const c0=Math.max(0,Math.floor(minX*invCell)-gx0);
  const c1=Math.min(cols-1,Math.floor(maxX*invCell)-gx0);
  const r0=Math.max(0,Math.floor(minY*invCell)-gy0);
  const r1=Math.min(rows-1,Math.floor(maxY*invCell)-gy0);
  if(c0<=c1&&r0<=r1){
   const marks=index.marks;
   let stamp=index.stamp+1;
   if(stamp>=0xffffffff){marks.fill(0);stamp=1}
   index.stamp=stamp;
   for(let gy=r0;gy<=r1;gy++){
    const rowOff=gy*cols;
    for(let gx=c0;gx<=c1;gx++){
     const cell=cells[rowOff+gx];
     if(!cell)continue;
     for(let k=0;k<cell.length;k++){
      const idx=cell[k];
      if(marks[idx]===stamp)continue;
      marks[idx]=stamp;
      const box=boxes[idx];
      if(box.r>=minX&&box.x<=maxX&&box.b>=minY&&box.y<=maxY)out.push(idx);
     }
    }
   }
  }
 }
 for(let k=0;k<large.length;k++){
  const idx=large[k],box=boxes[idx];
  if(box.r>=minX&&box.x<=maxX&&box.b>=minY&&box.y<=maxY)out.push(idx);
 }
 return out;
}

function getGeoIndex(Geo){
 const roads=Geo.roads||[],buildings=Geo.buildings||[],areas=Geo.areas||[],waterAll=Geo.waterAll||[];
 const cached=geoCache.get(Geo);
 if(cached&&
  cached.roads===roads&&cached.roadsLen===roads.length&&
  cached.buildings===buildings&&cached.buildingsLen===buildings.length&&
  cached.areas===areas&&cached.areasLen===areas.length&&
  cached.waterAll===waterAll&&cached.waterLen===waterAll.length){
  return cached;
 }

 const layerSet=new Set(),widthSet=new Set();
 let maxRoadWidth=0;
 const driveRoads=[];
 for(let i=0;i<roads.length;i++){
  const r=roads[i];
  const layer=Number(r.layer)||0;
  const width=Number(r.width)||0;
  layerSet.add(layer);
  widthSet.add(width);
  if(width>maxRoadWidth)maxRoadWidth=width;
  if(r.drive&&r.p?.length>1)driveRoads.push(r);
 }
 // Preserve layer stacking for bridges/overpasses in the driving display even on unsorted inputs.
 driveRoads.sort((a,b)=>(Number(a.layer)||0)-(Number(b.layer)||0));
 const driveLayers=new Int32Array(driveRoads.length);
 for(let i=0;i<driveRoads.length;i++)driveLayers[i]=Number(driveRoads[i].layer)||0;

 const layers=[...layerSet].sort((a,b)=>a-b);
 const widths=[...widthSet].sort((a,b)=>a-b);
 const layerToIdx=new Map(layers.map((v,i)=>[v,i]));
 const widthToIdx=new Map(widths.map((v,i)=>[v,i]));
 const roadLayerIdx=new Uint16Array(roads.length);
 const roadWidthIdx=new Uint16Array(roads.length);
 for(let i=0;i<roads.length;i++){
  roadLayerIdx[i]=layerToIdx.get(Number(roads[i].layer)||0);
  roadWidthIdx[i]=widthToIdx.get(Number(roads[i].width)||0);
 }
 const roadBuckets=Array.from({length:layers.length*widths.length},()=>[]);
 const layerTouched=new Uint8Array(layers.length);

 const buildingFlip=new Uint8Array(buildings.length);
 for(let i=0;i<buildings.length;i++){
  const p=buildings[i].p;
  if(p?.length>=3&&signedArea2(p)<0)buildingFlip[i]=1;
 }
 const areaFlip=new Uint8Array(areas.length);
 for(let i=0;i<areas.length;i++){
  const p=areas[i].p;
  if(p?.length>=3&&signedArea2(p)<0)areaFlip[i]=1;
 }
 const waterBoxes=waterAll.map(getBox);

 const entry={
  roads,roadsLen:roads.length,
  buildings,buildingsLen:buildings.length,
  areas,areasLen:areas.length,
  waterAll,waterLen:waterAll.length,
  waterBoxes,
  areasIndex:createSpatialIndex(areas,CELL_SIZE),
  roadsIndex:createSpatialIndex(roads,CELL_SIZE),
  buildingsIndex:createSpatialIndex(buildings,CELL_SIZE),
  driveRoads,driveLayers,
  driveRoadsIndex:createSpatialIndex(driveRoads,CELL_SIZE),
  layers,widths,roadLayerIdx,roadWidthIdx,roadBuckets,layerTouched,maxRoadWidth,
  buildingFlip,areaFlip,
  fullBase:null,
  tileMaps:new Map(),nightTiles:new Map(),
  tileLru:new Set(),
 };
 geoCache.set(Geo,entry);
 return entry;
}

function getDisplayContextState(c,w,h,compact,night){
 let state=displayCtxCache.get(c);
 if(!state){
  state={h:-1,w:-1,compact:null,bg:null,dash:[0,0],fonts:null};
  displayCtxCache.set(c,state);
 }
 if(state.h!==h||!state.bg||state.night!==night){
  state.night=night;
  const bg=c.createLinearGradient(0,0,0,h);
  bg.addColorStop(0,night?'#0c151e':'#f7f8f9');
  bg.addColorStop(1,night?'#202d3d':'#dce0e4');
  state.bg=bg;
 }
 if(state.w!==w){
  state.w=w;
  state.dash=[w*.018,w*.018];
 }
 if(state.h!==h||state.compact!==compact||!state.fonts){
  state.h=h;
  state.compact=compact;
  state.fonts={
   speed:`500 ${Math.round(h*(compact?.18:.14))}px -apple-system,Arial`,
   units:`500 ${Math.max(10,h*.029)}px -apple-system,Arial`,
   gear:`600 ${Math.max(11,h*.031)}px -apple-system,Arial`,
   assist:`600 ${Math.max(10,h*.025)}px -apple-system,Arial`,
   road:`500 ${Math.max(10,h*.025)}px -apple-system,Arial`,
  };
 }
 return state;
}

function flushDrivingRoadLayer(c,segCount,compact,dash,night){
 if(!segCount)return;
 const end=segCount*12;
 // All road quads share clockwise screen winding regardless of travel direction,
 // so one batched fill per layer is solidly filled with zero winding cancellation.
 c.beginPath();
 for(let o=0;o<end;o+=12){
  c.moveTo(roadSegBuf[o],roadSegBuf[o+1]);
  c.lineTo(roadSegBuf[o+2],roadSegBuf[o+3]);
  c.lineTo(roadSegBuf[o+4],roadSegBuf[o+5]);
  c.lineTo(roadSegBuf[o+6],roadSegBuf[o+7]);
  c.closePath();
 }
 c.fillStyle=night?'#304052':'#c9cdd1';
 c.fill();

 c.beginPath();
 for(let o=0;o<end;o+=12){
  c.moveTo(roadSegBuf[o],roadSegBuf[o+1]);
  c.lineTo(roadSegBuf[o+2],roadSegBuf[o+3]);
  c.moveTo(roadSegBuf[o+6],roadSegBuf[o+7]);
  c.lineTo(roadSegBuf[o+4],roadSegBuf[o+5]);
 }
 c.strokeStyle=night?'#647689':'#b6bbc1';
 c.lineWidth=1.4;
 c.stroke();

 c.beginPath();
 for(let o=0;o<end;o+=12){
  c.moveTo(roadSegBuf[o+8],roadSegBuf[o+9]);
  c.lineTo(roadSegBuf[o+10],roadSegBuf[o+11]);
 }
 c.strokeStyle=night?'#9fb9ce':'#fafbfc';
 c.lineWidth=compact?1:2;
 c.setLineDash(dash);
 c.stroke();
 c.setLineDash(EMPTY_DASH);
}

export function drawDrivingDisplay(c,w,h,{player,cars=[],people=[],Geo,route=null,speed=0,units='mph',assist=false,road='',compact=false,labels=true,night=false}={}){
 if(!(w>0&&h>0))return;
 const ctxState=getDisplayContextState(c,w,h,compact,night);
 c.fillStyle=ctxState.bg;
 c.fillRect(0,0,w,h);
 if(!player||!Geo)return;

 const px=player.x,py=player.y,heading=player.heading;
 const sin=Math.sin(heading),cos=Math.cos(heading),cx=w*.5,base=h*.79,wScale=w*.055;
 // Project all actors and road corners relative to the same terrain under the car.
 const elev=typeof Geo.elevation==='function'?Geo.elevation:null;
 const baseHeight=elev?elev(px,py):0;

 const geoIdx=getGeoIndex(Geo);
 const driveRoads=geoIdx.driveRoads,driveLayers=geoIdx.driveLayers;
 const nearIndices=querySpatialIndex(geoIdx.driveRoadsIndex,px-190,py-190,px+190,py+190);
 if(nearIndices.length>1){
  let minL=driveLayers[nearIndices[0]],maxL=minL;
  for(let i=1;i<nearIndices.length;i++){
   const l=driveLayers[nearIndices[i]];
   if(l<minL)minL=l;
   if(l>maxL)maxL=l;
  }
  if(minL!==maxL)nearIndices.sort((a,b)=>a-b);
 }

 let segCount=0,curLayer=0,hasLayer=false;
 for(let ri=0;ri<nearIndices.length;ri++){
  const idx=nearIndices[ri];
  const r=driveRoads[idx],pts=r.p,layer=driveLayers[idx];
  if(hasLayer&&layer!==curLayer){
   flushDrivingRoadLayer(c,segCount,compact,ctxState.dash,night);
   segCount=0;
  }
  curLayer=layer;hasLayer=true;
  const half=r.width*S*.5;
  let awx=pts[0][0],awy=pts[0][1];
  let adx=(awx-px)*S,adz=(awy-py)*S;
  let aR=-adx*cos+adz*sin,aF=adx*sin+adz*cos;
  let hasPrevCenter=false,prevAx=0,prevAy=0;

  for(let i=1;i<pts.length;i++){
   const bwx=pts[i][0],bwy=pts[i][1];
   const bdx=(bwx-px)*S,bdz=(bwy-py)*S;
   const bR=-bdx*cos+bdz*sin,bF=bdx*sin+bdz*cos;
   const minF=aF<bF?aF:bF,maxF=aF>bF?aF:bF;
   if(maxF>=-12&&minF<=125){
    // Exact conservative horizontal frustum test: |right| <= (1 + max(-8, f) * 0.032) / 0.11.
    const farF=maxF+half;
    const limR=(1+(farF>-8?farF:-8)*.032)/.11+half+1;
    const minR=aR<bR?aR:bR,maxR=aR>bR?aR:bR;
    if(minR<=limR&&maxR>=-limR){
     const dx=bR-aR,dz=bF-aF,len=Math.hypot(dx,dz)||1,nx=-dz/len*half,nz=dx/len*half;
     const c0R=aR+nx,c0F=aF+nz,c1R=bR+nx,c1F=bF+nz,c2R=bR-nx,c2F=bF-nz,c3R=aR-nx,c3F=aF-nz;
     const s0=wScale/(1+(c0F>-8?c0F:-8)*.032);
     const s1=wScale/(1+(c1F>-8?c1F:-8)*.032);
     const s2=wScale/(1+(c2F>-8?c2F:-8)*.032);
     const s3=wScale/(1+(c3F>-8?c3F:-8)*.032);
     const x0=cx+c0R*s0,x1=cx+c1R*s1,x2=cx+c2R*s2,x3=cx+c3R*s3;
     if(!((x0<-4&&x1<-4&&x2<-4&&x3<-4)||(x0>w+4&&x1>w+4&&x2>w+4&&x3>w+4))){
      const h0=elev?elev(px+(c0F*sin-c0R*cos)*INV_S,py+(c0F*cos+c0R*sin)*INV_S)-baseHeight:0;
      const h1=elev?elev(px+(c1F*sin-c1R*cos)*INV_S,py+(c1F*cos+c1R*sin)*INV_S)-baseHeight:0;
      const h2=elev?elev(px+(c2F*sin-c2R*cos)*INV_S,py+(c2F*cos+c2R*sin)*INV_S)-baseHeight:0;
      const h3=elev?elev(px+(c3F*sin-c3R*cos)*INV_S,py+(c3F*cos+c3R*sin)*INV_S)-baseHeight:0;
      const y0=base-c0F*s0*.58-h0*s0;
      const y1=base-c1F*s1*.58-h1*s1;
      const y2=base-c2F*s2*.58-h2*s2;
      const y3=base-c3F*s3*.58-h3*s3;
      if(!((y0<-4&&y1<-4&&y2<-4&&y3<-4)||(y0>h+4&&y1>h+4&&y2>h+4&&y3>h+4))){
       let ax,ay;
       if(hasPrevCenter){
        ax=prevAx;ay=prevAy;
       }else{
        const sa=wScale/(1+(aF>-8?aF:-8)*.032);
        const ha=elev?elev(awx,awy)-baseHeight:0;
        ax=cx+aR*sa;
        ay=base-aF*sa*.58-ha*sa;
       }
       const sb=wScale/(1+(bF>-8?bF:-8)*.032);
       const hb=elev?elev(bwx,bwy)-baseHeight:0;
       const bx=cx+bR*sb,by=base-bF*sb*.58-hb*sb;
       const off=segCount*12;
       ensureRoadSegCapacity(off+12);
       roadSegBuf[off]=x0;roadSegBuf[off+1]=y0;
       roadSegBuf[off+2]=x1;roadSegBuf[off+3]=y1;
       roadSegBuf[off+4]=x2;roadSegBuf[off+5]=y2;
       roadSegBuf[off+6]=x3;roadSegBuf[off+7]=y3;
       roadSegBuf[off+8]=ax;roadSegBuf[off+9]=ay;
       roadSegBuf[off+10]=bx;roadSegBuf[off+11]=by;
       segCount++;
       prevAx=bx;prevAy=by;hasPrevCenter=true;
       awx=bwx;awy=bwy;aR=bR;aF=bF;
       continue;
      }
     }
    }
   }
   hasPrevCenter=false;
   awx=bwx;awy=bwy;aR=bR;aF=bF;
  }
 }
 flushDrivingRoadLayer(c,segCount,compact,ctxState.dash,night);

 if(route?.points?.length){
  const rPts=route.points,start=Math.max(0,(route.index||0)-1);
  let count=0,joined=false;
  const project=(wx,wy)=>{
   const dx=(wx-px)*S,dz=(wy-py)*S,forward=dx*sin+dz*cos,right=-dx*cos+dz*sin;
   const scale=wScale/(1+forward*.032);
   const hDelta=elev?elev(wx,wy)-baseHeight:0;
   const sx=cx+right*scale,sy=base-forward*scale*.58-hDelta*scale;
   if(joined)c.lineTo(sx,sy);else c.moveTo(sx,sy);
   joined=true;count++;
  };
  c.beginPath();
  // Clip each segment to the view. Both ends of a long street can lie outside it.
  for(let i=start+1;i<rPts.length;i++){
   const a=rPts[i-1],b=rPts[i],ax=a.x,ay=a.y??a.z,bx=b.x-ax,by=(b.y??b.z)-ay;
   const from=((ax-px)*sin+(ay-py)*cos)*S,span=(bx*sin+by*cos)*S;
   const t0=(-8-from)/span,t1=(120-from)/span;
   const enter=span?Math.max(0,Math.min(t0,t1)):0,leave=span?Math.min(1,Math.max(t0,t1)):1;
   if(enter>=leave||!span&&(from<=-8||from>=120)){joined=false;continue}
   if(enter>0)joined=false;
   if(!joined)project(ax+bx*enter,ay+by*enter);
   project(ax+bx*leave,ay+by*leave);
   if(leave<1)joined=false;
  }
  if(count>=2){
   c.strokeStyle=assist?'#3e9bff66':'#a8b5c366';
   c.lineWidth=w*.055;
   c.stroke();
   c.strokeStyle=assist?'#147bf3':'#8e9aa7';
   c.lineWidth=w*.009;
   c.stroke();
  }
 }else{
  const s1=wScale/(1+42*.032);
  const h1=elev?elev(px+42*sin*INV_S,py+42*cos*INV_S)-baseHeight:0;
  c.beginPath();
  c.moveTo(cx,base);
  c.lineTo(cx,base-42*s1*.58-h1*s1);
  c.strokeStyle=assist?'#3e9bff55':'#b7bdc344';
  c.lineWidth=w*.055;
  c.stroke();
 }

 let flash=-1;
 const drawCar=(right,forward,wx,wy,carHeading,own,police)=>{
  const angle=carHeading-heading,ca=Math.cos(angle),sa=Math.sin(angle);
  // A positive turn points left on screen, matching right=-dx*cos+dz*sin below.
  const wCa=.94*ca,wSa=.94*sa,lCa=2.36*ca,lSa=2.36*sa;
  for(let k=0;k<4;k++){
   const sx=k===1||k===2?-1:1,sz=k>=2?1:-1;
   const rk=right+sx*wCa-sz*lSa,fk=forward+sx*wSa+sz*lCa;
   const sk=wScale/(1+(fk>-8?fk:-8)*.032);
   const hk=elev?elev(px+(fk*sin-rk*cos)*INV_S,py+(fk*cos+rk*sin)*INV_S)-baseHeight:0;
   const baseY=base-fk*sk*.58-hk*sk;
   carCornerX[k]=cx+rk*sk;
   carCornerBotY[k]=baseY-.12*sk;
   carCornerTopY[k]=baseY-1.3*sk;
  }
  c.fillStyle=own?'#9a9fa5':'#a6adb5';
  for(let i=0;i<4;i++){
   const j=(i+1)&3;
   c.beginPath();
   c.moveTo(carCornerX[i],carCornerBotY[i]);
   c.lineTo(carCornerX[j],carCornerBotY[j]);
   c.lineTo(carCornerX[j],carCornerTopY[j]);
   c.lineTo(carCornerX[i],carCornerTopY[i]);
   c.closePath();
   c.fill();
  }
  c.beginPath();
  c.moveTo(carCornerX[0],carCornerTopY[0]);
  c.lineTo(carCornerX[1],carCornerTopY[1]);
  c.lineTo(carCornerX[2],carCornerTopY[2]);
  c.lineTo(carCornerX[3],carCornerTopY[3]);
  c.closePath();
  if(own)c.fillStyle='#f8f9fb';
  else if(police){
   if(flash<0)flash=Math.floor(performance.now()/250)%2;
   c.fillStyle=flash?'#e82127':'#1f5fff';
  }else c.fillStyle='#b9c0c8';
  c.fill();
  c.strokeStyle=own?'#7a8189':'#9ca5af';
  c.lineWidth=1;
  c.stroke();

  const qs=wScale/(1+(forward>-8?forward:-8)*.032);
  const qh=elev&&!own?elev(wx,wy)-baseHeight:0;
  const qx=cx+right*qs,qy=base-forward*qs*.58-qh*qs;
  c.save();
  c.translate(qx,qy-1.15*qs);
  c.rotate(-angle*.5);
  c.fillStyle=own?'#26313e':'#7a8795';
  c.fillRect(-qs*.65,-qs*.7,qs*1.3,qs*1.5);
  c.restore();
 };

 actorList.length=0;
 let poolUsed=0;
 for(let i=0;i<cars.length;i++){
  const car=cars[i];
  if(car.ego)continue;
  const wx=car.x,wy=car.y??car.z;
  const dx=(wx-px)*S,dz=(wy-py)*S;
  const forward=dx*sin+dz*cos;
  if(forward<=-9||forward>=100)continue;
  const right=-dx*cos+dz*sin;
  const limR=(1+(forward>-8?forward:-8)*.032)/.11+3.5;
  if(Math.abs(right)>=45||Math.abs(right)>limR)continue;
  let slot=actorPool[poolUsed];
  if(!slot)actorPool[poolUsed]=slot={car:null,right:0,forward:0,wx:0,wy:0};
  slot.car=car;slot.right=right;slot.forward=forward;slot.wx=wx;slot.wy=wy;
  actorList.push(slot);
  poolUsed++;
 }
 if(actorList.length>1)actorList.sort((a,b)=>b.forward-a.forward);
 for(let i=0;i<actorList.length;i++){
  const a=actorList[i];
  drawCar(a.right,a.forward,a.wx,a.wy,a.car.heading,false,!!a.car.police);
 }

 let peopleStyleSet=false;
 for(let i=0;i<people.length;i++){
  const person=people[i],wx=person.x,wy=person.y??person.z;
  const dx=(wx-px)*S,dz=(wy-py)*S,forward=dx*sin+dz*cos;
  if(forward<0||forward>65)continue;
  const right=-dx*cos+dz*sin;
  const limR=(1+forward*.032)/.11+1;
  if(Math.abs(right)>25||Math.abs(right)>limR)continue;
  const qs=wScale/(1+forward*.032);
  const qh=elev?elev(wx,wy)-baseHeight:0;
  const qx=cx+right*qs,qy=base-forward*qs*.58-qh*qs;
  if(!peopleStyleSet){c.fillStyle=night?'#e1c1a3':'#5f6873';peopleStyleSet=true}
  c.beginPath();
  c.arc(qx,qy-qs*1.55,qs*.15,0,7);
  c.fill();
  c.fillRect(qx-qs*.13,qy-qs*1.4,qs*.26,qs*.8);
 }

 drawCar(0,0,px,py,heading,true,false);
 if(!labels)return;

 const fonts=ctxState.fonts;
 c.fillStyle='#171a20';c.font=fonts.speed;c.fillText(String(speedValue(speed,units)),w*.045,h*.17);
 c.fillStyle='#676d75';c.font=fonts.units;c.fillText(units.toUpperCase(),w*.05,h*.215);
 c.fillStyle='#636a74';c.font=fonts.gear;c.fillText(Math.abs(speed)<.05?'P':speed<0?'R':'D',w*.05,h*.285);
 c.fillStyle=assist?'#147bf3':'#737a83';c.font=fonts.assist;c.textAlign='right';c.fillText(assist?'AUTO DRIVE':'MANUAL',w*.95,h*.075);c.textAlign='left';
 c.fillStyle='#575f68';c.font=fonts.road;c.textAlign='center';c.fillText(road||'City Drive',w*.5,h*.95);c.textAlign='left';
}

function createOffscreenCanvas(w,h){
 if(typeof document==='undefined'||typeof document.createElement!=='function')return null;
 const canvas=document.createElement('canvas');
 if(!canvas)return null;
 canvas.width=Math.max(1,Math.ceil(w));
 canvas.height=Math.max(1,Math.ceil(h));
 const ctx=typeof canvas.getContext==='function'?canvas.getContext('2d'):null;
 return ctx?{canvas,ctx}:null;
}

function traceRoadBucket(c,roads,boxes,bucket,ox,oy,scale,cMinX,cMinY,cMaxX,cMaxY){
 c.beginPath();
 for(let bi=0;bi<bucket.length;bi++){
  const idx=bucket[bi],p=roads[idx].p,n=p.length;
  if(n<2)continue;
  const box=boxes[idx];
  if(n===2||(box.x>=cMinX&&box.r<=cMaxX&&box.y>=cMinY&&box.b<=cMaxY)){
   c.moveTo(ox+p[0][0]*scale,oy+p[0][1]*scale);
   for(let j=1;j<n;j++)c.lineTo(ox+p[j][0]*scale,oy+p[j][1]*scale);
  }else{
   let last=-2,ax=p[0][0],ay=p[0][1];
   for(let j=1;j<n;j++){
    const bx=p[j][0],by=p[j][1];
    if((ax>bx?ax:bx)>=cMinX&&(ax<bx?ax:bx)<=cMaxX&&(ay>by?ay:by)>=cMinY&&(ay<by?ay:by)<=cMaxY){
     if(last!==j-1)c.moveTo(ox+ax*scale,oy+ay*scale);
     c.lineTo(ox+bx*scale,oy+by*scale);
     last=j;
    }
    ax=bx;ay=by;
   }
  }
 }
}

function renderStaticMap(c,geoIdx,Geo,w,h,ox,oy,scale,includeRelief,night=false){
 c.fillStyle=night?'#1c2b38':'#e8ebed';
 c.fillRect(0,0,w,h);
 if(includeRelief&&Geo.elevation){
  Geo.relief ??= reliefLayer(Geo);
  if(Geo.relief)c.drawImage(Geo.relief,ox,oy,Geo.W*scale,Geo.H*scale);
 }

 const invScale=1/scale;
 const minX=-ox*invScale,maxX=(w-ox)*invScale,minY=-oy*invScale,maxY=(h-oy)*invScale;

 // Water polygons: AABB-culled before vertex tracing.
 const waterAll=geoIdx.waterAll,waterBoxes=geoIdx.waterBoxes;
 let waterStyled=false;
 for(let i=0;i<waterAll.length;i++){
  const box=waterBoxes[i];
  if(box.r<minX||box.x>maxX||box.b<minY||box.y>maxY)continue;
  const p=waterAll[i].p;
  if(!p||p.length<3)continue;
  if(!waterStyled){c.fillStyle=night?'#0c4169':'#c0d8eb';waterStyled=true}
  c.beginPath();
  c.moveTo(ox+p[0][0]*scale,oy+p[0][1]*scale);
  for(let j=1;j<p.length;j++)c.lineTo(ox+p[j][0]*scale,oy+p[j][1]*scale);
  c.closePath();
  c.fill();
 }

 // Parks and open areas: spatially culled and batched with normalized CW winding.
 const areaIndices=querySpatialIndex(geoIdx.areasIndex,minX,minY,maxX,maxY);
 if(areaIndices.length){
  const areas=geoIdx.areas,areaFlip=geoIdx.areaFlip;
  c.beginPath();
  for(let i=0;i<areaIndices.length;i++){
   const idx=areaIndices[i],p=areas[idx].p,n=p.length;
   if(n<3)continue;
   if(areaFlip[idx]){
    c.moveTo(ox+p[n-1][0]*scale,oy+p[n-1][1]*scale);
    for(let j=n-2;j>=0;j--)c.lineTo(ox+p[j][0]*scale,oy+p[j][1]*scale);
   }else{
    c.moveTo(ox+p[0][0]*scale,oy+p[0][1]*scale);
    for(let j=1;j<n;j++)c.lineTo(ox+p[j][0]*scale,oy+p[j][1]*scale);
   }
   c.closePath();
  }
  c.fillStyle=night?'#18443d':'#d4e2d0';
  c.fill();
 }

 // Roads: spatially queried with half-stroke padding, batched by (layer, width).
 const roadPad=geoIdx.maxRoadWidth*.5+2*invScale;
 const roadIndices=querySpatialIndex(geoIdx.roadsIndex,minX-roadPad,minY-roadPad,maxX+roadPad,maxY+roadPad);
 if(roadIndices.length){
  const {roads,widths,layers,roadLayerIdx,roadWidthIdx,roadBuckets,layerTouched}=geoIdx;
  const roadBoxes=geoIdx.roadsIndex.boxes;
  const widthCount=widths.length,layerCount=layers.length;
  for(let i=0;i<roadIndices.length;i++){
   const idx=roadIndices[i],li=roadLayerIdx[idx],wi=roadWidthIdx[idx];
   layerTouched[li]=1;
   roadBuckets[li*widthCount+wi].push(idx);
  }
  for(let li=0;li<layerCount;li++){
   if(!layerTouched[li])continue;
   layerTouched[li]=0;
   const baseOff=li*widthCount;
   let activeWidths=0,onlyWi=0;
   for(let wi=0;wi<widthCount;wi++){
    if(roadBuckets[baseOff+wi].length){activeWidths++;onlyWi=wi}
   }
   if(activeWidths===1){
    const width=widths[onlyWi],bucket=roadBuckets[baseOff+onlyWi];
    const pad=width*.5+2*invScale;
    traceRoadBucket(c,roads,roadBoxes,bucket,ox,oy,scale,minX-pad,minY-pad,maxX+pad,maxY+pad);
    c.strokeStyle=night?'#324459':'#ccd1d5';
    c.lineWidth=Math.max(1,width*scale+2);
    c.stroke();
    c.strokeStyle=night?'#62778b':'#fff';
    c.lineWidth=Math.max(.7,width*scale);
    c.stroke();
    bucket.length=0;
   }else{
    c.strokeStyle=night?'#324459':'#ccd1d5';
    for(let wi=0;wi<widthCount;wi++){
     const bucket=roadBuckets[baseOff+wi];
     if(!bucket.length)continue;
     const width=widths[wi],pad=width*.5+2*invScale;
     traceRoadBucket(c,roads,roadBoxes,bucket,ox,oy,scale,minX-pad,minY-pad,maxX+pad,maxY+pad);
     c.lineWidth=Math.max(1,width*scale+2);
     c.stroke();
    }
    c.strokeStyle=night?'#62778b':'#fff';
    for(let wi=0;wi<widthCount;wi++){
     const bucket=roadBuckets[baseOff+wi];
     if(!bucket.length)continue;
     const width=widths[wi],pad=width*.5+2*invScale;
     traceRoadBucket(c,roads,roadBoxes,bucket,ox,oy,scale,minX-pad,minY-pad,maxX+pad,maxY+pad);
     c.lineWidth=Math.max(.7,width*scale);
     c.stroke();
     bucket.length=0;
    }
   }
  }
 }

 // Buildings: spatially culled and batched into one CW-normalized fill pass.
 const bldIndices=querySpatialIndex(geoIdx.buildingsIndex,minX,minY,maxX,maxY);
 if(bldIndices.length){
  const buildings=geoIdx.buildings,buildingFlip=geoIdx.buildingFlip;
  c.beginPath();
  for(let i=0;i<bldIndices.length;i++){
   const idx=bldIndices[i],p=buildings[idx].p,n=p.length;
   if(n<3)continue;
   if(buildingFlip[idx]){
    c.moveTo(ox+p[n-1][0]*scale,oy+p[n-1][1]*scale);
    for(let j=n-2;j>=0;j--)c.lineTo(ox+p[j][0]*scale,oy+p[j][1]*scale);
   }else{
    c.moveTo(ox+p[0][0]*scale,oy+p[0][1]*scale);
    for(let j=1;j<n;j++)c.lineTo(ox+p[j][0]*scale,oy+p[j][1]*scale);
   }
   c.closePath();
  }
  c.fillStyle=night?'#293a4a':'#d5d8dc';
  c.fill();
 }
}

function drawStaticCachedFull(c,geoIdx,Geo,w,h,ox,oy,scale){
 if(typeof c.drawImage!=='function')return false;
 const elev=Geo.elevation||null;
 if(elev)Geo.relief ??= reliefLayer(Geo);
 const relief=Geo.relief||null;
 let base=geoIdx.fullBase;
 const cw=Math.max(1,Math.ceil(w)),ch=Math.max(1,Math.ceil(h));
 if(!base||base.w!==cw||base.h!==ch||base.elevation!==elev||base.relief!==relief){
  if(!base){
   const surface=createOffscreenCanvas(cw,ch);
   if(!surface)return false;
   base={canvas:surface.canvas,ctx:surface.ctx,w:cw,h:ch,elevation:elev,relief};
   geoIdx.fullBase=base;
  }else{
   if(base.w!==cw||base.h!==ch){
    base.canvas.width=cw;
    base.canvas.height=ch;
    base.w=cw;
    base.h=ch;
   }
   base.elevation=elev;
   base.relief=relief;
  }
  renderStaticMap(base.ctx,geoIdx,Geo,w,h,ox,oy,scale,true);
 }
 c.drawImage(base.canvas,0,0);
 return true;
}

function drawStaticCachedTiles(c,geoIdx,Geo,w,h,ox,oy,scale,night){
 if(typeof c.drawImage!=='function')return false;
 const snapOx=Math.round(ox),snapOy=Math.round(oy);
 const tx0=Math.floor(-snapOx/TILE_SIZE),tx1=Math.floor((w-1-snapOx)/TILE_SIZE);
 const ty0=Math.floor(-snapOy/TILE_SIZE),ty1=Math.floor((h-1-snapOy)/TILE_SIZE);
 if((tx1-tx0+1)*(ty1-ty0+1)>MAX_TILES)return false;

 // Day and night share the same eviction budget, never the same pixels.
 const tiles=night?geoIdx.nightTiles:geoIdx.tileMaps;
 let scaleMap=tiles.get(scale);
 if(!scaleMap){scaleMap=new Map();tiles.set(scale,scaleMap)}
 const lru=geoIdx.tileLru;

 for(let ty=ty0;ty<=ty1;ty++){
  const dy=snapOy+ty*TILE_SIZE;
  for(let tx=tx0;tx<=tx1;tx++){
   const key=(tx+0x100000)*0x200000+(ty+0x100000);
   let tile=scaleMap.get(key);
   if(tile){
    lru.delete(tile);
    lru.add(tile);
   }else{
    if(lru.size>=MAX_TILES){
     tile=lru.values().next().value;
     lru.delete(tile);
     tile.map.delete(tile.key);
     tile.map=scaleMap;
     tile.key=key;
    }else{
     const surface=createOffscreenCanvas(TILE_SIZE,TILE_SIZE);
     if(!surface)return false;
     tile={canvas:surface.canvas,ctx:surface.ctx,map:scaleMap,key};
    }
    renderStaticMap(tile.ctx,geoIdx,Geo,TILE_SIZE,TILE_SIZE,-tx*TILE_SIZE,-ty*TILE_SIZE,scale,false,night);
    scaleMap.set(key,tile);
    lru.add(tile);
   }
   c.drawImage(tile.canvas,snapOx+tx*TILE_SIZE,dy);
  }
 }
 return true;
}

// Other modules (missions, waypoints) draw on top of the street map through these hooks.
// Each receives (ctx, {ox,oy,scale,w,h,full}) where screen = o + map * scale.
export const navOverlays=new Set();
export function drawNavigation(c,w,h,{player,Geo,places=[],found=new Set(),route=null,full=false,police=[],markerScale=1,night=false}={}){
 if(!(w>0&&h>0))return;
 if(!Geo||!player){c.fillStyle='#e8ebed';c.fillRect(0,0,w,h);return}
 const range=full?Math.max(Geo.W,Geo.H*w/h):520,scale=w/range;
 const ox=full?(w-Geo.W*scale)/2:w/2-player.x*scale,oy=full?(h-Geo.H*scale)/2:h/2-player.y*scale;
 const geoIdx=getGeoIndex(Geo);

 const drewCached=full
  ?drawStaticCachedFull(c,geoIdx,Geo,w,h,ox,oy,scale)
  :drawStaticCachedTiles(c,geoIdx,Geo,w,h,ox,oy,scale,night);
 if(!drewCached)renderStaticMap(c,geoIdx,Geo,w,h,ox,oy,scale,full,night);

 if(route?.points?.length){
  const pts=route.points;
  c.beginPath();
  c.moveTo(ox+pts[0].x*scale,oy+pts[0].y*scale);
  for(let i=1;i<pts.length;i++)c.lineTo(ox+pts[i].x*scale,oy+pts[i].y*scale);
  c.strokeStyle=night?'#45beff':'#1878ec';
  c.lineWidth=Math.max(2,w*.007);
  c.stroke();
 }

 const placeR=full?4:2.5;
 if(full&&places.length)c.font='500 10px -apple-system,Arial';
 for(let i=0;i<places.length;i++){
  const p=places[i],x=ox+p.x*scale,y=oy+p.y*scale;
  if(!full&&(x<-placeR||y<-placeR||x>w+placeR||y>h+placeR))continue;
  c.fillStyle=found.has(p.name)?'#71867a':night?'#ffd690':'#303841';
  c.beginPath();
  c.arc(x,y,placeR,0,7);
  c.fill();
  if(full)c.fillText(p.name,Math.max(4,Math.min(w-160,x+7)),y-7);
 }

 if(police.length){
  const flash=Math.floor(performance.now()/250)%2,r=full?6:4.5;
  for(let i=0;i<police.length;i++){
   const p=police[i],px=ox+p.x*scale,py=oy+p.y*scale;
   if(px<-6||py<-6||px>w+6||py>h+6)continue;
   c.beginPath();c.arc(px,py,r+1.5,0,7);c.fillStyle='#fff';c.fill();
   c.beginPath();c.moveTo(px,py);c.arc(px,py,r,Math.PI*.5,Math.PI*1.5);c.closePath();c.fillStyle=flash?'#e82127':'#1f5fff';c.fill();
   c.beginPath();c.moveTo(px,py);c.arc(px,py,r,Math.PI*1.5,Math.PI*2.5);c.closePath();c.fillStyle=flash?'#1f5fff':'#e82127';c.fill();
  }
 }

 for(const f of navOverlays){try{f(c,{ox,oy,scale,w,h,full})}catch(e){console.error('map overlay',e)}}

 const x=ox+player.x*scale,y=oy+player.y*scale;
 c.save();c.translate(x,y);c.rotate(-player.heading);
 if(markerScale!==1)c.scale(markerScale,markerScale);
 c.beginPath();c.moveTo(0,8);c.lineTo(-5,-6);c.lineTo(5,-6);c.closePath();
 c.fillStyle=night?'#34dcff':'#147bf3';c.fill();c.strokeStyle='#fff';c.lineWidth=2;c.stroke();c.restore();
}

// Only the Pages copy uses this representation. Coordinates are expressed
// in tenths on the source grid. Encode signed residuals as 5-bit groups, with
// the sixth bit indicating another group, in a URL-safe ASCII alphabet.
const digits='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const pathLayers=['roads','buildings','upper','areas','water'];

function writeDelta(out,diff){
 let n=diff<0?-2*diff-1:2*diff;
 while(n>=32){out.push(digits[(n&31)|32]);n>>>=5}
 out.push(digits[n]);
}

// This self-contained decoder is embedded in the generated classic script.
function expand(map,starts,coordinates,fourthCorners,layers,digits){
 const codes=new Uint8Array(128).fill(255);
 for(let i=0;i<digits.length;i++)codes[digits.charCodeAt(i)]=i;
 function stream(text){
  let cursor=0;
  return {
   delta(){
    let n=0,shift=0,group;
    do{
     group=codes[text.charCodeAt(cursor++)];
     if(!(group<64)||shift>25)throw Error('Invalid map coordinates');
     n|=(group&31)<<shift;
     shift+=5;
    }while(group>=32);
    return (n>>>1)^-(n&1);
   },
   get done(){return cursor===text.length},
  };
 }
 const first=stream(starts),next=stream(coordinates),corners=stream(fourthCorners);
 let x=0,y=0;
 for(const name of layers){
  const road=name==='roads',footprint=name==='buildings'||name==='upper';
  const [order,shapes]=map[name];
  const rows=shapes.map(()=>0);
  map[name]=order.map(id=>{
   const record={},row=rows[id]++;
   for(const [key,values] of shapes[id])record[key]=values[row];
   const path=new Array(record.p);
   const quad=footprint&&path.length===4;
   let dx=0,dy=0;
   for(let i=0;i<path.length;i++){
    const corner=quad&&i===3,priorX=x,priorY=y;
    const reader=corner?corners:i?next:first;
    const step=corner?-1:road&&i>1?1:0;
    x+=step*dx+reader.delta();
    y+=step*dy+reader.delta();
    if(road||(quad&&i===1)){dx=x-priorX;dy=y-priorY;}
    path[i]=[x/10,y/10];
   }
   record.p=path;
   return record;
  });
 }
 if(map.trees)map.trees=map.trees.map(size=>{
  x+=next.delta();y+=next.delta();
  return [x/10,y/10,size];
 });
 if(!first.done||!next.done||!corners.done)throw Error('Unused map coordinates');
 return map;
}

// Recreate the omitted vertices on the finished paths. Both coordinate
// streams omit these points, so they never advance the shared cursor.
function restoreClosedPaths(map,closedPaths){
 for(const [name,flags] of closedPaths){
  for(let i=0;i<flags.length;i++){
   if(flags[i]!=='1')continue;
   const path=map[name][i].p;
   path.push(path[0].slice());
  }
 }
 return map;
}

function encodeRoadIds(roads){
 const stream=[],suffixes=[];
 let prior=0,encoded=false;
 for(const [i,road] of roads.entries()){
  const match=typeof road.id==='string'&&/^(0|[1-9]\d*)(-\d+)?$/.exec(road.id);
  const number=match?Number(match[1]):NaN,diff=number-prior;
  // Leave unsupported IDs in their original fields and out of the predictor.
  if(!Number.isSafeInteger(number)||diff< -0x20000000||diff>0x1fffffff){
   stream.push('.');
   continue;
  }
  writeDelta(stream,diff);
  prior=number;
  encoded=true;
  if(match[2])suffixes.push([i,match[2]]);
  road.id='';
 }
 return encoded?[stream.join(''),suffixes]:null;
}

function restoreRoadIds(map,stream,suffixes,digits){
 let prior=0,cursor=0;
 for(const road of map.roads){
  if(stream[cursor]==='.'){cursor++;continue}
  let n=0,shift=0,group;
  do{
   group=digits.indexOf(stream[cursor++]);
   if(group<0||shift>25)throw Error('Invalid map road IDs');
   n|=(group&31)<<shift;
   shift+=5;
  }while(group>=32);
  prior+=(n>>>1)^-(n&1);
  road.id=String(prior);
 }
 if(cursor!==stream.length)throw Error('Unused map road IDs');
 for(const [i,suffix] of suffixes)map.roads[i].id+=suffix;
 return map;
}

export function compactCityMap(source){
 const match=/^window\.((?:BOSTON|CITY|NEW_BEDFORD)_DATA)=([\s\S]+);\s*$/.exec(source);
 if(!match)throw Error('Expected a generated city map');
 const [,mapKey,json]=match;
 const map=JSON.parse(json);
 const roadIds=mapKey==='BOSTON_DATA'?encodeRoadIds(map.roads):null;
 const layers=pathLayers.filter(name=>name!=='upper'||Object.hasOwn(map,name));
 // Feature-to-feature jumps and within-feature steps have different ranges.
 const starts=[],encoded=[],fourthCorners=[],closedPaths=[];
 function write(out,value,prior){
  const scaled=Math.round(value*10);
  if(!Object.is(scaled/10,value)||Math.abs(scaled)>1e7)throw Error('Coordinate outside the map grid');
  writeDelta(out,scaled-prior);
  return scaled;
 }
 let x=0,y=0;
 // Group like records by their ordered keys. Keep a separate order column
 // so repeated metadata compresses well without reordering any features.
 for(const name of layers){
  const ids=new Map(),shapes=[],order=[],closedRows=[];
  const road=name==='roads',footprint=name==='buildings'||name==='upper';
  // Boston has only one closed polygon. Keep its existing compact asset.
  const shortenPolygons=!road&&mapKey!=='BOSTON_DATA';
  for(const record of map[name]){
   const path=record.p,first=path[0],last=path.at(-1);
   const closed=shortenPolygons&&path.length>1&&first?.length===2&&last?.length===2&&
    Object.is(first[0],last[0])&&Object.is(first[1],last[1]);
   const count=closed?path.length-1:path.length;
   const quad=footprint&&count===4;
   if(shortenPolygons)closedRows.push(closed?'1':'0');
   let dx=0,dy=0;
   for(let i=0;i<count;i++){
    const point=path[i];
    if(point.length!==2)throw Error('Expected a 2D map path');
    const corner=quad&&i===3,priorX=x,priorY=y;
    // A four-corner footprint often has parallel opposite sides. Encode the
    // error of reversing the first edge in its own stream.
    const out=corner?fourthCorners:i?encoded:starts;
    // Road points often follow the preceding step.
    const step=corner?-1:road&&i>1?1:0;
    x=write(out,point[0],x+step*dx);
    y=write(out,point[1],y+step*dy);
    if(road||(quad&&i===1)){dx=x-priorX;dy=y-priorY;}
   }
   record.p=count;
   const keys=Object.keys(record),key=JSON.stringify(keys);
   if(!ids.has(key)){
    ids.set(key,shapes.length);
    shapes.push(keys.map(k=>[k,[]]));
   }
   const id=ids.get(key);
   order.push(id);
   for(const [k,values] of shapes[id])values.push(record[k]);
  }
  if(closedRows.includes('1'))closedPaths.push([name,closedRows.join('')]);
  map[name]=[order,shapes];
 }
 if(map.trees)map.trees=map.trees.map(point=>{
  if(point.length!==3)throw Error('Expected a scaled tree');
  x=write(encoded,point[0],x);y=write(encoded,point[1],y);
  return point[2];
 });
 const args=[map,starts.join(''),encoded.join(''),fourthCorners.join(''),layers,digits].map(v=>JSON.stringify(v)).join(',');
 const expanded='('+expand.toString()+')('+args+')';
 let decoded=closedPaths.length?'('+restoreClosedPaths.toString()+')('+expanded+','+JSON.stringify(closedPaths)+')':expanded;
 if(roadIds){
  const idArgs=[...roadIds,digits].map(v=>JSON.stringify(v)).join(',');
  decoded='('+restoreRoadIds.toString()+')('+decoded+','+idArgs+')';
 }
 return 'window.'+mapKey+'='+decoded+';\n';
}

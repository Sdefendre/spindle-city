// Only the Pages copy uses this representation. Coordinates are expressed
// in tenths on the source grid. Encode signed residuals as 5-bit groups, with
// the sixth bit indicating another group, in a URL-safe ASCII alphabet.
const digits='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const pathLayers=['roads','buildings','upper','areas','water'];

// This self-contained decoder is embedded in the generated classic script.
function expand(map,starts,coordinates,layers,digits){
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
 const first=stream(starts),next=stream(coordinates);
 let x=0,y=0;
 for(const name of layers){
  const road=name==='roads';
  const [order,shapes]=map[name];
  const rows=shapes.map(()=>0);
  map[name]=order.map(id=>{
   const record={},row=rows[id]++;
   for(const [key,values] of shapes[id])record[key]=values[row];
   const path=new Array(record.p);
   let dx=0,dy=0;
   for(let i=0;i<path.length;i++){
    const priorX=x,priorY=y,reader=i?next:first;
    const predict=road&&i>1;
    x+=(predict?dx:0)+reader.delta();
    y+=(predict?dy:0)+reader.delta();
    if(road){dx=x-priorX;dy=y-priorY;}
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
 if(!first.done||!next.done)throw Error('Unused map coordinates');
 return map;
}

export function compactCityMap(source){
 const match=/^window\.((?:BOSTON|CITY|NEW_BEDFORD)_DATA)=([\s\S]+);\s*$/.exec(source);
 if(!match)throw Error('Expected a generated city map');
 const [,mapKey,json]=match;
 const map=JSON.parse(json);
 const layers=pathLayers.filter(name=>name!=='upper'||Object.hasOwn(map,name));
 // Feature-to-feature jumps and within-feature steps have different ranges.
 const starts=[],encoded=[];
 function write(out,value,prior){
  const scaled=Math.round(value*10);
  if(!Object.is(scaled/10,value)||Math.abs(scaled)>1e7)throw Error('Coordinate outside the map grid');
  const diff=scaled-prior;
  let n=diff<0?-2*diff-1:2*diff;
  while(n>=32){out.push(digits[(n&31)|32]);n>>>=5}
  out.push(digits[n]);
  return scaled;
 }
 let x=0,y=0;
 // Group like records by their ordered keys. Keep a separate order column
 // so repeated metadata compresses well without reordering any features.
 for(const name of layers){
  const ids=new Map(),shapes=[],order=[];
  const road=name==='roads';
  for(const record of map[name]){
   let dx=0,dy=0;
   for(const [i,point] of record.p.entries()){
    if(point.length!==2)throw Error('Expected a 2D map path');
    const priorX=x,priorY=y,out=i?encoded:starts;
    // Road points often follow the preceding step. Store its signed error.
    const predict=road&&i>1;
    x=write(out,point[0],x+(predict?dx:0));
    y=write(out,point[1],y+(predict?dy:0));
    if(road){dx=x-priorX;dy=y-priorY;}
   }
   record.p=record.p.length;
   const keys=Object.keys(record),key=JSON.stringify(keys);
   if(!ids.has(key)){
    ids.set(key,shapes.length);
    shapes.push(keys.map(k=>[k,[]]));
   }
   const id=ids.get(key);
   order.push(id);
   for(const [k,values] of shapes[id])values.push(record[k]);
  }
  map[name]=[order,shapes];
 }
 if(map.trees)map.trees=map.trees.map(point=>{
  if(point.length!==3)throw Error('Expected a scaled tree');
  x=write(encoded,point[0],x);y=write(encoded,point[1],y);
  return point[2];
 });
 const args=[map,starts.join(''),encoded.join(''),layers,digits].map(v=>JSON.stringify(v)).join(',');
 return 'window.'+mapKey+'=('+expand.toString()+')('+args+');\n';
}

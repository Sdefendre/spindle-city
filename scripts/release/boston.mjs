// Only the Pages copy uses this representation. Coordinates are expressed
// in tenths on the source grid. Store signed deltas as 5-bit groups, with
// the sixth bit indicating another group, in a URL-safe ASCII alphabet.
const digits='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const layers=['roads','buildings','upper','areas','water'];

// This self-contained decoder is embedded in the generated classic script.
function expand(map,coordinates,layers,digits){
 let cursor=0,x=0,y=0;
 function delta(){
  let n=0,shift=0,group;
  do{
   group=digits.indexOf(coordinates[cursor++]);
   if(group<0||shift>25)throw Error('Invalid map coordinates');
   n|=(group&31)<<shift;
   shift+=5;
  }while(group>=32);
  return (n>>>1)^-(n&1);
 }
 for(const name of layers){
  const [order,shapes]=map[name];
  const next=shapes.map(()=>0);
  map[name]=order.map(id=>{
   const record={},row=next[id]++;
   for(const [key,values] of shapes[id])record[key]=values[row];
   const path=new Array(record.p);
   for(let i=0;i<path.length;i++){
    x+=delta();y+=delta();
    path[i]=[x/10,y/10];
   }
   record.p=path;
   return record;
  });
 }
 if(map.trees)map.trees=map.trees.map(size=>{
  x+=delta();y+=delta();
  return [x/10,y/10,size];
 });
 if(cursor!==coordinates.length)throw Error('Unused map coordinates');
 return map;
}

export function compactBoston(source){
 const match=/^window\.BOSTON_DATA=([\s\S]+);\s*$/.exec(source);
 if(!match)throw Error('Expected the generated Boston map');
 const map=JSON.parse(match[1]);
 const encoded=[];
 function write(value,prior){
  const scaled=Math.round(value*10);
  if(!Object.is(scaled/10,value)||Math.abs(scaled)>1e7)throw Error('Coordinate outside the Boston grid');
  const diff=scaled-prior;
  let n=diff<0?-2*diff-1:2*diff;
  while(n>=32){encoded.push(digits[(n&31)|32]);n>>>=5}
  encoded.push(digits[n]);
  return scaled;
 }
 let x=0,y=0;
 // Group like records by their ordered keys. Keep a separate order column
 // so repeated metadata compresses well without reordering any features.
 for(const name of layers){
  const ids=new Map(),shapes=[],order=[];
  for(const record of map[name]){
   for(const point of record.p){
    if(point.length!==2)throw Error('Expected 2D Boston paths');
    x=write(point[0],x);y=write(point[1],y);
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
  if(point.length!==3)throw Error('Expected a scaled Boston tree');
  x=write(point[0],x);y=write(point[1],y);
  return point[2];
 });
 const args=[map,encoded.join(''),layers,digits].map(v=>JSON.stringify(v)).join(',');
 return 'window.BOSTON_DATA=('+expand.toString()+')('+args+');\n';
}

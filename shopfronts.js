import * as T from './vendor/three.module.js';

// Fictional storefronts only. A single opaque atlas serves both cities.
const shops=[
 ['TIDEWATER BOOKS','#193730'],['HARBOR COFFEE','#582f22'],
 ['MILL DISTRICT PRESS','#203142'],['Atlas Barber Shop','#492321'],
 ['Wharf & Willow','#29372b'],['COMMON THREAD','#263e44'],
 ['Seabird Bakery','#5b3923'],['BAY STATE OPTICAL','#213044']
];

export function shopMaterial(){
 const canvas=document.createElement('canvas');
 canvas.width=1024;canvas.height=128*shops.length;
 const ctx=canvas.getContext('2d');
 ctx.textAlign='center';ctx.textBaseline='middle';
 shops.forEach(([name,color],i)=>{
  const y=i*128;
  ctx.fillStyle=color;ctx.fillRect(0,y,1024,128);
  ctx.fillStyle='#d6bc87';
  for(const dy of [11,115])ctx.fillRect(20,y+dy,984,2);
  ctx.font=i%2?'bold 72px Georgia, serif':'bold 64px system-ui, sans-serif';
  ctx.fillStyle='#f6ead1';ctx.fillText(name,512,y+65,902);
 });
 const map=new T.CanvasTexture(canvas);
 map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
 return new T.MeshStandardMaterial({map,roughness:.74});
}

export function fasciaPanel(edge,center,index){
 const half=Math.min(2.45,edge.len*.42);
 // Ensure the text reads left to right regardless of footprint winding.
 const dir=edge.dx*edge.nz-edge.dz*edge.nx>0?1:-1;
 const row=index%shops.length;
 const lo=1-(row+.97)/shops.length,hi=1-(row+.03)/shops.length;
 return {left:center-dir*half,right:center+dir*half,lo,hi};
}

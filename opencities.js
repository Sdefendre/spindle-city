import * as T from './vendor/three.module.js';

// Keep the window cost independent of floor count. Four bays share a tiling
// material, with a separate mask for lit rooms driven by the game's clock.
function facade(tower,glass){
 const canvas=document.createElement('canvas'),lights=document.createElement('canvas');
 canvas.width=canvas.height=lights.width=lights.height=512;
 const c=canvas.getContext('2d'),l=lights.getContext('2d');
 c.fillStyle=tower?'#9daab1':'#eee1d5';c.fillRect(0,0,512,512);
 if(!tower){
  for(let y=0;y<512;y+=8)for(let x=-(y%16);x<512;x+=24){
   c.fillStyle='rgba(120,75,61,'+(.08+.18*(1+Math.sin(x*123+y*31)))+')';
   c.fillRect(x,y,23,7);
  }
 }
 for(let i=0;i<4;i++){
  const x=i%2*256,y=i>1?256:0,w=tower?244:130,h=tower?218:165,u=x+128-w/2,v=y+128-h/2;
  const rect=(color,a,b,width,height)=>{c.fillStyle=color;c.fillRect(a,b,width,height)};
  rect('#eeebda',u-7,v-8,w+14,h+16);
  rect('#2e363d',u-2,v-2,w+4,h+4);
  const reflection=c.createLinearGradient(u,v,u+w/3,v+h);
  reflection.addColorStop(0,'#a9c9df');reflection.addColorStop(.6,'#58778e');reflection.addColorStop(1,'#253644');
  rect(reflection,u+3,v+3,w-6,h-6);
  if(i!==1)rect('#192d3d80',u+3,v+3,w-6,h*(.18+i*.1));
  rect('#333a40',x+126,v,4,h);
  if(!tower){
   rect('#353a40',u,y+126,w,5);
   rect('#fff4df',u-11,v+h+4,w+22,8);
   rect('#4f3a3860',u-10,v+h+12,w+20,5);
  }
  if(i===1||i===2){
   l.fillStyle=i===1?'#ffc284':'#8197a6';
   l.fillRect(u+4,v+4,w/2-7,h-8);l.fillRect(x+131,v+4,w/2-7,h-8);
  }
 }
 function tile(image){
  const t=new T.CanvasTexture(image);
  t.wrapS=t.wrapT=T.RepeatWrapping;t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;
  return t;
 }
 const material=new T.MeshStandardMaterial({map:tile(canvas),emissiveMap:tile(lights),emissive:0xffffff,
  vertexColors:true,roughness:tower?.33:.78,metalness:tower?.26:.05,side:T.DoubleSide});
 material.onBeforeRender=()=>{material.emissiveIntensity=glass.emissiveIntensity*.65};
 return material;
}

// Align the Beacon Street portico with the south face of the central wing.
function stateHouse(x,z,{landmarkBox,landmarkColumn,tri,stone}){
 const a=.196,c=Math.cos(a),s=Math.sin(a);
 const point=(u,y,v)=>[x+c*u+s*(v+5.5),y,z-s*u+c*(v+5.5)];
 const box=(u,y,v,w,h,d,col)=>landmarkBox(w,h,d,col,...point(u,y,v),a);
 const ivory='#f5ebd3',sand='#c9baa3';
 for(let i=0;i<10;i++)box(0,.18+i*.36,19-i*.52,32-i*.33,.39,1.25,sand);
 box(0,1.8,12,30,3.6,5,ivory);
 for(let i=0;i<8;i++){
  const u=3.75*(i-3.5);
  box(u,4,13.8,1.65,.8,1.65,sand);
  landmarkColumn(.64,15,ivory,...point(u,11.5,13.8));
  box(u,19,13.8,1.7,1,1.7,ivory);
 }
 box(0,20.25,12.5,30,1.5,5,ivory);
 box(0,21.35,12.5,31,.7,6,sand);
 for(const [width,y,peak,depth,col] of [[15.5,21.7,27,15.5,ivory],[13,22.2,26.4,15.6,sand]]){
  tri(stone,point(-width,y,depth),point(width,y,depth),point(0,peak,depth),new T.Color(col));
 }
}

// Build in the same spatial batches as the rest of the city. Raised sections
// contribute to the silhouette but are absent from the ground collision grid.
export function addOpenCity(data,{mat,b,edges,pt,tri,quad,wall,cap,writeTriangle,landmarkBox,landmarkColumn,planeWindow}){
 mat.masonry=facade(false,mat.glass);mat.tower=facade(true,mat.glass);
 const color=value=>new T.Color(value);
 const tint=['#bb7661','#d8bdb0','#ce9c89','#e0c8ab','#d5c7bb','#b37f6e'].map(color);
 const trim=color('#e2d7c4'),glass=color('#9abddd'),slate=color('#596773');
 mat.gilt=new T.MeshStandardMaterial({color:'#efaf31',emissive:'#794909',metalness:.48,roughness:.34,side:T.DoubleSide});
 const blocks=[...data.buildings,...data.upper];
 for(const [index,src] of blocks.entries()){
  const p=src.p.map(([x,y])=>[x/1.5,y/1.5]),es=edges(p);
  if(es.length<3)continue;
  const cx=p.reduce((n,q)=>n+q[0],0)/p.length,cz=p.reduce((n,q)=>n+q[1],0)/p.length;
  const key=Math.floor(cx/180)+','+Math.floor(cz/180);
  const top=src.heightMeters,base=src.base||0,rise=Math.min(src.rise||0,(top-base)*.8);
  const h=top-rise,tower=top>40&&!src.landmark;
  const paint=src.colour?color(src.colour):tower?color('#c7d8e3'):tint[index%tint.length];
  const block=b(key,tower?'tower':'masonry'),roof=b(key,'roof'),stone=b(key,'stone');
  const capitol=src.name==='Massachusetts State House',dome=capitol&&src.roof===2;
  const church=src.name==='Trinity Church'||src.name==='Old North Church';
  const hall=src.name==='Faneuil Hall';
  if(dome)stateHouse(cx,cz,{landmarkBox,landmarkColumn,tri,stone});
  if(src.name==='USS Constitution'){
   const longest=es.reduce((a,e)=>e.len>a.len?e:a);
   // Taper the hull toward the waterline. Sweep the bow and stern up
   // from the mapped main deck, with the gun stripe following that curve.
   const {dx,dz}=longest,hull=color('#222735'),deck=color('#a38966');
   function plank([x,z],y,scale=1){
    const end=((x-cx)*dx+(z-cz)*dz)/32;
    return [cx+(x-cx)*scale,y*(1+.35*end**4),cz+(z-cz)*scale];
   }
   for(const {a,e} of es){
    quad(stone,plank(a,0,.79),plank(e,0,.79),plank(e,3.5),plank(a,3.5),hull);
    quad(stone,plank(a,3.5),plank(e,3.5),plank(e,4.5),plank(a,4.5),trim);
    quad(stone,plank(a,4.5),plank(e,4.5),plank(e,6),plank(a,6),hull);
    tri(roof,plank(a,6),plank(e,6),[cx,6,cz],deck);
   }
   const beam=(u,y,v)=>[cx+u*dx-v*dz,y,cz+u*dz+v*dx];
   const timber=color('#583e2e');
   for(const side of [-1,1])for(let u=-21;u<=21;u+=3){
    const v=side*6.7;
    quad(stone,beam(u-.55,3.65,v),beam(u+.55,3.65,v),beam(u+.55,4.4,v),beam(u-.55,4.4,v),timber);
   }
   for(const i of [-1,0,1]){
    const x=cx+i*dx*15,z=cz+i*dz*15,m=i===0?48:40;
    landmarkBox(.6,m,.6,'#e8d8bd',x,6+m/2,z,0);
    for(const side of [-1,1]){
     // Stays and shrouds go from deck level to the main mast and yards.
     for(const [u,v,y] of [[i*15+side*13,0,m+5],[i*15-3,side*5,m*.55],[i*15+3,side*5,m*.55]]){
      quad(stone,beam(u,6,v),beam(u+.13,6,v),beam(i*15+.13,y,0),beam(i*15,y,0),timber);
     }
    }
    for(let k=0;k<4;k++)landmarkBox(.4,.38,22-k*4,'#3a2b26',x,6+m*(.36+.17*k),z,-Math.atan2(dz,dx));
   }
   continue;
  }
  for(const e of es){
   if((church||hall||capitol)&&!base){
    const col=church||hall?color('#ad6651'):dome?trim:src.colour?paint:color('#c68468');
    wall(stone,e,0,h,col);
    wall(stone,e,0,1.1,trim,.12);wall(stone,e,h-.65,h,trim,.18);
    const floors=Math.max(1,Math.floor(h/(church?8:5.2)));
    const bays=Math.floor(e.len/(church?4.4:3.7));
    for(let i=0;i<floors;i++){
     const step=h/floors;
     if(i)wall(stone,e,step*i-.25,step*i,trim,.12);
     for(let j=0;j<bays;j++){
      const t=(j+.5)*e.len/bays;
      planeWindow({glass:b(key,'glass'),trim:stone},e,t,step*i+1.45,church?2.3:1.8,Math.min(step-2.5,church?6:3.6),glass,church||hall,false,true,trim);
     }
    }
    continue;
   }
   const storefront=!base&&h>5&&e.len>5&&!src.landmark;
   const bottom=storefront?3.7:base;
   if(storefront){
    wall(stone,e,0,bottom,trim);
    const bays=Math.max(1,Math.round(e.len/4.8));
    const windows=b(key,'glass');
    for(let i=0;i<bays;i++){
     const a=e.len*i/bays+.25,z=e.len*(i+1)/bays-.25;
     const lowerStart=pt(e,a,.32,.09),lowerEnd=pt(e,z,.32,.09);
     const upperEnd=pt(e,z,3.1,.09),upperStart=pt(e,a,3.1,.09);
     const u0=(index+i)%2+.01,v0=(index%4<2?0:1)+.01;
     const u1=-u0-.98,v1=-v0-.98;
     writeTriangle(windows,lowerStart,lowerEnd,upperEnd,glass,-u0,-v0,u1,-v0,u1,v1);
     writeTriangle(windows,lowerStart,upperEnd,upperStart,glass,-u0,-v0,u1,v1,-u0,v1);
    }
    if(index%3===0)quad(stone,pt(e,0,3.4,.1),pt(e,e.len,3.4,.1),pt(e,e.len,2.9,1),pt(e,0,2.9,1),slate);
   }
   if(e.len<1.8||h-bottom<2.4)wall(stone,e,bottom,h,paint);
   else quad(block,pt(e,0,bottom),pt(e,e.len,bottom),pt(e,e.len,h),pt(e,0,h),paint,
    Math.max(1,Math.round(e.len/(tower?3:3.7)))/2,Math.max(1,Math.round((h-bottom)/3.5))/2);
  }
  const roofColor=src.roofColour?color(src.roofColour):slate;
  if(base)cap(roof,p,base,paint);
  if(!rise){cap(roof,p,h,roofColor);continue}
  // The dome profile uses quarter-circle rings. Other pitched roofs are
  // simplified to a peak, keeping their recorded eaves and overall height.
  const crown=capitol&&top>40?b(key,'gilt'):roof;
  const rings=src.roof===2?8:1;
  const vertex=([x,z],step)=>{
   const a=step/rings*Math.PI/2;
   return [cx+(x-cx)*Math.cos(a),h+rise*Math.sin(a),cz+(z-cz)*Math.cos(a)];
  };
  for(const e of es){
   for(let i=0;i<rings-1;i++)quad(crown,vertex(e.a,i),vertex(e.e,i),vertex(e.e,i+1),vertex(e.a,i+1),roofColor);
   tri(crown,vertex(e.a,rings-1),vertex(e.e,rings-1),[cx,top,cz],roofColor);
  }
 }
}

import * as T from './vendor/three.module.js';
const S=1/1.5;

export function addStreetDetail(scene,Geo=window.Geo){
 const batches=new Map(),colliders=[];
 function addBox(w,h,d,color,x,y,z,angle=0,extra={}){
  const key=color+(extra.emissive||'')+(extra.flat?'|f':'')+(extra.mark?'|m':'');
  if(!batches.has(key)){
   batches.set(key,{
    geometry:new T.BoxGeometry(1,1,1),
    material:new T.MeshStandardMaterial({
     color,
     roughness:extra.roughness??(color==='#96948c'?.92:.82),
     metalness:extra.metalness??(color==='#404b4a'||color==='#687075'?.58:0),
     emissive:extra.emissive||'#000000',
     emissiveIntensity:extra.emissiveIntensity||0,
     polygonOffset:!!extra.mark,
     polygonOffsetFactor:extra.mark?-2:0,
     polygonOffsetUnits:extra.mark?-2:0,
    }),
    flat:!!extra.flat,
    items:[],
   });
  }
  batches.get(key).items.push({x,y,z,angle,w,h,d});
 }

 const junctions=new Map();
 for(const r of Geo.roads){
  if(!r.drive||r.type.includes('motorway'))continue;
  for(const p of [r.p[0],r.p.at(-1)]){
   const k=Math.round(p[0])+','+Math.round(p[1]);
   if(!junctions.has(k))junctions.set(k,[]);
   junctions.get(k).push(r);
  }
 }

 const clearOfBuildings=(wx,wz,rad=1.2)=>{
  const mx=wx/S,my=wz/S,mr=rad/S;
  return !Geo.blocked(mx,my)&&!Geo.blocked(mx+mr,my)&&!Geo.blocked(mx-mr,my)&&!Geo.blocked(mx,my+mr)&&!Geo.blocked(mx,my-mr);
 };

 // Wooden utility poles + crossarms + transformers + overhead sagging catenary power lines
 const poleItems=[],crossarmItems=[],transformerItems=[],wirePositions=[];
 function addWire(a,b,sag=.55){
  const steps=5;
  for(let s=0;s<steps;s++){
   const t0=s/steps,t1=(s+1)/steps;
   const y0=a.y+(b.y-a.y)*t0-4*sag*t0*(1-t0);
   const y1=a.y+(b.y-a.y)*t1-4*sag*t1*(1-t1);
   wirePositions.push(a.x+(b.x-a.x)*t0,y0,a.z+(b.z-a.z)*t0,a.x+(b.x-a.x)*t1,y1,a.z+(b.z-a.z)*t1);
  }
 }

 let index=0;
 for(const r of Geo.roads){
  if(!r.drive||!r.name||r.type==='service')continue;
  index++;
  // Weathered Fall River granite curbs trimmed back from intersections with dark gutter reveals
  for(let j=1;j<r.p.length;j++){
   const a=r.p[j-1],b=r.p[j],dx=(b[0]-a[0])*S,dz=(b[1]-a[1])*S,len=Math.hypot(dx,dz);
   if(len<3.6)continue;
   const trim=Math.min(2.2,len*0.26);
   const usable=len-trim*2;
   if(usable<1.0)continue;
   const angle=Math.atan2(dx,dz),ux=dx/len,uz=dz/len,nx=-uz,nz=ux;
   const mx=(a[0]+b[0])*S/2,mz=(a[1]+b[1])*S/2;
   for(const side of [-1,1]){
    const off=r.width*S/2+.15,px=mx+nx*off*side,pz=mz+nz*off*side;
    const near=Geo.nearestRoad(px/S,pz/S,true);
    if(near.r.id!==r.id&&near.distance<near.r.width/2+1.0)continue;
    addBox(.26,.22,usable,'#96948c',px,.075,pz,angle,{flat:true});
    addBox(.05,.18,usable,'#6d6d66',px-nx*.13*side,.07,pz-nz*.13*side,angle,{flat:true});
   }
  }

  // Utility poles & overhead wires on arterials/collectors and alternating local streets
  const isMain=r.type==='primary'||r.type==='secondary'||r.type==='tertiary';
  if(!r.type.includes('motorway')&&!r.type.includes('trunk')&&(isMain||index%2===0)){
   let roadLen=0;
   for(let j=1;j<r.p.length;j++)roadLen+=Math.hypot(r.p[j][0]-r.p[j-1][0],r.p[j][1]-r.p[j-1][1]);
   if(roadLen>36){
    const spacing=38,roadPoles=[],side=index%2===0?1:-1;
    let dist=12;
    while(dist<roadLen-8&&poleItems.length<850){
     const p=Geo.routePoint(r,dist),nx=-Math.sin(p.angle),nz=Math.cos(p.angle);
     const off=r.width*S/2+1.15,x=p.x*S+nx*off*side,z=p.y*S+nz*off*side;
     if(clearOfBuildings(x,z,.6)){
      const yaw=Math.PI/2-p.angle;
      poleItems.push({x,z,yaw});
      crossarmItems.push({x,z,yaw,nx,nz});
      if(poleItems.length%4===0)transformerItems.push({x:x-nx*side*.24,z:z-nz*side*.24,yaw});
      colliders.push({x,z,radius:.18,kind:'utility pole'});
      roadPoles.push({x,z,nx,nz});
     }
     dist+=spacing;
    }
    for(let k=1;k<roadPoles.length;k++){
     const p0=roadPoles[k-1],p1=roadPoles[k];
     if(Math.hypot(p1.x-p0.x,p1.z-p0.z)>55)continue;
     for(const armOff of [-.72,0,.72]){
      addWire(
       {x:p0.x+p0.nx*armOff,y:8.55,z:p0.z+p0.nz*armOff},
       {x:p1.x+p1.nx*armOff,y:8.55,z:p1.z+p1.nz*armOff},
       .52
      );
     }
     addWire({x:p0.x,y:6.95,z:p0.z},{x:p1.x,y:6.95,z:p1.z},.42);
    }
   }
  }

  // Street furniture: slatted benches, cast-iron trash bins, Fall River red/brass fire hydrants, storm grates
  if(index%3)continue;
  const p=Geo.routePoint(r,18),angle=Math.PI/2-p.angle,nx=-Math.sin(p.angle),nz=Math.cos(p.angle),offset=r.width*S/2+1.05,x=p.x*S+nx*offset,z=p.y*S+nz*offset;
  if(!clearOfBuildings(x,z,.9))continue;
  if(index%9===0){
   const long=1.65;
   for(let j=0;j<4;j++)addBox(long,.045,.08,'#705b45',x,.48,z+(j-1.5)*.10,angle);
   for(let j=0;j<3;j++)addBox(long,.075,.04,'#705b45',x+Math.sin(angle)*.20,.64+j*.11,z+Math.cos(angle)*.20,angle);
   for(const side of [-1,1])addBox(.06,.52,.46,'#363f3e',x+Math.cos(angle)*side*.64,.24,z-Math.sin(angle)*side*.64,angle);
   colliders.push({x,z,radius:.8});
  }else if(index%6===0){
   addBox(.44,.86,.44,'#384342',x,.41,z,angle);
   addBox(.50,.09,.50,'#4c5853',x,.87,z,angle);
   colliders.push({x,z,radius:.35});
  }else{
   addBox(.24,.64,.24,'#a43228',x,.30,z);
   addBox(.35,.13,.19,'#bfa26a',x,.48,z);
   addBox(.26,.09,.26,'#bfa26a',x,.66,z);
   colliders.push({x,z,radius:.22});
  }
  const gx=p.x*S-nx*(r.width*S/2-.35),gz=p.y*S-nz*(r.width*S/2-.35);
  addBox(.48,.014,.70,'#3b4443',gx,.082,gz,angle,{flat:true,mark:true});
  for(let b=0;b<6;b++)addBox(.34,.014,.025,'#1d2224',gx,.089,gz+(b-2.5)*.09,angle,{flat:true,mark:true});
 }

 // Crosswalks, stop bars, MA-style yellow-backed traffic signals, and STOP signs at intersections
 let crossCount=0,signalCount=0;
 const stopSigns=[];
 for(const [k,rs] of junctions){
  if(rs.length<2||crossCount>260)continue;
  const [x,y]=k.split(',').map(Number);
  const names=new Set(rs.map(r=>r.name).filter(Boolean));
  if(names.size<2)continue;
  crossCount++;
  const seen=[];
  for(const r of rs){
   const atStart=Math.hypot(r.p[0][0]-x,r.p[0][1]-y)<3,other=atStart?r.p[1]:r.p.at(-2);
   let dx=other[0]-x,dz=other[1]-y,len=Math.hypot(dx,dz);
   if(!len)continue;
   dx/=len;dz/=len;
   const angle=Math.atan2(dx,dz);
   if(seen.some(a=>Math.abs(Math.sin(a-angle))<.12))continue;
   seen.push(angle);
   const roadHalf=r.width*S/2,forward=roadHalf+3.0;
   // Crisp white thermoplastic zebra crosswalk bars
   for(let b=-roadHalf+.55;b<roadHalf-.25;b+=1.05){
    const xx=x*S+dx*forward+dz*b,zz=y*S+dz*forward-dx*b;
    addBox(.50,.010,2.4,'#e4e2d8',xx,.088,zz,angle,{flat:true,mark:true});
   }
   // Solid white stop bar
   const stopFwd=forward+2.5;
   addBox(roadHalf*0.92,.010,.42,'#e8e6dc',x*S+dx*stopFwd+dz*(roadHalf*0.45),0.088,y*S+dz*stopFwd-dx*(roadHalf*0.45),angle,{flat:true,mark:true});

   const isArterial=r.type==='primary'||r.type==='secondary'||r.type==='tertiary';
   if(signalCount<95&&seen.length<=2&&(isArterial||rs.length>=3)){
    signalCount++;
    const poleOff=roadHalf+1.05;
    const px=x*S+dx*(roadHalf+1.4)+dz*poleOff;
    const pz=y*S+dz*(roadHalf+1.4)-dx*poleOff;
    addBox(.22,6.2,.22,'#2c3338',px,3.1,pz,angle,{metalness:.65,roughness:.45});
    addBox(.26,.34,.22,'#22272c',px,2.7,pz,angle,{roughness:.5});
    const armLen=Math.min(5.4,roadHalf+1.5);
    const ax=px-dz*(armLen*0.5),az=pz+dx*(armLen*0.5);
    addBox(armLen,.17,.17,'#2c3338',ax,5.9,az,angle,{metalness:.65,roughness:.45});
    const hx=px-dz*(armLen*0.78),hz=pz+dx*(armLen*0.78);
    // MA-style yellow signal backplate + black housing + lit green/red lens
    addBox(.44,1.12,.14,'#d2a42b',hx,5.32,hz,angle,{roughness:.55});
    addBox(.36,1.02,.32,'#191d22',hx,5.32,hz,angle,{roughness:.5});
    const isGreen=seen.length===1;
    addBox(.20,.20,.36,isGreen?'#28e078':'#e83828',hx,isGreen?5.02:5.62,hz,angle,{emissive:isGreen?'#1fb860':'#c82418',emissiveIntensity:1.6});
    colliders.push({x:px,z:pz,radius:.22});
   }else if(stopSigns.length<140){
    const sx=x*S+dx*(roadHalf+4.2)+dz*(roadHalf+.85),sz=y*S+dz*(roadHalf+4.2)-dx*(roadHalf+.85);
    if(clearOfBuildings(sx,sz,.5))stopSigns.push({x:sx,z:sz,angle});
   }
  }
 }

 const o=new T.Object3D();
 for(const b of batches.values()){
  const mesh=new T.InstancedMesh(b.geometry,b.material,b.items.length);
  for(let i=0;i<b.items.length;i++){
   const p=b.items[i];
   o.position.set(p.x,p.y,p.z);
   o.rotation.set(0,p.angle,0);
   o.scale.set(p.w,p.h,p.d);
   o.updateMatrix();
   mesh.setMatrixAt(i,o.matrix);
  }
  mesh.castShadow=!b.flat;
  mesh.receiveShadow=true;
  scene.add(mesh);
 }

 if(poleItems.length){
  const wood=new T.MeshStandardMaterial({color:'#4c4036',roughness:.95});
  const poleMesh=new T.InstancedMesh(new T.CylinderGeometry(.11,.16,9.2,7),wood,poleItems.length);
  for(let i=0;i<poleItems.length;i++){o.position.set(poleItems[i].x,4.6,poleItems[i].z);o.rotation.set(0,poleItems[i].yaw,0);o.scale.set(1,1,1);o.updateMatrix();poleMesh.setMatrixAt(i,o.matrix)}
  poleMesh.castShadow=true;poleMesh.receiveShadow=true;scene.add(poleMesh);
  const armMesh=new T.InstancedMesh(new T.BoxGeometry(1.85,.12,.12),wood,crossarmItems.length);
  for(let i=0;i<crossarmItems.length;i++){o.position.set(crossarmItems[i].x,8.48,crossarmItems[i].z);o.rotation.set(0,crossarmItems[i].yaw,0);o.scale.set(1,1,1);o.updateMatrix();armMesh.setMatrixAt(i,o.matrix)}
  armMesh.castShadow=true;scene.add(armMesh);
 }
 if(transformerItems.length){
  const trMesh=new T.InstancedMesh(new T.CylinderGeometry(.22,.22,.78,8),new T.MeshStandardMaterial({color:'#6e7478',roughness:.62,metalness:.35}),transformerItems.length);
  for(let i=0;i<transformerItems.length;i++){o.position.set(transformerItems[i].x,7.45,transformerItems[i].z);o.rotation.set(0,transformerItems[i].yaw,0);o.scale.set(1,1,1);o.updateMatrix();trMesh.setMatrixAt(i,o.matrix)}
  trMesh.castShadow=true;scene.add(trMesh);
 }
 if(wirePositions.length){
  const wireGeo=new T.BufferGeometry();
  wireGeo.setAttribute('position',new T.Float32BufferAttribute(wirePositions,3));
  const wires=new T.LineSegments(wireGeo,new T.LineBasicMaterial({color:'#1d2023',transparent:true,opacity:.78}));
  scene.add(wires);
 }

 if(stopSigns.length){
  const postMat=new T.MeshStandardMaterial({color:'#7d858a',metalness:.65,roughness:.42});
  const postMesh=new T.InstancedMesh(new T.CylinderGeometry(.032,.032,2.55,6),postMat,stopSigns.length);
  for(let i=0;i<stopSigns.length;i++){o.position.set(stopSigns[i].x,1.28,stopSigns[i].z);o.rotation.set(0,0,0);o.scale.set(1,1,1);o.updateMatrix();postMesh.setMatrixAt(i,o.matrix)}
  postMesh.castShadow=true;scene.add(postMesh);
  const sc=document.createElement('canvas');sc.width=sc.height=128;const sx=sc.getContext('2d');
  sx.fillStyle='#a82024';sx.fillRect(0,0,128,128);sx.strokeStyle='#e8e6df';sx.lineWidth=7;sx.strokeRect(10,10,108,108);
  sx.fillStyle='#f0eee8';sx.font='700 32px sans-serif';sx.textAlign='center';sx.textBaseline='middle';sx.fillText('STOP',64,66);
  const sTex=new T.CanvasTexture(sc);sTex.colorSpace=T.SRGBColorSpace;
  const oct=new T.CircleGeometry(.34,8);oct.rotateZ(Math.PI/8);
  const signMat=new T.MeshStandardMaterial({map:sTex,roughness:.45,side:T.DoubleSide});
  const signMesh=new T.InstancedMesh(oct,signMat,stopSigns.length);
  for(let i=0;i<stopSigns.length;i++){o.position.set(stopSigns[i].x,2.35,stopSigns[i].z);o.rotation.set(0,stopSigns[i].angle,0);o.scale.set(1,1,1);o.updateMatrix();signMesh.setMatrixAt(i,o.matrix)}
  signMesh.castShadow=true;scene.add(signMesh);
 }

 return{colliders};
}

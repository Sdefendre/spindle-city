import * as T from './vendor/three.module.js';
import {network,density} from './traffic-core.js';
import {translucentForeground} from './wet-reflections.js';
const S=1/1.5;

export function addStreetDetail(scene,Geo=window.Geo,aggregate=null){
 const batches=new Map(),colliders=[];
 function boxBatch(color,extra){
  const key=color+(extra.emissive||'')+(extra.flat?'|f':'')+(extra.mark?'|m':'')+(extra.plane?'|plane:'+extra.tile:'');
  let batch=batches.get(key);
  if(!batch){
   batch={
    geometry:extra.plane?new T.PlaneGeometry().rotateX(-Math.PI/2):new T.BoxGeometry(1,1,1),
    material:new T.MeshStandardMaterial({
     color:extra.plane?'#b7b6ad':color,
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
   };
   batches.set(key,batch);
  }
  return batch.items;
 }
 function addBox(w,h,d,color,x,y,z,angle=0,extra={}){
  boxBatch(color,extra).push({x,y,z,angle,w,h,d});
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

 // The same physical arms drive pedestrian crossings and traffic stops.
 // Keep each junction together in a static 320 m tile. Three.js can cull
 // distant paint without rebuilding the stripes when the camera moves.
 const stopSigns=[];
 for(const j of network(Geo).junctions){
  const {x,y}=j;
  const paint={flat:true,mark:true,plane:true,tile:`${Math.floor(x*S/320)},${Math.floor(y*S/320)}`};
  let paintBatch;
  for(const {road:r,angle,incoming} of j.arms){
   const dx=Math.sin(angle),dz=Math.cos(angle),roadHalf=r.width*S/2;
   const cx=x*S+dx*(j.half*S+1),cz=y*S+dz*(j.half*S+1);
   for(let b=-roadHalf+.55;b<roadHalf-.25;b+=1.05){
    (paintBatch??=boxBatch('#e4e2d8',paint)).push({x:cx+dz*b,y:.093,z:cz-dx*b,angle,w:.5,h:1,d:2.4});
   }
   if(incoming){
    (paintBatch??=boxBatch('#e4e2d8',paint)).push({
     x:cx+dx*2.5+dz*roadHalf*.45,y:.093,z:cz+dz*2.5-dx*roadHalf*.45,angle,w:roadHalf*.92,h:1,d:.42,
    });
   }
   if(!j.signal&&incoming){
    const sx=x*S+dx*(roadHalf+4.2)+dz*(roadHalf+.85),sz=y*S+dz*(roadHalf+4.2)-dx*(roadHalf+.85);
    stopSigns.push({x:sx,z:sz,angle});
   }
  }
 }

 const o=new T.Object3D();
 for(const b of batches.values()){
  if(aggregate&&b.geometry.isBufferGeometry&&b.geometry.type==='PlaneGeometry'){
   // Anchor paint wear in road coordinates across adjacent stripes.
   b.material.onBeforeCompile=shader=>{
    shader.uniforms.aggregate={value:aggregate};
    shader.vertexShader=shader.vertexShader
     .replace('#include <common>','#include <common>\nvarying vec2 vStripe;')
     .replace('#include <begin_vertex>','#include <begin_vertex>\nvStripe=(instanceMatrix*vec4(position,1.)).xz;');
    shader.fragmentShader=shader.fragmentShader
     .replace('#include <common>','#include <common>\nuniform sampler2D aggregate; varying vec2 vStripe;')
     .replace('#include <color_fragment>',`#include <color_fragment>
      float grain=texture2D(aggregate,vStripe*.37).g;
      diffuseColor.rgb*=mix(.34,.96,smoothstep(.05,.32,grain));`);
   };
  }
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
  const wires=new T.LineSegments(wireGeo,new T.LineBasicMaterial({color:'#1d2023',opacity:.78,...translucentForeground}));
  scene.add(wires);
 }

 let updateStops;
 if(stopSigns.length){
  const postMat=new T.MeshStandardMaterial({color:'#7d858a',metalness:.65,roughness:.42});
  const postMesh=new T.InstancedMesh(new T.CylinderGeometry(.032,.032,2.55,6),postMat,density.high.signs);
  const sc=document.createElement('canvas');sc.width=sc.height=128;const sx=sc.getContext('2d');
  sx.fillStyle='#a82024';sx.fillRect(0,0,128,128);sx.strokeStyle='#e8e6df';sx.lineWidth=7;sx.strokeRect(10,10,108,108);
  sx.fillStyle='#f0eee8';sx.font='700 32px sans-serif';sx.textAlign='center';sx.textBaseline='middle';sx.fillText('STOP',64,66);
  const sTex=new T.CanvasTexture(sc);sTex.colorSpace=T.SRGBColorSpace;
  const oct=new T.CircleGeometry(.34,8);oct.rotateZ(Math.PI/8);
  const signMat=new T.MeshStandardMaterial({map:sTex,roughness:.45,side:T.DoubleSide});
  const signMesh=new T.InstancedMesh(oct,signMat,density.high.signs);
  for(const mesh of [postMesh,signMesh]){
   mesh.castShadow=true;mesh.frustumCulled=false;mesh.count=0;scene.add(mesh);
  }
  // Refresh alongside signal heads, not on every frame. Cache curb checks
  // only for approaches that come into range during this drive.
  updateStops=(player,budget)=>{
   const distance=s=>(s.x-player.x*S)**2+(s.z-player.y*S)**2;
   let i=0;
   for(const s of stopSigns.filter(s=>distance(s)<(360*S)**2).sort((a,b)=>distance(a)-distance(b))){
    s.clear??=clearOfBuildings(s.x,s.z,.5);if(!s.clear)continue;
    o.position.set(s.x,1.28,s.z);o.rotation.set(0,0,0);o.scale.set(1,1,1);o.updateMatrix();postMesh.setMatrixAt(i,o.matrix);
    o.position.y=2.35;o.rotation.y=s.angle;o.updateMatrix();signMesh.setMatrixAt(i,o.matrix);
    if(++i>=budget)break;
   }
   postMesh.count=signMesh.count=i;
   postMesh.instanceMatrix.needsUpdate=signMesh.instanceMatrix.needsUpdate=true;
  };
 }

 return{colliders,updateStops};
}

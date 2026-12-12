import * as T from './vendor/three.module.js';
import {aspect,density,network} from './traffic-core.js';

// Only the nearest approaches need hardware. One batch for posts, arms and
// backplates; one for lenses, whose colours change only at phase boundaries.
export function createSignals(scene,Geo,props=[]){
 // Walking and the swept driving world share this live collider array.
 const poleStart=props.length;
 const junctions=network(Geo).junctions,max=density.high.heads;
 const steel=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({roughness:.58}),max*4);
 const lamps=new T.InstancedMesh(new T.CircleGeometry(.155,12),new T.MeshBasicMaterial({toneMapped:false}),max*3);
 // Stream nearby crosswalks rather than instancing every map stripe at once.
 const paint=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({color:0xe4e2d8,roughness:.82}),max*2*20);
 paint.receiveShadow=true;
 for(const mesh of [steel,lamps,paint]){mesh.count=0;mesh.frustumCulled=false;scene.add(mesh)}
 const obj=new T.Object3D(),color=new T.Color(),heads=[];
 function put(mesh,i,x,y,z,angle,w,h,d,tint){
  obj.position.set(x,y,z);obj.rotation.y=angle;obj.scale.set(w,h,d);obj.updateMatrix();
  mesh.setMatrixAt(i,obj.matrix);if(tint!=null)mesh.setColorAt(i,color.set(tint));
 }
 let px=Infinity,py=Infinity,budget=0,last=-1;
 function update(player,time,tier){
  const count=(density[tier]||density.high).heads;
  if(Math.hypot(player.x-px,player.y-py)>45||budget!==count){
   props.splice(poleStart,heads.length);
   px=player.x;py=player.y;budget=count;heads.length=0;last=-1;
   const distance=j=>(j.x-px)**2+(j.y-py)**2;
   let marked=0;paint.count=0;
   for(const j of junctions.filter(j=>distance(j)<360**2).sort((a,b)=>distance(a)-distance(b))){
    for(const a of j.arms){
     const angle=a.angle,dx=Math.sin(angle),dz=Math.cos(angle),off=a.road.width/3+1,along=j.half/1.5+1;
     const x=j.x/1.5+dx*along,z=j.y/1.5+dz*along,i=heads.length;
     if(marked<count*2){
      const half=off-1;
      for(let b=-half+.55;b<half-.25;b+=1.05)put(paint,paint.count++,x+dz*b,.088,z-dx*b,angle,.5,.01,2.4);
      if(a.incoming)put(paint,paint.count++,x+dx*2.5+dz*half*.45,.088,z+dz*2.5-dx*half*.45,angle,half*.92,.01,.42);
      marked++;
     }
     if(!j.signal||!a.incoming||heads.length>=count)continue;
     const box=(k,f,y,w,h,d,tint)=>put(steel,i*4+k,x+dz*f,y,z-dx*f,angle,w,h,d,tint);
     box(0,off,3,.18,6,.18,0x283239);box(1,(off+2)/2,5.93,off-1.8,.16,.16,0x283239);
     box(2,2,5.17,.72,1.55,.15,0xe6ad27);box(3,2,5.17,.55,1.39,.34,0x14191f);
     for(let k=0;k<3;k++)put(lamps,i*3+k,x+dz*2+dx*.18,5.59-k*.42,z-dx*2+dz*.18,angle,1,1,1,0x171d1e);
     heads.push({j,axis:a.axis,x:x+dz*off,z:z-dx*off,radius:.13,kind:'signal pole'});
    }
    if(heads.length>=count&&marked>=count*2)break;
   }
   props.splice(poleStart,0,...heads);
   steel.count=heads.length*4;lamps.count=heads.length*3;
   paint.instanceMatrix.needsUpdate=true;
   steel.instanceMatrix.needsUpdate=lamps.instanceMatrix.needsUpdate=true;
   if(steel.instanceColor)steel.instanceColor.needsUpdate=true;
  }
  if(last===Math.floor(time)||!heads.length)return;last=Math.floor(time);
  const lit={red:0xff2619,amber:0xffb71b,green:0x1bff88};
  heads.forEach(({j,axis},i)=>{
   const active=aspect(j,axis,time);
   ['red','amber','green'].forEach((key,k)=>lamps.setColorAt(i*3+k,color.set(key===active?lit[key]:0x303637)));
  });
  lamps.instanceColor.needsUpdate=true;
 }
 return update;
}

import * as T from './vendor/three.module.js';

// Navy, charcoal, teal, oxblood and marigold. Keep the choice with the
// pedestrian when the walker pool reassigns a skeleton or the crowd reorders.
const palette=[0x233c62,0x24242b,0x258782,0x922030,0xd79430];
const seed=id=>Math.imul(id+1,0x9e3779b1)>>>0;

export function umbrellaColor(id){
 const bits=seed(id);
 return (bits>>>30)===1?null:palette[(bits>>>16)%palette.length];
}

// Use the continuous rain field in both directions. Stagger the starts so a
// whole block doesn't raise its umbrellas on exactly the same frame.
export function umbrellaOpen(id,rain){
 const start=.06+.25*(seed(id)&255)/255;
 return T.MathUtils.smoothstep(rain,start,start+.38);
}

// Eight curved fabric panels. Separate vertices along the ribs keep the
// creases crisp. Pull the hem up between rib tips and give it a darker trim.
function canopyGeometry(){
 const positions=[],colors=[],indices=[];
 const rings=[[0,0],[.25,-.03],[.47,-.12],[.595,-.235],[.637,-.297],[.645,-.31]];
 for(let panel=0;panel<8;panel++){
  const base=positions.length/3;
  for(const [row,[radius,y]] of rings.entries()){
   for(let i=0;i<=4;i++){
    const a=(panel+i/4)*Math.PI/4,arch=Math.sin(i*Math.PI/4);
    const r=radius*(1-.048*arch);
    positions.push(Math.sin(a)*r,y+arch*.045*(radius/.645)**3,Math.cos(a)*r);
    const shade=(panel%2?.86:1)*(.78+.22*arch)*(row===rings.length-1?.38:1);
    colors.push(shade,shade,shade);
    if(row&&i){
     const k=base+row*5+i;
     indices.push(k-6,k-1,k);
     if(row>1)indices.push(k-6,k,k-5);
    }
   }
  }
 }
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 geometry.setIndex(indices);
 geometry.computeVertexNormals();
 return geometry;
}

function shaftGeometry(){
 // Revolve the grip, shaft and tip as one piece. The hand sits at y=0.
 const profile=[[0,-.11],[.021,-.1],[.021,.055],[.011,.07],[.011,.99],[.022,1],[.012,1.055],[0,1.055]];
 return new T.LatheGeometry(profile.map(([radius,y])=>new T.Vector2(radius,y)),8);
}

export function makeUmbrellas(scene,camera,people){
 function batch(name,geometry,options){
  const mesh=new T.InstancedMesh(geometry,new T.MeshStandardMaterial(options),people.length);
  mesh.name=name;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.visible=false;
  mesh.frustumCulled=false; // The active instances move with the crowd.
  scene.add(mesh);
  return mesh;
 }
 const fabric=batch('Umbrella canopies',canopyGeometry(),{side:T.DoubleSide,vertexColors:true,roughness:.53});
 const shafts=batch('Umbrella shafts',shaftGeometry(),{color:0x48434a,roughness:.36,metalness:.32});
 const pivot=new T.Object3D(),color=new T.Color(),up=new T.Vector3(0,1,0);
 const tip=new T.Vector3(),grip=new T.Vector3(),axis=new T.Vector3();
 const from=new T.Vector3(),to=new T.Vector3(),rotation=new T.Quaternion();
 const poses=[];
 let posed=0;

 // Aim in the joint parent's space so both skeleton conventions and the
 // procedural arms can use the same pose without changing their bind axes.
 function aim(root,joint,child,x,y,z,weight){
  const pose=poses[posed]??={rotation:new T.Quaternion()};
  posed++;
  pose.joint=joint;
  pose.rotation.copy(joint.quaternion);
  from.copy(child.position).normalize().applyQuaternion(joint.quaternion);
  joint.parent.getWorldQuaternion(rotation).invert().multiply(root.quaternion);
  to.set(x,y,z).normalize().applyQuaternion(rotation);
  rotation.setFromUnitVectors(from,to).multiply(joint.quaternion);
  joint.quaternion.slerp(rotation,weight);
 }

 // Restore before the next animation tick, even when paused or swapping rigs.
 function restoreArms(){
  while(posed){
   const {joint,rotation}=poses[--posed];
   joint.quaternion.copy(rotation);
  }
 }

 function update(rain,tier){
  fabric.visible=shafts.visible=false;
  if(rain<=.06)return;
  const range=tier==='mobile'?32:tier==='balanced'?52:80;
  let count=0;
  for(const {id,c,knocked} of people){
   const {root}=c;
   if(knocked||!root.visible)continue;
   const tint=umbrellaColor(id);
   if(tint===null)continue;
   const scale=root.scale.y;
   tip.set(-.13,(c.height??1.91)+.43,.10).multiplyScalar(scale).applyQuaternion(root.quaternion).add(root.position);
   const distance=tip.distanceTo(camera.position);
   if(distance>=range||distance<=.85)continue;
   const amount=umbrellaOpen(id,rain)*T.MathUtils.smoothstep(distance,.85,1.5)*
    (1-T.MathUtils.smoothstep(distance,range*.8,range));
   if(amount<=0)continue;

   const hand=c.rightHand,raise=T.MathUtils.smoothstep(amount,0,.5);
   if(hand){
    const elbow=hand.parent,shoulder=elbow.parent;
    aim(root,shoulder,elbow,-.18,-1,.08,raise);
    aim(root,elbow,hand,.08,.7,1,raise);
    // Both skeletons run along +Y from the wrist to the knuckles.
    // The procedural hand already pivots in the palm.
    hand.localToWorld(grip.set(0,hand.isBone?.08:0,0));
    if(hand.isBone)grip.addScaledVector(to.set(1,0,0).applyQuaternion(root.quaternion),.03*scale);
   }else{
    grip.set(-.25,1.23,.3).multiplyScalar(scale).applyQuaternion(root.quaternion).add(root.position);
   }
   axis.subVectors(tip,grip);
   const length=axis.length();
   pivot.position.copy(grip);
   pivot.quaternion.setFromUnitVectors(up,axis.normalize());
   pivot.scale.set(scale*raise,length*raise,scale*raise);
   pivot.updateMatrix();
   shafts.setMatrixAt(count,pivot.matrix);

   // The shaft rises first, then the folded panels spread out from the hub.
   const width=scale*raise*(.04+.96*T.MathUtils.smoothstep(amount,.22,1));
   pivot.position.lerp(tip,raise);
   pivot.scale.set(width,scale*raise*(1.5-.5*amount),width);
   pivot.updateMatrix();
   fabric.setMatrixAt(count,pivot.matrix);
   fabric.setColorAt(count,color.setHex(tint));
   count++;
  }
  if(!count)return;
  fabric.count=shafts.count=count;
  fabric.visible=shafts.visible=true;
  fabric.instanceMatrix.needsUpdate=shafts.instanceMatrix.needsUpdate=true;
  fabric.instanceColor.needsUpdate=true;
 }
 return {update,restoreArms};
}

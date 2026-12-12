import * as T from './vendor/three.module.js';
import {mergeGeometries} from './vendor/BufferGeometryUtils.js';

// Metres, +Z forward. Build the body from side profiles, with real wheel wells
// so the outline is the same in the color and shadow passes.
const axles=[-1.445,1.445],radius=.37;
function panel(shape,width,bevel){
 return new T.ExtrudeGeometry(shape,{depth:width,bevelThickness:bevel,bevelSize:bevel,bevelSegments:2,curveSegments:8})
  .translate(0,0,-width/2).rotateY(-Math.PI/2);
}
function profile(points){return new T.Shape(points.map(p=>new T.Vector2(...p)))}
function shell(){
 const side=profile([[-2.21,1.08],[-2.21,.598],[-2.016,.512]]);
 for(const z of axles)side.absarc(z,radius,.5,Math.PI,0,true);
 side.lineTo(2.07,.468);side.lineTo(2.21,.553);side.lineTo(2.21,.93);
 side.lineTo(1.95,1.01);side.lineTo(1.04,1.08);
 return panel(side,1.78,.07);
}
const block=(w,h,d)=>new T.BoxGeometry(w,h,d);
const merge=parts=>mergeGeometries(parts.map(g=>g.index?g.toNonIndexed():g));

function addWheels(root,alloy,segments){
 const rubber=new T.MeshStandardMaterial({color:0x14171b,roughness:.88});
 const rings=[[0,-.119],[.31,-.119],[radius,-.09],[radius,.09],[.34,.119],[.248,.126],[.226,.094],[0,.094]];
 const tire=new T.LatheGeometry(rings.map(p=>new T.Vector2(...p)),segments).rotateZ(-Math.PI/2);
 const rim=[new T.TorusGeometry(.232,.012,6,segments).rotateY(Math.PI/2).translate(.125,0,0),
  new T.CylinderGeometry(.06,.06,.04,segments).rotateZ(Math.PI/2).translate(.123,0,0)];
 for(let i=0;i<6;i++)for(const s of [-1,1])rim.push(block(.024,.195,.022).rotateX(s*.133).translate(.122,.135,s*.022).rotateX(i*Math.PI/3));
 const spokes=merge(rim),wheels=[];
 for(const side of [-1,1])for(const z of axles){
  const pivot=new T.Group(),hub=new T.Group();pivot.name='Wheel';
  pivot.position.set(side*.84,radius,z);root.add(pivot);pivot.add(hub);
  const wheel=new T.Mesh(tire,rubber),face=new T.Mesh(spokes,alloy);
  if(side<0)wheel.rotation.y=face.rotation.y=Math.PI;
  wheel.castShadow=wheel.receiveShadow=face.receiveShadow=true;hub.add(wheel,face);
  wheels.push({pivot,hub,front:z>0});
 }
 root.userData.updateWheels=(speed,steer,dt)=>{
  for(const w of wheels){w.hub.rotation.x+=speed*dt/radius;w.pivot.rotation.y=w.front?steer:0}
 };
}

export function makePlayerSuv(city,quality='high'){
 const root=new T.Group(),body=new T.Group();root.name='White Electric SUV';body.name='Body';
 city.scene.add(root);root.add(body);
 const shadow=new T.Mesh(new T.PlaneGeometry(2.4,5),city.contactShadowMat);
 shadow.rotation.x=-Math.PI/2;shadow.position.y=.025;root.add(shadow);
 const coat=props=>quality==='mobile'?new T.MeshStandardMaterial(props):new T.MeshPhysicalMaterial({...props,clearcoat:.8,clearcoatRoughness:.12});
 const paint=coat({name:'body',color:0xdadce2,metalness:.17,roughness:.22});
 const glass=coat({color:0x0b1926,metalness:.3,roughness:.065,envMapIntensity:1.65});
 const trim=new T.MeshStandardMaterial({color:0x151c24,roughness:.48});
 const alloy=new T.MeshStandardMaterial({color:0x9eaab1,metalness:.75,roughness:.28});
 const tail=new T.MeshStandardMaterial({name:'rear_lights',color:0x95051a,emissive:0xf40914,emissiveIntensity:.65});
 const head=new T.MeshStandardMaterial({name:'Headlights',color:0xe1f4ff,emissive:0xcceaff,emissiveIntensity:1.5});
 // Batch all rigid details by finish, leaving only the wheels articulated.
 const parts=new Map();
 function add(mat,geo,x=0,y=0,z=0){
  if(!parts.has(mat))parts.set(mat,[]);
  parts.get(mat).push(geo.translate(x,y,z));
 }
 add(paint,shell());
 add(trim,block(1.42,.42,3.97),0,.49,0);
 // Upright hatch, sloped windscreen, inset side glass and a floating dark roof.
 const cabin=panel(profile([[-2.115,1.16],[-1.94,1.64],[.49,1.64],[1.04,1.16]]),1.62,.055);
 const pos=cabin.attributes.position;
 for(let i=0;i<pos.count;i++)pos.setX(i,pos.getX(i)*(1-.21*(pos.getY(i)-1.15)));
 cabin.computeVertexNormals();add(glass,cabin);
 add(trim,panel(profile([[-2.05,1.69],[-1.87,1.74],[.36,1.74],[.52,1.69]]),1.47,.035));
 add(tail,block(.58,.025,.032),0,1.68,-2.084);
 add(trim,block(.52,.027,.035).rotateZ(.08),.11,1.22,-2.16);
 // Recessed plate, tailgate pull, lower skid plates and front cooling intake.
 add(trim,panel(profile([[-.33,.888],[.33,.888],[.255,.695],[-.255,.695]]),.03,.014).rotateY(Math.PI/2),0,0,-2.287);
 add(trim,block(1.48,.022,.04),0,1.12,-2.253);
 add(alloy,block(.44,.134,.025),0,.789,-2.315);
 add(trim,block(.36,.044,.054),0,1.004,-2.28);
 for(const s of [-1,1]){
  const bumper=profile([[-.88,.595],[.88,.595],[.86,.51],[.53,.405],[-.53,.405],[-.86,.51]]);
  add(trim,panel(bumper,.225,.043).rotateY(Math.PI/2),0,0,s*2.174);
  add(alloy,block(.996,.081,.086),0,.435,s*2.303);
  add(trim,block(.012,.48,.018),s*.601,.872,-2.28);
  add(trim,block(.045,.075,2.51),s*.59,1.785,-.77);
  add(alloy,block(.052,.032,2.45),s*.59,1.82,-.77);
  for(const z of [-1.31,-.28])add(trim,block(.04,.59,.095).rotateZ(s*.18),s*.821,1.416,z);
  add(paint,block(.055,.576,.167).rotateZ(s*.18).rotateX(.32),s*.82,1.416,-1.999);
  add(trim,block(.063,.76,.075).rotateZ(s*.24).rotateX(-.84),s*.817,1.415,.783);
  add(trim,block(.23,.1,.171).rotateY(s*.24),s*.983,1.241,.924);
  add(paint,block(.208,.066,.155).rotateY(s*.24),s*.993,1.294,.924);
  for(const z of [-1.01,-.047])add(trim,block(.026,.035,.204),s*.963,1.005,z);
  for(const z of [-.256,.889])add(trim,block(.01,.58,.011),s*.958,.814,z);
  add(trim,block(.078,.164,1.96),s*.94,.373,0);
  add(alloy,block(.022,.018,2.97),s*.963,.923,-.41);
  add(alloy,block(.028,.034,1.69),s*.978,.366,0);
  for(const z of axles){
   const arch=new T.Shape();arch.absarc(0,0,.485,0,Math.PI,false);arch.absarc(0,0,.416,Math.PI,0,true);
   add(trim,panel(arch,.074,.009),s*.948,radius,z);
  }
  // Separate, vertically stacked lamps at the outer corners, not a light bar.
  const bezel=profile([[-.087,-.196],[.087,-.196],[.087,.196],[-.087,.196]]);
  add(trim,panel(bezel,.038,.032).rotateY(Math.PI/2),s*.744,.89,-2.256);
  for(const y of [.796,.987]){
   add(tail,block(.151,.143,.037),s*.744,y,-2.306);
   add(trim,block(.092,.067,.016),s*.744,y,-2.321);
  }
  add(tail,block(.151,.026,.027),s*.724,.565,-2.33);
  add(trim,block(.504,.23,.096),s*.611,.838,2.26);
  for(const y of [.792,.886])add(head,block(.376,.042,.038),s*.611,y,2.305);
 }
 add(trim,block(1.15,.096,.055),0,.68,2.276);
 for(const [mat,geos] of parts){
  const mesh=new T.Mesh(merge(geos),mat);mesh.castShadow=mesh.receiveShadow=true;body.add(mesh);
 }
 addWheels(root,alloy,quality==='mobile'?16:quality==='balanced'?24:32);
 const pivot=new T.Vector3(0,.45,0),base=tail.emissiveIntensity;
 root.userData.paint=paint;root.userData.tail=tail;
 root.userData.setBrake=a=>{tail.emissiveIntensity=base+a*3};
 root.userData.setTilt=(pitch,roll)=>{
  body.rotation.set(pitch,0,roll);
  body.position.copy(pivot).applyEuler(body.rotation).negate().add(pivot);
 };
 return root;
}

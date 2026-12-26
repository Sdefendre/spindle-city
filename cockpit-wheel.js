import * as T from './vendor/three.module.js';
import {batchTrim,panel,surface} from './cockpit-trim.js';

const CENTER=new T.Vector3(-.105,-.324,-.59);
const material=(color,roughness=.5,extra={})=>new T.MeshStandardMaterial({color,roughness,...extra});
const soft=material(0x15171b,.76,{emissive:0x0b0e12});
const graphite=material(0x373c42,.39,{metalness:.25,emissive:0x1a1c20});
const satin=material(0xa6a9ab,.31,{metalness:.57,emissive:0x54595e});
const enamel=material(0x101216,.23,{metalness:.25});
const ink=new T.LineBasicMaterial({color:0xc6d5da});
const leather=material(0x292b2f,.55,{emissive:0x141517});

// One UV repeat covers a hand width. The perforations are on the grip
// faces and the two thread runs sit either side of the inner seam.
function gripMap(){
 return surface(128,128,(x,y,noise)=>{
  if(Math.abs(y-49)<2)return 44;
  if((Math.abs(y-44)<2||Math.abs(y-54)<2)&&x%10<7)return 237;
  const hole=((x+4*Math.floor(y/8))%8-4)**2+(y%8-4)**2;
  return 138+noise*42-(hole<3?76:0);
 });
}
const grip=material(0x56585c,.52,{emissive:0x111214});
const knurl=material(0xdddddd,.36,{metalness:.42,emissive:0x34383d});
const pad=material(0x43464b,.68,{vertexColors:true,emissive:0x121418});

function mesh(geometry,material,x,y,z,parent){
 const item=new T.Mesh(geometry,material);
 item.position.set(x,y,z);
 item.receiveShadow=true;
 parent.add(item);
 return item;
}

function tube(points, radius, material, parent, segments = 48) {
  return mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points, false, 'centripetal'), segments, radius, 8, false), material, 0, 0, 0, parent);
}

function loopTube(points, radius, material, parent, segments = 56) {
  return mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points, true, 'centripetal'), segments, radius, 8, true), material, 0, 0, 0, parent);
}

// Shape the thumb rests on the inside of the rim, keeping its outside
// diameter fixed. The sport wheel has a shorter, flatter lower arc.
function rimGeometry(sport){
 const g=new T.TorusGeometry(.163,.020,16,80);
 const {position:p,uv}=g.attributes;
 for(let i=0;i<p.count;i++){
  const a=2*Math.PI*uv.getX(i),c=Math.cos(a),s=Math.sin(a);
  const rest=Math.exp(-(((s-.38)/.16)**2));
  const inside=(.183-Math.hypot(p.getX(i),p.getY(i)))/.04;
  const r=.183-(.04+.013*rest+.004*c*c)*inside;
  const y=sport?s*.97*r+.014*Math.max(0,-s)**14:s*r;
  p.setXYZ(i,c*r,.004+y,p.getZ(i)*(1+.18*rest)+.006*rest);
  uv.setX(i,uv.getX(i)*10);
 }
 g.computeVertexNormals();
 return g;
}

// Loft a gently crowned horn cover with a tapered bottom, a rolled edge
// and baked contact shading where the cover meets the switch surrounds.
function hornCover(w,h){
 const positions=[],colors=[],faces=[],uv=[],n=48;
 const signed=x=>Math.sign(x)*Math.sqrt(Math.abs(x));
 for(const [r,z,light] of [[1,.014,.12],[1,.033,.33],[.96,.043,.58],[.87,.048,.91],[.64,.051,1],[.001,.053,1]]){
  for(let j=0;j<n;j++){
   const t=j*2*Math.PI/n,y=r*signed(Math.sin(t)),x=r*signed(Math.cos(t))*(.87+.13*y);
   const i=positions.length/3;
   positions.push(w*x,h*y,z);
   const shade=light*(.82+.18*y);
   colors.push(shade,shade,shade);
   uv.push(x+1,y+1);
   if(i>=n){
    const k=j===n-1?i+1-n:i+1;
    faces.push(i-n,k-n,i,k-n,k,i);
   }
  }
 }
 const center=positions.length/3-n;
 for(let j=1;j<n-1;j++)faces.push(center,center+j,center+j+1);
 const g=new T.BufferGeometry();
 g.setIndex(faces);
 g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 g.computeVertexNormals();
 return g;
}

function addHub(parent,wide){
 const h=wide?.044:.061,w=wide?.093:.084;
 mesh(hornCover(w,h),pad,0,-.009,0,parent);
 // Flush metal inlay, above a small debossed horn symbol.
 const mark=new T.Shape();
 mark.moveTo(-.019,.004).lineTo(0,-.001).lineTo(.019,.004).lineTo(.014,-.002)
  .lineTo(0,-.007).lineTo(-.014,-.002).closePath();
 mesh(new T.ExtrudeGeometry(mark,{depth:.001,bevelSize:.0006,bevelThickness:.0006,bevelSegments:2}),satin,0,0,.053,parent);
 const icon=[[-7,0],[-3,0],[1,3],[1,-3],[-3,-1],[-7,-1],[-7,0],[4,2],[5,0],[4,-2]];
 const verts=[];
 for(const i of [0,1,2,3,4,5,7,8])for(const p of [icon[i],icon[i+1]])verts.push(p[0]*.001,p[1]*.001,0);
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));
 const horn=new T.LineSegments(geo,new T.LineBasicMaterial({color:0x555a60}));
 horn.position.set(0,-.009-.47*h,.0528);parent.add(horn);
}

function spoke(parent,shape,mat,depth,z,bevel=.002){
 const geometry=new T.ExtrudeGeometry(shape,{depth,bevelSize:bevel,bevelThickness:bevel,bevelSegments:3,curveSegments:6});
 mesh(geometry,mat,0,0,z,parent);
}

function switches(parent,wide){
 const x=wide?.119:.105;
 const roller=new T.CylinderGeometry(.010,.010,.021,24);
 knurl.map??=surface(64,32,(u,v)=>u%4===0?86:v<3||v>28?235:176);
 const marks=new T.BufferGeometry();
 marks.setAttribute('position',new T.Float32BufferAttribute([
  -.017,.004,0, -.021,0,0, -.021,0,0, -.017,-.004,0,
   .017,.004,0, .021,0,0, .021,0,0, .017,-.004,0
 ],3));
 for(const side of [-1,1]){
  const wing=new T.Group();wing.scale.x=side;parent.add(wing);
  const end=wide?.164:.148;
  const bar=new T.Shape();
  bar.moveTo(.028,.031).lineTo(end,.035).lineTo(end,-.024)
   .quadraticCurveTo(.096,-.03,.063,-.055).lineTo(.028,-.048).closePath();
  spoke(wing,bar,graphite,.021,-.004,.004);
  const lip=new T.Shape();
  lip.moveTo(.055,-.043).quadraticCurveTo(.086,-.019,end,-.018)
   .lineTo(end,-.024).quadraticCurveTo(.095,-.027,.057,-.054).closePath();
  spoke(wing,lip,satin,.003,.021,.001);
  if(!wide){
   const fork=new T.Shape();
   fork.moveTo(.036,-.032).lineTo(.069,-.032).quadraticCurveTo(.06,-.099,.039,-.146)
    .lineTo(.015,-.153).quadraticCurveTo(.041,-.096,.036,-.032);
   spoke(wing,fork,graphite,.017,-.002,.003);
   const edge=new T.Shape();
   edge.moveTo(.052,-.043).quadraticCurveTo(.044,-.11,.023,-.147).lineTo(.016,-.15)
    .quadraticCurveTo(.032,-.103,.037,-.046).closePath();
   spoke(wing,edge,satin,.002,.018,.001);
  }
  mesh(panel(.063,.038,.006,.012,.002),enamel,x,.007,.024,wing);
  mesh(panel(.025,.018,.003,.006,.001),soft,x,.007,.029,wing);
  mesh(roller,knurl,x,.007,.028,wing).rotation.z=Math.PI/2;
  const keys=new T.LineSegments(marks,ink);keys.position.set(x,.007,.032);wing.add(keys);
 }
 addHub(parent,wide);
}

function addColumn(root,stalks){
 const column=new T.Group();root.add(column);
 // The flared boot meets the knee bolster. Stalks are fixed to the column.
 mesh(new T.CylinderGeometry(.05,.077,.24,36),soft,0,-.034,-.132,column).rotation.x=Math.PI/2;
 if(!stalks)return;
 for(const side of [-1,1]){
  const arm=mesh(new T.CylinderGeometry(.008,.011,.109,12),soft,side*.12,.005,-.103,column);
  arm.rotation.z=-side*1.32;
  mesh(panel(.056,.019,.017,.008,.003),graphite,side*.178,.018,-.102,column);
  mesh(new T.CylinderGeometry(.014,.014,.004,16),satin,side*.19,.018,-.102,column).rotation.z=Math.PI/2;
 }
}

function yokeWheel(parent, cyber = false) {
  const r = cyber ? .18 : .165;
  if (cyber) {
    // One continuous loop makes the truck's broad, architectural squircle read at a glance.
    loopTube([new T.Vector3(-r, .092, 0), new T.Vector3(-.105, .124, 0), new T.Vector3(.105, .124, 0), new T.Vector3(r, .092, 0), new T.Vector3(r, -.08, 0), new T.Vector3(.096, -.15, 0), new T.Vector3(-.096, -.15, 0), new T.Vector3(-r, -.08, 0)], .022, leather, parent, 64);
  } else {
    // Model X: genuinely open at the top, with flush rounded end caps.
    tube([new T.Vector3(-r, .075, 0), new T.Vector3(-r, -.04, 0), new T.Vector3(-.102, -.135, 0), new T.Vector3(.102, -.135, 0), new T.Vector3(r, -.04, 0), new T.Vector3(r, .075, 0)], .023, leather, parent, 46);
    for (const side of [-1, 1]) mesh(new T.SphereGeometry(.023, 10, 8), leather, side * r, .075, 0, parent);
  }
}

/**
 * Build one camera-local steering assembly. id accepts y, three, x, or truck.
 * update takes a normalised -1..1 steering input and preserves the tactile
 * steering ratio without spinning an implausible first-person wheel.
 */
export function makeWheel(id = 'y') {
  const root = new T.Group();
  root.name = `cockpit-wheel-${id}`;
  root.position.copy(CENTER);
  root.rotation.x = -.28;

  const steering = new T.Group();
  root.add(steering);
  grip.map??=gripMap();
  pad.map??=surface(96,96,(x,y,noise)=>181+noise*65);
  const wide=id==='x'||id==='truck';
  if(wide){
    yokeWheel(steering,id==='truck');
    // Allow the corners to sweep past the sill and console on full lock.
    steering.scale.setScalar(id==='truck'?.84:.924);
  }
  else mesh(rimGeometry(id==='three'||id==='coupe'),grip,0,0,0,steering);
  switches(steering,wide);
  addColumn(root,!wide&&id!=='three');
  batchTrim(root);

  let displayedSteer = 0;
  return {
    root,
    update(steer = 0, dt = 1/60) {
      const target = T.MathUtils.clamp(Number.isFinite(steer) ? steer : 0, -1, 1) * -1.08;
      displayedSteer += (target - displayedSteer) * (1 - Math.exp(-24*dt));
      steering.rotation.z = displayedSteer;
    },
  };
}

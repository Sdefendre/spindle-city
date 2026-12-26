import * as T from './vendor/three.module.js';
import {batchTrim,panel,surface} from './cockpit-trim.js';

// Profiles are [height, depth, brightness] samples in driver space. Sweep the
// dashboard from door to door, wrapping the ends towards the front occupants.
function fascia(group,material,rows,wrap=.112){
 const positions=[],colors=[],uv=[],faces=[],segments=48;
 for(let i=0;i<=segments;i++){
  const t=i/segments,edge=(2*t-1)**8,x=(2*t-1)*.881;
  const occlusion=.69*Math.exp(-((x/.22)**4))+.36*Math.exp(-(((x+.465)/.14)**2));
  for(const [j,[y,z,light]] of rows.entries()){
   // Contact shadows behind the screen and column, fading toward the glass.
   const recess=Math.max(0,Math.min(1,(-y-.19)*8));
   const shade=light*(1-.42*edge)*(1-recess*occlusion);
   positions.push(.36+x,y+.012*edge,z+wrap*edge);
   colors.push(shade,shade,shade);
   uv.push(t,1-j/(rows.length-1));
   const n=i*rows.length+j;
   if(i&&j)faces.push(n-rows.length-1,n,n-1,n-rows.length-1,n-rows.length,n);
  }
 }
 const geo=new T.BufferGeometry();
 geo.setIndex(faces);
 geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 geo.computeVertexNormals();
 group.add(new T.Mesh(geo,material));
}

// Long fibres flow around a knot. Keep the grain direction when the
// same strip turns onto a door and when the fabric option is selected.
function inlayTexture(fabric){
 const map=surface(fabric?128:1024,96,(x,y,noise)=>{
  if(fabric)return 177+Math.sin((x+y)*Math.PI/2)*28+noise*46;
  const u=x*Math.PI/512;
  const knot=Math.exp(-(((x-298)/89)**2+((y-35)/19)**2));
  const line=y+3*Math.sin(u*2+y*.06)+2*Math.sin(u*5+y*.018)+10*knot;
  return 166+18*Math.sin(line*.51)+17*Math.cos(line*1.66)+12*Math.sin(line*2.7)+noise*47-knot*30;
 });
 map.repeat.x=fabric?16:1;
 return map;
}

function add(group,geo,mat,x,y,z){
 const part=new T.Mesh(geo,mat);
 part.position.set(x,y,z);group.add(part);
 return part;
}

function consoleTray(cabin,dark,soft,metal){
 const tray=new T.Group();
 tray.rotation.x=.47;tray.position.set(.36,-.521,-.63);cabin.add(tray);
 // Shared, sloping local frame keeps the pad, stops and side rails flush.
 function pad(w,h,d,r,bevel,mat,x,y,z){
  add(tray,panel(w,h,d,r,bevel),mat,x,y,z).rotation.x=-Math.PI/2;
 }
 pad(.342,.39,.042,.028,.009,dark,0,-.021,0);
 const rubber=surface(64,64,(x,y,noise)=>y%8<2?74:155+noise*20);
 rubber.repeat.set(3,16);
 const mat=new T.MeshStandardMaterial({map:rubber,color:0x373941,roughness:.93,emissive:0x090b0f});
 for(const side of [-1,1]){
  pad(.145,.272,.006,.015,.002,mat,side*.076,.012,-.031);
  pad(.019,.382,.019,.009,.005,soft,side*.167,.012,0);
  pad(.004,.351,.003,.002,.001,metal,side*.156,.023,-.004);
 }
 pad(.302,.014,.013,.006,.003,soft,0,.022,.107);
 pad(.303,.053,.006,.013,.003,soft,0,.008,.157);
}

// The tray feeds into the centre tunnel. Cut the cup wells into its lid
// so their depth and the narrow rims survive an oblique look across the car.
function tunnel(cabin,dark,soft,metal){
 const lid=new T.Shape();
 lid.moveTo(-.169,-.16).lineTo(.169,-.16).lineTo(.169,.16).lineTo(-.169,.16).closePath();
 const rim=new T.TorusGeometry(.05,.0025,6,36);
 for(const dx of [-.071,.071]){
  const well=new T.Path();
  well.absarc(dx,0,.049,0,Math.PI*2,true);
  lid.holes.push(well);
  add(cabin,rim,metal,.36+dx,-.591,-.307).rotation.x=-Math.PI/2;
 }
 const block=new T.ExtrudeGeometry(lid,{depth:.098,bevelSize:.003,bevelThickness:.003,bevelSegments:2,curveSegments:18});
 add(cabin,block,soft,.36,-.693,-.307).rotation.x=-Math.PI/2;
 add(cabin,panel(.343,.82,.24,.026,.008),dark,.36,-.817,-.225).rotation.x=-Math.PI/2;
 add(cabin,panel(.285,.397,.114,.048,.027),soft,.36,-.605,.042).rotation.x=-Math.PI/2;
 for(const dx of [-.165,.165]){
  add(cabin,panel(.012,.315,.08,.005,.003),dark,.36+dx,-.628,-.307).rotation.x=-Math.PI/2;
 }
}

function upholstery(cabin,soft,dark){
 const fabric=surface(128,128,(x,y,noise)=>{
  const seam=Math.min(x,128-x);
  const pores=(x%4-2)**2+(y%4-2)**2<2;
  return 179+noise*31-(pores?32:0)-74*Math.exp(-seam*.31);
 });
 fabric.repeat.set(13,5);
 const leather=new T.MeshStandardMaterial({color:0x36383c,roughness:.75,map:fabric,emissive:0x11141a});
 const cushion=panel(.417,.437,.065,.072,.035);
 const bolster=panel(.064,.39,.046,.032,.022);
 const mat=panel(.41,.54,.01,.023,.006);
 for(const x of [-.093,.813]){
  add(cabin,mat,dark,x,-.92,-.54).rotation.x=-Math.PI/2;
  add(cabin,cushion,leather,x,-.682,-.098).rotation.x=-Math.PI/2-.08;
  for(const dx of [-.184,.184]){
   const rail=add(cabin,bolster,soft,x+dx,-.624,-.094);
   rail.rotation.x=-Math.PI/2-.08;
   rail.rotation.y=-dx*1.35;
  }
 }
 // Keep the driver's eye free on narrow screens where it moves backward.
 const seat=new T.Group();
 seat.rotation.x=.18;seat.position.set(.813,-.385,.166);cabin.add(seat);
 add(seat,panel(.405,.478,.071,.09,.041),soft,0,0,0);
 add(seat,panel(.272,.423,.034,.067,.028),leather,0,.001,-.059);
 for(const dx of [-.18,.18]){
  add(seat,bolster,soft,dx,0,-.081).rotation.y=dx*1.7;
 }
 add(seat,panel(.21,.202,.07,.071,.038),soft,0,.349,-.022);
}

function door(cabin,x,side,dark,soft,metal,grille){
 // Work in the door plane. +Z always points into the cabin.
 const door=new T.Group();
 door.rotation.y=-side*Math.PI/2;door.position.x=x;
 door.scale.x=side;cabin.add(door);
 function pad(w,h,d,r,bevel,mat,z,y,inset){
  return add(door,panel(w,h,d,r,bevel),mat,z,y,inset);
 }
 pad(1.96,.32,.058,.055,.021,soft,-.19,-.381,.032);
 pad(1.91,.047,.068,.018,.013,dark,-.19,-.216,.021);
 // Recessed finger pocket with a satin lever angled away from its pivot.
 pad(.24,.070,.004,.033,.003,dark,-.647,-.346,.083);
 const lever=new T.Shape();
 lever.moveTo(-.086,.012).lineTo(.08,.007).quadraticCurveTo(.097,-.005,.072,-.006)
  .lineTo(-.035,-.007).quadraticCurveTo(-.063,-.009,-.074,-.024)
  .lineTo(-.09,-.02).closePath();
 add(door,new T.ExtrudeGeometry(lever,{depth:.006,bevelSize:.003,bevelThickness:.003,
  bevelSegments:3,curveSegments:4}),metal,-.649,-.334,.091).rotation.y=-.09;
 pad(.836,.058,.058,.029,.019,soft,-.27,-.454,.106);
 pad(.216,.015,.042,.007,.004,dark,-.52,-.412,.114);
 for(const z of [-.577,-.519,-.461]){
  pad(.036,.012,.028,.005,.002,soft,z,-.399,.117).rotation.z=.16;
  pad(.004,.003,.023,.001,.001,metal,z+.014,-.39,.117);
 }
 // The triangular sail at the base of the A pillar carries the tweeter.
 pad(.126,.097,.024,.041,.007,dark,-.906,-.163,.069).rotation.z=-.34;
 const ring=add(door,new T.CylinderGeometry(.032,.036,.009,32),metal,-.896,-.155,.087);
 ring.rotation.x=Math.PI/2;
 add(door,new T.CircleGeometry(.03,32),grille,-.896,-.155,.092);
}

export function makeCabinShell(root,{model='y'}={}){
 const cabin=new T.Group();root.add(cabin);
 const material=(color,extra={})=>new T.MeshStandardMaterial({color,emissive:0x10141a,roughness:.7,...extra});
 const trim=(color,extra)=>material(color,{side:T.DoubleSide,vertexColors:true,...extra});
 const dark=material(0x090b0f,{emissive:0x06090d}),soft=material(0x1c2026);
 const piping=material(0x757980,{metalness:.63,roughness:.35,emissive:0x383d42});
 const grain=surface(128,64,(x,y,noise)=>190+noise*58);
 grain.repeat.set(11,3);
 const lower=trim(0x363941,{map:grain}),top=trim(0x25272a,{map:grain}),vent=trim(0x07080c,{emissive:0x030608});
 const grille=material(0x53575c,{map:surface(64,64,(x,y)=>((x+3*Math.floor(y/6))%6-3)**2+(y%6-3)**2<6?24:186)});
 const wood=inlayTexture(false),cloth=inlayTexture(true);
 const styles={
  y:{insert:trim(0xbd895b,{map:wood}),led:0xe8c8a0},
  three:{insert:trim(0xa7abb1,{map:cloth}),led:0x45afff},
  x:{insert:trim(0xdfbb8f,{map:wood}),led:0xa4cbf3},
  truck:{insert:trim(0x45494e),led:0xff893f},
  compact:{insert:trim(0x666e76,{map:cloth}),led:0x879caf},
  pickup:{insert:trim(0x976544,{map:wood}),led:0xe9aa6c},
  van:{insert:trim(0x39424a),led:0x8da2a3},
  coupe:{insert:trim(0x622d30,{map:cloth}),led:0xff3c32}
 };
 const cube=new T.BoxGeometry();
 function box(g,w,h,d,mat,x,y,z,pitch=0){
  const block=new T.Mesh(cube,mat);block.scale.set(w,h,d);block.position.set(x,y,z);
  block.rotation.x=pitch;g.add(block);return block;
 }
 function beam(a,b,r0,r1,mat){
  const start=new T.Vector3(...a),end=new T.Vector3(...b),v=end.clone().sub(start);
  const m=new T.Mesh(new T.CylinderGeometry(r1,r0,v.length(),16),mat);
  m.position.lerpVectors(start,end,.5);m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());
  cabin.add(m);
 }

 // Footwells, sloping phone tray and padded side rails under the display.
 box(cabin,1.84,.84,.16,dark,.36,-.729,-.953);
 const carpet=material(0x050609,{roughness:1,emissive:0x050508,map:grain});
 box(cabin,1.84,.10,2.7,carpet,.36,-.99,0);
 upholstery(cabin,soft,dark);
 tunnel(cabin,dark,soft,piping);
 consoleTray(cabin,dark,soft,piping);
 for(const side of [-1,1]){
  const x=.36+side*.884;
  box(cabin,.095,.815,2.44,dark,x,-.599,0);
  door(cabin,x,side,dark,soft,piping,grille);
  beam([x,-.207,-1.2],[x,.336,-.49],.064,.047,soft);
  beam([x-side*.048,-.198,-1.18],[x-side*.043,.33,-.492],.018,.012,dark);
  beam([x,.33,-.51],[x,.33,.86],.06,.049,soft);
  box(cabin,.129,.68,.135,soft,x,.065,.285);
 }
 box(cabin,1.8,.074,.22,soft,.36,.361,-.444);
 box(cabin,1.8,.025,.03,dark,.36,.322,-.544);
 box(cabin,1.78,.033,1.45,dark,.36,.392,.35);
 // Shaded knee bolster, recessed vent and thin lip under the inlay.
 fascia(cabin,lower,[[-.295,-.854,.2],[-.316,-.832,.32],[-.326,-.813,.8],
  [-.34,-.805,1],[-.36,-.802,.74],[-.409,-.799,.42],[-.47,-.808,.24],[-.555,-.905,.08]]);
 fascia(cabin,vent,[[-.204,-.878,.35],[-.231,-.868,.21],[-.259,-.851,.3],[-.318,-.849,.8]]);
 const blade=trim(0x393c41,{metalness:.4,roughness:.55});
 fascia(cabin,blade,[[-.226,-.867,.32],[-.23,-.842,.94],[-.234,-.845,.21]]);
 fascia(cabin,blade,[[-.297,-.831,.62],[-.3,-.817,1],[-.305,-.819,.54],[-.31,-.835,.21]]);
 const thread=surface(128,8,(x,y)=>x%16<11&&y>1&&y<6?238:48);
 thread.repeat.x=28;
 const seam=trim(0x919699,{map:thread,roughness:.86});
 batchTrim(cabin);
 const variants=new Map();
 function build(id){
  const g=new T.Group(),style=styles[id],angular=id==='truck'||id==='van';
  g.name='cabin-'+id;
  // Rolled dash lip with recessed vent and a thin ambient light diffuser.
  const cap=angular?trim(0x91928f):top;
  fascia(g,cap,angular?
   [[-.19,-1.34,.38],[-.18,-1.16,.43],[-.183,-1.15,.05],[-.18,-1.11,.06],[-.176,-1.1,.52],[-.169,-.985,.59],[-.212,-.851,.97],[-.22,-.867,.42]]:
   [[-.207,-1.335,.22],[-.189,-1.185,.4],[-.192,-1.17,.04],[-.19,-1.12,.07],[-.185,-1.11,.52],[-.18,-1.02,.65],[-.184,-.928,.8],
    [-.19,-.89,.89],[-.2,-.868,.98],[-.21,-.856,1],[-.216,-.855,.56],[-.219,-.887,.15]]);
  if(!angular)fascia(g,seam,[[-.196,-.872,1],[-.199,-.866,1]]);
  fascia(g,style.insert,[[-.247,-.865,.28],[-.249,-.846,.64],[-.255,-.835,.95],
   [-.268,-.825,1],[-.282,-.821,.86],[-.292,-.821,.68],[-.297,-.837,.32]]);
  const light=trim(style.led,{emissive:style.led,emissiveIntensity:id==='y'?.16:.45});
  fascia(g,light,[[-.294,-.82,.78],[-.297,-.823,.52]]);
  const band=style.insert.clone();band.vertexColors=false;
  band.color.multiplyScalar(.62);
  const strip=light.clone();strip.vertexColors=false;
  if(band.map){
   band.map=band.map.clone();band.map.center.set(.5,.5);band.map.rotation=Math.PI/2;
   band.map.repeat.x*=.67;band.map.needsUpdate=true;
  }
  for(const side of [-1,1]){
   const x=.36+side*.797;
   box(g,.012,.0025,1.20,strip,x,-.295,-.357);
   box(g,.012,.046,1.20,band,x,-.269,-.357);
  }
  if(!['y','three','truck'].includes(id)){
   add(g,panel(.344,.126,.098,.035,.014),dark,-.136,-.225,-.845);
   add(g,panel(.351,.114,.008,.031,.009),soft,-.136,-.154,-.842).rotation.x=-Math.PI/2;
  }
  batchTrim(g);
  variants.set(id,g);
  return g;
 }
 let current;
 function update(id){
  if(current)cabin.remove(current);
  model=id;
  current=variants.get(id)||build(id);
  cabin.add(current);
 }
 update(model);
 return {root:cabin,update,get tint(){return styles[model].led}};
}

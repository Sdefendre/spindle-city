import * as T from './vendor/three.module.js';

// Profiles are [height, depth, brightness] samples in driver space. Sweep the
// dashboard from door to door, wrapping the ends towards the front occupants.
function fascia(group,material,rows,wrap=.112){
 const positions=[],colors=[],uv=[],faces=[],segments=48;
 for(let i=0;i<=segments;i++){
  const t=i/segments,edge=(2*t-1)**8;
  for(const [j,[y,z,light]] of rows.entries()){
   const shade=light*(1-.42*edge);
   positions.push(.36+(2*t-1)*.881,y+.012*edge,z+wrap*edge);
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

// Narrow grain lines run along the trim. A deterministic texture stays stable
// across reloads, including on the software renderer.
function inlayTexture(fabric){
 const w=512,h=96,data=new Uint8Array(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=4*(y*w+x),u=x/w*Math.PI*2;
  const fiber=y+Math.sin(u*2+y*.06)*1.2+.75*Math.cos(u*3);
  const noise=Math.sin(13*x+37*y)*.05;
  const grain=fabric?.9+Math.sin(x*2+y*3)*.09:.85+.085*Math.sin(fiber*2.8)+.08*Math.sin(fiber*.5);
  const value=Math.round(206*(grain+noise));
  data.set([value,value,value,255],i);
 }
 const tex=new T.DataTexture(data,w,h);
 tex.colorSpace=T.SRGBColorSpace;tex.wrapS=tex.wrapT=T.RepeatWrapping;
 tex.repeat.set(fabric?4:1,1);tex.magFilter=T.LinearFilter;
 tex.generateMipmaps=true;tex.minFilter=T.LinearMipmapLinearFilter;tex.needsUpdate=true;
 return tex;
}

export function makeCabinShell(root,{model='y'}={}){
 const cabin=new T.Group();root.add(cabin);
 const material=(color,extra={})=>new T.MeshStandardMaterial({color,emissive:0x10141a,roughness:.7,...extra});
 const trim=(color,extra)=>material(color,{side:T.DoubleSide,vertexColors:true,...extra});
 const dark=material(0x0c0e12),soft=material(0x242831),piping=material(0x59616b,{metalness:.56,roughness:.4});
 const lower=trim(0x262a30),top=trim(0x1c2025),vent=trim(0x07080c);
 const wood=inlayTexture(false),cloth=inlayTexture(true);
 const styles={
  y:{insert:trim(0xc48d61,{map:wood}),led:0xe8c8a0},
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
 box(cabin,1.84,.10,2.7,dark,.36,-.99,0);
 box(cabin,.35,.43,.82,dark,.36,-.788,-.39);
 box(cabin,.32,.033,.295,soft,.36,-.527,-.633,.47);
 box(cabin,.30,.013,.255,dark,.36,-.504,-.64,.47);
 for(const dx of [-.166,0,.166]){
  box(cabin,.009,.024,.292,dx?piping:soft,.36+dx,-.504,-.64,.47);
 }
 for(const side of [-1,1]){
  const x=.36+side*.884;
  box(cabin,.095,.815,2.44,dark,x,-.599,0);
  box(cabin,.078,.247,1.88,soft,x-.035*side,-.322,-.245);
  box(cabin,.12,.075,.91,soft,x-.066*side,-.445,-.14,.045);
  box(cabin,.103,.016,.22,dark,x-.066*side,-.402,-.262,.045);
  for(const z of [-.325,-.245])box(cabin,.027,.011,.046,piping,x-.104*side,-.39,z,.12);
  box(cabin,.024,.018,.185,piping,x-.082*side,-.302,-.47);
  box(cabin,.112,.023,1.93,soft,x-.016*side,-.193,-.25);
  beam([x,-.207,-1.2],[x,.336,-.49],.064,.047,soft);
  beam([x-side*.048,-.198,-1.18],[x-side*.043,.33,-.492],.018,.012,dark);
  beam([x,.33,-.51],[x,.33,.86],.06,.049,soft);
  box(cabin,.129,.68,.135,soft,x,.065,.285);
  // Tweeter housing at the foot of the A-pillar.
  const grille=new T.Mesh(new T.CylinderGeometry(.043,.045,.006,30),dark);
  grille.position.set(x-side*.108,-.169,-.924);cabin.add(grille);
 }
 box(cabin,1.8,.074,.22,soft,.36,.361,-.444);
 box(cabin,1.8,.025,.03,dark,.36,.322,-.544);
 box(cabin,1.78,.033,1.45,dark,.36,.392,.35);
 // A continuous shadowed knee panel below the vent slot.
 fascia(cabin,lower,[[-.287,-.858,.3],[-.308,-.821,.71],[-.328,-.807,1],
  [-.355,-.799,.88],[-.409,-.797,.65],[-.47,-.808,.49],[-.524,-.852,.19],[-.583,-.915,.11]]);
 fascia(cabin,vent,[[-.204,-.878,.75],[-.246,-.861,.36],[-.303,-.862,.6]]);
 const variants=new Map();
 function build(id){
  const g=new T.Group(),style=styles[id],angular=id==='truck'||id==='van';
  g.name='cabin-'+id;
  // Rolled dash lip with recessed vent and a thin ambient light diffuser.
  fascia(g,angular?trim(0xb0afa6):top,angular?
   [[-.19,-1.34,.38],[-.169,-.985,.59],[-.219,-.851,.97],[-.23,-.867,.62]]:
   [[-.207,-1.335,.2],[-.189,-1.185,.35],[-.18,-1.02,.57],[-.185,-.928,.7],
    [-.195,-.89,.81],[-.206,-.871,.92],[-.217,-.864,1],[-.224,-.869,.6],[-.226,-.897,.22]]);
  fascia(g,style.insert,[[-.242,-.87,.25],[-.244,-.85,.7],[-.251,-.837,.97],
   [-.266,-.827,1],[-.284,-.821,.8],[-.291,-.822,.56],[-.296,-.841,.26]]);
  const light=trim(style.led,{emissive:style.led,emissiveIntensity:id==='y'?.12:.45});
  fascia(g,light,[[-.292,-.823,.8],[-.295,-.824,.54]]);
  for(const side of [-1,1]){
   const x=.36+side*.808;
   box(g,.01,.004,.82,light,x,-.291,-.49);
   const band=style.insert.clone();band.vertexColors=false;
   if(band.map){
    band.map=band.map.clone();band.map.center.set(.5,.5);band.map.rotation=Math.PI/2;
    band.map.needsUpdate=true;
   }
   box(g,.012,.051,.82,band,x,-.261,-.49);
  }
  if(!['y','three','truck'].includes(id)){
   box(g,.376,.143,.17,dark,-.136,-.233,-.871);
   box(g,.375,.013,.14,soft,-.136,-.156,-.857,-.07);
  }
  variants.set(id,g);
  return g;
 }
 let current;
 function update(id){
  if(current)cabin.remove(current);
  current=variants.get(id)||build(id);
  cabin.add(current);
 }
 update(model);
 return {root:cabin,update};
}

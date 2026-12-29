import * as T from './vendor/three.module.js';
import {roadOverlay} from './wet-reflections.js';
const cache={};
// Keep the shared shape data separate from each avatar's material and pose.
const profile=[[.87,.19],[.95,.22],[1.08,.25],[1.25,.285],[1.37,.30],[1.43,.255],[1.47,.16]];
function torsoGeometry(detail){
 const key=detail?'detailTorsoGeometry':'torsoGeometry';
 return cache[key]??=new T.LatheGeometry(profile.map(([y,x])=>new T.Vector2(x,y)),detail?40:24);
}

// Procedural avatars share these shapes. Placement and animation belong to each mesh.
const capsuleGeometries=new Map(),cylinderGeometries=new Map();
function sharedCapsuleGeometry(radius,height,radialSegments){
 const key=`${radius},${height},${radialSegments}`;
 let geometry=capsuleGeometries.get(key);
 if(!geometry){
  geometry=new T.CapsuleGeometry(radius,height,6,radialSegments);
  capsuleGeometries.set(key,geometry);
 }
 return geometry;
}
function sharedCylinderGeometry(radiusTop,radiusBottom,height,radialSegments){
 const key=`${radiusTop},${radiusBottom},${height},${radialSegments}`;
 let geometry=cylinderGeometries.get(key);
 if(!geometry){
  geometry=new T.CylinderGeometry(radiusTop,radiusBottom,height,radialSegments);
  cylinderGeometries.set(key,geometry);
 }
 return geometry;
}
function resources(){if(cache.ready)return cache;cache.ready=true;
const cloth=document.createElement('canvas');cloth.width=cloth.height=256;let c=cloth.getContext('2d');c.fillStyle='#aaa';c.fillRect(0,0,256,256);for(let i=0;i<256;i+=2){c.fillStyle=i%4?'#b6b6b6':'#969696';c.fillRect(i,0,1,256);c.fillStyle='#8888';c.fillRect(0,i,256,1)}let bump=new T.CanvasTexture(cloth);bump.wrapS=bump.wrapT=T.RepeatWrapping;bump.repeat.set(3,3);
const skinCanvas=document.createElement('canvas');skinCanvas.width=skinCanvas.height=128;const sc=skinCanvas.getContext('2d');sc.fillStyle='#a86a42';sc.fillRect(0,0,128,128);for(let i=0;i<340;i++){const v=(i*97)%128,w=(i*53)%128;sc.fillStyle=i%3?'rgba(76,38,20,.07)':'rgba(255,202,154,.055)';sc.fillRect(v,w,1+(i%3),1)}let skinBump=new T.CanvasTexture(skinCanvas);skinBump.wrapS=skinBump.wrapT=T.RepeatWrapping;skinBump.repeat.set(2,2);
cache.tan=new T.MeshStandardMaterial({color:'#9a7048',roughness:.86,bumpMap:bump,bumpScale:.009});cache.seam=new T.MeshStandardMaterial({color:'#594330',roughness:1});cache.white=new T.MeshStandardMaterial({color:'#e5e3da',roughness:.84,bumpMap:bump,bumpScale:.004});cache.sole=new T.MeshStandardMaterial({color:'#bfc4c4',roughness:.76});cache.skin=new T.MeshPhysicalMaterial({color:'#925b38',roughness:.46,clearcoat:.03,bumpMap:skinBump,bumpScale:.004});cache.beard=new T.MeshStandardMaterial({color:'#171817',roughness:.86});cache.hair=new T.MeshStandardMaterial({color:'#161514',roughness:.9});cache.gold=new T.MeshStandardMaterial({color:'#d2ad59',metalness:.88,roughness:.2});cache.eye=new T.MeshStandardMaterial({color:'#e6dacb',roughness:.34});cache.iris=new T.MeshStandardMaterial({color:'#241a13',roughness:.24});cache.lip=new T.MeshStandardMaterial({color:'#623b2a',roughness:.65});return cache}
export function makeCharacter(scene,{detail=false,variant=null}={}){
const r=resources(),root=new T.Group();scene.add(root);const body=new T.Group();root.add(body);
// The player intentionally keeps the original look when no variant is passed.
// Civilian variants get cloned materials, while sharing the cached canvas textures.
const option=(name,fallback)=>variant?.[name]??fallback;
const tint=(base,color)=>{if(!color)return base;const material=base.clone();material.color.set(color);return material};
const jacket=tint(r.tan,option('jacket',null)),pants=tint(r.tan,option('pants',null)),shirt=tint(r.white,option('shirt',null)),shoes=tint(r.white,option('shoes',null)),sole=tint(r.sole,option('sole',null)),skin=tint(r.skin,option('skin',null)),hair=tint(r.hair,option('hair',null)),beard=tint(r.beard,option('beard',null)),accent=tint(r.gold,option('accent',null));
function add(geo,mat,x,y,z,parent=body){let m=new T.Mesh(geo,mat);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m}
// Each mesh scales the shared unit sphere in its own transform.
const sphere=detail?(r.detailSphere??=new T.SphereGeometry(1,24,16)):(r.sphere??=new T.SphereGeometry(1,12,8));
function ellipsoid(rx,ry,rz,mat,x,y,z,parent=body){let m=add(sphere,mat,x,y,z,parent);m.scale.set(rx,ry,rz);return m}
function capsule(radius,len,mat,x,y,z,parent=body){return add(sharedCapsuleGeometry(radius,len,detail?16:8),mat,x,y,z,parent)}
function tapered(a,b,len,mat,x,y,z,parent=body){return add(sharedCylinderGeometry(a,b,len,detail?12:8),mat,x,y,z,parent)}
function bar(a,b,width,mat,parent=body){let p=new T.Vector3(...a),q=new T.Vector3(...b),d=q.clone().sub(p);let m=add(sharedCylinderGeometry(width,width,d.length(),8),mat,0,0,0,parent);m.position.copy(p.add(q).multiplyScalar(.5));m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());return m}
// Tailored torso: waist, chest and sloped shoulders, rather than a cylinder.
let torso=add(torsoGeometry(detail),jacket,0,0,0);torso.scale.z=.67;
let hips=add(sharedCylinderGeometry(.21,.205,.18,24),pants,0,.86,0);hips.scale.z=.70;ellipsoid(.16,.29,.035,shirt,0,1.19,.164);
// Lower jacket overlap and rear yoke hide mechanical-looking hip and shoulder gaps.
ellipsoid(.235,.075,.145,jacket,0,.92,-.015);
for(let side of [-1,1]){bar([side*.105,.94,.171],[side*.14,1.38,.171],.016,r.seam);let collar=add(new T.BoxGeometry(.10,.15,.018),jacket,side*.11,1.42,.157);collar.rotation.z=side*.45;if(detail){let pocket=add(new T.BoxGeometry(.12,.15,.018),jacket,side*.18,1.07,.153);pocket.rotation.z=-side*.12;bar([side*.12,1.15,.174],[side*.23,1.12,.16],.004,r.seam);bar([side*.20,.96,-.12],[side*.24,1.33,-.15],.003,r.seam)}}
bar([-.20,.94,-.11],[.20,.94,-.11],.009,r.seam);
capsule(.069,.12,skin,0,1.50,0);const head=new T.Group();head.position.set(0,1.70,0);head.scale.set(option('headWidth',1),option('headHeight',1),option('headDepth',1));body.add(head);
// Layered cranium, jaw and facial planes give the close camera a human silhouette.
ellipsoid(.145,.185,.145,skin,0,.01,0,head);ellipsoid(.132,.102,.132,skin,0,-.085,.025,head);if(option('beardStyle','full')!=='none')ellipsoid(.121,.071,.136,beard,0,-.105,.042,head);ellipsoid(.075,.052,.052,skin,0,-.015,.135,head);ellipsoid(.025,.039,.034,skin,0,.018,.174,head);ellipsoid(.048,.012,.016,r.lip,0,-.058,.166,head);
if(!['bald','cap'].includes(option('hairStyle','bald'))){ellipsoid(.151,.065,.151,hair,0,.142,-.005,head);if(option('hairStyle')==='ponytail')ellipsoid(.045,.105,.045,hair,0,.035,-.145,head);if(option('hairStyle')==='mohawk')add(new T.BoxGeometry(.055,.105,.18),hair,0,.16,0,head)}
if(option('hairStyle')==='cap'){ellipsoid(.16,.055,.16,hair,0,.14,-.005,head);add(new T.BoxGeometry(.15,.018,.07),hair,0,.105,.15,head)}
for(let side of [-1,1]){ellipsoid(.026,.047,.022,skin,side*.145,-.003,.002,head);ellipsoid(.044,.024,.017,skin,side*.065,.021,.132,head);ellipsoid(.034,.016,.012,r.eye,side*.059,.046,.148,head);ellipsoid(.012,.013,.009,r.iris,side*.059,.046,.16,head);let brow=add(new T.BoxGeometry(.067,.016,.017),hair,side*.06,.079,.145,head);brow.rotation.z=side*.10;ellipsoid(.011,.011,.007,accent,side*.165,-.029,.012,head);if(detail){ellipsoid(.048,.016,.012,skin,side*.06,.069,.144,head);bar([side*.034,.030,.16],[side*.09,.030,.147],.003,skin,head)}}
let chain=add(cache.necklaceGeometry??=new T.TorusGeometry(.118,.006,6,40,Math.PI),accent,0,1.39,.185);chain.rotation.z=Math.PI;add(new T.BoxGeometry(.021,.032,.008),accent,0,1.27,.198);
const arms=[],legs=[];for(let side of [-1,1]){const upper=new T.Group();upper.position.set(side*.283,1.36,0);upper.rotation.z=side*.075;body.add(upper);ellipsoid(.108,.135,.115,jacket,0,-.035,0,upper);tapered(.09,.078,.25,jacket,0,-.19,0,upper);const lower=new T.Group();lower.position.set(0,-.365,0);upper.add(lower);ellipsoid(.079,.075,.082,jacket,0,.0,0,lower);tapered(.078,.058,.225,jacket,0,-.15,.004,lower);capsule(.061,.014,jacket,0,-.275,0,lower);const hand=ellipsoid(.053,.081,.036,skin,0,-.36,.008,lower);if(detail){for(let f=0;f<4;f++){let finger=capsule(.008,.05,skin,-.03+f*.02,-.41,.016,lower);finger.rotation.x=-.12}let thumb=capsule(.012,.044,skin,side*.05,-.35,.02,lower);thumb.rotation.z=-side*.4}arms.push({upper,lower,hand});
const thigh=new T.Group();thigh.position.set(side*.118,.88,0);root.add(thigh);ellipsoid(.108,.13,.105,pants,0,-.08,0,thigh);tapered(.112,.097,.30,pants,0,-.23,0,thigh);const knee=new T.Group();knee.position.set(0,-.46,0);thigh.add(knee);ellipsoid(.094,.087,.094,pants,0,.005,0,knee);tapered(.091,.069,.26,pants,0,-.16,.005,knee);capsule(.066,.016,pants,0,-.32,0,knee);const foot=new T.Group();foot.position.set(0,-.39,.055);knee.add(foot);ellipsoid(.104,.071,.19,shoes,0,-.005,.035,foot);let shoeSole=add(new T.BoxGeometry(.20,.024,.33),sole,0,-.06,.045,foot);if(detail){for(let j=0;j<4;j++)bar([-.06,.042,-.015+j*.026],[.06,.042,-.015+j*.026],.004,sole,foot);bar([side*.104,-.01,-.04],[side*.104,.01,.11],.005,sole,foot);bar([side*.086,-.15,-.005],[side*.086,-.31,-.005],.003,r.seam,knee)}legs.push({thigh,knee,foot});}
const shadow=add(cache.contactShadowGeometry??=new T.CircleGeometry(.34,32),new T.MeshBasicMaterial({color:'#15201a',opacity:.13,...roadOverlay}),0,.077,0,root);shadow.rotation.x=-Math.PI/2;
let gait=0,previous=0,blend=0,talking=false,lookYaw=0;
return{root,rightHand:arms[0].hand,setPresentation({talking:nextTalking=false,lookYaw:nextLookYaw=0}={}){talking=!!nextTalking;lookYaw=Number.isFinite(nextLookYaw)?nextLookYaw:0},update(time,moving,running,presentation){if(presentation)this.setPresentation(presentation);let dt=Math.min(.05,Math.max(.001,time-previous));previous=time;blend=T.MathUtils.damp(blend,moving?1:0,9,dt);gait+=dt*(running?11:7);let a=Math.sin(gait),b=Math.sin(gait+Math.PI),amp=running?.78:.42;for(let i=0;i<2;i++){let s=i?b:a;legs[i].thigh.rotation.x=s*amp*blend;legs[i].knee.rotation.x=-Math.max(0,-s)*(running?1.15:.65)*blend;legs[i].foot.rotation.x=-legs[i].thigh.rotation.x*.3-legs[i].knee.rotation.x*.45;arms[i].upper.rotation.x=-s*(running?.72:.35)*blend;arms[i].lower.rotation.x=-(.12+(running?.8:.1)*blend)+(talking?Math.sin(time*3.1+i)*.035:0)}const breath=Math.sin(time*1.7);body.position.y=Math.abs(Math.sin(gait*2))*.022*blend+breath*.003;body.rotation.z=a*.025*blend+(talking?Math.sin(time*2.4)*.012:0);body.rotation.y=a*.045*blend;head.rotation.y=-a*.025*blend+T.MathUtils.clamp(lookYaw,-.52,.52);head.rotation.x=talking?Math.sin(time*3.05)*.042:breath*.009;body.rotation.x=(running?.10*blend:0)+(talking?Math.sin(time*4.1)*.008:0)}};
}

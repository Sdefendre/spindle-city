import * as T from './vendor/three.module.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';

// Detailed exterior: "Tesla Model Y 2021" by 763468712 (CC BY 4.0), optimized
// locally. The GLB is pre-normalized (+Z forward, Y up, grounded, 4.75 m), so it
// is used as-is; automotive PBR clearcoat materials are tuned and wheel pivots animated.
export const MODEL_Y_SRC='assets/models/tesla-model-y/model-y.glb';
export const MODEL_Y_CREDIT='“Tesla Model Y 2021” by 763468712, CC BY 4.0, modified (optimized)';
const WHEELS=['FL','FR','RL','RR'];
let warned=false;
function warnOnce(error){if(warned)return;warned=true;console.warn('Detailed EV exterior unavailable; keeping the procedural car.',error)}

function tuneMaterials(model){
 const cache=new Map(),physical=(src,props)=>Object.assign(new T.MeshPhysicalMaterial({name:src.name}),props);
 const remap=src=>{
  const name=(src.name||'').toLowerCase().replace(/\.\d+$/,''),set=props=>{const m=src.clone();Object.assign(m,props);return m};
  switch(name){
   // Pearl White Multi-Coat: crisp automotive clearcoat over warm pearl metallic base.
   case 'body':return physical(src,{color:new T.Color('#f6f5f1'),metalness:.08,roughness:.22,clearcoat:1,clearcoatRoughness:.035,reflectivity:.92,envMapIntensity:1.38});
   // Tinted panoramic glass roof & side windows with crisp coastal sky reflections.
   case 'glass_body':return physical(src,{color:new T.Color('#091017'),metalness:.06,roughness:.03,clearcoat:1,clearcoatRoughness:.02,transparent:true,opacity:.84,depthWrite:false,envMapIntensity:1.95});
   // Crystal polycarbonate headlight & taillight lenses with subtle DRL sheen.
   case 'glass_front_lights':return physical(src,{color:new T.Color('#f0f6fc'),metalness:0,roughness:.02,clearcoat:1,transparent:true,opacity:.36,depthWrite:false,emissive:new T.Color('#dceeff'),emissiveIntensity:.24,envMapIntensity:1.85});
   case 'glass_lights':return physical(src,{color:new T.Color('#eef4f8'),metalness:0,roughness:.02,clearcoat:1,transparent:true,opacity:.32,depthWrite:false,envMapIntensity:1.75});
   // Deep ruby-crimson LED taillight signature bar.
   case 'chrome_rear_lights':return set({color:new T.Color('#a80814'),roughness:.16,metalness:.15,emissive:new T.Color('#e81422'),emissiveIntensity:1.05});
   // Satin black wheel-arch cladding.
   case 'fenders':return set({color:new T.Color('#1b1e23'),metalness:.03,roughness:.62,envMapIntensity:.55});
   case 'chrome':case 'chrome_rear_2':return set({metalness:.98,roughness:.08,envMapIntensity:1.5});
   case 'chrome_dark':return set({metalness:.65,roughness:.24,envMapIntensity:1.0});
   case 'black':case 'black2':return set({metalness:.05,roughness:.44,envMapIntensity:.7});
   case 'interior':return set({metalness:0,roughness:.8});
   case 'tires':return set({metalness:0,roughness:.84,envMapIntensity:.35});
   // Crisp satin alloy wheel rims & machined brake rotors.
   case 'wheels':return set({metalness:.82,roughness:.24,envMapIntensity:1.35});
   case 'alum':return set({metalness:.92,roughness:.22,envMapIntensity:1.25});
   case 'metal':return set({metalness:.88,roughness:.3,envMapIntensity:1.15});
   case 'brakedsk':return set({metalness:.92,roughness:.28,envMapIntensity:1.1});
   case 'calipers':case 'calipers2':return physical(src,{color:src.color?src.color.clone():new T.Color('#b81c24'),metalness:.22,roughness:.26,clearcoat:.7,clearcoatRoughness:.15});
   default:return src;
  }
 };
 model.traverse(node=>{
  if(!node.isMesh)return;node.castShadow=true;node.receiveShadow=true;
  const swap=m=>{if(!m)return m;if(!cache.has(m))cache.set(m,remap(m));return cache.get(m)};
  node.material=Array.isArray(node.material)?node.material.map(swap):swap(node.material);
  if([].concat(node.material).some(m=>m?.transparent))node.castShadow=false;
 });
}

function rigWheels(model,meta){
 const wheels=[];model.updateMatrixWorld(true);
 const inv=new T.Matrix4().copy(model.matrixWorld).invert(),q=new T.Quaternion(),tmp=new T.Matrix4();
 for(const key of WHEELS){
  const steer=model.getObjectByName('Steer_'+key),spin=model.getObjectByName('Wheel_'+key);if(!steer||!spin)continue;
  // Spin about the wheel's local X; flip sign if that axis points to root -X.
  tmp.multiplyMatrices(inv,spin.matrixWorld);tmp.decompose(new T.Vector3(),q,new T.Vector3());
  const sign=Math.sign(new T.Vector3(1,0,0).applyQuaternion(q).x)||1;
  const radius=meta?.wheels?.[key]?.radius||new T.Box3().setFromObject(spin).getSize(new T.Vector3()).y/2||.369;
  wheels.push({steer,spin,front:key[0]==='F',sign,radius,steerBase:steer.quaternion.clone(),spinBase:spin.quaternion.clone(),angle:0});
 }
 return wheels.length===4?wheels:null;
}

/**
 * Load the detailed body into `root`, hiding `fallback` meshes on success.
 * Always resolves (true = detailed model active), warning once on failure.
 */
export function loadDetailedModelY(root,fallback,onWheels,{src=MODEL_Y_SRC,onBody=null}={}){
 return new Promise(resolve=>{
  const start=()=>{
   const meta=fetch(src.replace(/[^/]+$/,'asset.json')).then(r=>r.ok?r.json():null).catch(()=>null);
   new GLTFLoader().load(src,async gltf=>{
    try{
     const model=gltf.scene||gltf.scenes?.[0];if(!model)throw new Error('GLB has no scene');
     const wheels=rigWheels(model,await meta);tuneMaterials(model);model.name='Electric Crossover (detailed)';
     // Crisp grounded ambient occlusion contact shadow under the vehicle chassis
     const sc=document.createElement('canvas');sc.width=sc.height=128;const sg=sc.getContext('2d'),sr=sg.createRadialGradient(64,64,12,64,64,62);
     sr.addColorStop(0,'rgba(4,6,10,0.88)');sr.addColorStop(.52,'rgba(4,6,10,0.54)');sr.addColorStop(.82,'rgba(4,6,10,0.16)');sr.addColorStop(1,'rgba(4,6,10,0)');
     sg.fillStyle=sr;sg.fillRect(0,0,128,128);
     const blob=new T.Mesh(new T.PlaneGeometry(2.38,5.08),new T.MeshBasicMaterial({map:new T.CanvasTexture(sc),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3}));
     blob.rotation.x=-Math.PI/2;blob.position.y=.032;blob.renderOrder=1;model.add(blob);
     root.add(model);for(const node of fallback)node.visible=false;
     const bodyNode=model.getObjectByName('Body');if(bodyNode&&onBody)onBody(bodyNode);
     if(wheels){const axis=new T.Vector3(1,0,0),up=new T.Vector3(0,1,0),q=new T.Quaternion();onWheels((speed,steer,dt)=>{for(const w of wheels){w.angle+=w.sign*speed*dt/w.radius;w.spin.quaternion.copy(w.spinBase).multiply(q.setFromAxisAngle(axis,w.angle));w.steer.quaternion.copy(w.steerBase).multiply(q.setFromAxisAngle(up,w.front?steer:0))}})}
     resolve(true);
    }catch(error){warnOnce(error);resolve(false)}
   },undefined,error=>{warnOnce(error);resolve(false)});
  };
  // Never block the first frame: start decoding once the browser is idle.
  if(typeof requestIdleCallback==='function')requestIdleCallback(start,{timeout:1500});else setTimeout(start,200);
 });
}

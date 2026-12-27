import {loadCharacter,playerAsset,softenFacialHair} from './character-assets.js';
import * as T from './vendor/three.module.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {makeCharacter} from './character.js';

// Progressive replacement: gameplay begins with the existing procedural player,
// then a locally hosted rigged GLB replaces its visible meshes once it is decoded.
const loader=new GLTFLoader();
const clipNames={idle:/\b(idle|stand|breath)\b/i,walk:/\b(walk|walking)\b/i,run:/\b(run|jog|sprint)\b/i};
function findClip(clips,kind){return clips.find(clip=>clipNames[kind].test(clip.name))||null}
function prepareModel(model,{height=1.8,facingOffset=0}={}){
 const box=new T.Box3().setFromObject(model),size=box.getSize(new T.Vector3());
 if(size.y>0)model.scale.multiplyScalar(height/size.y);
 const fitted=new T.Box3().setFromObject(model);model.position.y-=fitted.min.y;model.rotation.y=facingOffset;
 model.traverse(node=>{if(!node.isMesh)return;node.castShadow=true;node.receiveShadow=true;node.frustumCulled=true;for(const mat of Array.isArray(node.material)?node.material:[node.material]){if(!mat)continue;if(mat.map)mat.map.colorSpace=T.SRGBColorSpace;mat.envMapIntensity=mat.envMapIntensity||.78;const n=(mat.name||'').toLowerCase();if(/skin|face|body/.test(n)){mat.roughness=Math.min(mat.roughness??.55,.5);mat.metalness=0}else if(/hair|beard/.test(n))mat.roughness=Math.max(mat.roughness??.7,.72);else mat.roughness=Math.max(mat.roughness??.65,.52);softenFacialHair(mat);mat.needsUpdate=true}});
}
function makePresence(model){
 const rig={head:null,neck:null,chest:null,rest:new Map()};model.traverse(n=>{if(!n.isBone)return;const id=n.name.toLowerCase();if(!rig.head&&/(^|[_ .])head/.test(id))rig.head=n;else if(!rig.neck&&/neck/.test(id))rig.neck=n;else if(!rig.chest&&/(chest|upperchest)/.test(id))rig.chest=n;});
 for(const b of [rig.head,rig.neck,rig.chest])if(b)rig.rest.set(b,b.rotation.clone());return rig;
}
function animatePresence(rig,time,talking,lookYaw){
 if(!rig)return;for(const [b,r] of rig.rest)r.copy(b.rotation);const nod=talking?Math.sin(time*3)*.043:Math.sin(time*.8)*.01;
 if(rig.chest)rig.chest.rotation.x+=Math.sin(time*1.6)*.008+(talking?Math.sin(time*4.2)*.01:0);
 if(rig.neck)rig.neck.rotation.x+=nod;if(rig.head){rig.head.rotation.x+=nod;rig.head.rotation.y+=T.MathUtils.clamp(lookYaw,-.52,.52)}
}

/** A drop-in replacement for makeCharacter with `root` and `update` preserved. */
export function makeDetailedCharacter(scene,{src=playerAsset,detail=true,height=1.8,facingOffset=0,onLoad,onError}={}){
 let fallback=makeCharacter(scene,{detail});
 const root=fallback.root,fallbackChildren=[...root.children];
 let mixer=null,active=null,lastTime=null,talking=false,lookYaw=0,presence=null;const actions={};
 const setAction=(name,fade=.18)=>{const next=actions[name]||actions.idle||actions.walk||actions.run;if(!next||next===active)return;next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();if(active)active.crossFadeTo(next,fade,false);active=next};
 const ready=loadCharacter(loader,src).then(gltf=>{
  const model=gltf.scene||gltf.scenes?.[0];if(!model)return false;
  prepareModel(model,{height,facingOffset});
  mixer=new T.AnimationMixer(model);for(const name of ['idle','walk','run']){const clip=findClip(gltf.animations||[],name);if(clip)actions[name]=mixer.clipAction(clip)}
  presence=makePresence(model);
  setAction('idle',0);
  root.add(model);
  // Invisible Object3Ds still get world-matrix updates during rendering.
  root.remove(...fallbackChildren);
  fallback=null;
  onLoad?.({model,animations:gltf.animations||[]});
  return true;
 }).catch(error=>{onError?.(error);return false});
 return {
  root,ready,
  get isDetailed(){return fallback===null},
  setPresentation({talk=false,lookYaw:nextLookYaw=0}={}){
   talking=!!talk;lookYaw=Number.isFinite(nextLookYaw)?nextLookYaw:0;
   fallback?.setPresentation?.({talking,lookYaw});
  },
  update(time,moving,running,presentation){
   if(presentation)this.setPresentation(presentation);
   if(fallback)return fallback.update(time,moving,running,{talking,lookYaw});
   const dt=lastTime===null?0:Math.min(.05,Math.max(0,time-lastTime));
   lastTime=time;
   setAction(running&&moving?'run':moving?'walk':'idle');
   if(presence)for(const [b,r] of presence.rest)b.rotation.copy(r);
   mixer.update(dt);
   animatePresence(presence,time,talking,lookYaw);
  },
 };
}

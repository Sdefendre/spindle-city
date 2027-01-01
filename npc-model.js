import {loadCharacter,walkerAsset,workwearAsset,firstWalker,softenFacialHair} from './character-assets.js';
import {createFace} from './speech-motion.js';
import * as T from './vendor/three.module.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {makeCharacter} from './character.js';

// Standalone callers default to three Ara rigs. The city combines those
// with smaller tevy models. See CREDITS.md for sources and conversions.
export const MAX_CONCURRENT_RIGGED_NPCS = 3;

export const NPC_VARIANTS = Object.freeze({
  casualWalker: {src:'assets/models/npcs/casual-walker.glb',height:1.82,facingOffset:0},
  hiker: {src:'assets/models/npcs/hiker.glb',height:1.75,facingOffset:0},
  dogWalker: {src:'assets/models/npcs/dog-walker.glb',height:1.83,facingOffset:0},
  roadWorker: {src:'assets/models/npcs/road-worker.glb',height:1.87,facingOffset:0},
  womanCasual: Object.freeze({
    label: 'Woman in casual clothes',
    src: new URL(walkerAsset, import.meta.url).href,
    height: 1.68,
    facingOffset: 0,
  }),
  manWorkwear: Object.freeze({
    label: 'Man in workwear',
    src: new URL(workwearAsset, import.meta.url).href,
    height: 1.80,
    facingOffset: 0,
  }),
  manJacket: Object.freeze({
    label: 'Man in a jacket',
    src: new URL('./assets/models/npcs/npc_man_jacket.glb', import.meta.url).href,
    height: 1.74,
    facingOffset: 0,
  }),
});

const loader = new GLTFLoader();
const sourceLoads = new Map();
let reservedRigSlots = 0;

function findClip(clips, kind) {
  const names = kind === 'idle' ? /\b(idle|stand|breath|talk)\b/i : /\b(walk|walking|stroll)\b/i;
  return clips.find((clip) => names.test(clip.name)) || (kind==='idle'?clips[0]:null);
}

/** Clone an NPC with its own bones and one palette per source skin. */
function cloneRig(source) {
  const sourceForClone = new Map();
  const cloneForSource = new Map();
  const skeletons = new Map();
  const clone = source.clone(true);
  const walkBoth = (a, b) => {
    sourceForClone.set(b, a);
    cloneForSource.set(a, b);
    for (let i = 0; i < a.children.length; i += 1) walkBoth(a.children[i], b.children[i]);
  };
  walkBoth(source, clone);
  clone.traverse((node) => {
    if (!node.isSkinnedMesh) return;
    const sourceMesh = sourceForClone.get(node);
    const sourceSkeleton = sourceMesh?.skeleton;
    if (!sourceSkeleton) return;
    // Primitives from one skin can share a bone palette within this NPC.
    let skeleton = skeletons.get(sourceSkeleton);
    if (!skeleton) {
      skeleton = sourceSkeleton.clone();
      skeleton.bones = sourceSkeleton.bones.map((bone) => cloneForSource.get(bone));
      skeletons.set(sourceSkeleton, skeleton);
    }
    node.bind(skeleton, sourceMesh.bindMatrix);
  });
  return clone;
}

// Three copies the color map to the depth material before every draw. Only
// cutouts need its alpha. Don't upload a whole outfit just to cast a shadow.
function prepareShadow(renderer, object, camera, shadowCamera, geometry, depth) {
  if (!depth.alphaTest && !depth.alphaHash) depth.map = null;
}

// These bounds come from the local npc_woman_casual GLB, before its normal
// height scale. They deliberately cover only the centre torso under the blouse:
// arms, shorts/legs, neck, and face remain on the authored skin mesh.
const WOMAN_CASUAL_BLOUSE = Object.freeze({minY:.82,maxY:1.27,maxX:.19,minZ:-.075,maxZ:.15});
function coveredByWomanCasualBlouse(position, index) {
 const {minY,maxY,maxX,minZ,maxZ}=WOMAN_CASUAL_BLOUSE;
 const x=position.getX(index),y=position.getY(index),z=position.getZ(index);
 return Math.abs(x)<maxX&&y>minY&&y<maxY&&z>minZ&&z<maxZ;
}

/** Remove only fully concealed torso skin triangles from the casual-woman rig. */
export function removeWomanCasualCoveredSkin(model) {
 let removed=0;
 model.traverse((node)=>{
  if(!node.isMesh||!node.geometry?.index)return;
  const materials=Array.isArray(node.material)?node.material:[node.material];
  if(!materials.some(material=>/skin|body/i.test(material?.name||'')))return;
  const position=node.geometry.getAttribute('position'),source=node.geometry.index.array;
  if(!position||source.length%3)return;
  const kept=[];let removedHere=0;
  for(let i=0;i<source.length;i+=3){
   const concealed=coveredByWomanCasualBlouse(position,source[i])&&coveredByWomanCasualBlouse(position,source[i+1])&&coveredByWomanCasualBlouse(position,source[i+2]);
   if(concealed){removed++;removedHere++;continue;}
   kept.push(source[i],source[i+1],source[i+2]);
  }
  if(!removedHere)return;
  // A clone scopes the index change to this rig instance: other NPC variants
  // and the source cached by GLTFLoader retain their original geometry.
  const geometry=node.geometry.clone();
  geometry.setIndex(kept);geometry.computeBoundingSphere();
  node.geometry=geometry;
 });
 return removed;
}

export function prepareNPCModel(model, height, warmTexture, facingOffset=0) {
  const box = new T.Box3().setFromObject(model);
  const size = box.getSize(new T.Vector3());
  if (size.y > 0) model.scale.multiplyScalar(height / size.y);
  model.position.y -= new T.Box3().setFromObject(model).min.y;
  model.rotation.y=facingOffset;
  model.traverse((node) => {
    if (!node.isMesh) return;
    node.castShadow = true;
    node.onBeforeShadow = prepareShadow;
    node.receiveShadow = true;
    node.frustumCulled = true;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (!material) continue;
      // The source rigs contain authored PBR maps. Preserve those maps and tune
      // their response for the city's soft outdoor environment instead of
      // flattening them into the old procedural-crowd look.
      material.envMapIntensity = material.envMapIntensity || .72;
      const name=(material.name||'').toLowerCase();
      if (/skin|face|body/.test(name)) { material.roughness=Math.min(material.roughness??.55,.52); material.metalness=0; }
      else if (/hair|beard/.test(name)) material.roughness=Math.max(material.roughness??.7,.72);
      else material.roughness=Math.max(material.roughness??.7,.58);
      softenFacialHair(material);
      material.needsUpdate=true;
      if (material?.map) {
        material.map.colorSpace = T.SRGBColorSpace;
        warmTexture?.(material.map, !!(material.alphaTest || material.alphaHash));
      }
      if (material?.normalMap) warmTexture?.(material.normalMap, false);
    }
  });
}

function presenceRig(model){
 const found={head:null,neck:null,chest:null,spine:null,shoulders:[]};
 model.traverse(node=>{if(!node.isBone)return;const n=node.name.toLowerCase();
  if(!found.head&&/(^|[_ .])head/.test(n))found.head=node;
  else if(!found.neck&&/neck/.test(n))found.neck=node;
  else if(!found.chest&&/(chest|upperchest)/.test(n))found.chest=node;
  else if(!found.spine&&/spine/.test(n))found.spine=node;
  if(n==='righthand'||n==='hand_r')found.rightHand=node;
  if(/shoulder|clavicle/.test(n))found.shoulders.push(node);
 });
 const rest=new Map();for(const bone of [found.head,found.neck,found.chest,found.spine,...found.shoulders])if(bone)rest.set(bone,bone.rotation.clone());
 return {found,rest};
}
function animatePresence(rig,time,talking=false,lookYaw=0){
 if(!rig)return;const breath=Math.sin(time*1.65),nod=talking?Math.sin(time*3.1)*.045:Math.sin(time*.72)*.012;
 for(const [bone,base] of rig.rest)base.copy(bone.rotation);
 if(rig.found.chest)rig.found.chest.rotation.x+=breath*.009+(talking?Math.sin(time*4.4)*.012:0);
 if(rig.found.spine)rig.found.spine.rotation.z+=breath*.006;
 if(rig.found.neck)rig.found.neck.rotation.x+=nod;
 if(rig.found.head){rig.found.head.rotation.x+=nod;rig.found.head.rotation.y+=T.MathUtils.clamp(lookYaw,-.52,.52);}
 if(talking)rig.found.shoulders.forEach((bone,i)=>{bone.rotation.z+=(i?1:-1)*Math.sin(time*2.3)*.012;});
}

function loadSource(variant) {
  if (!sourceLoads.has(variant)) {
    const config = NPC_VARIANTS[variant];
    if (!config) return Promise.reject(new Error(`Unknown NPC variant: ${variant}`));
    sourceLoads.set(variant, loadCharacter(loader,config.src));
  }
  return sourceLoads.get(variant);
}

/**
 * Create an NPC immediately. It begins as a procedural fallback, then swaps
 * to a locally hosted rigged model when one of the shared source loads resolves.
 *
 * Call `npc.update(timeSeconds, isWalking)` once each frame. Call `dispose()`
 * when removing the NPC so its reserved rig slot is returned.
 */
export function createNPC(scene, {
  variant = 'womanCasual',
  fallbackVariant = null,
  detail = false,
  proceduralFallback = true,
  preferRigged = true,
  maxRigged = MAX_CONCURRENT_RIGGED_NPCS,
  warmTexture,
  onLoad,
  onError,
} = {}) {
  const fallback = proceduralFallback ? makeCharacter(scene, {detail,variant:fallbackVariant}) : null;
  const root = fallback?.root ?? new T.Group();
  const fallbackChildren = fallback ? [...root.children] : [];
  if (!fallback) scene.add(root);
  const config = NPC_VARIANTS[variant];
  const canReserve = preferRigged && !!config && reservedRigSlots < Math.max(0, maxRigged);
  if (canReserve) reservedRigSlots += 1;
  let slotHeld = canReserve;

  let model = null;
  let mixer = null;
  let active = null;
  let lastTime = null;
  let disposed = false;
  let rigged = false;
  let talking=false,lookYaw=0,presence=null,face;
  const actions = {};
  const chooseAction = (walking, fade = 0.18) => {
    const next = (walking ? actions.walk : actions.idle) || actions.idle || actions.walk;
    if (!next || next === active) return;
    next.reset().setEffectiveWeight(1).play();
    if (active) active.crossFadeTo(next, fade, false);
    active = next;
  };
  const releaseSlot = () => {
    if (!slotHeld) return;
    slotHeld = false;
    reservedRigSlots = Math.max(0, reservedRigSlots - 1);
  };

  const ready = !canReserve ? Promise.resolve(false) : loadSource(variant).then((gltf) => {
    if (disposed) {
      releaseSlot();
      return false;
    }
    const source = gltf.scene || gltf.scenes?.[0];
    if (!source) throw new Error(`NPC model has no scene: ${variant}`);
    model = cloneRig(source);
    if(variant==='womanCasual')removeWomanCasualCoveredSkin(model);
    prepareNPCModel(model, config.height, warmTexture, config.facingOffset||0);
    const nextMixer = new T.AnimationMixer(model);
    for (const name of ['idle', 'walk']) {
      const clip = findClip(gltf.animations || [], name);
      if (clip) actions[name] = nextMixer.clipAction(clip);
    }
    chooseAction(false, 0);
    presence=presenceRig(model);
    root.add(model);
    // Scene matrix updates still visit hidden children of a loaded rig.
    if (fallback) root.remove(...fallbackChildren);
    mixer = nextMixer;
    rigged = true;
    onLoad?.({model, animations: gltf.animations || [], variant});
    return true;
  }).catch((error) => {
    releaseSlot();
    onError?.(error);
    return false;
  });

  return {
    root,
    ready,
    variant,
    get isRigged() { return rigged; },
    get height() { return rigged ? config.height : undefined; },
    get rightHand() { return rigged ? presence.found.rightHand : fallback?.rightHand; },
    setPresentation({talk=false,lookYaw:nextLookYaw=0,mouth=0}={}) {
      talking=!!talk;lookYaw=Number.isFinite(nextLookYaw)?nextLookYaw:0;
      if(model&&talk&&face===undefined)face=createFace(model,variant);
      face?.(talk?mouth:0);
    },
    update(time, walking = false, running = false, presentation) {
      if(presentation)this.setPresentation(presentation);
      if (!mixer) return fallback?.update(time, walking, running,{talking,lookYaw});
      const delta = lastTime === null ? 0 : Math.min(0.05, Math.max(0, time - lastTime));
      lastTime = time;
      chooseAction(walking);
      if(presence)for(const [bone,base] of presence.rest)bone.rotation.copy(base);
      mixer.update(delta*(running?1.65:1));
      animatePresence(presence,time,talking,lookYaw);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (mixer) mixer.stopAllAction();
      releaseSlot();
      root.removeFromParent();
    },
  };
}

export function getNPCModelStats() {
  return {reservedRigSlots, cachedVariants: [...sourceLoads.keys()]};
}

// Keep a bounded pool of independent skeletons. A small distance bias avoids
// swapping two people's outfits every time they pass one another.
export function assignWalkers(slots,people,player,limit){
 const owners=new Set(slots.map(s=>s.person));
 const rank=p=>Math.hypot(p.x-player.x,p.y-player.y)-(owners.has(p)?24:0);
 const wanted=new Set(people.filter(p=>!p.knocked&&p.c.root.visible)
  .sort((a,b)=>rank(a)-rank(b)).slice(0,limit));
 for(const slot of slots){
  if(!slot.person)continue;
  if(wanted.delete(slot.person))continue;
  slot.rig.root.visible=false;
  slot.originalParent?.add(slot.original.root);
  slot.person.c=slot.original;
  slot.person=null;
  slot.original=null;
  slot.originalParent=null;
 }
 for(const slot of slots){
  if(slot.person||!wanted.size||!slot.rig.isRigged)continue;
  const person=wanted.values().next().value;
  wanted.delete(person);
  slot.person=person;
  slot.original=person.c;
  const originalRoot=slot.original.root;
  originalRoot.visible=false;
  // The detailed rig takes this walker's place until the slot is reassigned.
  slot.originalParent=originalRoot.parent;
  originalRoot.removeFromParent();
  person.c=slot.rig;
  person.c.root.scale.setScalar(person.scale);
  person.c.root.position.copy(slot.original.root.position);
  person.c.root.visible=true;
 }
}

export function walkerPool(scene,mobile,warmTexture,city){
 const variants=['womanCasual','manJacket','manWorkwear','hiker','dogWalker','roadWorker','casualWalker'];
 const primary=variants.indexOf(firstWalker(city));
 variants.unshift(...variants.splice(primary,1));
 const slots=variants.slice(0,mobile?4:7).map(variant=>{
  // The original walker remains visible until a slot has a loaded rig.
  const rig=createNPC(scene,{variant,warmTexture,maxRigged:variants.length,proceduralFallback:false});
  rig.root.visible=false;
  return {rig};
 });
 let elapsed=1;
 return (people,player,dt,tier)=>{
  elapsed+=dt;
  if(elapsed<.5)return;
  elapsed=0;
  assignWalkers(slots,people,player,mobile||tier==='mobile'?4:tier==='balanced'?6:7);
 };
}

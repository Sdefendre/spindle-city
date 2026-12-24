import * as T from './vendor/three.module.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {makeCharacter} from './character.js';

// Standalone callers default to three Ara rigs. The city combines those
// with smaller tevy models. See CREDITS.md for sources and conversions.
export const MAX_CONCURRENT_RIGGED_NPCS = 3;

export const NPC_VARIANTS = Object.freeze({
  casualWalker: {src:'assets/models/npcs/casual-walker.glb',height:1.82},
  hiker: {src:'assets/models/npcs/hiker.glb',height:1.75},
  dogWalker: {src:'assets/models/npcs/dog-walker.glb',height:1.83},
  roadWorker: {src:'assets/models/npcs/road-worker.glb',height:1.87},
  womanCasual: Object.freeze({
    label: 'Woman in casual clothes',
    src: new URL('./assets/models/npcs/npc_woman_casual.glb', import.meta.url).href,
    height: 1.68,
  }),
  manWorkwear: Object.freeze({
    label: 'Man in workwear',
    src: new URL('./assets/models/npcs/npc_man_workwear.glb', import.meta.url).href,
    height: 1.80,
  }),
  manJacket: Object.freeze({
    label: 'Man in a jacket',
    src: new URL('./assets/models/npcs/npc_man_jacket.glb', import.meta.url).href,
    height: 1.74,
  }),
});

const loader = new GLTFLoader();
const sourceLoads = new Map();
let reservedRigSlots = 0;

function findClip(clips, kind) {
  const names = kind === 'idle' ? /\b(idle|stand|breath)\b/i : /\b(walk|walking)\b/i;
  return clips.find((clip) => names.test(clip.name)) || null;
}

/** Clone skinned meshes with independent bones, equivalent to SkeletonUtils.clone(). */
function cloneRig(source) {
  const sourceForClone = new Map();
  const cloneForSource = new Map();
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
    if (!sourceMesh?.skeleton) return;
    const skeleton = sourceMesh.skeleton.clone();
    skeleton.bones = sourceMesh.skeleton.bones.map((bone) => cloneForSource.get(bone));
    node.bind(skeleton, sourceMesh.bindMatrix);
  });
  return clone;
}

// Three copies the color map to the depth material before every draw. Only
// cutouts need its alpha. Don't upload a whole outfit just to cast a shadow.
function prepareShadow(renderer, object, camera, shadowCamera, geometry, depth) {
  if (!depth.alphaTest && !depth.alphaHash) depth.map = null;
}

export function prepareNPCModel(model, height, warmTexture) {
  const box = new T.Box3().setFromObject(model);
  const size = box.getSize(new T.Vector3());
  if (size.y > 0) model.scale.multiplyScalar(height / size.y);
  model.position.y -= new T.Box3().setFromObject(model).min.y;
  model.traverse((node) => {
    if (!node.isMesh) return;
    node.castShadow = true;
    node.onBeforeShadow = prepareShadow;
    node.receiveShadow = true;
    node.frustumCulled = true;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (material?.map) {
        material.map.colorSpace = T.SRGBColorSpace;
        warmTexture?.(material.map, !!(material.alphaTest || material.alphaHash));
      }
      if (material?.normalMap) warmTexture?.(material.normalMap, false);
    }
  });
}

function loadSource(variant) {
  if (!sourceLoads.has(variant)) {
    const config = NPC_VARIANTS[variant];
    if (!config) return Promise.reject(new Error(`Unknown NPC variant: ${variant}`));
    sourceLoads.set(variant, loader.loadAsync(config.src));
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
  preferRigged = true,
  maxRigged = MAX_CONCURRENT_RIGGED_NPCS,
  warmTexture,
  onLoad,
  onError,
} = {}) {
  const fallback = makeCharacter(scene, {detail,variant:fallbackVariant});
  const root = fallback.root;
  const fallbackChildren = [...root.children];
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
    prepareNPCModel(model, config.height, warmTexture);
    root.add(model);
    for (const child of fallbackChildren) child.visible = false;
    mixer = new T.AnimationMixer(model);
    for (const name of ['idle', 'walk']) {
      const clip = findClip(gltf.animations || [], name);
      if (clip) actions[name] = mixer.clipAction(clip);
    }
    chooseAction(false, 0);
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
    update(time, walking = false, running = false) {
      if (!mixer) return fallback.update(time, walking, running);
      const delta = lastTime === null ? 0 : Math.min(0.05, Math.max(0, time - lastTime));
      lastTime = time;
      chooseAction(walking);
      mixer.update(delta*(running?1.65:1));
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
  slot.person.c=slot.original;
  slot.person=null;
  slot.original=null;
 }
 for(const slot of slots){
  if(slot.person||!wanted.size||!slot.rig.isRigged)continue;
  const person=wanted.values().next().value;
  wanted.delete(person);
  slot.person=person;
  slot.original=person.c;
  slot.original.root.visible=false;
  person.c=slot.rig;
  person.c.root.scale.setScalar(person.scale);
 }
}

export function walkerPool(scene,mobile,warmTexture){
 const variants=['casualWalker','hiker','dogWalker','roadWorker','womanCasual','manJacket','manWorkwear'];
 const slots=variants.slice(0,mobile?4:7).map(variant=>{
  const rig=createNPC(scene,{variant,warmTexture,maxRigged:variants.length});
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

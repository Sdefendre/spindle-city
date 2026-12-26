import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../dist/vendor/three.module.js';
import {makePlayerSuv} from '../dist/vehicles.js';

test('player EV has an immediate procedural root before the detailed GLB resolves',()=>{
 const city={scene:new T.Scene(),contactShadowMat:new T.MeshBasicMaterial()};
 const root=makePlayerSuv(city,'high','y');
 assert.ok(root.userData.placeholder);assert.equal(root.name,'Tesla Model Y');
 assert.equal(typeof root.userData.updateWheels,'function');assert.ok(root.userData.paint&&root.userData.tail);
});

test('late body swap keeps the active car, pose and shared materials intact',async()=>{
 const {loadEV,upgradeEV}=await import('../dist/vehicles.js');
 const {readFile}=await import('node:fs/promises');
 const city={scene:new T.Scene(),contactShadowMat:new T.MeshBasicMaterial()};
 const root=makePlayerSuv(city,'high','y');
 root.position.set(1,2,3);root.rotation.y=.3;
 let disposed=false;
 city.contactShadowMat.addEventListener('dispose',()=>disposed=true);
 assert.equal(upgradeEV(root,city,'high','y'),false);
 const bytes=await readFile(new URL('../dist/assets/models/ev/y.glb',import.meta.url));
 await loadEV('y',bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
 assert.ok(upgradeEV(root,city,'high','y'));
 assert.equal(upgradeEV(root,city,'high','y'),false);
 assert.equal(root.userData.placeholder,false);
 assert.equal(city.scene.children.length,1);assert.equal(city.scene.children[0],root);
 assert.deepEqual(root.position.toArray(),[1,2,3]);assert.equal(root.rotation.y,.3);
 assert.equal(root.children.filter(n=>n.name==='Wheel').length,4);
 assert.equal(disposed,false);
});

test('optional scenery can occupy at most three slots, even when some assets fail',async()=>{
 const {background}=await import('../dist/background-assets.js');
 let active=0,peak=0;
 const results=await Promise.allSettled(Array.from({length:12},(_,i)=>background(async()=>{
  peak=Math.max(peak,++active);
  await new Promise(resolve=>setImmediate(resolve));
  active--;
  if(i%2)throw Error('unavailable');
 })));
 assert.equal(peak,3);assert.equal(results.filter(r=>r.status==='fulfilled').length,6);
});

test('scenery starts on resident success, error, driving or expiry without blocking the next city',async()=>{
 const {prioritize,background,startScenery}=await import('../dist/background-assets.js');
 for(const event of ['success','error','driving','timeout']){
  let finish,fail;
  const actor=new Promise((resolve,reject)=>{finish=resolve;fail=reject});
  prioritize(actor,event==='timeout'?5:3000);
  let loaded=false;
  const result=background(()=>{loaded=true});
  await Promise.resolve();
  assert.equal(loaded,false);
  if(event==='success')finish();
  if(event==='error')fail(Error('unavailable'));
  if(event==='driving')startScenery();
  await result;
  assert.equal(loaded,true);
 }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {initPhoto} from '../dist/photo.js';
import {stopForSafety} from '../dist/hud.js';

function element(){
 const classes=new Set();
 return Object.assign(new EventTarget(),{
  children:[],append(child){this.children.push(child)},querySelectorAll:()=>[],setAttribute(){},
  focus(){},blur(){},showModal(){this.open=true},close(){this.open=false},setPointerCapture(){},
  classList:{contains:k=>classes.has(k),add:(...keys)=>keys.forEach(k=>classes.add(k)),remove:k=>classes.delete(k),
   toggle(k,yes=!classes.has(k)){if(yes)classes.add(k);else classes.delete(k)}},
 });
}

test('photo gestures and controller are isolated and restore cinematic and the camera on exit',t=>{
 const els={},get=id=>els[id]??=element();
 globalThis.window=new EventTarget();globalThis.document={body:get('body'),createElement:element,getElementById:id=>id==='bustedFade'?null:get(id)};
 t.after(()=>{delete globalThis.document;delete globalThis.window});
 const camera={eye:[0,2,6],target:[0,1.37,0],fov:68},canvas={style:{filter:''}},subject={at:[0,0,0],visible:true},frames=[];
 const same=(a,b)=>a.every((v,i)=>v===b[i]);
 const saved=structuredClone(camera),stage=get('photoStage'),dialog=get('photoMode');
 const photo=initPhoto({camera,canvas,cockpit:{visible:false},getSubject:()=>subject,render:time=>frames.push(time),resetInput(){}});
 const pointer=(pointerId,clientX)=>({pointerId,clientX,clientY:20});
 const pad=pressed=>photo.pad({pressed,look:{x:0,y:0},move:{x:0,y:0},throttle:0,brake:0,reverse:0},.016);
 photo.open();photo.frame(.016);assert.ok(photo.active&&document.body.classList.contains('cinematic'));
 photo.frame(.016);assert.equal(frames.length,1,'idle frames do not draw');
 window.dispatchEvent(new Event('resize'));window.dispatchEvent(new Event('resize'));
 photo.frame(.016);photo.frame(.016);assert.equal(frames.length,2,'one redraw after resize');
 stage.onpointerdown(pointer(1,10));stage.onpointermove(pointer(1,50));
 assert.ok(!same(saved.eye,camera.eye));photo.frame(.016);assert.equal(frames.length,3);
 stage.onpointerdown(pointer(2,100));stage.onpointermove(pointer(2,140));stage.onpointerup(pointer(1,50));stage.onpointerup(pointer(2,140));
 assert.ok(camera.fov<saved.fov);
 pad({right:true,map:true});assert.match(canvas.style.filter,/grayscale/);assert.ok(dialog.classList.contains('clean'));
 stage.onpointerdown(pointer(3,20));stage.onpointerup(pointer(3,20));assert.ok(dialog.classList.contains('clean'));
 stage.onclick();assert.ok(!dialog.classList.contains('clean'));
 dialog.dispatchEvent(Object.assign(new Event('keydown'),{key:'w'}));photo.frame(.05);
 assert.equal(get('photoMove').textContent,'Fly');assert.equal(frames.length,4);assert.equal(new Set(frames).size,1);
 pad({back:true});assert.ok(!photo.active&&!document.body.classList.contains('cinematic'));
 assert.deepEqual(camera,saved);
 assert.equal(canvas.style.filter,'');assert.equal(camera.fov,saved.fov);
 document.body.classList.add('cinematic');photo.open();
 // Focus loss or a disconnect must leave Pause underneath the photo dialog.
 dialog.dispatchEvent(Object.assign(new Event('keydown'),{key:'w'}));
 stage.onpointerdown(pointer(4,10));
 const vehicle={velocity:16,steer:.4},position=[...camera.eye];let auto=true,paused=false;
 stopForSafety(photo,vehicle,()=>auto=false,()=>paused=true);
 assert.ok(photo.active);stage.onpointermove(pointer(4,50));photo.frame(.05);
 assert.ok(same(camera.eye,position),'no held movement or stale drag');
 get('photoExit').onclick();assert.ok(document.body.classList.contains('cinematic'));
 assert.deepEqual(vehicle,{velocity:0,steer:0});assert.ok(!photo.active&&paused&&!auto);
});

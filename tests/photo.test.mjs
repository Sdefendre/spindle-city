import test from 'node:test';
import assert from 'node:assert/strict';
import {createPhotoCamera,looks,tint,capturePhoto} from '../dist/photo.js';

const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
for(const firstPerson of [false,true])test(`free camera restores pose, FOV and visibility (first person: ${firstPerson})`,()=>{
 const camera={eye:[51,firstPerson?1.25:2.45,firstPerson?80:86.2],target:[51,1.45,72],fov:71};
 const car={at:[51,.08,80],visible:!firstPerson},cockpit={visible:firstPerson};
 const saved=structuredClone(camera);
 const lens=createPhotoCamera(camera,car,cockpit);
 assert.equal(car.visible,true);assert.equal(cockpit.visible,false);
 const center=[51,1.45,80],r=dist(camera.eye,center);
 lens.look(.6,.2);
 assert.ok(Math.abs(dist(camera.eye,center)-r)<1e-6);
 lens.fly(8,6,8);assert.equal(lens.orbit,false);
 const fixed=[...camera.eye];lens.look(1,1);assert.deepEqual(camera.eye,fixed);
 lens.fly(0,-500,0);assert.ok(camera.eye[1]>0);
 lens.toggle();assert.ok(lens.orbit);
 lens.zoom(300);assert.equal(camera.fov,95);lens.zoom(0);assert.equal(camera.fov,25);
 lens.restore();assert.deepEqual(camera,saved);
 assert.equal(car.visible,!firstPerson);assert.equal(cockpit.visible,firstPerson);
 assert.deepEqual(car.at,[51,.08,80]);
});

test('flying forward follows the view direction',()=>{
 const camera={eye:[0,2,6],target:[0,2,0],fov:60};
 const lens=createPhotoCamera(camera,{at:[0,0,0],visible:true},{visible:false});
 lens.fly(1,0,2);
 assert.ok(dist(camera.eye,[1,2,4])<1e-9);
});

test('filter fallback preserves alpha and produces distinct looks',()=>{
 const results=looks.map(look=>{
  const data=new Uint8ClampedArray([110,90,65,193]);tint(data,look);assert.equal(data[3],193);return [...data];
 });
 assert.deepEqual(results[0],[110,90,65,193]);
 assert.equal(results[1][0],results[1][1]);assert.equal(results[1][1],results[1][2]);
 assert.equal(new Set(results.map(String)).size,looks.length);
});

test('shutter copies the rendered canvas immediately, at drawing-buffer size and with no HUD',async()=>{
 const source={width:490,height:1055},calls=[],data=new Uint8ClampedArray([150,90,30,255]);
 const ctx={drawImage(c,x,y){assert.equal(c,source);calls.push(['copy',x,y])},getImageData:()=>({data}),putImageData(){calls.push('filtered')}};
 const output={getContext:()=>ctx,toBlob(fn,type){calls.push(type);fn(new Blob([], {type}))}};
 const blob=await capturePhoto(source,output,()=>calls.push('render'),looks[1]);
 assert.equal(blob.type,'image/png');assert.equal(data[0],data[2]);
 assert.deepEqual([output.width,output.height],[490,1055]);
 assert.deepEqual(calls,['render',['copy',0,0],'filtered','image/png']);
 output.toBlob=fn=>fn(null);
 await assert.rejects(capturePhoto(source,output,()=>{},looks[0]),/PNG/);
});

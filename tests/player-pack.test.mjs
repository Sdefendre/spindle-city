import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {gunzipSync,gzipSync} from 'node:zlib';
import {packPlayer,unpackPlayer} from '../dist/player-pack.js';

const archive=readFileSync(new URL('../dist/assets/models/compact/fall-river-player.glb.gz',import.meta.url));
const model=gunzipSync(archive);

test('the packed Pages player decompresses to the exact legacy rig and textures',()=>{
 const packed=packPlayer(model);
 assert.equal(Buffer.from(packed.subarray(0,4)).toString(),'SCP1');
 const compressed=gzipSync(packed,{level:9});
 assert.ok(compressed.length<archive.length);
 const restored=unpackPlayer(gunzipSync(compressed));
 assert.deepEqual(Buffer.from(restored),model);
 assert.equal(model.subarray(0,4).toString(),'glTF');
});

test('the packed player reader rejects an old or incomplete archive',()=>{
 assert.throws(()=>unpackPlayer(model),/Invalid player GLB header/);
 const packed=packPlayer(model);
 assert.throws(()=>unpackPlayer(packed.subarray(0,packed.length-1)),/Invalid player GLB header/);
 const view=new DataView(packed.buffer);
 view.setUint32(12,packed.length,true);
 assert.throws(()=>unpackPlayer(packed),/Invalid player binary chunk/);
});

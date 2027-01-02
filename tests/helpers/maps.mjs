// Loads the shipped city maps for tests.
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {gunzipSync} from 'node:zlib';
import {ASSETS} from '../../dist/engine/manifest.js';
import {decodeMap,parseMapScript} from '../../dist/engine/mapcodec.js';
import {readPack} from '../../dist/engine/pack.js';

const dist=new URL('../../dist/',import.meta.url);
export const raw=file=>readFileSync(new URL(file,dist));
export function bytes(file){const b=raw(file);return new Uint8Array(b[0]===0x1f&&b[1]===0x8b?gunzipSync(b):b)}
export const asset=name=>bytes(ASSETS[name]);
export const pack=name=>readPack(asset(name));
export const coreMap=id=>decodeMap(asset('map-'+id));
export const outerMap=id=>decodeMap(asset('map-'+id+'-outer'));
export const sourceMap=city=>parseMapScript(raw(city.mapAsset).toString());
export function cities(){
 const window={};
 runInNewContext(raw('cities.js').toString(),{window,URLSearchParams});
 return Object.values(window.CITY_CONFIGS).map(c=>({...c}));
}

// Serves dist/ to the engine's asset loader. Returns the list of requested files.
export function serveAssets(t,fail=()=>false){
 const seen=[],dist2=new URL('../../dist/',import.meta.url);
 globalThis.document={baseURI:dist2.href};
 globalThis.createImageBitmap=async blob=>({width:8,height:8,size:blob.size});
 t.after(()=>{delete globalThis.document;delete globalThis.createImageBitmap});
 t.mock.method(globalThis,'fetch',async url=>{
  const file=String(url).slice(dist2.href.length);seen.push(file);
  if(fail(file))return {ok:false,status:503};
  const b=raw(file);
  return {ok:true,status:200,arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};
 });
 return seen;
}

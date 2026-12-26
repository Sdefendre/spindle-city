import * as T from './vendor/three.module.js';
import {sceneryReady} from './background-assets.js';

// Match the average of each surface while its full image is on the way.
// A black normal or diffuse map would make the first street nearly black.
const base={
 'asphalt-color.jpg':0x5b5955,'asphalt-rough.jpg':0xc5c5c5,
 'sidewalk-color.jpg':0x877b6f,'sidewalk-rough.jpg':0xc8c8c8,
 'brick-color.jpg':0x6b534c,'concrete-color.jpg':0x786d5b,
 'storefronts.jpg':0x836751,'worn.jpg':0x47382f,
};
export function surfaceTextures(renderer,loader=new T.ImageLoader()){
 const textures=new Map();
 const anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
 return (name,color=true)=>{
  if(textures.has(name))return textures.get(name);
  const rgb=name.endsWith('-normal.jpg')?0x8080ff:base[name]??0xffffff;
  const pixel=new ImageData(new Uint8ClampedArray([rgb>>16,(rgb>>8)&255,rgb&255,255]),1,1);
  const t=new T.Texture(pixel);
  t.needsUpdate=true;
  t.wrapS=t.wrapT=T.RepeatWrapping;
  t.anisotropy=anisotropy;
  if(color)t.colorSpace=T.SRGBColorSpace;
  textures.set(name,t);
  sceneryReady.then(()=>loader.load('assets/materials/'+name,image=>{
   // Release the one-pixel GPU allocation before resizing. Materials keep
   // the same map and shader defines, including shared sidewalk normals.
   t.dispose();t.image=image;t.needsUpdate=true;
  }));
  return t;
 };
}

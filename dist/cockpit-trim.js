import * as T from './vendor/three.module.js';

// Small repeatable surface details. Mipmaps keep individual stitches and
// perforations from shimmering as the camera pulls back in portrait.
export function surface(width,height,sample){
 const data=new Uint8ClampedArray(width*height*4);
 let seed=123;
 for(let y=0,i=0;y<height;y++)for(let x=0;x<width;x++,i+=4){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  const level=sample(x,y,seed/4294967296-.5);
  data[i]=data[i+1]=data[i+2]=level;
  data[i+3]=255;
 }
 const map=new T.DataTexture(new Uint8Array(data.buffer),width,height);
 map.colorSpace=T.SRGBColorSpace;
 map.wrapS=map.wrapT=T.RepeatWrapping;
 map.generateMipmaps=true;
 map.magFilter=T.LinearFilter;
 map.minFilter=T.LinearMipmapLinearFilter;
 map.anisotropy=4;
 map.needsUpdate=true;
 return map;
}

// Rounded edge on a solid panel. The front is at +depth/2 plus the bevel.
export function panel(width,height,depth,radius,bevel){
 const a=width/2,b=height/2,r=Math.min(a,b,radius);
 const s=new T.Shape();
 s.moveTo(-a+r,-b).lineTo(a-r,-b).quadraticCurveTo(a,-b,a,-b+r)
  .lineTo(a,b-r).quadraticCurveTo(a,b,a-r,b).lineTo(-a+r,b)
  .quadraticCurveTo(-a,b,-a,b-r).lineTo(-a,-b+r).quadraticCurveTo(-a,-b,-a+r,-b);
 const geometry=new T.ExtrudeGeometry(s,{depth,bevelSize:bevel,bevelThickness:bevel,
  bevelSegments:3,curveSegments:5}).translate(0,0,-depth/2);
 // ExtrudeGeometry splits the vertices at every triangle. Blend the
 // shoulder into the flat faces without welding the texture seams.
 const {position:p,normal}=geometry.attributes;
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
  const dx=x-T.MathUtils.clamp(x,-a+r,a-r),dy=y-T.MathUtils.clamp(y,-b+r,b-r);
  const nz=T.MathUtils.clamp((Math.abs(z)-depth/2)/bevel,0,1);
  const scale=Math.sqrt(1-nz*nz)/Math.max(.000001,Math.hypot(dx,dy));
  normal.setXYZ(i,dx*scale,dy*scale,Math.sign(z)*nz);
 }
 return geometry;
}

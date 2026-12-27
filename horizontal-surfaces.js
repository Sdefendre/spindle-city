import {BufferAttribute,BufferGeometry,Float32BufferAttribute} from './vendor/three.module.js';

// Each triangle is horizontal and has its own vertices. Read the packed
// positions so a triangle that collapses at Float32 precision stays degenerate.
export function horizontalSurfaceGeometry(positions,scale){
 const geometry=new BufferGeometry();
 const position=new Float32BufferAttribute(positions,3);
 const xyz=position.array;
 const normals=new Float32Array(xyz.length);
 const uv=new Float32Array(xyz.length/3*2);
 for(let i=0,j=0;i<positions.length;i+=3,j+=2){
  uv[j]=positions[i]/scale;
  uv[j+1]=positions[i+2]/scale;
 }
 for(let i=0;i<xyz.length;i+=9){
  const abX=xyz[i]-xyz[i+3],abZ=xyz[i+2]-xyz[i+5];
  const cbX=xyz[i+6]-xyz[i+3],cbZ=xyz[i+8]-xyz[i+5];
  const y=Math.sign(Math.fround(cbZ*abX-cbX*abZ));
  // Match the signed zeros from the other two cross-product components.
  const x=0*abZ-cbZ*0,z=cbX*0-0*abX;
  normals[i]=normals[i+3]=normals[i+6]=x;
  normals[i+1]=normals[i+4]=normals[i+7]=y;
  normals[i+2]=normals[i+5]=normals[i+8]=z;
 }
 geometry.setAttribute('position',position);
 geometry.setAttribute('normal',new BufferAttribute(normals,3));
 geometry.setAttribute('uv',new BufferAttribute(uv,2));
 return geometry;
}

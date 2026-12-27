import test from 'node:test';
import assert from 'node:assert/strict';
import {BufferGeometry,Float32BufferAttribute} from '../dist/vendor/three.module.js';
import {horizontalSurfaceGeometry} from '../dist/horizontal-surfaces.js';

test('horizontal attributes match Three.js across winding, heights and Float32 degeneracy',()=>{
 const positions=[
  2,.07,4, 3,.07,4, 3,.07,7,
  3,.045,7, 3,.045,4, 2,.045,4,
  2048,.03,100, 2048.00001,.03,100, 2048,.03,101,
 ];
 const scale=3.8,reference=new BufferGeometry(),uv=[];
 for(let i=0;i<positions.length;i+=3)uv.push(positions[i]/scale,positions[i+2]/scale);
 reference.setAttribute('position',new Float32BufferAttribute(positions,3));
 reference.setAttribute('uv',new Float32BufferAttribute(uv,2));
 reference.computeVertexNormals();
 const result=horizontalSurfaceGeometry(positions,scale);
 for(const name of ['position','uv','normal']){
  assert.deepEqual(result.getAttribute(name).array,reference.getAttribute(name).array,name);
 }
});

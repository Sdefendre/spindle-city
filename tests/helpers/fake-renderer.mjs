// Records what the engine's view code asks a renderer to draw, without WebGL.
import {propModels} from '../../dist/engine/models.js';

export function fakeRenderer(){
 const list=()=>{const l={items:[],get count(){return l.items.length},set count(n){l.items.length=n},push:(...a)=>l.items.push(a)};return l};
 const batches=[];
 return {
  fx:list(),glow:list(),models:propModels(),batches,
  makeBatch(mesh,cap,extra={}){
   const b=Object.assign(list(),{mesh,...extra});
   batches.push(b);return b;
  },
  skin:(model,tex)=>({...model,tex}),
  texture:src=>({src}),
  mesh:m=>m,
 };
}

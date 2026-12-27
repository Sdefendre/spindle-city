import * as T from './vendor/three.module.js';

// Navy, charcoal, teal, oxblood and marigold. Keep the choice with the
// pedestrian when the walker pool reassigns a skeleton or the crowd reorders.
const palette=[0x233c62,0x24242b,0x258782,0xa32b41,0xe5a733];
const seed=id=>Math.imul(id+1,0x9e3779b1)>>>0;

export function umbrellaColor(id){
 const bits=seed(id);
 return bits>>>30===1?null:palette[(bits>>>16)%palette.length];
}

// Use the continuous rain field in both directions. Stagger the starts so a
// whole block doesn't raise its umbrellas on exactly the same frame.
export function umbrellaOpen(id,rain){
 const start=.06+.25*(seed(id)&255)/255;
 return T.MathUtils.smoothstep(rain,start,start+.38);
}

// Read the playing line itself. A short window follows syllables without
// responding to a single peak, or to the other sounds in the game mix.
export function mouthOpening(buffer,elapsed){
 if(!buffer||!Number.isFinite(elapsed)||elapsed<0||elapsed>=buffer.duration)return 0;
 const samples=buffer.getChannelData(0),rate=buffer.sampleRate;
 const center=Math.floor(elapsed*rate),radius=Math.floor(rate*.024);
 const first=Math.max(0,center-radius),last=Math.min(samples.length,center+radius);
 const step=Math.max(1,Math.ceil((last-first)/128));
 let sum=0,count=0;
 for(let i=first;i<last;i+=step){sum+=Math.abs(samples[i]);count++}
 const level=sum/(count||1);
 return Math.sqrt(Math.min(1,Math.max(0,(level-.008)/.115)));
}

// Local-space landmarks on the three MakeHuman skins, before height scaling.
// Coordinates mark the lip seam, depth of the lips and jaw travel in metres.
const landmarks={
 womanCasual:[1.397,.136,.011],
 manJacket:[1.556,.152,.012],
 manWorkwear:[1.782,.172,.013]
};
// These models have overlapping lips at rest. The innermost strip of
// lower lip actually sits ABOVE the upper lip. Follow the topology there,
// then blend into the cheeks and chin using distance. The men share a rig.
const casual={
 lower:new Set([953,954,1962,110,1075,103,1068,923,1888,109,921,1074,1886,922,1887,108,1072]),
 upper:new Set([1922,1960,1961,1921,104,1069,919,1885,98,1063,105,1070,99,1062,920,1884])
};
const work={
 lower:new Set([931,932,935,76,1034,901,1855,69,1027,75,899,1033,1853,900,1854,73,1032]),
 upper:new Set([933,934,1932,64,1022,70,1028,898,1851,63,1023,71,1029,897,1852])
};
const ramp=(x,start,end)=>Math.min(1,Math.max(0,(x-start)/(end-start)));

export function createFace(model,variant){
 const limits=landmarks[variant];
 if(!limits)return null;
 const [seam,front,drop]=limits;
 const {lower,upper}=variant==='womanCasual'?casual:work;
 let skin;
 model.traverse(node=>{
  if(node.isSkinnedMesh&&node.material?.name==='Skin')skin=node;
 });
 if(!skin||skin.geometry.morphAttributes.position)return null;
 // Clone once, on first speech. Recycled rigs never edit the cached source.
 const geometry=skin.geometry.clone(),p=geometry.getAttribute('position');
 const delta=new Float32Array(p.count*3);
 for(const i of geometry.index.array){
  const x=Math.abs(p.getX(i)),y=p.getY(i)-seam,z=p.getZ(i)-front;
  if(x>.052||y>.008||y<-.070||z<-.052)continue;
  const lip=lower.has(i)?1:upper.has(i)?-.10:1-ramp(y,-.004,.003);
  const taper=(1-ramp(x,.008,.052))*ramp(y,-.070,-.034)*ramp(z,-.052,-.012);
  const weight=lip*taper;
  delta[3*i+1]=-drop*weight;
  delta[3*i+2]=-drop*.16*weight;
 }
 geometry.morphTargetsRelative=true;
 geometry.morphAttributes.position=[new p.constructor(delta,3)];
 skin.geometry=geometry;
 skin.updateMorphTargets();
 return amount=>{skin.morphTargetInfluences[0]=amount};
}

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
// Lip weights are baked into each character by scripts/bake/characters.mjs.

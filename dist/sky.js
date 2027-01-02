// A tilted circle, with sunrise in the east (+x) and the moon opposite the sun.
// At the horizon direct light falls to zero before the shadow direction flips.
export function solarCycle(hour,out={}){
 const angle=(hour-6)*Math.PI/12,elevation=Math.sin(angle);
 const d=Math.max(0,Math.min(1,(elevation+.16)/.36));
 const day=d*d*(3-2*d),low=Math.max(0,1-Math.abs(elevation)/.55);
 const intensity=elevation>=0?4.15*Math.min(1,elevation*3):.36*Math.min(1,-elevation*4);
 out.x=Math.cos(angle);out.y=.8*elevation;out.z=.6*elevation;
 out.day=day;out.low=low;out.intensity=intensity;
 out.exposure=1.04+.24*(1-day)+.06*low;
 return out;
}

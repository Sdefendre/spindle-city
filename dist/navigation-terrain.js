// EPQS grid rows run north to south, like the in-game map. Heights are metres.
export function terrainSampler(grid, width, height) {
 const {cols, rows, values} = grid ?? {};
 if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 2 || rows < 2 ||
     !Array.isArray(values) || values.length !== cols*rows || !values.every(Number.isFinite) ||
     !(width > 0 && height > 0)) return null;
 const sx = (cols-1)/width, sy = (rows-1)/height;
 return (x,y) => {
  const u = x >= width ? cols-1 : Math.max(0,x*sx);
  const v = y >= height ? rows-1 : Math.max(0,y*sy);
  const i = Math.min(cols-2, Math.floor(u)), j = Math.min(rows-2, Math.floor(v));
  const k = j*cols+i, a = u-i, b = v-j;
  return (values[k]*(1-a)+values[k+1]*a)*(1-b) +
         (values[k+cols]*(1-a)+values[k+cols+1]*a)*b;
 };
}

// Sample at equal distances so dense OSM intersections don't stretch the chart.
export function routeProfile(points, sample, count=80) {
 if (!points || points.length < 2 || count < 2) return [];
 const along = [0];
 for(let i=1;i<points.length;i++){
  const a=points[i-1], b=points[i];
  along.push(along[i-1]+Math.hypot(b.x-a.x,b.y-a.y));
 }
 const length=along.at(-1);
 if (!length) return [];
 let i=1;
 return Array.from({length:count},(_,n)=>{
  const d=length*n/(count-1);
  while(i<points.length-1 && along[i]<=d)i++;
  const t=(d-along[i-1])/(along[i]-along[i-1] || 1);
  const a=points[i-1], b=points[i];
  return sample(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t);
 });
}

// Bake a northwest-lit relief layer once per city, behind roads and waterways.
export function reliefLayer(geo) {
 const canvas=document.createElement('canvas');
 canvas.height=480;
 canvas.width=Math.round(canvas.height*geo.W/geo.H);
 const ctx=canvas.getContext('2d'), image=ctx.createImageData(canvas.width,canvas.height);
 const sample=geo.elevation, step=geo.H/canvas.height;
 for(let j=0,k=0;j<canvas.height;j++){
  for(let i=0;i<canvas.width;i++){
   const x=i*step,y=j*step,h=sample(x,y);
   const shade=Math.max(-32,Math.min(32,(sample(x+45,y+45)-sample(x-45,y-45))*2));
   image.data[k++]=222+shade-h*.45;
   image.data[k++]=233+shade-h*.26;
   image.data[k++]=223+shade-h*.49;
   image.data[k++]=255;
  }
 }
 ctx.putImageData(image,0,0);
 return canvas;
}

export function updateTerrainPanel(panel, geo, player, route, units) {
 const feet=units==='mph', format=h=>Math.round(h*(feet?3.28084:1))+(feet?' ft':' m');
 const remaining=route?.points?.slice(route.index ?? 0) ?? [];
 const heights=routeProfile([player,...remaining],geo.elevation);
 const here=format(geo.elevation(player.x,player.y));
 const caption=panel.querySelector('span'), chart=panel.querySelector('svg');
 panel.querySelector('strong').textContent=here;
 chart.style.display=heights.length?'':'none';
 if(!heights.length){caption.textContent='USGS 3DEP';return}
 const min=Math.min(...heights),max=Math.max(...heights);
 caption.textContent='Route peak '+format(max);
 const path=heights.map((h,i)=>(i?'L':'M')+(i*200/(heights.length-1)).toFixed(1)+' '+(31-26*(h-min)/Math.max(1,max-min)).toFixed(1)).join(' ');
 chart.querySelector('path').setAttribute('d',path+' L200 38 H0 Z');
}

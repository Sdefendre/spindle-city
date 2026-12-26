import test from 'node:test';
import assert from 'node:assert/strict';
import {planRoadRoute} from '../dist/route-planner.js';

// Pure geometry helper matching dist/geography.js + dist/play3d.js
// so we verify the real shipped city map extracts without a DOM.
function pointInPoly(poly,x,y){
 let inside=false;
 for(let i=0,j=poly.length-1;i<poly.length;j=i++){
  const [xi,yi]=poly[i],[xj,yj]=poly[j];
  if(((yi>y)!==(yj>y))&&(x<(xj-xi)*(y-yi)/(yj-yi)+xi))inside=!inside;
 }
 return inside;
}
const WIDTHS={motorway:29,motorway_link:18,trunk:28,trunk_link:18,primary:26,secondary:23,tertiary:21,residential:18,unclassified:18,living_street:15,service:12,pedestrian:12,footway:6,path:5,cycleway:7,steps:5};
function buildCityGeo(d){
 const W=d.width,H=d.height;
 const bounds=p=>({x:Math.min(...p.map(v=>v[0])),y:Math.min(...p.map(v=>v[1])),r:Math.max(...p.map(v=>v[0])),b:Math.max(...p.map(v=>v[1]))});
 const prepare=a=>a.map(o=>({...o,box:bounds(o.p)}));
 const roads=prepare(d.roads.filter(r=>WIDTHS[r.type])).map(r=>({...r,width:WIDTHS[r.type],drive:!['footway','path','cycleway','steps','pedestrian'].includes(r.type)})).sort((a,b)=>Number(a.layer)-Number(b.layer));
 const buildings=prepare(d.buildings),water=prepare(d.water);
 const coast=d.coast.map(p=>p.slice());
 while(coast.length>1){let joined=false;outer:for(let i=0;i<coast.length;i++)for(let j=i+1;j<coast.length;j++){let a=coast[i],b=coast[j];const eq=(u,v)=>Math.hypot(u[0]-v[0],u[1]-v[1])<1;if(eq(a.at(-1),b[0]))a=a.concat(b.slice(1));else if(eq(b.at(-1),a[0]))a=b.concat(a.slice(1));else if(eq(a.at(-1),b.at(-1)))a=a.concat(b.reverse().slice(1));else if(eq(a[0],b[0]))a=b.reverse().concat(a.slice(1));else continue;coast[i]=a;coast.splice(j,1);joined=true;break outer}if(!joined)break}
 const coastWater=coast.map(p=>{const a=p.slice();if(a[0][1]>a.at(-1)[1])a.reverse();a.push([-7000,a.at(-1)[1]],[-7000,a[0][1]]);return{p:a,box:bounds(a)}});
 const waterAll=[...water,...coastWater];
 const buckets=new Map();for(const b of buildings)for(let x=Math.floor(b.box.x/128);x<=Math.floor(b.box.r/128);x++)for(let y=Math.floor(b.box.y/128);y<=Math.floor(b.box.b/128);y++){const k=x+','+y;if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push(b)}
 function distance(x,y,r){let best={distance:Infinity};for(let i=1;i<r.p.length;i++){const a=r.p[i-1],b=r.p[i],dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1))),px=a[0]+dx*t,py=a[1]+dy*t,dist=Math.hypot(px-x,py-y);if(dist<best.distance)best={distance:dist,x:px,y:py,angle:Math.atan2(dy,dx),r}}return best}
 function nearestRoad(x,y,drive=false,named=false){let best={distance:Infinity};for(const r of roads){if(drive&&!r.drive||named&&!r.name)continue;if(x<r.box.x-best.distance||x>r.box.r+best.distance||y<r.box.y-best.distance||y>r.box.b+best.distance)continue;const v=distance(x,y,r);if(v.distance<best.distance)best=v}return best}
 function blocked(x,y){if(x<20||y<20||x>W-20||y>H-20)return true;const bs=buckets.get(Math.floor(x/128)+','+Math.floor(y/128))||[];if(bs.some(b=>pointInPoly(b.p,x,y))&&!roads.some(r=>r.tunnel!=='no'&&distance(x,y,r).distance<r.width/2))return true;if(waterAll.some(w=>x>=w.box.x&&x<=w.box.r&&y>=w.box.y&&y<=w.box.b&&pointInPoly(w.p,x,y)))return !roads.some(r=>r.bridge!=='no'&&x>r.box.x-30&&x<r.box.r+30&&y>r.box.y-30&&y<r.box.b+30&&distance(x,y,r).distance<r.width/2+3);return false}
 function safePoint(x,y){if(!blocked(x,y))return{x,y};const r=nearestRoad(x,y);if(!blocked(r.x,r.y))return{x:r.x,y:r.y};for(let rad=10;rad<200;rad+=10)for(let a=0;a<6.3;a+=.4){const px=x+Math.cos(a)*rad,py=y+Math.sin(a)*rad;if(!blocked(px,py))return{x:px,y:py}}return{x,y}}
 return {W,H,roads,buildings,data:d,nearestRoad,blocked,safePoint};
}
function extractPlaces(Geo,cfg){
 const sourceFor=name=>{const opts=Geo.data.pois.filter(p=>p.name===name&&p.p[0]>0&&p.p[0]<Geo.W&&p.p[1]>0&&p.p[1]<Geo.H),p=opts.find(o=>o.tags.tourism)||opts[0];if(p)return p;const b=Geo.buildings.find(o=>o.name===name);if(b)return{p:[(b.box.x+b.box.r)/2,(b.box.y+b.box.b)/2]};const r=Geo.roads.find(o=>o.name===name);return r?{p:r.p[Math.floor(r.p.length/2)]}:null};
 return cfg.places.map(([name,desc])=>{const s=sourceFor(name);if(!s)return null;const safe=Geo.safePoint(...s.p);return{name,desc,x:safe.x,y:safe.y}}).filter(Boolean);
}
let shippedCities;
async function loadShippedCities(){
 if(shippedCities)return shippedCities;
 globalThis.window={};
 try{
  await import('../dist/cities.js');
  await import('../dist/assets/city-map.js');
  await import('../dist/assets/new-bedford-map.js');
  await import('../dist/assets/boston-map.js');
  shippedCities=Object.values(window.CITY_CONFIGS).map(cfg=>{
   const Geo=buildCityGeo(window[cfg.mapKey]);
   const places=extractPlaces(Geo,cfg);
   return {cfg,Geo,places};
  });
  return shippedCities;
 }finally{
  delete globalThis.window;
 }
}

test('every Boston tour stop has a two-way connection to every other stop through drivable streets',async()=>{
 const {cfg,Geo,places}=(await loadShippedCities()).find(({cfg})=>cfg.id==='boston');
 assert.equal(places.length,7);
 assert.deepEqual(places.map(p=>p.name),cfg.tours);
 assert.ok(Geo.roads.some(r=>r.id===cfg.highwayRoadId&&r.name==='Storrow Drive'));
 for(const a of places){
  const poi=Geo.data.pois.find(p=>p.name===a.name);
  assert.deepEqual([a.x,a.y],poi.p);
  assert.ok(Geo.buildings.some(b=>b.name===a.name));
  assert.equal(Geo.blocked(a.x,a.y),false);
  for(const b of places){
   if(a===b)continue;
   const route=planRoadRoute(Geo,a,b,{approach:true});
   const label=a.name+' to '+b.name;
   assert.ok(route?.distance>0,label);
   const end=route.points.at(-1);
   assert.ok(Math.hypot(end.x-b.x,end.y-b.y)<2,label);
  }
 }
});

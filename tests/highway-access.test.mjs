import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {planRoadRoute} from '../dist/route-planner.js';

const read=file=>readFileSync(new URL('../dist/'+file,import.meta.url),'utf8');

// Run the real geography script on the shipped maps. Only the canvas is a stand-in.
class Path2D{
 points=[];
 moveTo(x,y){this.points.push([x,y])}
 lineTo(x,y){this.points.push([x,y])}
 closePath(){}
}
const canvas={isPointInPath({points},x,y){
 let inside=false;
 for(let i=0,j=points.length-1;i<points.length;j=i++){
  const [ax,ay]=points[i],[bx,by]=points[j];
  if((ay>y)!==(by>y)&&x<ax+(bx-ax)*(y-ay)/(by-ay))inside=!inside;
 }
 return inside;
}};
const window={};
const context={window,Path2D,URLSearchParams,document:{createElement:()=>({getContext:()=>canvas})}};
runInNewContext(read('cities.js'),context);
runInNewContext(read('geography.js'),context);

// Same road choice, stopping point and lane offset as the access button in play3d.js.
function accessPoint(Geo,city){
 const road=Geo.roads.find(r=>r.drive&&(r.id===city.highwayRoadId||city.highway?.test(r.name)));
 assert.ok(road,city.name+' has a highway access road');
 const at=Geo.routePoint(road,Math.min(80,road.p.length*16));
 const heading=Math.PI/2-at.angle,offset=2.2*1.5;
 const x=at.x-Math.cos(heading)*offset,y=at.y+Math.sin(heading)*offset;
 return {road,point:Geo.blocked(x,y)?Geo.safePoint(at.x,at.y):{x,y}};
}

for(const city of Object.values(window.CITY_CONFIGS)){
 test(`${city.name}: ${city.highwayLabel} leads back into the city`,()=>{
  runInNewContext(read(city.mapAsset),context);
  const Geo=window.createGeography(window[city.mapKey]);
  const {road,point}=accessPoint(Geo,city);
  assert.equal(Geo.blocked(point.x,point.y),false);
  assert.equal(Geo.nearestRoad(point.x,point.y,true).r.id,road.id);
  // The first landmark and the downtown start must both be reachable by road.
  const [name]=city.places[0];
  const options=Geo.data.pois.filter(p=>p.name===name);
  const [x,y]=(options.find(p=>p.tags.tourism)||options[0]).p;
  const [sx,sy]=city.fallbackSpawn;
  for(const goal of [Geo.safePoint(x,y),Geo.nearestRoad(sx,sy,true)]){
   const route=planRoadRoute(Geo,point,goal,{approach:true});
   assert.ok(route?.points.length>1,`${city.highwayLabel} (road ${road.id}) has no route into ${city.name}`);
  }
 });
}

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {makeHeadlights} from '../dist/headlight-bounce.js';

const source=readFileSync(new URL('../dist/geography.js',import.meta.url),'utf8');
const rect=(x,y,r,b)=>({p:[[x,y],[r,y],[r,b],[x,b]]});
const road=(p,kind)=>({p,type:'service',tunnel:'no',bridge:'no',[kind]:'yes'});

// Run the actual classic script. Only the canvas is a stand-in, using simple
// polygons and counting how often the exact containment test is requested.
function geography(data){
 let calls=0;
 class Path2D{
  points=[];
  closed=false;
  moveTo(x,y){this.points.push([x,y])}
  lineTo(x,y){this.points.push([x,y])}
  closePath(){this.closed=true}
 }
 const ctx={
  fill(){},stroke(){},fillRect(){},setLineDash(){},scale(){},
  isPointInPath({points},x,y){
   calls++;
   let inside=false;
   for(let i=0,j=points.length-1;i<points.length;j=i++){
    const [ax,ay]=points[i],[bx,by]=points[j];
    if((ay>y)!==(by>y)&&x<ax+(bx-ax)*(y-ay)/(by-ay))inside=!inside;
   }
   return inside;
  },
 };
 const window={CITY_DATA:{width:256,height:256,roads:[],buildings:[],coast:[],water:[],areas:[],streams:[],...data}};
 const document={createElement:()=>({getContext:()=>ctx})};
 runInNewContext(source,{window,document,Path2D});
 return {geo:window.Geo,calls:()=>calls};
}

test('water fill is reused away from shore, but a narrow inlet and the closing edge stay exact',()=>{
 const {geo,calls}=geography({water:[rect(39,32,201,211),rect(222,90,224,120)]});
 assert.equal(geo.blocked(70,70),true);
 assert.equal(geo.blocked(71,72),true);
 assert.equal(calls(),1);
 // x=39 lies on the implicit edge from the last vertex back to the first.
 for(const [x,wet] of [[36,false],[42,true],[38,false],[223,true],[221,false],[225,false]]){
  assert.equal(geo.blocked(x,100),wet);
 }
 assert.equal(geography({}).geo.blocked(70,70),false);
});

test('bridge and tunnel clearance are checked per point even inside a single cell',()=>{
 const {geo}=geography({
  water:[rect(32,32,127,224)],buildings:[rect(144,48,208,160)],
  roads:[road([[36,65],[125,65]],'bridge'),road([[170,40],[170,162]],'tunnel')],
 });
 assert.equal(geo.blocked(80,65),false);
 assert.equal(geo.blocked(80,78),true);
 assert.equal(geo.blocked(81,65),false);
 assert.equal(geo.blocked(170,70),false);
 assert.equal(geo.blocked(161,70),true);
 assert.equal(geo.blocked(141,70),false);
 assert.equal(geo.blocked(10,110),true);
});

test('headlight probes cross water and the driving boundary, but stop at a building',()=>{
 const {geo}=geography({
  water:[rect(40,69,120,78)],buildings:[rect(90,74.5,120,90)],
  roads:[road([[110,62],[110,100]],'tunnel')],
 });
 const lights=makeHeadlights(),S=2/3,vehicle={};
 function distances(x,y,quality){
  const pose={x:x*S,y:y*S,z:0,w:1};
  lights.update({Geo:geo,S,vehicle,cars:[vehicle],quality,city:{vehicleLight:{pose}}},1,{rain:0,fog:0});
  const {z,w}=lights.uniforms.headlight.value;
  return [z,w];
 }
 // Water and the outer 20 map units still block movement.
 assert.equal(geo.blocked(60,70),true);
 assert.equal(geo.blocked(60,240),true);
 for(const quality of ['high','balanced']){
  assert.deepEqual(distances(60,60,quality),[13,13]);
  assert.deepEqual(distances(60,228,quality),[13,13]);
  assert.deepEqual(distances(110,60,quality),[13,13]); // tunnel through the building
  // The nose starts at map y=63. Only the wall at 74.5 counts during refinement.
  for(const hit of distances(96,60,quality))assert.ok(Math.abs(hit-11.5*S)<.063);
 }
});

test('off-map coast edges and overlapping polygons keep point-specific shore results',()=>{
 const {geo}=geography({coast:[[[103,0],[103,256]]],water:[rect(109,75,131,100)]});
 for(const [x,wet] of [[102,true],[104,false],[110,true],[108,false],[99,true]]){
  assert.equal(geo.blocked(x,87),wet);
 }
});

test('nearest road preserves source order, exact projections and filters at grid seams',()=>{
 const street=(x,name,type='residential')=>({...road([[x,0],[x,256]],'bridge'),name,type});
 const {geo}=geography({roads:[
  street(127,'Path','footway'),street(129,''),street(126,'West'),street(130,'East'),
 ]});
 const {nearestRoad,roads}=geo;
 assert.equal(nearestRoad(128,64).r,roads[0]);
 assert.equal(nearestRoad(128,64,true).r,roads[1]);
 assert.equal(nearestRoad(128,64,true,true).r,roads[2]);
 assert.equal(nearestRoad(128.001,64,true,true).r,roads[3]);
 const edge=nearestRoad(78,50,true,true);
 assert.equal(edge.r,roads[2]);
 assert.equal(edge.distance,48);
 assert.equal(edge.x,126);
 assert.equal(edge.y,50);
});

test('distant goals and off-map points still find the closest eligible road',()=>{
 const {geo}=geography({width:512,roads:[
  {...road([[63,0],[63,255]],'tunnel'),name:''},
  {...road([[320,64],[320,110]],'tunnel'),name:'Far'},
  {...road([[192,64],[192,110]],'tunnel'),name:'Near'},
 ]});
 assert.equal(geo.nearestRoad(63,72,true,true).r.name,'Near');
 assert.equal(geo.nearestRoad(-500,72,true,true).r.name,'Near');
 assert.equal(geo.nearestRoad(600,72,true,true).r.name,'Far');
 assert.equal(geography({}).geo.nearestRoad(90,100).distance,Infinity);
});

test('buildings span narrow cells and bridge clearance extends across a water grid seam',()=>{
 const {geo}=geography({
  buildings:[rect(31,31,129,64)],water:[rect(32,100,224,180)],
  roads:[road([[65,140],[126,140]],'bridge')],
 });
 for(const x of [31,32,63.99,64,96,127.99,128])assert.ok(geo.blocked(x,41));
 assert.equal(geo.blocked(130,41),false);
 assert.equal(geo.blocked(129,140),false);
 assert.equal(geo.blocked(138,140),true);
 assert.equal(geo.blocked(129,140),false);
});

test('prepared map paths preserve order, bounds and open or closed outlines',()=>{
 const points=[[96.5,64],[-0,256],[32.125,32]];
 const {geo}=geography({
  roads:[road(points,'bridge')],
  buildings:[{p:points}],
  coast:[[[103,0],[103,256]]],
 });
 for(const outline of [geo.roads[0],geo.buildings[0]]){
  assert.deepEqual({...outline.box},{x:-0,y:32,r:96.5,b:256});
  assert.deepEqual(outline.path.points,points);
 }
 assert.equal(geo.roads[0].path.closed,false);
 assert.equal(geo.buildings[0].path.closed,true);
 assert.deepEqual({...geo.waterAll[0].box},{x:-7000,y:0,r:103,b:256});
 assert.deepEqual(geo.waterAll[0].path.points,[[103,0],[103,256],[-7000,256],[-7000,0]]);
 assert.equal(geo.waterAll[0].path.closed,true);
});

test('a northbound coastline keeps the sea on its right, east of the shore',()=>{
 const {geo}=geography({coast:[[[103,256],[103,0]]]});
 assert.equal(geo.blocked(90,128),false);
 assert.equal(geo.blocked(116,128),true);
 assert.equal(geo.blocked(230,40),true);
 const [sea]=geo.waterAll;
 assert.deepEqual(sea.p.slice(0,sea.coastPoints),[[103,256],[103,0]]);
});

test('a coastline that turns a corner encloses only the water side',()=>{
 // Heading east and then north puts the sea in the south-east corner.
 const {geo}=geography({coast:[[[0,200],[100,200],[200,100],[200,0]]]});
 for(const [x,y,wet] of [[220,220,true],[180,180,true],[60,150,false],[120,120,false],[150,40,false]]){
  assert.equal(geo.blocked(x,y),wet,`${x},${y}`);
 }
});

test('streets in southern New Bedford stay on dry land',()=>{
 const window={};
 runInNewContext(readFileSync(new URL('../dist/assets/new-bedford-map.js',import.meta.url),'utf8'),{window});
 const {width,height,coast,water,roads}=window.NEW_BEDFORD_DATA;
 const {geo}=geography({width,height,coast,water});
 let total=0,flooded=0;
 for(const r of roads){
  if(r.bridge!=='no'||!r.name)continue;
  for(const [x,y] of r.p){
   if(x<20||y<20||x>width-20||y>height-20)continue;
   total++;
   if(geo.blocked(x,y))flooded++;
  }
 }
 assert.ok(total>1000);
 assert.ok(flooded<total*.02,`${flooded} of ${total} street points are under water`);
 // Purchase Street in the South End, and the bay off the south-east shore.
 assert.equal(geo.blocked(2390,4126.9),false);
 assert.equal(geo.blocked(3830,4800),true);
});

test('coast ends leave by the nearest side without crossing the shore',()=>{
 // Both ends are nearest the east side, around a bay that opens east.
 const {geo}=geography({coast:[[[256,200],[150,200],[150,60],[256,60]]]});
 assert.equal(geo.blocked(200,130),true);
 assert.equal(geo.blocked(100,130),false);
 assert.equal(geo.blocked(200,230),false);
 // The last point is closest to the east side, but the shore wraps around it.
 const hook=[[128,256],[128,100],[230,100],[230,40],[100,40],[100,20],[245,20],[245,110],[240,105]];
 const wrapped=geography({coast:[hook]}).geo;
 assert.equal(wrapped.blocked(200,200),true);
 assert.equal(wrapped.blocked(60,200),false);
 const sea=wrapped.waterAll[0];
 assert.equal(sea.p[sea.coastPoints][0],240);
 assert.ok(sea.p[sea.coastPoints][1]>256);
});

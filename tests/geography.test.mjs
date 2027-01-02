import test from 'node:test';
import assert from 'node:assert/strict';
import {createGeo} from '../dist/engine/geo.js';

const rect=(x,y,r,b)=>({p:[[x,y],[r,y],[r,b],[x,b]]});
const road=(p,kind)=>({p,type:'service',tunnel:'no',bridge:'no',[kind]:'yes'});

// Counts how often the exact containment test is requested.
function geography(data){
 let calls=0;
 const geo=createGeo({width:256,height:256,roads:[],buildings:[],coast:[],water:[],areas:[],streams:[],...data});
 for(const w of geo.waterAll){const exact=w.contains;w.contains=(x,y)=>{calls++;return exact(x,y)}}
 return {geo,calls:()=>calls};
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

test('wall probes cross water and the driving boundary, but stop at a building',()=>{
 const {geo}=geography({water:[rect(40,69,120,78)],buildings:[rect(90,74.5,120,90)]});
 // Water and the outer 20 map units still block movement.
 assert.equal(geo.blocked(60,70),true);
 assert.equal(geo.blocked(60,240),true);
 assert.equal(geo.wallHit(60,60,0,1,20),20);
 assert.equal(geo.wallHit(60,228,0,1,20),20);
 assert.ok(Math.abs(geo.wallHit(96,63,0,1,20)-11.5)<1e-9);
});

test('buildings streamed in later block movement and keep their original index',()=>{
 const {geo}=geography({});
 assert.equal(geo.blocked(100,100),false);
 const [b]=geo.addBuildings([rect(90,90,110,110)],[42]);
 assert.equal(b.index,42);assert.equal(geo.blocked(100,100),true);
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

test('prepared map paths preserve order, bounds and outlines',()=>{
 const points=[[96.5,64],[0,256],[32.125,32]];
 const {geo}=geography({
  roads:[road(points,'bridge')],
  buildings:[{p:points}],
  coast:[[[103,0],[103,256]]],
 });
 for(const outline of [geo.roads[0],geo.buildings[0]]){
  assert.deepEqual({...outline.box},{x:0,y:32,r:96.5,b:256});
  assert.deepEqual(outline.p,points);
 }
 assert.deepEqual({...geo.waterAll[0].box},{x:-7000,y:0,r:103,b:256});
 assert.deepEqual(geo.waterAll[0].p,[[103,0],[103,256],[-7000,256],[-7000,0]]);
});

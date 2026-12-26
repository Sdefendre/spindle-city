import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../dist/geography.js',import.meta.url),'utf8');
const rect=(x,y,r,b)=>({p:[[x,y],[r,y],[r,b],[x,b]]});
const road=(p,kind)=>({p,type:'service',tunnel:'no',bridge:'no',[kind]:'yes'});

// Run the actual classic script. Only the canvas is a stand-in, using simple
// polygons and counting how often the exact containment test is requested.
function geography(data){
 let calls=0;
 class Path2D{
  points=[];
  moveTo(x,y){this.points.push([x,y])}
  lineTo(x,y){this.points.push([x,y])}
  closePath(){}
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

test('off-map coast edges and overlapping polygons keep point-specific shore results',()=>{
 const {geo}=geography({coast:[[[103,0],[103,256]]],water:[rect(109,75,131,100)]});
 for(const [x,wet] of [[102,true],[104,false],[110,true],[108,false],[99,true]]){
  assert.equal(geo.blocked(x,87),wet);
 }
});

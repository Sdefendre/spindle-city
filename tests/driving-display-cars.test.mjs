import test from 'node:test';
import assert from 'node:assert/strict';
import {drawDrivingDisplay} from '../dist/driving-view.js';

const Geo={roads:[],areas:[],buildings:[],waterAll:[]};
const ahead=(p,heading,distance)=>({x:p.x+Math.sin(heading)*distance,y:p.y+Math.cos(heading)*distance});

// Record the roof of one nearby car and a route line drawn along its true axis.
function draw(player,car){
 let path=[],roof,axis;
 const c={
  createLinearGradient(){return {addColorStop(){}}},fillRect(){},closePath(){},
  save(){},restore(){},translate(){},rotate(){},
  beginPath(){path=[]},moveTo(x,y){path.push({x,y})},lineTo(x,y){path.push({x,y})},
  fill(){if(this.fillStyle==='#b9c0c8')roof=path},
  stroke(){if(this.strokeStyle==='#147bf3')axis=path},
 };
 const half=2.36*1.5; // Half a car length in map units.
 const points=[ahead(car,car.heading,-half),ahead(car,car.heading,half)];
 drawDrivingDisplay(c,800,650,{player,Geo,cars:[car],route:{points,index:1},assist:true,labels:false});
 const middle=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
 return {rear:middle(roof[0],roof[1]),front:middle(roof[2],roof[3]),axis};
}

test('nearby cars on the driving display point the way they face',()=>{
 for(const heading of [0,.7,2.4,-1.9]){
  const player={x:500,y:500,heading};
  const spot=ahead(ahead(player,heading,30),heading-Math.PI/2,6);
  for(const turn of [0,.5,-.5,Math.PI/4,-Math.PI/4,Math.PI/2,2.5]){
   const {rear,front,axis}=draw(player,{...spot,heading:heading+turn});
   const label=`player ${heading}, turn ${turn.toFixed(2)}`;
   // The roof sits just above the ground line, so compare horizontal travel.
   const body=front.x-rear.x,truth=axis[1].x-axis[0].x;
   assert.ok(Math.abs(body-truth)<.5,`${label}: body moves ${body.toFixed(1)} px, axis ${truth.toFixed(1)} px`);
   if(Math.abs(Math.cos(turn))>.1)assert.equal(Math.sign(front.y-rear.y),Math.sign(axis[1].y-axis[0].y),label);
  }
 }
});

test('a car turned toward the left of the display points left',()=>{
 const player={x:0,y:0,heading:0};
 // A larger heading turns toward the left of the display.
 const {rear,front}=draw(player,{x:0,y:30,heading:.6});
 assert.ok(front.x<rear.x);
});

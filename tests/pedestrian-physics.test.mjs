import test from 'node:test';
import assert from 'node:assert/strict';
import {createKnockdowns} from '../dist/engine/crowd.js';

const person=(id,x=0,y=0)=>({id,x,y,scale:1,c:{root:{visible:true}}});
test('a struck pedestrian falls under gravity and settles without non-finite transforms',()=>{
 const physics=createKnockdowns({blocked:()=>false});
 const p=person(1);
 physics.knock(p,0,1,6);
 assert.equal(p.knocked,true);assert.equal(p.c.root.visible,false);
 for(let i=0;i<240;i++)physics.update(1/60,null,[p],{x:0,y:0});
 const f=p.fall;
 assert.ok([f.x,f.y,f.z,f.tilt,p.x,p.y].every(Number.isFinite));
 assert.equal(f.y,0);assert.ok(f.tilt>1.5,'fallen body lies flat');assert.ok(p.y>0);
});
test('a moving car knocks down the walker in its path, slows, and the walker recovers out of sight',()=>{
 const physics=createKnockdowns({blocked:()=>false}),p=person(1,0,2),car={x:0,y:0,heading:0,velocity:8};
 assert.equal(physics.update(1/60,{...car,velocity:.5},[p],car),0);
 assert.equal(physics.update(1/60,car,[p],car),8);assert.equal(car.velocity,6);
 for(let i=0;i<400;i++)physics.update(.05,null,[p],{x:500,y:500});
 assert.equal(p.knocked,false);assert.equal(physics.fallen.length,0);
});
test('the number of fallen bodies is capped',()=>{
 const physics=createKnockdowns({blocked:()=>false},2),all=[1,2,3].map(i=>person(i));
 for(const p of all)physics.knock(p,1,0,5);
 assert.equal(physics.fallen.length,2);assert.equal(all[0].knocked,false);
});

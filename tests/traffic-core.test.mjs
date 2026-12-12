import test from 'node:test';
import assert from 'node:assert/strict';
import {network,aspect,mayEnter,walkReaction,density,chooseExit} from '../dist/traffic-core.js';

const street=(name,p,oneway='no')=>({name,p,oneway,width:21,drive:true,type:'tertiary'});
const east=street('Dock',[[-80,0],[0,0],[80,0]],'yes'),south=street('Hill',[[0,-80],[0,0],[0,80]]);
const roads=network({roads:[east,south]});
const [j]=roads.junctions;

test('mid-road intersections link only legal directions, including turns',()=>{
 assert.equal(j.arms.length,4);assert.ok(j.signal);
 const edge=roads.edges.find(e=>e.from.x===-80);
 assert.equal(chooseExit(edge,0).to.x,80);
 assert.notEqual(chooseExit(edge,.95).to.y,0);
 assert.ok(!roads.edges.some(e=>e.to.x===-80));
});
test('perpendicular approaches never share green, with amber and clearance',()=>{
 const states=new Set();for(let i=0;i<260;i++){
  const a=aspect(j,0,i/10),b=aspect(j,1,i/10);states.add(a);
  assert.ok(a==='red'||b==='red');
 }
 assert.equal(states.size,3);
});
test('green still yields to occupants and minor roads require a full stop',()=>{
 assert.equal(mayEnter('green',false,0),true);assert.equal(mayEnter('green',true,10),false);
 for(const color of ['red','amber'])assert.equal(mayEnter(color,false,10),false);
 assert.equal(mayEnter('stop',false,.1),false);assert.equal(mayEnter('stop',false,1),true);
});
test('walkers flee fast cars and high heat, not normal driving',()=>{
 assert.equal(walkReaction(6,6,0),false);assert.ok(walkReaction(9,-14,0));assert.ok(walkReaction(20,0,3));assert.ok(!walkReaction(90,30,5));
});
test('preset budgets scale independently of input device',()=>{
 for(const key of ['cars','people','heads'])assert.ok(density.mobile[key]<density.balanced[key]&&density.balanced[key]<density.high[key]);
});

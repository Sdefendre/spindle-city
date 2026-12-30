import test from 'node:test';
import {startLane,createFleet,junctionRoom} from '../dist/lanes.js';
import {createSignals} from '../dist/signals.js';
import {roadGraph} from '../dist/route-planner.js';
import {addStreetDetail} from '../dist/street-detail.js';
import {Scene,MeshStandardMaterial} from '../dist/vendor/three.module.js';
import {finish} from '../dist/garage.js';
import {createPlayerDriving} from '../dist/player-car.js';
import {updateTraffic} from '../dist/traffic.js';
import assert from 'node:assert/strict';
import {network,aspect,mayEnter,walkReaction,density,chooseExit,curbWait} from '../dist/traffic-core.js';

const street=(name,p,oneway='no')=>({name,p,oneway,width:21,drive:true,type:'tertiary',tunnel:'no'});
const east=street('Dock',[[-80,0],[0,0],[80,0]],'yes'),south=street('Hill',[[0,-80],[0,0],[0,80]]);
const roads=network({roads:[east,south,street('Quay',[[80,0],[200,0]])]});
const [j]=roads.junctions;
function driver(x,y,roll=0){
 const c={root:{userData:{}},cruise:12};
 startLane(c,roads.edges.find(e=>e.from.x===x&&e.from.y===y),8,()=>roll);return c;
}
const tick=(cars,t,seconds,people=[],horn)=>{
 for(let n=0;n<seconds*60;n++)updateTraffic({},cars,{x:-40,y:20},null,1/60,people,t,horn);
};
test('red stops a queue before the crosswalk and green clears it in order',()=>{
 const lead=driver(-80,0),rear=driver(-80,0);rear.pos=0;lead.pos=24;
 const green=lead.path[0].axis?11:0;
 tick([lead,rear],green+11,9);assert.equal(lead.v,0);assert.ok(lead.x< -18);assert.ok(lead.x-rear.x>=8);
 tick([lead,rear],green,5);assert.ok(lead.x>0);assert.ok(rear.x<lead.x);
});
test('car waits for a pedestrian, honks once, then turns without looping to spawn',()=>{
 const c=driver(-80,0,.95);let count=0;
 const green=c.path[0].axis?11:0;
 tick([c],green,10,[{x:-40,y:2.4,c:{root:{visible:true}}}],()=>count++);
 assert.equal(count,1);assert.equal(c.v,0);assert.ok(c.x< -44);
 tick([c],green,7);assert.ok(Math.abs(c.x)<4&&Math.abs(c.y)>5);
});

test('a lead car hands its reservation directly to the next independent box',()=>{
 const c=driver(-80,0);c.pos=60;c.clear=Infinity;
 const old=[{x:-36,y:0}];c.pass=old;c.releaseIn=.4;
 junctionRoom(c,[c],0,1/60,null);
 assert.equal(c.pass,j.group);assert.ok(c.releaseIn>20);
});
test('turning cars keep a clear lane around the junction center',()=>{
 for(const roll of [.7,.95]){
  const c=driver(-80,0,roll);
  for(let i=0;i<600;i++)updateTraffic({},[c],{x:0,y:0},null,1/60,[],0);
  assert.ok(Math.abs(c.y)>5,'cleared the turn without stopping for the center');
 }
});
test('a turning queue cannot lock out the driver it needs to move',()=>{
 const lead=driver(-80,0);lead.pos=60;lead.clear=Infinity;
 const rear={x:40,y:0,waiting:2,blocker:lead},turn={x:0,y:0,waiting:2,blocker:rear};
 const cars=[lead,rear,turn];
 rear.blocker=turn; // An unrelated loop must still occupy the box.
 assert.ok(Number.isFinite(junctionRoom(lead,cars,0,1/60,null)));
 rear.blocker=lead;
 assert.equal(junctionRoom(lead,cars,0,1/60,null),Infinity);
 assert.equal(lead.pass,j.group);
});
test('a wait cycle through two signals breaks on green, never on red',()=>{
 const lead=driver(-80,0);lead.pos=60;lead.clear=Infinity;lead.waiting=3;
 const other=driver(-80,0);other.pos=60;other.waiting=3;other.clear=Infinity;
 const adjacent={...j,x:40,group:[{x:40,y:0,half:11}]};
 other.path=[{...other.path[0],junction:adjacent}];
 other.x=0;other.y=0;lead.pass=adjacent.group;
 const cars=[lead,other];
 // At the downstream red, the upstream reservation is also in the way.
 lead.blocker=other.blocker='junction';lead.junctionBlocker=other;
 assert.ok(Number.isFinite(junctionRoom(other,cars,11,1/60,null)));
 assert.equal(other.junctionBlocker,lead);
 assert.ok(Number.isFinite(junctionRoom(lead,cars,11,1/60,null)));
 assert.equal(junctionRoom(lead,cars,0,1/60,null),Infinity);
 assert.equal(lead.pass,j.group);
});
test('a short connector shares one reservation and phase across shape points',()=>{
 const net=network({roads:[street('Main',[[-130,0],[0,0],[7,0],[17,0],[150,0]]),south,street('Side',[[17,-90],[17,0],[17,90]])]});
 const [a,b]=net.junctions;
 assert.equal(a.group,b.group);assert.equal(a.offset,b.offset);
 const c={root:{userData:{}},cruise:10};
 startLane(c,net.edges.find(e=>e.from.x===-130),110,()=>0);
 tick([c],0,.5);assert.equal(c.pass,a.group);
 tick([c],11,6);assert.ok(c.x>40);assert.equal(c.pass,null);
});

test('mid-road intersections link only legal directions, including turns',()=>{
 assert.equal(j.arms.length,4);assert.ok(j.signal);
 const edge=roads.edges.find(e=>e.from.x===-80);
 assert.equal(chooseExit(edge,0).to.x,80);
 assert.notEqual(chooseExit(edge,.95).to.y,0);
 assert.ok(!roads.edges.some(e=>e.to.x===-80));
});
test('ambient cars neither spawn on nor turn into a one-way dead end',()=>{
 const map={roads:[east,south,street('Pier',[[80,0],[180,0],[290,0]],'yes')],blocked:()=>false};
 const edge=network(map).edges.find(e=>e.from.x===-80);
 assert.notEqual(chooseExit(edge,0).to.y,0,'turn before the entire dead-end chain');
 let seed=1;const cars=[];
 const fleet=createFleet(map,cars,()=>({root:{}}),()=>((seed=seed*16807%2147483647)/2147483647));
 fleet({x:0,y:0},'mobile',0);
 assert.ok(cars.length>0);
 assert.ok(cars.every(c=>c.path.every(e=>e.to.x<=0)));
});
test('traffic prunes parallel one-way dead ends and preserves the player road graph',()=>{
 const map={roads:[
  street('Inbound',[[0,0],[40,0],[80,0]],'yes'),
  street('One-way A',[[80,0],[120,0]],'yes'),
  street('One-way B',[[120,0],[80,0]],'-1'),
  {...street('Service continuation',[[120,0],[160,0]],'yes'),type:'service'},
  street('Detour',[[40,0],[40,40]],'yes'),
  street('Loop',[[40,40],[80,40],[80,80],[40,40]],'yes'),
 ]};
 const graph=roadGraph(map),edges=[...graph.values()].flatMap(node=>node.edges);
 const pruned=network(map);
 assert.deepEqual(pruned.edges.map(e=>e.road.name),['Inbound','Detour','Loop','Loop','Loop']);
 assert.deepEqual(edges.filter(e=>e.deadEnd).map(e=>e.road.name),['Inbound','One-way A','One-way B']);
 assert.deepEqual([...graph.values()].flatMap(node=>node.edges),edges);
 const service=edges.find(e=>e.road.type==='service');
 assert.equal(service.dx,undefined);
 assert.equal(service.deadEnd,undefined);
 assert.equal(network(map),pruned);
});
test('perpendicular approaches never share green, with amber and clearance',()=>{
 const states=new Set();for(let i=0;i<260;i++){
  const a=aspect(j,0,i/10),b=aspect(j,1,i/10);states.add(a);
  assert.ok(a==='red'||b==='red');
 }
 assert.equal(states.size,3);
});
test('a parked wreck only blocks its own lane, but the occupied car holds the box',()=>{
 for(const [y,occupied,passes] of [[-10,false,true],[2.4,false,false],[-10,true,false]]){
  const c=driver(-80,0),parked={x:0,y,parked:true,destroyed:true};
  for(let n=0;n<600;n++)updateTraffic({},[c,parked],occupied?parked:{x:-40,y:20},occupied?parked:null,1/60,[],0);
  assert.equal(c.x>0,passes);
 }
});
test('green still yields to occupants and minor roads require a full stop',()=>{
 assert.equal(mayEnter('green',false,0),true);assert.equal(mayEnter('green',true,10),false);
 for(const color of ['red','amber'])assert.equal(mayEnter(color,false,10),false);
 assert.equal(mayEnter('stop',false,.1),false);assert.equal(mayEnter('stop',false,1),true);
});
test('walkers flee fast cars and high heat, not normal driving',()=>{
 assert.equal(walkReaction(6,6,0),false);assert.ok(walkReaction(9,-14,0));assert.ok(walkReaction(20,0,3));assert.ok(!walkReaction(90,30,5));
});
test('curb waits on red or approaching traffic, never stops mid-crossing',()=>{
 const p={direction:1,pos:68},zones=[{j,axis:0,pos:80}];
 assert.ok(curbWait(p,zones,[],11));assert.equal(curbWait(p,zones,[],2),false);
 assert.ok(curbWait(p,zones,[{velocity:12,x:0,y:-25,heading:0}],2));
 p.pos=74;assert.equal(curbWait(p,zones,[],11),false);
});
test('signal instances switch lenses and stay inside each tier budget',()=>{
 const scene=new Scene(),map={roads:[east,south]},player={x:0,y:0};
 const update=createSignals(scene,map);update(player,0,'mobile');
 const [posts,lamps]=scene.children;
 assert.equal(posts.count,12);assert.equal(lamps.count,9);assert.equal(scene.children.length,2);
 const initial=lamps.instanceColor.array.slice();update(player,11,'mobile');
 assert.notDeepEqual(lamps.instanceColor.array,initial);
 update({x:1000,y:1000},12,'high');assert.ok(scene.children.every(m=>!m.count));
});
test('crosswalk stripes persist in independently cullable tiles with stop bars',()=>{
 const roads=[0,1500].flatMap(dx=>[east,south].map(r=>({...r,name:'',p:r.p.map(([x,y])=>[x+dx,y])})));
 const scene=new Scene(),map={roads};
 addStreetDetail(scene,map);const [paint,distant]=scene.children;
 assert.equal(scene.children.length,2);
 for(const tile of [paint,distant]){
  assert.equal(tile.geometry.type,'PlaneGeometry');assert.ok(tile.frustumCulled);tile.computeBoundingSphere();
 }
 assert.ok(!paint.boundingSphere.intersectsSphere(distant.boundingSphere));
 const before=paint.instanceMatrix.array.slice();
 // Four approaches, 13 stripes each, but only three incoming lanes.
 assert.equal(paint.count,4*13+3);
 const update=createSignals(scene,map);update({x:0,y:0},0,'high');update({x:1000,y:0},1,'mobile');
 assert.equal(paint.count,55);assert.deepEqual(paint.instanceMatrix.array,before);
});
test('stop signs follow the player even past the first 140 approaches in map order',()=>{
 const roads=[];
 for(let i=0;i<50;i++){
  const x=i*50;
  for(const points of [[[x-20,0],[x,0],[x+20,0]],[[x,-20],[x,0],[x,20]]]){
   roads.push({...street('',points),width:18});
  }
 }
 const scene=new Scene(),map={roads,blocked:()=>false};
 globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},strokeRect(){},fillText(){}})})};
 try{
  const {updateStops}=addStreetDetail(scene,map),update=createSignals(scene,map,[],updateStops);
  const signs=scene.children.find(m=>m.material.map);
  update({x:1200,y:0},0,'mobile');assert.equal(signs.count,density.mobile.signs);
  update({x:1200,y:0},0,'high');assert.ok(signs.count>density.mobile.signs);
  for(const x of [2450,0]){
   update({x,y:0},1,'mobile');assert.ok(signs.count>0);
   assert.ok(Math.abs(signs.instanceMatrix.array[12]-x/1.5)<12);
  }
 }finally{delete globalThis.document}
});
test('streamed signal poles match their meshes and leave no invisible collisions',()=>{
 const scene=new Scene(),map={roads:[east,south],buildings:[],blocked:()=>false};
 const tree={x:300,z:300,radius:.3},props=[tree];
 const {world}=createPlayerDriving(map,{propColliders:props}),update=createSignals(scene,map,props);
 update({x:0,y:0},0,'mobile');assert.equal(props.length,4);
 const {x,z}=props[1],matrix=scene.children[0].instanceMatrix.array;
 assert.ok(Math.hypot(x-matrix[12],z-matrix[14])<1e-5);
 assert.equal(world.hits(x,z,0),'signal pole');
 update({x:1000,y:1000},1,'mobile');assert.deepEqual(props,[tree]);assert.equal(world.hits(x,z,0),null);
});
test('switching presets trims only ambient cars, never the entered car',()=>{
 const map={roads:Array.from({length:20},(_,i)=>street('Loop',[[-420,i*18],[420,i*18]])),blocked:()=>false};
 let seed=50;const random=()=>((seed=seed*16807%2147483647)/2147483647);
 const cars=[],p={x:0,y:0},fleet=createFleet(map,cars,()=>({root:{}}),random);
 fleet(p,'high',0);assert.equal(cars.length,45);const v=cars.at(-1);v.parked=true;
 const expected=cars.filter(c=>c!==v).sort((a,b)=>Math.hypot(a.x,a.y)-Math.hypot(b.x,b.y)).slice(0,16);
 fleet(p,'mobile',.05);assert.ok(expected.every(c=>cars.includes(c)));assert.equal(cars.length,17);assert.ok(cars.includes(v));assert.ok(v.root.visible);
 fleet(p,'balanced',.05);assert.equal(cars.length,29);
});
test('a stalled queue recycles beyond 60 units or offscreen, never in close view',()=>{
 const map={roads:Array.from({length:20},(_,i)=>street('Loop',[[-420,i*18],[420,i*18]])),blocked:()=>false};
 let seed=50;const cars=[],player={x:0,y:0};
 const fleet=createFleet(map,cars,()=>({root:{}}),()=>((seed=seed*16807%2147483647)/2147483647));
 fleet(player,'mobile',0);
 const [c]=cars;
 for(const [x,visible,wait,recycle] of [[60,true,40,false],[100,true,18,false],[100,true,31,true],[20,false,31,true]]){
  Object.assign(c,{x,y:0,waiting:wait,blocker:'junction'});
  fleet(player,'mobile',.7,null,()=>!visible);
  assert.equal(c.waiting,recycle?0:wait);
  if(recycle)assert.ok(Math.hypot(c.x,c.y)>=210);
 }
});
test('swapping cars recycles distant wrecks, restores their finish and bounds the pool',()=>{
 const map={roads:Array.from({length:20},(_,i)=>street('Loop',[[-420,i*18],[420,i*18]])),blocked:()=>false};
 const player={x:0,y:0},starter={parked:true,x:500,y:0},cars=[starter];let seed=50,made=0;
 const fleet=createFleet(map,cars,()=>{
  made++;
  return {spec:{},root:{userData:{paint:new MeshStandardMaterial(),tail:new MeshStandardMaterial({emissive:0xff0000})}}};
 },()=>((seed=seed*16807%2147483647)/2147483647),finish);
 fleet(player,'mobile',0);
 const [v,w]=cars.slice(1);
 Object.assign(v,{parked:true,x:500});Object.assign(w,{parked:true,x:10,health:0,destroyed:true,paint:2,damageTotal:125});
 w.y=0;finish(w);assert.equal(w.root.userData.tail.emissive.getHex(),0);
 fleet(player,'mobile',.7,v);assert.ok(cars.includes(v)&&cars.includes(w));
 w.x=500;fleet(player,'mobile',.7,v);
 assert.ok(!cars.includes(w)&&cars.includes(starter)&&cars.includes(v));assert.equal(w.root.visible,false);
 assert.deepEqual([w.health,w.destroyed,w.paint,w.damageTotal],[100,false,0,0]);
 assert.equal(w.root.userData.paint.color.getHex(),0xffffff);assert.equal(w.root.userData.tail.emissive.getHex(),0xff0000);
 for(let i=0;i<10;i++){
  const c=cars.find(c=>!c.parked);Object.assign(c,{parked:true,x:10,y:0});fleet(player,'mobile',.7,v);
  if(!i)assert.ok(cars.includes(w)&&w.root.visible);
 }
 assert.ok(made<=density.mobile.cars+4);
});
test('dropping quality keeps the nearest walkers, not the earliest spawns',async()=>{
 // The procedural character builds its cloth textures on import.
 globalThis.document={createElement:()=>({getContext:()=>({fillRect(){}})})};
 try{
  const {createPedestrians}=await import('../dist/pedestrians.js');
  const roads=Array.from({length:24},(_,i)=>({...street('Loop',[[0,i*20],[800,i*20]]),
   bridge:'no',box:{x:0,y:i*20,r:800,b:i*20}}));
  const map={roads,driving:roads,W:800,H:500,blocked:()=>false,routePoint:(r,pos)=>({x:pos,y:r.box.y,angle:0})};
  let seed=77;const crowd=createPedestrians(new Scene(),map,()=>((seed=seed*16807%2147483647)/2147483647));
  const p={x:400,y:200};crowd.update(0,0,p);
  const actors=crowd.pedestrians;assert.equal(actors.length,24);
  actors.forEach((a,i)=>{a.x=p.x+24-i;a.y=p.y});
  const close=actors.slice(-10);crowd.update(0,0,p,[],null,0,'mobile');
  assert.equal(actors.length,10);assert.ok(close.every(a=>actors.includes(a)));
  crowd.update(0,0,p);assert.equal(actors.length,24);
 }finally{delete globalThis.document}
});
test('preset budgets scale independently of input device',()=>{
 for(const key of ['cars','people','heads','signs'])assert.ok(density.mobile[key]<density.balanced[key]&&density.balanced[key]<density.high[key]);
});

test('traffic keeps distant parked blockers at the look boundary in fleet order',()=>{
 const road={name:'Straight'};
 const map={routePoint:()=>({x:0,y:63,angle:Math.PI/2})};
 const makeDriver=()=>({x:0,y:63,heading:0,route:road,pos:0,v:30,cruise:30,waiting:0,
  root:{userData:{}},parked:false});
 const left={x:-.5,y:144,parked:true,destroyed:true};
 const right={x:.5,y:144,parked:true};
 // The driver and right obstacle share a column. The left obstacle occurs first.
 const first=makeDriver();
 updateTraffic(map,[first,left,right],{x:0,y:-200},null,0);
 assert.equal(first.clear,48);
 assert.equal(first.blocker,left);
 const reversed=makeDriver();
 updateTraffic(map,[reversed,right,left],{x:0,y:-200},null,0);
 assert.equal(reversed.blocker,right);
 const withPlayer=makeDriver(),entered={x:0,y:64,parked:true};
 updateTraffic(map,[withPlayer,entered,left,right],{x:0,y:144},entered,0);
 assert.equal(withPlayer.clear,48);
 assert.equal(withPlayer.blocker,'player');
});

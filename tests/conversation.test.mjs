import test from 'node:test';import assert from 'node:assert/strict';import {buildConversation,cityKey,nearbyPlace,topicReply} from '../dist/conversation-core.js';
import {encounters} from '../dist/encounters.js';
test('each active local has a stable, short offline voice script',()=>{
 for(const name of ['Fall River','New Bedford','Boston']){
  for(let id=0;id<24;id++){
   const talk=buildConversation({config:{name},ped:{id}});
   const words=line=>line.trim().split(/\s+/).length;
   assert.ok(words(talk.story.hello)<=6,`${name}:${id}`);
   assert.ok(words(talk.story.greeting)<=22);
   assert.ok(words(talk.story.returnHello)<=22);
   for(const line of Object.values(talk.story.topics))assert.ok(words(line)<=22,`${name}:${id} ${line}`);
   assert.equal(talk.greeting,talk.story.greeting);
  }
 }
});
test('bakeable lines ignore map location and switch only the city observation',()=>{for(let id=0;id<24;id++){const far=buildConversation({config:{name:'Boston'},player:{x:1,y:2},places:[{name:'Near',x:1,y:2}],ped:{id}}),elsewhere=buildConversation({config:{name:'Boston'},player:{x:900,y:800},places:[{name:'Elsewhere',x:0,y:0}],ped:{id}}),newBedford=buildConversation({config:{name:'New Bedford'},ped:{id}});assert.deepEqual(far.story,elsewhere.story);assert.equal(far.story.hello,newBedford.story.hello);assert.equal(far.story.greeting,newBedford.story.greeting);assert.equal(far.story.topics.drive,newBedford.story.topics.drive);assert.notEqual(far.story.topics.city,newBedford.story.topics.city)}});
test('contexts, return visits and replies omit render internals',()=>{const places=[{name:'Custom House',x:12,y:8}],base={config:{name:'New Bedford'},places,player:{x:10,y:10},ped:{id:4}};const first=buildConversation(base),again=buildConversation({...base,ped:{id:4,visit:2,c:{root:{}}}});assert.deepEqual(nearbyPlace(places,base.player),{name:'Custom House',distance:3});assert.equal(again.greeting,again.story.returnHello);assert.equal(first.topics.length,3);assert.equal(topicReply(first,'drive').speaker,first.local.name);assert.equal(topicReply(first,'missing').speaker,first.local.name);assert.deepEqual(Object.keys(again.local).sort(),['city','i','interest','landmark','name','persona','role','specialty','visit'])});
test('city matching recognizes supported cities',()=>{assert.equal(cityKey({name:'Boston'}),'boston');assert.equal(cityKey({name:'New Bedford'}),'newbedford');assert.equal(cityKey({name:'Elsewhere'}),'fallriver')});

test('a clear approaching resident can warm speech before the greeting starts',()=>{
 const locals=encounters(),player={x:0,y:0};
 const resident={id:1,x:8,y:0,active:true};
 const acrossWall={id:2,x:0,y:6,active:true};
 const crossing={id:3,x:0,y:5,active:true,crossing:true};
 const crowd=[acrossWall,crossing,resident];
 const blocked=(x,y)=>y>0;
 assert.equal(locals.update(crowd,player,0,blocked).approaching,null);
 assert.deepEqual(locals.update(crowd,player,0,blocked,true),{near:null,greet:false,approaching:resident});
 resident.x=4.8;
 assert.deepEqual(locals.update(crowd,player,1,blocked,true),{near:resident,greet:true,approaching:null});
 resident.x=5.3;
 assert.deepEqual(locals.update(crowd,player,2,blocked,true),{near:resident,greet:false,approaching:null});
});

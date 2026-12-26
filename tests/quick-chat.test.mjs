import test from 'node:test';
import assert from 'node:assert/strict';
import {buildConversation} from '../dist/conversation-core.js';
import {quickReply} from '../dist/quick-chat.js';

function story(city='Boston'){
 const value=buildConversation({config:{name:city},ped:{id:3}});
 value.story.extras={name:'I am Priya, and I restore old lamps.',hobby:'I collect tiny maps.',mood:'Pretty good. The light is doing its job.',bye:'Take care out there.',thanks:'Any time.',unsure:'I am not sure, but I can point you toward a good walk.',food:'Try the little soup counter near the square.',joke:'I tried to tell a traffic joke, but it never got moving.'};
 return value;
}
test('paraphrases select built-in baked clips',()=>{
 const value=story();
 assert.deepEqual(quickReply(value,'Where should I park around here?').key,'drive');
 assert.deepEqual(quickReply(value,'What is this city like?').key,'boston');
 assert.deepEqual(quickReply(value,'Hello there!').key,'name');
 assert.deepEqual(quickReply(value,'Where is a nice place to wander?').key,'neighborhood');
});
test('personal and social questions select only supplied extra recordings',()=>{
 const value=story('New Bedford');
 for(const question of ['What’s your name?','how are you','who are you','hi'])assert.equal(quickReply(value,question).key,question==='how are you'?'mood':'name');
 assert.equal(quickReply(value,'What do you do for fun?').key,'hobby');
 assert.equal(quickReply(value,'How is your day going?').key,'mood');
 assert.equal(quickReply(value,'I need coffee or lunch.').key,'food');
 assert.equal(quickReply(value,'Thanks for that.').key,'thanks');
 assert.equal(quickReply(value,'See you later.').key,'bye');
 assert.equal(quickReply(value,'Tell me a joke.').key,'joke');
 assert.equal(quickReply(value,'What even is a blorb?').key,'unsure');
 assert.equal(quickReply(value,'Remember me?').key,'returnHello');
});
test('initial city, coffee, food, and unrelated questions keep their intended clips',()=>{
 const value=story('Boston');
 assert.equal(quickReply(value,'what do you love about Boston?').key,'boston');
 assert.equal(quickReply(value,"how's Boston?").key,'boston');
 assert.equal(quickReply(value,'where can i get coffee').key,'food');
 assert.equal(quickReply(value,'what is your favorite food').key,'food');
 assert.equal(quickReply(value,'do you know a good place to eat?').key,'food');
 assert.equal(quickReply(value,'derive the eigenvalues of this matrix').key,'unsure');
});
test('city clips follow official city filenames and avoid immediate repeats',()=>{
 const value=story('New Bedford'),city=quickReply(value,'Tell me about this city');
 assert.equal(city.key,'newbedford');
 const repeated=quickReply(value,'Tell me about this city',[{role:'assistant',content:city.text}]);
 assert.equal(repeated.key,'unsure');assert.notEqual(repeated.text,city.text);
});

test('greetings do not override questions and extra words are tolerated',()=>{
 const value=story();
 for(const [phrase,key] of [
  ['Hey, can you tell me a joke?', 'joke'],['What’s up?', 'mood'],
  ['Do you know where I can find coffee?', 'food'],['What is your favorite color?', 'unsure'],
  ['Hello, what is your hobby?', 'hobby'],['How’s your day?', 'mood']
 ])assert.equal(quickReply(value,phrase).key,key,phrase);
});

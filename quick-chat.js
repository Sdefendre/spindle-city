import {cityKey} from './conversation-core.js';

// A small nearest-neighbor model. Keep training questions beside each
// intent so new phrases need no server, external weights or tokenizer.
const examples={
 name:['hi','hey','hello','hello there','good morning','good evening','nice to meet you','what is your name','who are you','tell me about yourself','what do you do','what is your job','occupation','where do you work','what do you do for a living'],
 hobby:['what do you like','what are you into','your hobby','hobbies','what do you do for fun','free time','interests','favorite thing','what do you love doing'],
 mood:['how is your day','how are you','how are you doing','how are you feeling','you okay','what is the mood','how goes it','what is up','how is it going'],
 returnHello:['back again','remember me','i am back','good to see you again'],
 neighborhood:['what is nearby','where should i go','what is good around here','things to do','where can i walk','local spots','recommend somewhere','nice place to wander','sightseeing','what should i visit','where am i'],
 city:['tell me about this city','what should i notice','what is this place like','city history','what is boston like','how is boston','what do you love about boston','new bedford','fall river','local history','this town'],
 drive:['driving advice','where should i park','traffic is bad','how do i drive here','road advice','safe route','parking','cars','take a car'],
 food:['where should i eat','i am hungry','good food','favorite food','coffee nearby','get coffee','where can i find coffee','coffee shop','best restaurant','lunch spot','bakery','dinner','breakfast','good place to eat','grab a bite','cafe'],
 thanks:['thanks','thank you','appreciate it','that helps','cheers'],
 bye:['goodbye','bye','see you later','i should go','gotta go','walk away','take care'],
 unsure:['tell me a story','what is your favorite color','i have a question','can you help me','tell me something'],
 joke:['tell me a joke','say something funny','make me laugh','got a joke'],
};
const common=new Set('a about an and are can do for how i is it me of please the this to what where who you your'.split(' '));
function features(text){
 const words=String(text).toLowerCase().replace(/[’']s\b/g,' is').replace(/[’']m\b/g,' am').match(/[a-z0-9]+/g)||[];
 if(words.length>2&&['hello','hi','hey'].includes(words[0]))words.shift();
 const v=new Map();
 for(const word of words){
  v.set(word,common.has(word) ? .36 : 1);
  if(common.has(word))continue;
  const padded=' '+word+' ';
  for(let i=0;i<word.length;i++)v.set('#'+padded.slice(i,i+3),.36);
 }
 for(let i=1;i<words.length;i++)v.set(words[i-1]+' '+words[i],.42);
 return v;
}
const samples=Object.entries(examples).flatMap(([key,phrases])=>phrases.map(p=>({key,v:features(p)})));
const counts=new Map();
for(const {v} of samples)for(const term of v.keys())counts.set(term,(counts.get(term)||0)+1);
function normalize(v){
 let norm=0;
 for(const [term,value] of v){
  const weight=value*Math.log(1+samples.length/(counts.get(term)||1));
  norm+=weight*weight;v.set(term,weight);
 }
 for(const [term,n] of v)v.set(term,n/Math.sqrt(norm));
 return v;
}
for(const {v} of samples)normalize(v);
function classify(question){
 const query=normalize(features(question));
 let best=.34,intent='unsure';
 for(const {key,v} of samples){
  let score=0;
  for(const [term,n] of v)score+=n*(query.get(term)||0);
  if(score>best){intent=key;best=score}
 }
 return intent;
}

// Use the same authored line as the MP3, including the city-specific names.
export function quickReply({story,local},question,history=[]){
 let key=classify(question);
 const line=k=>story.extras[k]??story.topics[k]??story[k];
 if(history.slice(-3).some(t=>t.role==='assistant'&&t.content===line(key))){
  key=key==='unsure'?'hobby':'unsure';
 }
 return {text:line(key),key:key==='city'?cityKey({name:local.city}):key};
}

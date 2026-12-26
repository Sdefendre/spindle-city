import {buildConversation} from '../../dist/conversation-core.js';
import {actor,clipPath} from '../../dist/voice-cast.js';

const lines=[];
for(let id=0;id<24;id++){
 const add=(key,text)=>lines.push({path:clipPath(id,key),...actor(id),text});
 for(const city of ['boston','fallriver','newbedford']){
  const {story}=buildConversation({config:{id:city},ped:{id}});
  if(city==='boston'){
   for(const key of ['hello','greeting','returnHello'])add(key,story[key]);
   for(const key of ['neighborhood','drive'])add(key,story.topics[key]);
  }
  add(city,story.topics.city);
 }
}
console.log(JSON.stringify(lines));

import test from 'node:test';
import assert from 'node:assert/strict';
import {initConversation} from '../dist/conversation.js';

function setup(t){
 let focused=null;
 function element(){
  const el={children:[],hidden:false,disabled:false,textContent:'',value:'',
   setAttribute(){},scrollIntoView(){},append(...items){el.children.push(...items)},
   replaceChildren(){el.children.length=0},focus(){focused=el},click(){el.onclick?.()}};
  return el;
 }
 const parts={},dialog=Object.assign(element(),{open:false,
  querySelector:q=>parts[q]??=element(),
  showModal(){dialog.open=true},close(){dialog.open=false}});
 const previous=globalThis.document;
 globalThis.document={body:element(),createElement:tag=>tag==='dialog'?dialog:element()};
 // Model states match npc-brain: idle, downloading, then idle again on failure.
 const model={text:'Quick chat ready',canEnable:true};
 let finish,downloads=0;
 const voice={muted:false,canEnableSpeech:true,readyForChat:true,status:()=>'',stop(){},enable(){this.canEnableSpeech=false}};
 const chat=initConversation({config:{id:'boston',name:'Boston'},places:[],player:{x:0,y:0},voice,
  onOpen(){},onClose(){},onLine(){},ask(){},getStatus:()=>model,
  enableAI(){downloads++;model.canEnable=false;return new Promise(resolve=>finish=()=>{model.canEnable=true;resolve()})}});
 t.after(()=>{chat.close();if(previous)globalThis.document=previous;else delete globalThis.document});
 chat.open({id:1});
 const press=name=>chat.pad({pressed:{[name]:true}});
 return {chat,press,choices:parts['.choices'].children,enable:parts['.enable'],walk:parts['.walk'],
  get focused(){return focused},get downloads(){return downloads},fail:()=>finish()};
}

test('a second confirm after enabling AI does not walk away from the resident',t=>{
 const s=setup(t);
 for(let i=0;i<3;i++)s.press('down');
 assert.equal(s.focused,s.enable);
 s.press('confirm');
 assert.equal(s.enable.hidden,true);
 s.press('confirm');
 assert.equal(s.chat.active,true);
 assert.equal(s.focused,s.choices[0]);
 assert.equal(s.downloads,1);
});

test('walk away stays selected when a failed download restores the AI button',async t=>{
 const s=setup(t);
 for(let i=0;i<3;i++)s.press('down');
 s.press('confirm');
 s.press('up');
 assert.equal(s.focused,s.walk);
 s.fail();await new Promise(setImmediate);
 assert.equal(s.enable.hidden,false);
 assert.equal(s.focused,s.walk);
 s.press('confirm');
 assert.equal(s.downloads,1);
 assert.equal(s.chat.active,false);
});

test('the gamepad still moves through every choice in both directions',t=>{
 const s=setup(t),order=[...s.choices,s.enable,s.walk];
 assert.equal(s.focused,order[0]);
 for(const button of [...order.slice(1),order[0]]){s.press('down');assert.equal(s.focused,button)}
 s.press('up');assert.equal(s.focused,s.walk);
});

import {quickReply} from './quick-chat.js';
import {buildConversation,topicReply,cityKey} from './conversation-core.js';

export function initConversation({config,places,player,voice,onOpen,onClose,onLine,ask,getStatus,enableAI}){
 const dialog=document.createElement('dialog');
 dialog.id='scConversation';
 dialog.setAttribute('aria-labelledby','scConversationName');
 dialog.innerHTML=`<div class="sc">
  <button class="x" type="button" aria-label="End conversation">×</button>
  <small></small><h2 id="scConversationName"></h2>
  <p class="text" aria-live="polite"></p>
  <div class="choices"></div>
  <form><input maxlength="160" placeholder="Ask a question…" aria-label="Ask this local" autocomplete="off"><button>Ask</button></form>
  <div class="foot"><p role="status"></p><button class="enable">Open-ended AI · 232 MB</button></div>
  <button class="walk">Walk away</button>
 </div>`;
 document.body.append(dialog);
 const el=q=>dialog.querySelector(q),choices=el('.choices'),form=el('form'),input=el('input'),status=el('[role=status]'),enable=el('.enable');
 let timer,story,local,history=[],selected=null,token=0,waiting=false;
 const buttons=()=>[...choices.children,enable,el('.walk')].filter(b=>!b.hidden&&!b.disabled);
 function focus(i){
  const all=buttons();selected=all[(i+all.length)%all.length];
  selected.focus({preventScroll:true});selected.scrollIntoView({block:'nearest'});
 }
 // The AI button comes and goes, so positions in the list are not stable.
 function step(d){focus(buttons().indexOf(selected)+d)}
 function refresh(){
  const s=getStatus();
  const speech=voice.status();
  const message=waiting?'Thinking…':s.canEnable?s.text:[s.text,speech].filter(Boolean).join(' · ');
  if(status.textContent!==message)status.textContent=message;
  clearTimeout(timer);
  if((s.busy||speech)&&dialog.open)timer=setTimeout(refresh,400);
  const addVoice=s.ready&&voice.canEnableSpeech;
  enable.hidden=!s.canEnable&&!addVoice;
  enable.textContent=addVoice?'AI voice · 116 MB':voice.muted?'Open-ended AI · 116 MB':'Open-ended AI · 232 MB';
  if(enable.hidden&&selected===enable)focus(0);
  input.disabled=el('form button').disabled=waiting;
 }
 function say(line,key){
  el('.text').textContent=line;
  history.push({role:'assistant',content:line});
  history=history.slice(-6);
  onLine(local,line,key);
 }
 function open(ped){
  if(dialog.open||!ped)return false;
  story=buildConversation({config,places,player,ped});
  local=story.local;history=[];waiting=false;input.value='';
  el('h2').textContent=local.name;el('small').textContent=local.role+'  ·  '+local.city;
  choices.replaceChildren();
  for(const t of story.topics){
   const b=document.createElement('button');b.textContent=t.label;
   b.onclick=()=>{
    token++;waiting=false;refresh();
    history.push({role:'user',content:t.label});
    say(topicReply(story,t.id).text,t.id==='city'?cityKey(config):t.id);
   };
   choices.append(b);
  }
  onOpen(ped);dialog.showModal();refresh();
  focus(0);say(story.greeting,local.visit?'returnHello':'greeting');
  return true;
 }
 function close(){
  if(!dialog.open)return;
  token++;clearTimeout(timer);dialog.close();onClose();local=null;history=[];
 }
 const clipKey=key=>key==='name'?'name-'+cityKey(config):key;
 input.oninput=()=>{
  if(!local)return;
  const key=getStatus().canEnable&&input.value.trim()
   ?quickReply(story,input.value,history,true).key:null;
  voice.prepareReply(local.i,key&&key!=='unsure'?clipKey(key):null);
 };
 form.onsubmit=async e=>{
  e.preventDefault();
  const question=input.value.trim();if(!question||waiting)return;
  const mine=++token,useAI=getStatus().ready&&voice.readyForChat;
  voice.stop({keepReply:!useAI});
  input.value='';
  let line;
  // Keep spoken quick replies available throughout a download or if a
  // browser can't run the optional large models.
  if(useAI){
   waiting=true;refresh();
   try{line=await ask(local,question,history)}catch{/* use quick reply */}
   if(mine!==token)return;
  }
  const reply=line?{text:line}:quickReply(story,question,history);
  const key=clipKey(reply.key);
  history.push({role:'user',content:question});
  say(reply.text,key);
  voice.prepareReply(local.i,null);
  waiting=false;refresh();input.focus();
 };
 enable.onclick=async()=>{const loading=enableAI();voice.enable();refresh();await loading;refresh()};
 el('.x').onclick=el('.walk').onclick=close;
 dialog.oncancel=e=>{e.preventDefault();close()};
 dialog.onkeydown=e=>{
  e.stopPropagation();
  if(e.key==='Escape'){e.preventDefault();close()}
  else if(e.target!==input&&['ArrowUp','ArrowDown'].includes(e.key)){
   e.preventDefault();step(e.key==='ArrowDown'?1:-1);
  }
 };
 function pad({pressed:p}){
  if(p.back||p.pause)return close();
  if(p.up||p.left)step(-1);if(p.down||p.right)step(1);
  if(p.confirm)selected.click();
 }
 return {open,close,pad,get active(){return dialog.open}};
}

import {actions,keys,keyName,bindKey,restoreBindings,mappedKey,soundCaption,fields,loadSettings,saveSettings,autoMeter,renderOptions,speedValue} from './settings-core.js';

const $=id=>document.getElementById(id);
const title=s=>s.charAt(0).toUpperCase()+s.slice(1);
// Every intermediate arrow/D-pad selection is relative to the same immutable
// snapshot. Moving past a key must not leave its owner swapped.
export function wireBinding(select,action,current,save){
 let initial;
 select.onfocus=()=>{initial=current()};
 select.onblur=()=>{initial=null};
 select.onchange=()=>save(bindKey(initial||current(),action,select.value));
}
// `host` receives quality changes: setQuality(options,prefs), configure(prefs), right() and stats().
export function initSettings(host,coarse){
 let storage;
 try{storage=window.localStorage}catch{}
 const prefs=loadSettings(storage),panel=$('pauseOverlay'),hud=$('perfHud');
 let meter=autoMeter();
 const controls={},keyControls={};
 const key=action=>keyName(prefs.bindings[action]);
 const hints=[...document.querySelectorAll('#mapButton kbd')].map(el=>[el,el.textContent.toLowerCase().split(' ')]);
 let drops=0,tier,spotlight,showPerf=new URLSearchParams(location.search).has('perf')||prefs.perf==='on';
 function intro(){
  $('loadStatus').textContent=`${['w','a','s','d'].map(key).join(' ')} move · Drag to look · ${key('shift')} run · ${key('v')} change view`;
  $('introKeys').textContent=`${key('e')} drive · ${key('t')} talk · ${key('m')} map · Mobile: left stick moves, drag right to look`;
 }
 function apply(adapting=false){
  const options=renderOptions(prefs,coarse,drops,devicePixelRatio||1);
  tier=options.tier;spotlight=options.spotlight;
  host.setQuality(options,prefs);
  $('renderStatus').textContent=`${title(tier)} · ${options.far} m · Shadows ${options.shadows?'on':'off'}`;
  if(adapting)return;
  host.configure(prefs);
  document.body.classList.toggle('high-contrast',prefs.contrast==='high');
  if(prefs.captions==='off')$('soundCaption').textContent='';
  for(const action of Object.keys(actions))keyControls[action].value=prefs.bindings[action];
  for(const [el,list] of hints)el.textContent=list.map(key).join(' ');
  for(const cell of document.querySelectorAll('[data-keys]')){
   cell.textContent=cell.dataset.keys.split(',').map(key).join(cell.dataset.keys==='w,a,s,d'?' ':' / ');
  }
  $('view').title='Change view ('+key('v')+') · Hold to look back ('+key('q')+')';
  $('autoButton').title='Choose an auto-drive destination ('+key('f')+')';
  controls.post.disabled=!options.supportsPost;
  controls.post.value=controls.post.disabled?'off':prefs.post;
  controls.perf.value=showPerf?'on':'off';
  hud.hidden=!showPerf;
 }
 function change(key,value){
  prefs[key]=value;
  if(key==='bindings')intro();
  if(key==='quality'){drops=0;meter=autoMeter()}
  if(key==='perf')showPerf=value==='on';
  $('saveStatus').textContent=saveSettings(storage,prefs)?'Saved on this device':'Session only · storage unavailable';
  apply();
 }
 for(const [key,[label,choices,suffix='']] of Object.entries(fields)){
  const row=document.createElement('label'),select=document.createElement('select');
  row.textContent=label;row.append(select);$('settingsGrid').append(row);
  select.id=key==='quality'?'graphicsPreset':'setting-'+key;
  for(const choice of choices){
   const text=typeof choice==='number'?choice+suffix:key==='units'?choice:title(choice);
   select.add(new Option(text,choice));
  }
  select.value=prefs[key];controls[key]=select;
  select.onchange=()=>change(key,choices[select.selectedIndex]);
 }
 for(const [action,label] of Object.entries(actions)){
  const row=document.createElement('label'),select=document.createElement('select');
  row.textContent=label;row.append(select);$('keyGrid').append(row);
  for(const k of keys)select.add(new Option(keyName(k),k));
  keyControls[action]=select;
  wireBinding(select,action,()=>prefs.bindings,next=>change('bindings',next));
 }
 $('resetKeys').onclick=()=>change('bindings',restoreBindings());
 $('done').onclick=()=>$('resume').click();
 apply();
 addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey||document.querySelector('dialog[open]'))return;
  if(e.key==='F3'){
   e.preventDefault();if(!e.repeat)change('perf',showPerf?'off':'on');
  }
  if(panel.classList.contains('hidden'))return;
  if(e.key.toLowerCase()==='h'){e.stopPropagation();e.preventDefault();if(!e.repeat)$('pauseHelp').click();return}
  // Keep native select keys and Tab inside the modal, not the driving loop.
  e.stopPropagation();
  if(e.key==='Escape'){e.preventDefault();if(!e.repeat)$('resume').click()}
  if(e.key==='Tab'){
   const items=[...panel.querySelectorAll('button,select,a[href]')].filter(el=>!el.disabled&&el.getClientRects().length);
   if(document.activeElement===items[e.shiftKey?0:items.length-1]){
    e.preventDefault();items[e.shiftKey?items.length-1:0].focus();
   }
  }
 },true);
 return {
  prefs,key,intro,input:k=>mappedKey(prefs.bindings,k),
  get tier(){return tier},
  get spotlight(){return spotlight},
  get lookY(){return prefs.invert==='on'?-1:1},
  speed:v=>speedValue(v,prefs.units)+' '+prefs.units.toUpperCase(),
  captions(cars,vehicle,player,scale){
   if(prefs.captions==='off')return;
   const view=host.right(),el=$('soundCaption');
   const text=soundCaption(cars,vehicle,player,view[0],view[2],scale);
   if(text!==el.textContent)el.textContent=text;
  },
  pause(open){
   // A programmatically focused select can bring up a native picker on touch.
   if(open){
    panel.firstElementChild.scrollTop=0;
    $('settingsControls').scrollTop=0;
    (coarse?$('done'):controls.quality).focus({preventScroll:true});
   }else document.activeElement?.blur();
  },
  frame(delta,active,idle){
   if(!showPerf&&prefs.quality!=='auto')return;
   const sample=meter(delta,active,idle);
   if(!sample)return;
   if(showPerf)hud.textContent=`${Math.round(1000/sample.ms)} FPS · ${sample.ms.toFixed(1)} ms · ${tier}${host.stats?.()||''}`;
   if(prefs.quality!=='auto')return;
   if(sample.drop&&drops<(coarse?2:4)){drops++;apply(true)}
   else if(sample.recover&&drops>0){drops--;apply(true)}
  }
 };
}

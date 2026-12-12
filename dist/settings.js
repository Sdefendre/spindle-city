import {fields,loadSettings,saveSettings,frameMeter,renderOptions,speedValue} from './settings-core.js';

const $=id=>document.getElementById(id);
const title=s=>s.charAt(0).toUpperCase()+s.slice(1);
export function initSettings(city,presentation,driveFeel,coarse){
 let storage;
 try{storage=window.localStorage}catch{}
 const prefs=loadSettings(storage),meter=frameMeter(),panel=$('pauseOverlay'),hud=$('perfHud');
 const controls={};
 let drops=0,tier,showPerf=new URLSearchParams(location.search).has('perf')||prefs.perf==='on';
 function apply(){
  const options=renderOptions(prefs,coarse,drops,devicePixelRatio||1);
  if(tier!==options.tier){
   tier=options.tier;
   navigator.serviceWorker?.controller?.postMessage({type:'QUALITY',tier});
  }
  presentation.setQuality(options,city.sun);
  driveFeel.configure(prefs);
  controls.post.disabled=tier==='mobile';
  controls.post.value=tier==='mobile'?'off':prefs.post;
  controls.perf.value=showPerf?'on':'off';
  hud.hidden=!showPerf;
  $('renderStatus').textContent=`${title(tier)} · ${options.far} m · Shadows ${options.shadows?'on':'off'}`;
 }
 function change(key,value){
  prefs[key]=value;
  if(key==='quality')drops=0;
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
 $('done').onclick=()=>$('resume').click();
 apply();
 addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey)return;
  if(e.key==='F3'){
   e.preventDefault();if(!e.repeat)change('perf',showPerf?'off':'on');
  }
  if(panel.classList.contains('hidden'))return;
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
  prefs,get tier(){return tier},
  get lookY(){return prefs.invert==='on'?-1:1},
  speed:v=>speedValue(v,prefs.units)+' '+prefs.units.toUpperCase(),
  pause(open){
   if(open){panel.firstElementChild.scrollTop=0;controls.quality.focus({preventScroll:true})}
   else document.activeElement?.blur();
  },
  frame(delta,active){
   const sample=meter(delta,active);
   if(!sample)return;
   if(sample.drop&&prefs.quality==='auto'&&drops<(coarse?2:4)){drops++;apply()}
   if(showPerf)hud.textContent=`${Math.round(1000/sample.ms)} FPS · ${sample.ms.toFixed(1)} ms · ${tier}`;
  }
 };
}

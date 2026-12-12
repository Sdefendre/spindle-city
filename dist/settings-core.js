// First choice is the default unless an explicit fourth field is supplied.
const KEY='spindle-settings-v1';
export const fields={
 quality:['Quality',['auto','high','balanced','mobile']],
 scale:['Resolution',[100,90,80,75,65,50],'%'],
 shadows:['Shadows',['auto','on','off']],
 post:['Post-processing',['on','off']],
 distance:['Draw distance',['auto',350,500,700,900,1200],' m'],
 fov:['Field of view',[55,60,64,68,72,76,80,85,90],'°',68],
 shake:['Camera shake',['on','off']],
 invert:['Invert Y',['off','on']],
 units:['Speed units',['mph','km/h']],
 perf:['Frame stats · F3',['off','on']],
 volume:['Volume',[100,80,60,40,20,0],'%'],
 motion:['Reduced motion',['system','on','off']],
 captions:['Sound captions',['off','on']],
 contrast:['HUD contrast',['normal','high']],
};
export const actions={w:'Forward',a:'Left',s:'Brake / reverse',d:'Right',e:'Interact',v:'Camera',q:'Look back',m:'Map',f:'Auto drive',shift:'Sprint / boost',' ':'Hard brake'};
// Reserve C, G, N, arrows, Esc and F3. Conflicts swap rather than unbinding a control.
export const keys=[...'abdefhijklmopqrstuvwxyz','shift',' '];
export function bindKey(bindings,action,value){
 if(!Object.hasOwn(actions,action)||!keys.includes(value))return bindings;
 const other=Object.keys(actions).find(k=>bindings[k]===value);
 const next={...bindings};
 if(other)next[other]=bindings[action];
 next[action]=value;
 return next;
}
export function restoreBindings(saved){
 const list=Object.keys(actions),claimed=new Set();
 let bindings=Object.fromEntries(list.map(k=>[k,k]));
 for(const action of list){
  const value=saved?.[action];
  // Keep a key's default owner on duplicate claims; otherwise first valid wins.
  if(!keys.includes(value)||claimed.has(value)||saved[value]===value)continue;
  bindings=bindKey(bindings,action,value);claimed.add(value);
 }
 return bindings;
}
export function mappedKey(bindings,key){
 const physical=key.toLowerCase();
 if(!keys.includes(physical))return physical;
 return Object.keys(actions).find(k=>bindings[k]===physical)||'';
}
export const keyName=key=>key===' '?'SPACE':key.toUpperCase();

// Use the camera's right vector so cues also work while looking behind the car.
export function soundCaption(cars,vehicle,player,rightX,rightZ,scale){
 let source=null,nearest=Infinity;
 for(const c of cars){
  if(c===vehicle||c.parked&&!c.police||c.mode==='leave'||source?.police&&!c.police)continue;
  const d=Math.hypot(c.x-player.x,c.y-player.y)*scale;
  if(d>=(c.police?220:35))continue;
  if(d<nearest||c.police&&!source?.police){nearest=d;source=c}
 }
 if(!source)return '';
 const dx=source.x-player.x,dz=source.y-player.y;
 const side=dx*rightX+dz*rightZ,front=dx*rightZ-dz*rightX;
 const arrow=Math.abs(side)>Math.abs(front)?side>0?'→':'←':front>0?'↑':'↓';
 return `${arrow} ${source.police?'Siren':'Traffic'} · ${Math.round(nearest)} m`;
}
export function loadSettings(storage){
 let data;
 try{
  const raw=storage.getItem(KEY);
  data=raw?JSON.parse(raw):{quality:storage.getItem('tesla-city-graphics')};
 }catch{}
 const prefs={};
 for(const [key,[,choices,,fallback=choices[0]]] of Object.entries(fields))prefs[key]=choices.includes(data?.[key])?data[key]:fallback;
 prefs.bindings=restoreBindings(data?.bindings);
 return prefs;
}
export function saveSettings(storage,prefs){
 try{storage.setItem(KEY,JSON.stringify(prefs));return true}catch{return false}
}

// Auto never changes the stored preference. Once on mobile, shed pixels instead
// of adding another rendering path. Fixed presets stay where the player put them.
const tiers=['high','balanced','mobile'];
export function renderOptions(prefs,coarse,drops,dpr){
 const level=prefs.quality==='auto'?(coarse?2:0)+drops:tiers.indexOf(prefs.quality);
 const index=Math.min(2,level),tier=tiers[index];
 const cap=[2,1.5,1.25][index];
 const ratio=Math.min(dpr,cap)*prefs.scale/100*Math.max(.65,1-.18*Math.max(0,level-2));
 return {tier,ratio,far:prefs.distance==='auto'?[900,700,500][index]:prefs.distance,
  shadows:prefs.shadows==='auto'?tier!=='mobile':prefs.shadows==='on',
  post:tier!=='mobile'&&prefs.post==='on'};
}

// Sample unclamped animation-frame deltas, not the physics timestep. Require
// three consecutive seconds of slow windows so a single shader compile is safe.
export function frameMeter(){
 const budget=1000/42;
 let elapsed=0,count=0,jitter=0,late=0,slow=0,good=0,need=5000;
 return (delta,active)=>{
  if(!active||!(delta>0&&delta<=1000)){elapsed=count=jitter=late=slow=good=0;return null}
  elapsed+=delta;count++;jitter+=Math.abs(delta-1000/30);
  // Keep stalls in the HUD, but don't mistake a suspended tab for GPU load.
  if(delta>250)slow=0;
  else if(delta>budget)late++;
  if(elapsed<500)return null;
  // Regular 30 Hz delivery (e.g. low power mode) isn't a GPU bottleneck.
  // Check individual intervals so alternating fast/slow frames don't mask load.
  const ms=elapsed/count,capped=jitter/count<2;
  // A sparse window can have just a handful of callbacks. If any still
  // meet budget, don't let scheduling gaps trigger an expensive shader swap.
  const pressure=ms>50?late===count:late>=.75*count;
  slow=ms>budget&&pressure&&!capped?slow+Math.min(elapsed,count*50):0;
  good=ms<18.2||capped?good+elapsed:0;
  elapsed=count=jitter=late=0;
  const drop=slow>=3000,recover=good>=need;
  if(drop){slow=0;need=Math.min(40000,need*2)}
  if(recover)good=0;
  return {ms,drop,recover};
 };
}
export const speedValue=(speed,units)=>Math.round(Math.abs(speed)*(units==='km/h'?3.6:2.237));

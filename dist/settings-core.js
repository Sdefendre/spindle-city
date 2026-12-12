// First choice is the default. The same lists drive the pause UI and validate saves.
const KEY='spindle-settings-v1';
export const fields={
 quality:['Quality',['auto','high','balanced','mobile']],
 scale:['Resolution',[100,90,80,75,65,50],'%'],
 shadows:['Shadows',['auto','on','off']],
 post:['Post-processing',['on','off']],
 distance:['Draw distance',['auto',350,500,700,900,1200],' m'],
 fov:['Field of view',[68,72,76,80,85,90,55,60,64],'°'],
 shake:['Camera shake',['on','off']],
 invert:['Invert Y',['off','on']],
 units:['Speed units',['mph','km/h']],
 perf:['Frame stats · F3',['off','on']],
};
export function loadSettings(storage){
 let data;
 try{
  const raw=storage.getItem(KEY);
  data=raw?JSON.parse(raw):{quality:storage.getItem('tesla-city-graphics')};
 }catch{}
 const prefs={};
 for(const [key,[,choices]] of Object.entries(fields))prefs[key]=choices.includes(data?.[key])?data[key]:choices[0];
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
 let elapsed=0,count=0,slow=0;
 return (delta,active)=>{
  if(!active||!(delta>0&&delta<=1000)){elapsed=count=slow=0;return null}
  elapsed+=delta;count++;
  if(elapsed<500)return null;
  const ms=elapsed/count;
  slow=ms>22?slow+elapsed:0;
  elapsed=count=0;
  const drop=slow>=3000;
  if(drop)slow=0;
  return {ms,drop};
 };
}
export const speedValue=(speed,units)=>Math.round(Math.abs(speed)*(units==='km/h'?3.6:2.237));

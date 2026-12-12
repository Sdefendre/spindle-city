// Pure mission logic: no DOM, no Three.js, no randomness, so it runs in node --test.
// A mission is an ordered list of objectives. Each frame the game calls stepRun()
// with a small context ({pos:{x,y}, inVehicle, vehicleDestroyed}) and reacts to the
// returned events. Coordinates are map units (1.5 per metre), like the rest of the game.

export const SAVE_VERSION=1;
export const saveKey=cityId=>`spindle-missions-v${SAVE_VERSION}:${cityId}`;
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

// ---- objective helpers
function modeOk(o,ctx){return o.mode==='vehicle'?ctx.inVehicle:o.mode==='foot'?!ctx.inVehicle:true}
function needsVehicle(o){return o.type==='checkpoints'||o.type==='deliver'||o.mode==='vehicle'}

export function startRun(def){
 if(!def?.objectives?.length)throw new Error('mission has no objectives');
 return {id:def.id,status:'active',index:0,elapsed:0,objElapsed:0,stage:0,hold:0,offVehicle:0,reason:null,rewardClaimed:false};
}

// What the HUD should show for the current objective.
export function objectiveInfo(def,run,ctx=null){
 const o=def.objectives[run.index];if(!o||run.status!=='active')return null;
 let target=null,text=o.text,count=null;
 if(o.type==='goto'||o.type==='escape')target=o.target;
 else if(o.type==='deliver'){target=run.stage?o.drop:o.pickup;text=run.stage?(o.dropText||'Drop off the package'):(o.pickupText||'Pick up the package')}
 else if(o.type==='checkpoints'){target=o.points[run.stage];count=`${run.stage}/${o.points.length}`}
 const limit=o.type==='deliver'&&!run.stage?null:o.timeLimit??null,timeLeft=limit==null?null:Math.max(0,limit-run.objElapsed);
 let hint=null;
 if(ctx&&o.mode==='foot'&&ctx.inVehicle)hint='Step out of the vehicle';
 else if(ctx&&needsVehicle(o)&&!ctx.inVehicle)hint=o.failOnExitVehicle!=null?`Get back in a vehicle · ${Math.max(0,Math.ceil(o.failOnExitVehicle-run.offVehicle))}s`:'Get in a vehicle';
 else if(o.hold&&run.hold>0)hint='Hold still…';
 return {text,target,timeLeft,count,hint,index:run.index,total:def.objectives.length,distance:ctx&&target?dist(ctx.pos,target):null};
}

function advance(def,run,events){
 run.split=run.objElapsed;run.index++;run.stage=0;run.hold=0;run.holdAt=null;run.objElapsed=0;run.offVehicle=0;
 if(run.index>=def.objectives.length){run.status='passed';events.push({type:'passed'})}
 else events.push({type:'objective',index:run.index});
}
function fail(run,reason,events){run.status='failed';run.reason=reason;events.push({type:'failed',reason})}

// Advance one frame. Returns a list of events; mutates run.
export function stepRun(def,run,ctx,dt){
 const events=[];if(run.status!=='active')return events;
 const o=def.objectives[run.index];
 run.elapsed+=dt;run.objElapsed+=dt;
 if(def.activity){
  if(ctx.busted){fail(run,'busted',events);return events}
  if(ctx.jumped){fail(run,'jump',events);return events}
 }
 if(o.type==='deliver'&&run.stage&&def.activity){
  const damage=Math.max(0,(ctx.damage||0)-run.initialDamage);
  run.objElapsed+=(damage-run.damage)*(o.penalty||0);run.damage=damage;
  if(run.objElapsed>o.timeLimit){fail(run,'timer',events);return events}
 }
 if(ctx.vehicleDestroyed&&needsVehicle(o)){fail(run,'vehicle',events);return events}
 if(needsVehicle(o)&&o.failOnExitVehicle!=null){
  run.offVehicle=ctx.inVehicle?0:run.offVehicle+dt;
  if(run.offVehicle>o.failOnExitVehicle){fail(run,'abandoned',events);return events}
 }
 if(def.timeLimit!=null&&run.elapsed>def.timeLimit){fail(run,'timer',events);return events}
 switch(o.type){
  case 'enterVehicle':if(ctx.inVehicle)advance(def,run,events);break;
  case 'escape':
   if(ctx.inVehicle&&ctx.stars===0&&dist(ctx.pos,o.target)<=o.radius)advance(def,run,events);
   break;
  case 'goto':{
   const inside=dist(ctx.pos,o.target)<=(o.radius??18)&&modeOk(o,ctx);
   if(!inside){run.hold=0;run.holdAt=null;break}
   // the photo needs the player to stand still: any movement over half a metre restarts the hold
   if(o.hold){if(!run.holdAt||dist(ctx.pos,run.holdAt)>.75){run.holdAt={x:ctx.pos.x,y:ctx.pos.y};run.hold=0}run.hold+=dt;if(run.hold<o.hold)break}
   advance(def,run,events);break}
  case 'deliver':{
   if(!ctx.inVehicle&&o.mode!=='any'||o.stop&&Math.abs(ctx.speed)>1)break;
   const r=o.radius??18;
   if(run.stage===0&&dist(ctx.pos,o.pickup)<=r){run.stage=1;run.objElapsed=0;run.initialDamage=ctx.damage||0;run.damage=0;events.push({type:'pickup'})}
   else if(run.stage===1&&dist(ctx.pos,o.drop)<=r)advance(def,run,events);
   break}
  case 'checkpoints':{
   if(!ctx.inVehicle)break;
   const p=o.points[run.stage];
   if(p&&dist(ctx.pos,p)<=(o.radius??22)){run.stage++;events.push({type:'checkpoint',n:run.stage,total:o.points.length});if(run.stage>=o.points.length)advance(def,run,events)}
   break}
  default:throw new Error('unknown objective type '+o.type);
 }
 // Timers only run out if the objective is still the same one (completing on the last frame wins).
 // A delivery's clock starts at pickup.
 const cur=def.objectives[run.index],timed=o.timeLimit!=null&&!(o.type==='deliver'&&run.stage===0);
 if(run.status==='active'&&cur===o&&timed&&run.objElapsed>o.timeLimit)fail(run,'timer',events);
 return events;
}

// ---- progress (unlocks, rewards, best times)
export function createProgress(defs){
 return {v:SAVE_VERSION,unlocked:defs.filter(d=>d.unlocked).map(d=>d.id),passed:{},best:{},rewarded:{}};
}
export const isUnlocked=(progress,id)=>progress.unlocked.includes(id);

// Applies a passed run to the progress record. The cash reward is paid exactly once per
// mission (first pass) and never twice for the same run. Returns what changed.
export function completeMission(progress,def,run){
 if(run.status!=='passed')throw new Error('run has not passed');
 const out={reward:0,firstTime:false,unlocked:[],best:false};
 if(run.rewardClaimed)return out;
 run.rewardClaimed=true;
 progress.passed[def.id]=(progress.passed[def.id]||0)+1;
 if(!progress.rewarded[def.id]){progress.rewarded[def.id]=true;out.reward=def.reward||0;out.firstTime=true}
 const t=Math.round(run.elapsed*10)/10;
 if(!(progress.best[def.id]<=t)){progress.best[def.id]=t;out.best=true}
 for(const id of def.unlocks||[])if(!progress.unlocked.includes(id)){progress.unlocked.push(id);out.unlocked.push(id)}
 return out;
}

export function serializeProgress(progress){return JSON.stringify({...progress,v:SAVE_VERSION})}
// Unknown versions or corrupt data fall back to a fresh record; unknown mission ids are dropped.
export function parseProgress(text,defs){
 const fresh=createProgress(defs);let raw;
 try{raw=JSON.parse(text)}catch{return fresh}
 if(!raw||typeof raw!=='object'||raw.v!==SAVE_VERSION)return fresh;
 const ids=new Set(defs.map(d=>d.id)),obj=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
 const pick=(o,ok)=>Object.fromEntries(Object.entries(obj(o)).filter(([k,v])=>ids.has(k)&&ok(v)));
 const unlocked=[...new Set([...fresh.unlocked,...(Array.isArray(raw.unlocked)?raw.unlocked:[]).filter(id=>ids.has(id))])];
 return {v:SAVE_VERSION,unlocked,passed:pick(raw.passed,v=>Number.isFinite(v)&&v>0),best:pick(raw.best,v=>Number.isFinite(v)&&v>0),rewarded:pick(raw.rewarded,v=>v===true)};
}

export const formatTime=s=>{s=Math.max(0,Math.ceil(s));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};

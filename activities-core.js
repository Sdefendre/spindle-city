import {sampleRoute,trimRoute,deliveryTime,checkpointTime} from './mission-data.js';

export const RECORDS_VERSION=1;
export const recordsKey=cityId=>`spindle-activities-v${RECORDS_VERSION}:${cityId}`;
export const trialKey=cityId=>`spindle-trial-v1:${cityId}`;

const BASE_REWARD={trial:90,fragile:145,escape:180};
const PB_BONUS_CAP={taxi:45,trial:60,fragile:75,escape:90};
const BUZZER_TOLERANCE=1;

// The two-way sprint runs with the mapped direction; the fare heads back.
// Cargo gets a separate one-way street. Trim both ends clear of intersections.
const streets={boston:['109301990','8647351'],'fall-river':['9102437','9101542'],'new-bedford':['312240453','9082681']};
function course(road){
 const points=road.p.map(([x,y])=>({x,y}));
 const path=trimRoute(trimRoute(points,25).reverse(),25).reverse();
 const length=path.slice(1).reduce((n,p,i)=>n+Math.hypot(p.x-path[i].x,p.y-path[i].y),0);
 return {path,length,start:path[0],end:path.at(-1),name:road.name};
}
export function buildActivities(city,roads,shop){
 const pair=streets[city]?.map(id=>roads.find(r=>r.id===id));
 if(!pair?.every(Boolean))return [];
 const [run,cargo]=pair.map(course),car={mode:'vehicle',radius:14,failOnExitVehicle:0};
 const defs=[
  {id:'taxi',title:'Last Bus Home',kind:'Taxi fare',intro:'Missed my ride. A quick, smooth trip earns a tip.',passText:'Passenger dropped off.',
   distance:run.length,objectives:[{...car,type:'deliver',pickup:run.end,drop:run.start,stop:true,timeLimit:deliveryTime(run.length),
    pickupText:`Stop for the rider on ${run.name}`,dropText:'Stop at the destination'}]},
  {id:'trial',title:run.name+' Sprint',kind:'Time trial',intro:'The clock starts at the first gate.',passText:'Finish line crossed.',
   objectives:[{...car,type:'goto',target:run.start,text:'Drive into the start gate'},
    {...car,type:'checkpoints',points:sampleRoute(run.path,105,10),text:'Clear the gates in order',timeLimit:checkpointTime(run.length)}]},
  {id:'fragile',title:'Kiln to Counter',kind:'Fragile freight',intro:'Fresh ceramics. Every five points of damage cost a second.',passText:'The order arrived in one piece.',
   objectives:[{...car,type:'deliver',pickup:cargo.start,drop:cargo.end,timeLimit:checkpointTime(cargo.length),penalty:.2,
    pickupText:`Collect ceramics on ${cargo.name}`,dropText:'Deliver ceramics · hits cost time'}]},
  {id:'escape',title:'Quiet Return',kind:'Getaway',intro:'Lose the tail, then head for the garage.',passText:'Back under cover.',
   objectives:[{...car,type:'escape',target:shop,timeLimit:180,text:'Lose the heat and reach the garage'}]}
 ];
 return defs.map(d=>({...d,activity:true}));
}

const isPlainObj=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const roundTime=t=>Math.round((t+Number.EPSILON)*100)/100;

export function activityTimeLimit(d){
 const objs=Array.isArray(d?.objectives)?d.objectives:[];
 for(let i=objs.length-1;i>=0;i--){
  const t=objs[i]?.timeLimit;
  if(Number.isFinite(t)&&t>0)return t;
 }
 return Number.isFinite(d?.timeLimit)&&d.timeLimit>0?d.timeLimit:null;
}

export function formatActivityTime(seconds){
 if(!Number.isFinite(seconds)||seconds<0)return '—';
 const r=roundTime(seconds);
 if(r<60)return `${r.toFixed(2)}s`;
 const m=Math.floor(r/60),s=(r-m*60).toFixed(2).padStart(5,'0');
 return `${m}:${s}`;
}

export function score(d,r){
 if(!d)return {tip:0,reward:0};
 if(d.id==='taxi'){
  const limit=activityTimeLimit(d)??0;
  const split=Number.isFinite(r?.split)?Math.max(0,Math.min(limit,r.split)):limit;
  const damage=Number.isFinite(r?.damage)?Math.max(0,r.damage):0;
  const tip=Math.max(0,Math.round((limit-split)*1.5-damage*2));
  const dist=Number.isFinite(d.distance)&&d.distance>0?d.distance:0;
  return {tip,reward:Math.round(35+dist*.09)+tip};
 }
 return {tip:0,reward:BASE_REWARD[d.id]??0};
}

export function leaderboard(raw,time){
 let list;try{list=JSON.parse(raw)}catch{}
 if(!Array.isArray(list))list=[];
 return [...list,time].filter(t=>Number.isFinite(t)&&t>0).sort((a,b)=>a-b).slice(0,5);
}

function validSplit(value,limit){
 if(typeof value!=='number'||!Number.isFinite(value)||value<=0||value>limit)return null;
 const r=roundTime(value);
 return r>0&&r<=limit?r:null;
}
function sanitizeTimes(input,limit){
 let list=input;
 if(typeof input==='string'){try{list=JSON.parse(input)}catch{list=[]}}
 if(!Array.isArray(list))return [];
 return list.map(t=>validSplit(t,limit)).filter(t=>t!==null).sort((a,b)=>a-b).slice(0,5);
}
// High-water-mark pace bonus: cumulative bonus depends only on the fastest
// achieved split, so sandbagging with small improvements cannot farm extra cash.
function bestBonusFor(d,time){
 const limit=activityTimeLimit(d),cap=PB_BONUS_CAP[d?.id]||0;
 if(limit===null||!cap||!Number.isFinite(time)||time<=0)return 0;
 const pace=Math.max(0,Math.min(1,(limit-time)/limit));
 return Math.round(cap*pace);
}

export function createRecords(){
 return {v:RECORDS_VERSION,best:{},runs:{},claimed:{},trialTimes:[]};
}

export function serializeRecords(records){
 return JSON.stringify({
  v:RECORDS_VERSION,
  best:isPlainObj(records?.best)?records.best:{},
  runs:isPlainObj(records?.runs)?records.runs:{},
  claimed:isPlainObj(records?.claimed)?records.claimed:{},
  trialTimes:Array.isArray(records?.trialTimes)?records.trialTimes:[]
 });
}

export function parseRecords(raw,defs=[],legacyTrialRaw=null){
 const fresh=createRecords(),timed=new Map();
 for(const d of defs||[]){
  const limit=activityTimeLimit(d);
  if(d?.id&&limit!==null)timed.set(d.id,{def:d,limit});
 }
 if(!timed.size)return fresh;
 let data=null;
 if(typeof raw==='string'){try{data=JSON.parse(raw)}catch{data=null}}
 const validStore=isPlainObj(data)&&data.v===RECORDS_VERSION;
 if(!validStore){
  const trial=timed.get('trial');
  if(trial&&typeof legacyTrialRaw==='string'){
   const times=sanitizeTimes(legacyTrialRaw,trial.limit);
   if(times.length){
    fresh.trialTimes=times;
    fresh.best.trial=times[0];
    fresh.runs.trial=times.length;
    const floor=bestBonusFor(trial.def,times[0]);
    if(floor>0)fresh.claimed.trial=floor;
   }
  }
  return fresh;
 }
 const bestObj=isPlainObj(data.best)?data.best:{};
 const runsObj=isPlainObj(data.runs)?data.runs:{};
 const claimedObj=isPlainObj(data.claimed)?data.claimed:{};
 for(const [id,{def,limit}] of timed){
  const b=Object.hasOwn(bestObj,id)?validSplit(bestObj[id],limit):null;
  if(b!==null)fresh.best[id]=b;
  const r=Object.hasOwn(runsObj,id)?runsObj[id]:null;
  if(Number.isSafeInteger(r)&&r>0)fresh.runs[id]=r;
  else if(b!==null)fresh.runs[id]=1;
  const cap=PB_BONUS_CAP[id]||0;
  const c=Object.hasOwn(claimedObj,id)?claimedObj[id]:null;
  const savedC=typeof c==='number'&&Number.isFinite(c)&&c>=0?Math.min(cap,Math.floor(c)):0;
  const floor=b!==null?bestBonusFor(def,b):0;
  const clampedC=Math.max(savedC,floor);
  if(clampedC>0)fresh.claimed[id]=clampedC;
 }
 const trial=timed.get('trial');
 if(trial){
  const times=sanitizeTimes(data.trialTimes,trial.limit);
  if(fresh.best.trial!=null&&(!times.length||fresh.best.trial<times[0])){
   times.unshift(fresh.best.trial);
   times.sort((a,b)=>a-b);
   if(times.length>5)times.length=5;
  }
  if(times.length){
   fresh.trialTimes=times;
   if(fresh.best.trial==null||times[0]<fresh.best.trial){
    fresh.best.trial=times[0];
    fresh.runs.trial=Math.max(fresh.runs.trial||0,times.length);
    const floor=bestBonusFor(trial.def,times[0]);
    if(floor>0)fresh.claimed.trial=Math.max(fresh.claimed.trial||0,floor);
   }
  }
 }
 return fresh;
}

export function completeActivity(records,d,r,opts={}){
 const prevBestRaw=records?.best&&d?.id&&Object.hasOwn(records.best,d.id)?records.best[d.id]:null;
 const invalid={valid:false,reward:0,baseReward:0,tip:0,pbBonus:0,time:null,prevBest:Number.isFinite(prevBestRaw)?prevBestRaw:null,best:false,tied:false,improvement:0,firstTime:false,lines:[],unlocked:[]};
 if(!d?.activity||typeof d.id!=='string'||!r||r.status!=='passed'||r.reason!=null)return invalid;
 if(r.id!==d.id)return invalid;
 if(Array.isArray(d.objectives)&&d.objectives.length&&r.index!==d.objectives.length)return invalid;
 if(r.rewardClaimed)return invalid;
 if(opts?.assisted){r.rewardClaimed=true;return invalid}
 const limit=activityTimeLimit(d),timed=limit!==null;
 let time=null;
 if(timed){
  if(typeof r.split!=='number'||!Number.isFinite(r.split)||r.split<=0||r.split>limit+BUZZER_TOLERANCE)return invalid;
  time=roundTime(Math.min(r.split,limit));
  if(!(time>0))return invalid;
 }
 r.rewardClaimed=true;
 const {reward:baseReward,tip}=score(d,timed?{...r,split:time}:r);
 if(!isPlainObj(records))records=createRecords();
 records.best=isPlainObj(records.best)?records.best:{};
 records.runs=isPlainObj(records.runs)?records.runs:{};
 records.claimed=isPlainObj(records.claimed)?records.claimed:{};
 if(!Array.isArray(records.trialTimes))records.trialTimes=[];
 const id=d.id;
 const prevBest=timed&&Object.hasOwn(records.best,id)?validSplit(records.best[id],limit):null;
 const prevRuns=Object.hasOwn(records.runs,id)&&Number.isSafeInteger(records.runs[id])&&records.runs[id]>0?records.runs[id]:(prevBest!==null?1:0);
 const firstTime=prevBest===null&&prevRuns===0;
 records.runs[id]=prevRuns+1;
 let pbBonus=0,isBest=false,tied=false,improvement=0;
 if(timed){
  const cap=PB_BONUS_CAP[id]||0;
  const savedC=Object.hasOwn(records.claimed,id)&&typeof records.claimed[id]==='number'&&Number.isFinite(records.claimed[id])&&records.claimed[id]>=0?Math.min(cap,Math.floor(records.claimed[id])):0;
  const prevClaimed=Math.max(savedC,prevBest!==null?bestBonusFor(d,prevBest):0);
  isBest=prevBest===null||time<prevBest;
  tied=prevBest!==null&&time===prevBest;
  improvement=prevBest!==null&&time<prevBest?roundTime(prevBest-time):0;
  if(isBest){
   records.best[id]=time;
   const target=bestBonusFor(d,time);
   pbBonus=Math.max(0,target-prevClaimed);
   const nextClaimed=Math.max(prevClaimed,target);
   if(nextClaimed>0)records.claimed[id]=nextClaimed;
  }else if(prevClaimed>0){
   records.claimed[id]=prevClaimed;
  }
  if(id==='trial')records.trialTimes=sanitizeTimes([...records.trialTimes,time],limit);
 }
 const reward=baseReward+pbBonus;
 const lines=[`+$${reward}`];
 if(d.id==='taxi'){
  lines.push(pbBonus>0?`Includes $${tip} tip & $${pbBonus} best bonus`:`Includes $${tip} tip`);
 }else if(pbBonus>0){
  lines.push(`Includes $${pbBonus} best bonus`);
 }
 if(timed){
  const label=formatActivityTime(time);
  if(isBest)lines.push(prevBest===null?`${label} · New best`:`${label} · New best (−${formatActivityTime(improvement)})`);
  else if(tied)lines.push(`${label} · Tied best`);
  else lines.push(`${label} · Best ${formatActivityTime(prevBest)}`);
 }
 return {valid:true,reward,baseReward,tip,pbBonus,time,prevBest,best:isBest,tied,improvement,firstTime,lines,unlocked:[]};
}

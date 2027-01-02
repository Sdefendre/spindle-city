
const forecast={
 clear:{cloud:0,rain:0,fog:0},overcast:{cloud:.78,rain:0,fog:.1},
 rain:{cloud:1,rain:1,fog:.32},fog:{cloud:.88,rain:0,fog:1}
};
const RATES={cloud:.48,rain:.72,fog:.42,wetOn:.3,wetOff:.045};
const clamp=(v,lo,hi)=>v<lo?lo:v>hi?hi:v;
const clamp01=v=>clamp(v,0,1);
const wrap=(v,period)=>((v%period)+period)%period;

export function weatherAt(hour,override){
 if(typeof override==='string'&&Object.hasOwn(forecast,override))return override;
 const h=Number.isFinite(hour)?wrap(hour,24):12;
 if(h>=4&&h<8)return 'fog';
 // Leave the low western sun visible before the evening front rolls in.
 if(h>=18&&h<20)return 'rain';
 if(h>=8&&h<10||h>=17.75&&h<18||h>=20&&h<21)return 'overcast';
 return 'clear';
}

// Weather follows the game clock, but skipping time still brings fronts in
// gradually. Critically damped 2nd-order relaxation keeps onsets and mid-front
// reversals C1-smooth and exact across frame rates; roads dry more slowly.
function ease(a,b,rate,dt){return b+(a-b)*Math.exp(-rate*dt)}
function stepSmooth(state,key,stageKey,target,rate,dt){
 const e=Math.exp(-rate*dt);
 const stage=Number.isFinite(state[stageKey])?state[stageKey]:state[key];
 const dStage=stage-target;
 state[stageKey]=target+dStage*e;
 state[key]=target+((state[key]-target)+dStage*(rate*dt))*e;
}
export function stepWeather(state,name,dt=0){
 const valid=typeof name==='string'&&Object.hasOwn(forecast,name)?name
  :state&&typeof state.name==='string'&&Object.hasOwn(forecast,state.name)?state.name:'clear';
 const target=forecast[valid];
 if(!state){
  return {name:valid,...target,wet:target.rain,_cloud:target.cloud,_rain:target.rain,_fog:target.fog};
 }
 const step=Number.isFinite(dt)&&dt>0?dt:0;
 state.name=valid;
 const cStage=Number.isFinite(state._cloud)?state._cloud:state.cloud;
 const rStage=Number.isFinite(state._rain)?state._rain:state.rain;
 const fStage=Number.isFinite(state._fog)?state._fog:state.fog;
 if(step===0){
  state._cloud=cStage;state._rain=rStage;state._fog=fStage;
  return state;
 }
 stepSmooth(state,'cloud','_cloud',target.cloud,RATES.cloud,step);
 stepSmooth(state,'rain','_rain',target.rain,RATES.rain,step);
 stepSmooth(state,'fog','_fog',target.fog,RATES.fog,step);
 state.wet=ease(state.wet,target.rain,target.rain?RATES.wetOn:RATES.wetOff,step);
 return state;
}

export function visibility(out,far,day,fog){
 const target=out||{};
 const d=clamp01(Number.isFinite(day)?day:1);
 const f=clamp01(Number.isFinite(fog)?fog:0);
 const limit=Math.max(20,Number.isFinite(far)?far:900);
 // Clear-air horizon pulls in softly at night while staying inside camera.far.
 const range=limit*(.66+.34*d);
 // Dense coastal fog is slightly tighter at night than in bright morning mist,
 // and stays strictly below clear-air range even on very short draw settings.
 const dense=Math.min(range*.72,76+18*d);
 // Perceptual log-distance extinction with gentle onset and clearing.
 const curve=.72*f+.28*f*f*(3-2*f);
 const end=range*(dense/range)**curve;
 // Keep the immediate foreground (car and chase view) crisp even in full fog.
 const nearFrac=.23/(1+1.15*curve);
 target.near=Math.min(end*.85,Math.max(1,end*nearFrac));
 target.far=end;
 return target;
}

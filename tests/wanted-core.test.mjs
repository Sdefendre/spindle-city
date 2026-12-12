// Logic tests for dist/wanted-core.js: offences -> stars, cooling with and
// without line of sight, the BUSTED timer and the per-tier cruiser cap.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createWanted,addOffense,relieve,stepWanted,starsFor,heatForStars,maxCruisers,clearWanted,starsVisible,bustPenalty,sirenGain,SEARCH_GRACE,DISPATCH_TIME,BUST_TIME,TIER_CAP,MAX_STARS} from '../dist/wanted-core.js';

const run=(w,obs,seconds,dt=1/30)=>{const events=[];for(let t=0;t<seconds;t+=dt)events.push(...stepWanted(w,{dt,...obs}));return events};

test('garage relief preserves dispatch and search progress and cannot delay evasion',()=>{
 const remaining=w=>{
  let frames=0;while(w.stars&&frames<3000){stepWanted(w,{dt:.05});frames++}
  assert.equal(w.stars,0);return frames;
 };
 for(let stars=1;stars<=MAX_STARS;stars++)for(const elapsed of [0,DISPATCH_TIME+1,DISPATCH_TIME+SEARCH_GRACE+.5]){
  const w=createWanted(stars);run(w,{},elapsed);const original={...w};
  relieve(w,1);
  assert.deepEqual(w,{...original,stars:original.stars-1,heat:heatForStars(original.stars-1)});
  assert.ok(remaining(w)<=remaining(original));
 }
});

test('a clean player has no stars and nothing happens', ()=>{
 const w=createWanted();assert.equal(w.stars,0);
 assert.deepEqual(run(w,{seen:true,nearPolice:2,playerSpeed:0},10),[]);
 assert.equal(w.busted,false);
});

test('knocking down a pedestrian gives at least one star; repeat offences escalate', ()=>{
 const w=createWanted();addOffense(w,'pedestrian');assert.ok(w.stars>=1);
 const one=w.stars;addOffense(w,'pedestrian');addOffense(w,'pedestrian');assert.ok(w.stars>one);
 for(let i=0;i<10;i++)addOffense(w,'police');assert.equal(w.stars,MAX_STARS);assert.ok(w.heat<=100);
});

test('a single hard traffic hit is enough for one star, not two', ()=>{
 const w=createWanted();addOffense(w,'traffic');assert.equal(w.stars,1);
});

test('ramming police is worse than a traffic hit', ()=>{
 const a=createWanted(),b=createWanted();addOffense(a,'traffic');addOffense(b,'police');assert.ok(b.heat>a.heat);
});

test('an offence during a cooled one-star pursuit keeps the star', ()=>{
 const w=createWanted(1);w.heat=.8;addOffense(w,'traffic');assert.equal(w.stars,1);assert.ok(w.heat>7);
 const ev=run(w,{seen:true,nearPolice:4,playerSpeed:0},BUST_TIME+.2);assert.ok(ev.includes('busted'),'pursuit still active');
 const hi=createWanted(3);hi.heat=heatForStars(3)-10;addOffense(hi,'speeding',.1);assert.equal(hi.stars,3,'never lowered by an offence');
});

test('unknown offences and zero scale are ignored', ()=>{
 const w=createWanted();addOffense(w,'jaywalking');addOffense(w,'pedestrian',0);assert.equal(w.stars,0);
});

test('stars and heat thresholds round-trip', ()=>{
 for(let s=0;s<=MAX_STARS;s++)assert.equal(starsFor(heatForStars(s)),s);
 assert.equal(createWanted(3).stars,3);
});

test('heat does not cool while police can see the player', ()=>{
 const w=createWanted(2),heat=w.heat;
 run(w,{seen:true,nearPolice:60,playerSpeed:20},30);
 assert.ok(w.heat>=heat);assert.equal(w.stars,2,'being seen alone never adds a star');assert.equal(w.searching,false);
});

test('dispatch window: right after an offence the police know where the player is', ()=>{
 const w=createWanted();addOffense(w,'pedestrian');const heat=w.heat;
 const ev=run(w,{seen:false,nearPolice:300,playerSpeed:20},DISPATCH_TIME-.5);
 assert.ok(!ev.includes('searching'));assert.ok(w.heat>=heat);
 const later=run(w,{seen:false,nearPolice:300,playerSpeed:20},1.5);assert.ok(later.includes('searching'));
});

test('out of sight: searching starts, heat holds during the grace period, then cools to EVADED', ()=>{
 const w=createWanted(2);run(w,{seen:true},DISPATCH_TIME+.1);const heat=w.heat;
 const early=run(w,{seen:false,nearPolice:300,playerSpeed:20},SEARCH_GRACE-.5);
 assert.ok(early.includes('searching'));assert.equal(w.searching,true);assert.equal(w.heat,heat);
 const later=run(w,{seen:false,nearPolice:300,playerSpeed:20},60);
 assert.ok(later.includes('stars-down'));assert.ok(later.includes('evaded'));assert.equal(w.stars,0);assert.equal(w.heat,0);
});

test('being spotted again resets the search timer and stops cooling', ()=>{
 const w=createWanted(1);run(w,{seen:true,playerSpeed:0},DISPATCH_TIME+.1);const start=w.heat;
 run(w,{seen:false},SEARCH_GRACE+1);const cooled=w.heat;assert.ok(cooled<start,'cooling after the grace period');
 const ev=run(w,{seen:true,nearPolice:50,playerSpeed:20},.2);assert.ok(ev.includes('spotted'));assert.equal(w.unseen,0);
 const seenHeat=w.heat;run(w,{seen:false},SEARCH_GRACE-1);assert.equal(w.heat,seenHeat,'no cooling inside the new grace period');
});

test('BUSTED after BUST_TIME seconds stopped beside police', ()=>{
 const w=createWanted(1);
 const before=run(w,{seen:true,nearPolice:4,playerSpeed:0},BUST_TIME-.3);assert.ok(!before.includes('busted'));
 const after=run(w,{seen:true,nearPolice:4,playerSpeed:0},.6);assert.ok(after.includes('busted'));assert.equal(w.busted,true);
 assert.deepEqual(stepWanted(w,{dt:.1,seen:true}),[],'nothing happens after BUSTED until cleared');
 clearWanted(w);assert.equal(w.stars,0);assert.equal(w.busted,false);
});

test('moving away or keeping speed bleeds the bust timer', ()=>{
 const w=createWanted(2);run(w,{seen:true,nearPolice:4,playerSpeed:0},BUST_TIME-.5);
 run(w,{seen:true,nearPolice:4,playerSpeed:12},1.5);assert.equal(w.bust,0);
 run(w,{seen:true,nearPolice:40,playerSpeed:0},BUST_TIME+1);assert.equal(w.busted,false,'too far away');
});

test('cruiser count follows stars and is capped per quality tier', ()=>{
 assert.equal(maxCruisers(0,'high'),0);assert.equal(maxCruisers(1,'high'),1);assert.equal(maxCruisers(2,'mobile'),2);
 assert.equal(maxCruisers(5,'high'),6);assert.equal(maxCruisers(5,'balanced'),4);assert.equal(maxCruisers(5,'mobile'),3);
 for(const tier of Object.keys(TIER_CAP))for(let s=0;s<=5;s++)assert.ok(maxCruisers(s,tier)<=TIER_CAP[tier]);
 assert.equal(maxCruisers(5,'unknown-tier'),TIER_CAP.high);
});

test('stars blink only while searching', ()=>{
 const w=createWanted(2);assert.equal(starsVisible(w,0),true);assert.equal(starsVisible(w,.4),true);
 w.searching=true;const frames=[0,.2,.4,.6,.8].map(t=>starsVisible(w,t));assert.ok(frames.includes(true)&&frames.includes(false));
});

test('bust penalty is a bounded share of cash', ()=>{
 assert.equal(bustPenalty(0,5),0);assert.equal(bustPenalty(100,0),10);assert.equal(bustPenalty(100,5),20);assert.equal(bustPenalty(-5,3),0);
});

test('siren gain falls off with distance', ()=>{
 assert.equal(sirenGain(0),1);assert.equal(sirenGain(300),0);
 let last=1;for(let d=10;d<=230;d+=10){const g=sirenGain(d);assert.ok(g<=last+1e-12);last=g}
});

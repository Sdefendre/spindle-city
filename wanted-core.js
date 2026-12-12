// Pure heat / wanted-level logic for the police pursuit (no DOM, no Three.js).
// wanted.js feeds it offences and per-frame observations; it returns events.
// Heat runs 0..100. Stars are read from heat thresholds. Heat only cools after
// the police have lost sight of the player for a grace period ("searching").

export const MAX_STARS=5;
// Minimum heat for 1..5 stars.
export const STAR_HEAT=[0,8,30,52,72,90];
// Heat added per offence (capped at 100).
export const OFFENSES={
 pedestrian:24,   // knocking down a pedestrian
 traffic:7,       // hard collision with a civilian car
 police:22,       // ramming a police cruiser
 speeding:9,      // excessive speed seen by police
 resist:4         // per second of pursuit while seen (keeps a chase alive)
};
// Active cruisers wanted at each star level, before the quality-tier cap.
export const CRUISERS_BY_STARS=[0,1,2,3,4,6];
export const TIER_CAP={mobile:3,balanced:4,high:6};
export const SEARCH_GRACE=5;      // seconds unseen before heat starts to cool
export const DISPATCH_TIME=8;     // seconds after an offence when police know where you are
export const BUST_TIME=3;         // seconds stopped beside police before BUSTED
export const BUST_RANGE=10;       // metres
export const BUST_SPEED=1.6;      // m/s: "stopped or crawling"

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

export function starsFor(heat){let s=0;for(let i=1;i<=MAX_STARS;i++)if(heat>=STAR_HEAT[i])s=i;return s}
export function heatForStars(stars){return STAR_HEAT[clamp(Math.round(stars),0,MAX_STARS)]}
export function maxCruisers(stars,tier='high'){const want=CRUISERS_BY_STARS[clamp(stars|0,0,MAX_STARS)];return Math.min(want,TIER_CAP[tier]??TIER_CAP.high)}
// Heat cools faster at low levels so one bump is easy to shake, five stars is not.
export function coolRate(stars){return [0,4,3.2,2.6,2.2,1.8][clamp(stars|0,0,MAX_STARS)]}

export function createWanted(stars=0){
 const heat=heatForStars(stars);
 return {heat,stars:starsFor(heat),unseen:0,searching:false,bust:0,busted:false,alert:stars>0?DISPATCH_TIME:0};
}

// Unlike dispatch, a garage discount must leave the search clock alone.
export function relieve(state,n){
 if(!Number.isInteger(n)||n<=0||state.busted||!state.stars)return;
 state.stars=Math.max(0,state.stars-n);
 state.heat=Math.min(state.heat,heatForStars(state.stars));
}

/** Add an offence. Returns the new star count. A star level never drops on an offence. */
export function addOffense(state,type,scale=1){
 if(state.busted)return state.stars;
 const amount=(OFFENSES[type]??0)*scale;if(!(amount>0))return state.stars;
 // Any offence lifts at least to the next star threshold when currently clean.
 state.heat=clamp(Math.max(state.heat+amount,state.stars===0?STAR_HEAT[1]:0),0,100);
 // An offence never lowers the level (heat can sit just under a threshold while cooling).
 state.stars=Math.max(state.stars,starsFor(state.heat),1);
 if(type!=='resist'){state.unseen=0;state.searching=false;state.alert=DISPATCH_TIME}
 return state.stars;
}

/**
 * Advance one frame.
 * obs: {dt, seen:boolean (any cruiser/officer has line of sight),
 *       nearPolice:metres to the closest cruiser or officer, playerSpeed:m/s}
 * Returns an array of events: 'stars-up','stars-down','searching','spotted','evaded','busted'.
 */
export function stepWanted(state,{dt=0,seen=false,nearPolice=Infinity,playerSpeed=0}={}){
 const events=[];if(state.busted||state.stars===0){state.bust=0;return events}
 dt=clamp(Number.isFinite(dt)?dt:0,0,.25);const before=state.stars;
 // Dispatch window: right after an offence the police know where the player is.
 state.alert=Math.max(0,(state.alert||0)-dt);if(state.alert>0)seen=true;
 if(seen){
  if(state.searching)events.push('spotted');
  state.unseen=0;state.searching=false;
  // Fleeing in sight tops heat up toward (never past) the next star threshold.
  const ceiling=state.stars<MAX_STARS?STAR_HEAT[state.stars+1]-.5:100;
  if(state.heat<ceiling)state.heat=Math.min(ceiling,state.heat+OFFENSES.resist*dt*(Math.abs(playerSpeed)>BUST_SPEED?1:.25));
 }else{
  state.unseen+=dt;
  if(!state.searching&&state.unseen>.6){state.searching=true;events.push('searching')}
  if(state.unseen>SEARCH_GRACE)state.heat=Math.max(0,state.heat-coolRate(state.stars)*dt);
 }
 // BUSTED: stopped (or crawling) close to police for BUST_TIME seconds.
 if(nearPolice<BUST_RANGE&&Math.abs(playerSpeed)<BUST_SPEED){state.bust+=dt;if(state.bust>=BUST_TIME){state.busted=true;events.push('busted');return events}}
 else state.bust=Math.max(0,state.bust-dt*2);
 state.stars=state.heat<=0?0:Math.max(1,starsFor(state.heat));
 if(state.heat<=0){state.stars=0;state.searching=false;state.unseen=0;state.bust=0;events.push('evaded')}
 else if(state.stars>before)events.push('stars-up');
 else if(state.stars<before)events.push('stars-down');
 return events;
}

/** Reset after BUSTED or a city change. */
export function clearWanted(state){Object.assign(state,createWanted(0))}

/** Blink pattern for the HUD while searching: true = draw the stars this instant. */
export function starsVisible(state,timeSeconds){return !state.searching||Math.floor(timeSeconds*3)%2===0}

/** Fraction of cash lost on BUSTED: 10% + 2% per star, max 20%. */
export function bustPenalty(cash,stars){const c=Math.max(0,Math.floor(cash||0));return Math.min(c,Math.floor(c*Math.min(.2,.1+.02*clamp(stars,0,MAX_STARS))))}

/** Siren gain from distance in metres: full within 12 m, silent past 220 m. */
export function sirenGain(distanceMetres){const d=Math.max(0,distanceMetres);if(d<=12)return 1;if(d>=220)return 0;return clamp(Math.pow(12/d,1.1)*(1-(d-12)/208*.3),0,1)}

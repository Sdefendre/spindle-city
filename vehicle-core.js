// Tuned for the bicycle model: mass in kg, road speed in m/s, wheelbase in m.
export const classes=[
 {name:'Compact',mass:1120,power:4.9,steering:1.16,top:24,wheelbase:2.56,grip:1,braking:1.05,response:1.12,regen:.65},
 {name:'Pickup',mass:2090,power:4.3,steering:.91,top:25,wheelbase:3.24,grip:.93,braking:.92,response:.88,regen:.6},
 {name:'Cargo van',mass:2360,power:3.7,steering:.82,top:22,wheelbase:3.42,grip:.88,braking:.85,response:.8,regen:.58},
 {name:'Sports coupe',mass:1360,power:6.4,steering:1.07,top:32,wheelbase:2.66,grip:1.12,braking:1.14,response:1.16,regen:.72}
];
export function speedLimit(car,roadMax,boosting,dt){
 const cap=roadMax*(car.spec?.top??27)/27+(boosting?6:0);
 const step=Number.isFinite(dt)&&dt>0?dt:0;
 return Math.max(cap,Math.abs(car.velocity||0)-3*step);
}
export function driveInput(car,input){
 if(!car)return input;
 const reset=car.drive===null;
 if(car.destroyed)return {throttle:0,brake:1,steer:0,boost:false,vehicle:car,reset};
 const s=car.spec;
 if(!s)return {...input,vehicle:car,reset,regen:car.evId?1.18:input?.regen};
 return {...input,vehicle:car,reset,power:s.power,steering:s.steering,wheelbase:s.wheelbase,grip:s.grip,braking:s.braking,response:s.response,regen:s.regen};
}
export function hit(car,impulse){
 if(!Number.isFinite(impulse)||impulse<3||car.destroyed)return 0;
 const old=car.health??100,mass=car.spec?.mass??1700;
 const loss=Math.min(old,Math.round((impulse-2)**1.5*.86*Math.sqrt(1700/mass)));
 car.health=old-loss;car.damageTotal=(car.damageTotal||0)+loss;
 if(!car.health){car.destroyed=true;car.velocity=0}
 return loss;
}
export const repairCost=75;
// A visit lasts until the player leaves the shop, even across car swaps.
// Roadside assistance has no visit and can never affect a pursuit.
export function service(car,cash,{stars,searching},visit,activity,time=0){
 if(!car||!Number.isFinite(cash)||cash<repairCost)return null;
 if(visit&&!visit.cooled&&time>=(visit.availableAt??0)&&car.health<100&&stars>0&&searching&&activity!=='escape'){
  stars--;visit.cooled=true;visit.availableAt=time+12;
 }
 car.health=100;car.destroyed=false;car.paint=((car.paint||0)+1)%4;
 return {cost:repairCost,stars};
}

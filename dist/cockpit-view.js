// Driver eye heights in metres. Civilian models share interiors by body class.
const civilians={Compact:'compact',Pickup:'pickup','Cargo van':'van','Sports coupe':'coupe'};
const heights={y:1.27,three:1.14,x:1.36,truck:1.56,compact:1.16,pickup:1.51,van:1.65,coupe:1.03};
export function driverView(vehicle,aspect){
 const id=vehicle.evId||civilians[vehicle.spec?.name]||'compact';
 // In portrait, move the eye back instead of stretching the steering wheel.
 const narrow=Math.max(0,Math.min(1,(1.12-aspect)/.66));
 return {id,height:heights[id],down:.13-.04*narrow,side:.36,back:.065+.45*narrow,shift:-.075+.025*narrow};
}

export function steeringInput(angle){
 // The bicycle model stores positive angles for a left turn.
 return Math.max(-1,Math.min(1,-angle/.58));
}

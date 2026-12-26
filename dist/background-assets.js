// Keep connections available for the nearest people, dialogue and the car.
// A failed optional detail must release its slot just like a successful one.
const queue=[];
let active=0;
function pump(){
 while(active<3&&queue.length){
  const {load,resolve,reject}=queue.shift();
  active++;
  Promise.resolve().then(load).then(resolve,reject).finally(()=>{active--;pump()});
 }
}
export function background(load){
 return new Promise((resolve,reject)=>{queue.push({load,resolve,reject});pump()});
}

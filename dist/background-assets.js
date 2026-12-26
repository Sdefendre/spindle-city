// Let the opening voice and two characters use the connection first.
// Walking intentionally keeps that priority until the first resident GLB
// arrives or fails. Entering a car or reaching the timeout releases it too.
export let sceneryReady=Promise.resolve();
let release;
export function startScenery(){release?.()}
export function prioritize(download,timeout=7000){
 startScenery();
 sceneryReady=new Promise(resolve=>{
  const timer=setTimeout(done,timeout);
  function done(){
   clearTimeout(timer);
   if(release===done)release=null;
   resolve();
  }
  release=done;
  download.then(done,done);
 });
}

// A failed optional detail releases its slot just like a successful one.
const queue=[];
let active=0;
function pump(){
 while(active<3&&queue.length){
  const {load,resolve,reject}=queue.shift();
  active++;
  Promise.resolve().then(load).then(resolve,reject).finally(()=>{active--;pump()});
 }
}
export async function background(load){
 await sceneryReady;
 return new Promise((resolve,reject)=>{queue.push({load,resolve,reject});pump()});
}

// Installable Home Screen shell; rendering and input remain standard web APIs.
// Backgrounding: tell the game to halt. The game never auto-resumes; the player resumes manually.
const pausing=()=>document.dispatchEvent(new Event('app-pausing'));
addEventListener('pagehide',pausing);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pausing()});
document.addEventListener('freeze',pausing);

if('serviceWorker' in navigator){
 const sw=navigator.serviceWorker;
 let controller=sw.controller,requested=false,reloading=false;
 const reload=()=>{if(reloading)return;reloading=true;location.reload()};
 function update(reg){
  if(!sw.controller||reloading)return;
  // Check again at activation. A player can start driving while the worker
  // installs, or a different tab can activate it during this drive.
  if(!requested&&document.body.classList.contains('playing')){
   if(document.querySelector('.app-update'))return;
   const note=document.createElement('div');note.className='app-update';note.setAttribute('role','status');
   note.textContent='Update ready. It will apply next time you open the game.';
   const button=document.createElement('button');button.type='button';button.textContent='Reload now';
   button.onclick=()=>{
    button.disabled=true;button.textContent='Updating…';requested=true;pausing();
    update(reg);
    setTimeout(reload,4000); // Only an explicit reload can time out a stalled activation.
   };
   // Keep the notice and its reload button away from the touch controls.
   note.append(button);document.getElementById('settingsControls').prepend(note);
   return;
  }
  if(reg?.waiting)reg.waiting.postMessage({type:'ACTIVATE_UPDATE'});
  else reload();
 }
 sw.addEventListener('controllerchange',()=>{
  const previous=controller;
  controller=sw.controller;
  // Reuse the hashed startup files downloaded before the first worker took control.
  if(!previous&&controller){
   const active=controller,map=globalThis.activeCity?.compactMap;
   const bundle=document.querySelector('link[rel="modulepreload"]')?.getAttribute('href');
   if(map||bundle)Promise.resolve(globalThis.cityPreparation).then(()=>{
    if(sw.controller!==active)return;
    if(map)active.postMessage({type:'CACHE_STARTUP_MAP',map});
    if(bundle)active.postMessage({type:'CACHE_STARTUP_BUNDLE',bundle});
   }).catch(()=>{});
  }
  // clients.claim() on the very first install does not replace an old release.
  if(previous&&previous!==controller)update();
 });
 addEventListener('load',()=>sw.register('./sw.js',{scope:'./',updateViaCache:'none'}).then(reg=>{
  const track=()=>{
   const worker=reg.installing;
   worker?.addEventListener('statechange',()=>{
    if(worker.state==='installed'&&reg.waiting)update(reg);
   });
  };
  reg.addEventListener('updatefound',track);
  track();
  if(reg.waiting)update(reg);

  // Installed games can remain open for days. Check on return and periodically
  // while visible, without polling in the background or on every tab switch.
  let lastCheck=Date.now();
  const check=()=>{
   if(document.hidden||Date.now()-lastCheck<60000)return;
   lastCheck=Date.now();
   reg.update().catch(()=>{}); // Offline play can continue with the current worker.
  };
  document.addEventListener('visibilitychange',check);
  addEventListener('online',check);
  setInterval(check,5*60000);
 }).catch(()=>{}));
}

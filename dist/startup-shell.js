(()=>{
 const $=id=>document.getElementById(id),start=$('start'),canvas=$('game'),status=$('loadStatus');
 const shellReady=start.dataset.shellReady==='true';
 if(shellReady&&window.offerStartupRetry)return;
 start.dataset.shellReady='true';
 let retry=$('retryStartup');
 function showRetry(){
  if(!retry){
   retry=document.createElement('button');retry.id='retryStartup';retry.type='button';
   retry.className='start-city';retry.textContent='Retry loading';status.after(retry);
  }
  retry.onclick=()=>{
   if(canvas.dataset.ready==='true')return;
   window.useRawMapOnRetry?.();
   window.useRawGameOnRetry?.();
   location.reload();
  };
  retry.classList.remove('hidden');
 }
 const slowStart=setTimeout(()=>offerStartupRetry('Still loading the city. You can wait or retry.'),12000);
 function offerStartupRetry(message){
  if(canvas.dataset.ready==='true'||start.dataset.failed==='true')return;
  clearTimeout(slowStart);
  status.textContent=message;
  showRetry();
 }
 window.offerStartupRetry=offerStartupRetry;
 const ready=new MutationObserver(()=>{
  if(canvas.dataset.ready!=='true')return;
  clearTimeout(slowStart);
  ready.disconnect();
  retry?.classList.add('hidden');
 });
 ready.observe(canvas,{attributes:true,attributeFilter:['data-ready']});
 const previousFailure=shellReady?window.failStartup:null;
 window.failStartup=(message='The game files couldn’t load. Try loading again.')=>{
  if(canvas.dataset.ready==='true'||start.dataset.failed==='true')return;
  clearTimeout(slowStart);
  ready.disconnect();
  if(previousFailure){previousFailure(message);return}
  start.dataset.failed='true';
  $('play').textContent='Unable to start';
  $('play').disabled=$('walkStart').disabled=true;
  status.textContent=message;
  showRetry();
 };
 // A cached shell may already have set the city before a raw-module fallback.
 if(shellReady)return;
 const city=window.activeCity;
 if(!city)return;
 const brand=city.brand||'SPINDLE CITY';
 const brandTitle=brand.replace(/\b\w+/g,word=>word[0]+word.slice(1).toLowerCase());
 document.title=brandTitle+' Drive | '+city.name;
 document.querySelector('meta[name="description"]').content='Walk '+city.name+' at street level in 3D. Explore real mapped streets, landmarks and waterfront.';
 document.querySelector('.brand h1').firstChild.nodeValue=brand;
 for(const [key,value] of [['name',city.name],['state',city.state],['short',city.short]]){
  document.querySelectorAll('[data-city-'+key+']').forEach(node=>node.textContent=value);
 }
 $('welcome').textContent=city.welcome;
 const intro=$('introCity');
 if(intro)intro.textContent=city.intro;
 else $('introCopy').firstChild.nodeValue=city.intro;
 $('district').textContent=city.name.toUpperCase();
 $('mapTitle').textContent=city.name.toUpperCase()+" / EXPLORER'S MAP";
 $('clockCity').textContent=city.name.toUpperCase()+' · DAYLIGHT';
 $('bostonCredit').hidden=city.id!=='boston';
 canvas.setAttribute('aria-label','3D '+city.name+' street-level exploration game');
})();

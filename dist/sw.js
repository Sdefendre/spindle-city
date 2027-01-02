// Spindle City Drive service worker. Bump VERSION on every release so clients see an update.
// Only Cache Storage entries with this app's prefixes are touched; localStorage saves are never affected.
const PREFIX='spindle-city-',LEGACY_PREFIX='tesla-city-drive-',VERSION='20270102-empty-bundle-recovery';
const SHELL_CACHE=PREFIX+'shell-'+VERSION,ASSET_CACHE=PREFIX+'assets-'+VERSION;
const SCOPE=self.registration.scope,INDEX=new URL('./index.html',SCOPE).href;
// Small core shell only. Models, maps and audio are fetched lazily, so the game is not fully offline.
// Don't redownload the source module graph while the player is entering
// the city. Code visited during play is still cached by networkFirst.
const SHELL=['./index.html','./style.css','./app.js','./photo.css','./hud.css','./manifest.webmanifest','./umbrellas.js'];
const CODE=/\.(?:m?js|css|html|webmanifest)$/i,ASSET=/\.(?:png|jpe?g|webp|gif|svg|ico|glb|gz|gltf|bin|ktx2|json|m4a|mp3|ogg|wav|woff2?)$/i;
const MAX_ASSETS=48,MAX_BYTES=4*1024*1024;
// Pages sets this to the one packed rig named by its bundle.
const PLAYER_ARCHIVE='';
const STARTUP_FILES=[];
const RETAINED_PLAYER=PLAYER_ARCHIVE&&new URL(PLAYER_ARCHIVE,SCOPE).href;
let assetTrim=Promise.resolve();
// Never store errors, partial (206), opaque or redirected responses (e.g. a hosting sign-in redirect).
const storable=response=>response&&response.status===200&&response.type==='basic'&&!response.redirected;

self.addEventListener('install',event=>event.waitUntil(caches.open(SHELL_CACHE).then(cache=>Promise.all(SHELL.map(async url=>{const response=await fetch(new Request(url,{cache:'reload'}));if(!storable(response))throw new Error('shell '+url);await cache.put(new URL(url,SCOPE).href,response)})))));
// The title screen can request activation. A drive in progress can defer its reload.
self.addEventListener('activate',event=>event.waitUntil(activate()));
async function activate(){
 const retired=(await caches.keys()).filter(key=>(key.startsWith(PREFIX)||key.startsWith(LEGACY_PREFIX))&&
  key!==SHELL_CACHE&&key!==ASSET_CACHE);
 // A matching content-addressed URL names the same bytes in both releases.
 const shells=retired.filter(key=>key.startsWith(PREFIX+'shell-')).reverse();
 const retained=STARTUP_FILES.map(file=>retainExact(new URL(file,SCOPE).href,SHELL_CACHE,shells,putShell));
 if(RETAINED_PLAYER){
  const assets=retired.filter(key=>key.startsWith(PREFIX+'assets-')).reverse();
  retained.push(retainExact(RETAINED_PLAYER,ASSET_CACHE,assets,putAsset));
 }
 await Promise.all(retained);
 await Promise.all(retired.map(key=>caches.delete(key)));
 await self.clients.claim();
}
async function retainExact(url,destination,sources,save){
 if(!sources.length)return;
 try{
  if(await caches.match(url,{cacheName:destination}))return;
  for(const cacheName of sources){
   const saved=await caches.match(url,{cacheName}).catch(()=>null);
   if(!storable(saved))continue;
   await save(url,saved);
   break;
  }
 }catch{/* A cache miss or storage error falls back to normal loading. */}
}
const COMPACT_MAP=/^(?:boston|fall-river|new-bedford)-map-[a-f0-9]{16}\.js$/;
const GAME_BUNDLE=/^game-[A-Z0-9]{8}\.js$/;
const PACKED_HELLO=/^opening-0[0-2]-[a-f0-9]{16}\/hello\.mp3$/;
const RECORDED_LINE=/^assets\/voices\/\d{2}\/[A-Za-z-]+\.mp3$/;
const PACKED_PLAYER=/^spindle-player-[a-f0-9]{16}\.glb\.gz$/;
// A URL that failed to boot in this tab is revalidated instead of trusted.
// Deleting its Cache Storage copy is not enough: a complete but broken 200 can
// also sit in the HTTP cache, which force-cache would replay.
const untrusted=new Set();
// Pending shell writes, so an eviction can wait for and then undo a late put.
const shellWrites=new Set();
self.addEventListener('message',event=>{
 const {type,map,bundle}=event.data||{};
 if(type==='ACTIVATE_UPDATE')event.waitUntil(self.skipWaiting());
 if(type==='CACHE_STARTUP_MAP'&&typeof map==='string'&&COMPACT_MAP.test(map))event.waitUntil(cacheStartupFile(map));
 if(type==='CACHE_STARTUP_BUNDLE'&&typeof bundle==='string'&&GAME_BUNDLE.test(bundle))event.waitUntil(cacheStartupFile(bundle));
 // A stored 200 can still be empty or truncated. The page reports the failure
 // so the next load fetches a fresh copy instead of replaying the broken one.
 const url=event.data?.url;
 if(type==='FORGET_CACHED_URL'&&typeof url==='string')event.waitUntil(forgetCached(url));
});

async function forgetCached(name){
 // Only this app's own hashed startup files can be evicted this way.
 const file=String(name).slice(String(name).lastIndexOf('/')+1);
 if(!GAME_BUNDLE.test(file)&&!COMPACT_MAP.test(file)&&!PACKED_HELLO.test(file)&&!PACKED_PLAYER.test(file))return;
 const url=new URL(name,SCOPE).href;
 untrusted.add(url);
 // A write already in flight for this URL can land after the delete below and
 // store the same bad response again, so settle those first and delete after.
 if(shellWrites.size)await Promise.allSettled([...shellWrites]);
 await Promise.all([SHELL_CACHE,ASSET_CACHE].map(key=>caches.open(key)
  .then(cache=>cache.delete(url)).catch(()=>false)));
}

async function cacheStartupFile(name){
 const url=new URL(name,SCOPE).href;
 try{
  if(await caches.match(url,{cacheName:SHELL_CACHE}))return;
  // A cold visit has already fetched this hash. Never download it again here.
  const response=await fetch(url,{mode:'same-origin',cache:'only-if-cached'});
  if(storable(response))await putShell(url,response);
 }catch{}
}

async function putShell(key,response){try{const cache=await caches.open(SHELL_CACHE);await cache.put(key,response)}catch{}}

function trimAssets(cache){
 // Slow response bodies can finish independently. Trim each completed
 // write against the latest keys, even when several writes finish together.
 const trim=assetTrim.then(async()=>{
  const keys=await cache.keys();
  let excess=keys.length-MAX_ASSETS;
  if(excess<=0)return;
  for(const key of keys){
   if(key.url===RETAINED_PLAYER)continue;
   await cache.delete(key);
   if(--excess===0)break;
  }
 });
 assetTrim=trim.catch(()=>{});
 return trim;
}
async function putAsset(request,response){try{
 const declared=Number(response.headers.get('content-length'));if(declared>MAX_BYTES)return;
 if(!declared){const blob=await response.clone().blob();if(blob.size>MAX_BYTES)return}
 const cache=await caches.open(ASSET_CACHE);await cache.put(request,response);
 await trimAssets(cache);
}catch{}}
// Versioned Cache Storage does not invalidate the browser's HTTP cache. Revalidate
// even within the host's max-age so unchanged scripts can still use a 304.
function revalidate(request,signal){
 if(request.cache==='reload'||request.cache==='no-store')return signal?fetch(request,{signal}):fetch(request);
 return fetch(request,{cache:'no-cache',signal});
}
// The first uncontrolled page can leave a hashed file in the HTTP cache.
// Reuse it even on reload: its content changes only when its URL changes.
// A URL that failed to boot in this tab is revalidated instead of trusted.
async function immutable(event,request){
 const hit=await caches.match(request.url,{cacheName:SHELL_CACHE});
 if(hit)return hit;
 const cache=request.cache==='no-store'||request.cache==='only-if-cached'?request.cache
  :untrusted.has(request.url)?'no-cache':'force-cache';
 const response=await fetch(request,{cache});
 if(storable(response)){
  untrusted.delete(request.url);
  // Remember the write so an eviction that arrives first cannot be undone by
  // this put storing the same bad response afterwards.
  const write=putShell(request.url,response.clone()).finally(()=>shellWrites.delete(write));
  shellWrites.add(write);
  event.waitUntil(write);
 }
 return response;
}
async function navigationResponse(request,readCached){
 const origin=new AbortController(),signal=request.signal;
 const abort=()=>origin.abort(signal.reason);
 if(signal.aborted)abort();
 else signal.addEventListener('abort',abort,{once:true});
 const saved=readCached().catch(()=>null);
 const fresh=revalidate(request,origin.signal).then(async response=>{
  // Headers can arrive promptly while the HTML stalls. With a playable
  // fallback, confirm the small shell is complete before handing it over.
  if(storable(response)&&await saved)await response.clone().arrayBuffer();
  return {response,fromNetwork:true};
 }).catch(async error=>{
  const response=await saved;
  if(!response)throw error;
  return {response,fromNetwork:false};
 });
 let timer;
 const deadline=new Promise(resolve=>{timer=setTimeout(resolve,750)}).then(async()=>{
  const response=await saved;
  return response?{response,fromNetwork:false}:fresh;
 });
 try{
  const chosen=await Promise.race([fresh,deadline]);
  if(!chosen.fromNetwork)origin.abort();
  return chosen;
 }finally{clearTimeout(timer)}
}
async function networkFirst(event,request,key){
 const readCached=()=>caches.match(key,{cacheName:SHELL_CACHE,ignoreSearch:true});
 try{
  const navigation=request.mode==='navigate';
  const {response,fromNetwork}=navigation&&request.cache!=='no-store'
   ?await navigationResponse(request,readCached)
   :{response:await revalidate(request),fromNetwork:true};
  if(!fromNetwork)return response;
  if(navigation&&response.status>=500&&response.status<600){
   return (await readCached().catch(()=>null))??response;
  }
  if(storable(response))event.waitUntil(putShell(key,response.clone()));
  return response;
 }catch(error){
  const cached=await readCached();
  if(cached)return cached;
  throw error;
 }
}
async function fetchPackedPlayer(request){
 if(request.cache!=='default')return fetch(request);
 // A first, uncontrolled visit can leave the packed model in the HTTP cache.
 // A missing or failed cached response still needs a normal origin request.
 try{
  const packed=await fetch(request,{mode:'same-origin',cache:'only-if-cached'});
  if(storable(packed))return packed;
 }catch{}
 return revalidate(request);
}
async function assetResponse(event,request,packedPlayer){
 const mode=request.cache;
 if(packedPlayer&&(mode==='no-store'||mode==='reload'||mode==='no-cache'))return fetch(request);
 const cache=await caches.open(ASSET_CACHE),cached=await cache.match(request);
 if(packedPlayer&&cached)return cached;
 const network=packedPlayer?fetchPackedPlayer(request):revalidate(request);
 const fresh=network.then(response=>{if(storable(response))event.waitUntil(putAsset(request,response.clone()));return response});
 if(cached){event.waitUntil(fresh.catch(()=>{}));return cached}
 return fresh;
}

self.addEventListener('fetch',event=>{const request=event.request;
 // Leave alone: non-GET, media range requests (Safari needs real 206s), other origins, anything outside this app's scope.
 if(request.method!=='GET'||request.headers.has('range'))return;
 const url=new URL(request.url);if(url.origin!==location.origin||!url.href.startsWith(SCOPE))return;
 if(request.mode==='navigate'){const page=url.origin+url.pathname;if(page===SCOPE||page===INDEX)event.respondWith(networkFirst(event,request,INDEX));return}
 // Pages uses a fresh content hash for the game bundle and compact map.
 const file=url.pathname.slice(url.pathname.lastIndexOf('/')+1);
 if(GAME_BUNDLE.test(file)||COMPACT_MAP.test(file)){
  event.respondWith(immutable(event,request));return;
 }
 // The content hash allows a first controlled visit to reuse HTTP bytes
 // fetched before installation. A demand retry can bypass both caches.
 if(!url.search&&PACKED_HELLO.test(url.href.slice(SCOPE.length))){
  const bypass=request.cache==='no-store'||request.cache==='reload'||request.cache==='no-cache';
  event.respondWith(bypass?fetch(request):immutable(event,request));
  return;
 }
 // The active turn needs a fresh copy when the saved recording failed.
 if(request.cache==='no-store'&&RECORDED_LINE.test(url.href.slice(SCOPE.length))){
  event.respondWith(fetch(request));return;
 }
 if(CODE.test(url.pathname))event.respondWith(networkFirst(event,request,request.url));
 else if(ASSET.test(url.pathname)){
  const packedPlayer=!url.search&&PACKED_PLAYER.test(file)&&url.pathname===new URL(file,SCOPE).pathname;
  event.respondWith(assetResponse(event,request,packedPlayer));
 }
});

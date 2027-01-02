import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {preparePackedEntry} from '../scripts/release/packed-entry.mjs';

const script=name=>readFileSync(new URL('../dist/'+name,import.meta.url),'utf8');
const scope='https://game.example/spindle-city/';

function startupShell({legacy=false}={}){
 const hidden=new Set(['hidden']);
 const retry={classList:{add:name=>hidden.add(name),remove:name=>hidden.delete(name)}};
 const nodes={start:{dataset:{}},game:{dataset:{}},loadStatus:{textContent:'Loading the 3D city…'},
  play:{disabled:true},walkStart:{disabled:true}};
 if(!legacy)nodes.retryStartup=retry;
 nodes.loadStatus.after=node=>{nodes[node.id]=node};
 const window={},timers=new Map();
 let observer,reloads=0;
 runInNewContext(script('startup-shell.js'),{
  window,document:{getElementById:id=>nodes[id],createElement:()=>retry},
  location:{reload:()=>reloads++},
  setTimeout:(fn,delay)=>{timers.set(delay,fn);return delay},
  clearTimeout:id=>timers.delete(id),
  MutationObserver:class{
   constructor(fn){this.notify=fn}
   observe(node){assert.equal(node,nodes.game);observer=this}
   disconnect(){observer=null}
  },
 });
 return {nodes,window,hidden,timers,retry,
  get reloads(){return reloads},
  wait(){const timer=timers.get(12000);timers.delete(12000);timer?.()},
  ready(){
   nodes.loadStatus.textContent='Movement controls';
   nodes.game.dataset.ready='true';
   observer?.notify();
  },
 };
}

test('the startup retry stays hidden on a fast load and disappears after a late first frame',()=>{
 const fast=startupShell();
 fast.ready();
 assert.equal(fast.timers.size,0);
 fast.wait();
 assert.equal(fast.nodes.loadStatus.textContent,'Movement controls');
 assert.ok(fast.hidden.has('hidden'));

 const slow=startupShell();
 slow.wait();
 assert.match(slow.nodes.loadStatus.textContent,/still loading/i);
 assert.equal(slow.nodes.start.dataset.failed,undefined);
 assert.ok(slow.nodes.play.disabled&&slow.nodes.walkStart.disabled);
 assert.ok(!slow.hidden.has('hidden'));
 assert.equal(slow.reloads,0);
 slow.retry.onclick();
 assert.equal(slow.reloads,1);
 slow.ready();
 assert.ok(slow.hidden.has('hidden'));
 assert.equal(slow.nodes.loadStatus.textContent,'Movement controls');
});

test('Retry prepares pending startup fallbacks only while the city is still starting',()=>{
 const shell=startupShell();
 const prepared=[];
 shell.window.useRawMapOnRetry=()=>prepared.push('map');
 shell.window.useRawGameOnRetry=()=>prepared.push('entry');
 shell.wait();
 shell.retry.onclick();
 assert.deepEqual(prepared,['map','entry']);
 assert.equal(shell.reloads,1);
 shell.ready();
 shell.retry.onclick();
 assert.deepEqual(prepared,['map','entry']);
 assert.equal(shell.reloads,1);
});

const packedGame='game-ABCD2345.js';
function entryFixture(entries=new Map(),address=scope+'?city=boston#retry'){
 const head=[],body=[];
 let failures=0;
 const globals={location:{href:address},sessionStorage:{
  getItem:key=>entries.get(key)??null,
  setItem:(key,value)=>entries.set(key,value),
  removeItem:key=>entries.delete(key),
 },failStartup:()=>failures++};
 const doc={createElement:tag=>({tag}),head:{append:node=>head.push(node)},body:{append:node=>body.push(node)}};
 return {globals,doc,head,body,get failures(){return failures}};
}

test('a packed game retry skips both packed requests for one matching document',()=>{
 const entries=new Map();
 const old=entryFixture(entries);
 preparePackedEntry(packedGame,old.globals,old.doc)();
 assert.deepEqual(old.head,[{tag:'link',rel:'modulepreload',href:packedGame}]);
 assert.deepEqual([old.body[0].src,old.body[0].type,old.body[0].async],[packedGame,'module',false]);
 old.globals.useRawGameOnRetry();
 assert.equal(entries.size,1);

 const resumed=entryFixture(entries);
 preparePackedEntry(packedGame,resumed.globals,resumed.doc)();
 assert.deepEqual(resumed.head,[]);
 assert.deepEqual(resumed.body.map(node=>node.src),['./entry3d.js']);
 assert.equal(resumed.globals.useRawGameOnRetry,undefined);
 assert.equal(entries.size,0);

 const repeat=entryFixture(entries);
 preparePackedEntry(packedGame,repeat.globals,repeat.doc)();
 assert.equal(repeat.head[0].href,packedGame);
 assert.equal(repeat.body[0].src,packedGame);
});

test('a bundle that loads without booting falls back to the raw entry and drops its cache copy',()=>{
 const entries=new Map(),forgotten=[];
 const fixture=entryFixture(entries);
 fixture.globals.navigator={serviceWorker:{controller:{postMessage:message=>forgotten.push(message)}}};
 preparePackedEntry(packedGame,fixture.globals,fixture.doc)();
 // An empty or truncated 200 fires load without running the module.
 fixture.body[0].onload();
 assert.deepEqual(fixture.body.map(node=>node.src),[packedGame,'./entry3d.js']);
 assert.deepEqual(forgotten,[{type:'FORGET_CACHED_URL',url:packedGame}]);
 assert.equal(fixture.globals.useRawGameOnRetry,undefined);
 assert.equal(fixture.failures,0);
});

test('a bundle that boots normally is left alone',()=>{
 const entries=new Map(),forgotten=[];
 const fixture=entryFixture(entries);
 fixture.globals.navigator={serviceWorker:{controller:{postMessage:message=>forgotten.push(message)}}};
 fixture.globals.__spindleEntryBooted=true;
 preparePackedEntry(packedGame,fixture.globals,fixture.doc)();
 fixture.body[0].onload();
 assert.deepEqual(fixture.body.map(node=>node.src),[packedGame]);
 assert.deepEqual(forgotten,[]);
});

test('a changed address or bundle uses the regular packed entry',()=>{
 for(const [asset,location] of [[packedGame,scope+'?city=fall-river'],['game-DCBA5432.js',undefined]]){
  const entries=new Map();
  const old=entryFixture(entries);
  preparePackedEntry(packedGame,old.globals,old.doc)();
  old.globals.useRawGameOnRetry();
  const next=entryFixture(entries,location);
  preparePackedEntry(asset,next.globals,next.doc)();
  assert.equal(next.head[0].href,asset);
  assert.equal(next.body[0].src,asset);
  assert.equal(entries.size,0);
 }
});

test('packed success and settled failure clear the pending retry hook',()=>{
 const healthy=entryFixture();
 Object.defineProperty(healthy.globals,'sessionStorage',{get(){throw Error('Storage denied')}});
 preparePackedEntry(packedGame,healthy.globals,healthy.doc)();
 assert.doesNotThrow(healthy.globals.useRawGameOnRetry);
 // A real boot sets this marker at the top of entry3d.js before load fires.
 healthy.globals.__spindleEntryBooted=true;
 healthy.body[0].onload();
 assert.equal(healthy.globals.useRawGameOnRetry,undefined);
 assert.equal(healthy.body.length,1);

 const failed=entryFixture();
 preparePackedEntry(packedGame,failed.globals,failed.doc)();
 failed.body[0].onerror();
 assert.equal(failed.globals.useRawGameOnRetry,undefined);
 assert.deepEqual(failed.body.map(node=>node.src),[packedGame,'./entry3d.js']);
 failed.body[1].onerror();
 assert.equal(failed.failures,1);
});

test('an explicit failure keeps its message and retry even on an older shell',()=>{
 const shell=startupShell({legacy:true});
 shell.window.failStartup('The city map couldn’t load.');
 shell.wait();
 assert.equal(shell.nodes.start.dataset.failed,'true');
 assert.equal(shell.nodes.loadStatus.textContent,'The city map couldn’t load.');
 assert.equal(shell.nodes.retryStartup,shell.retry);
 assert.ok(!shell.hidden.has('hidden'));
});

function worker({offline=false,cacheOnlyMiss=false,cacheOnlyStatus,status=200,reply,playerArchive,assetWrite,writeGate,startupFiles,retiredCaches=[],unreadableCache}={}){
 const requests=[],modes=[],cache=new Map(),assets=new Map(),events={};
 const timers=new Map();
 const source=script('sw.js'),version=source.match(/VERSION='([^']+)'/)[1];
 const shellName='spindle-city-shell-'+version,assetName='spindle-city-assets-'+version;
 const stores=new Map([...retiredCaches,[shellName,cache],[assetName,assets]]),activation=[];
 let now=0;
 const self={registration:{scope},addEventListener:(name,fn)=>events[name]=fn,
  clients:{claim:async()=>activation.push('claim')}};
 const keyOf=key=>typeof key==='string'?key:key.url;
 const caches={
  open:async name=>{
   const entries=stores.get(name)??new Map();
   stores.set(name,entries);
   return {put:async(key,value)=>{
    const id=keyOf(key);
    if(entries===assets&&assetWrite)await assetWrite(id);
    if(entries===cache&&writeGate)await writeGate(id);
    entries.delete(id);
    entries.set(id,value);
    if(name===shellName||name===assetName)activation.push(['store',id]);
   },match:key=>entries.get(keyOf(key)),
   keys:()=>[...entries.keys()].map(url=>({url})),delete:key=>entries.delete(keyOf(key))};
  },
  match:async(key,{cacheName})=>{
   if(cacheName===unreadableCache)throw Error('Cache unreadable');
   return stores.get(cacheName)?.get(keyOf(key));
  },
  keys:async()=>[...stores.keys()],
  delete:async key=>{activation.push(['delete',key]);return stores.delete(key)},
 };
 const fetch=async(request,options)=>{
  const url=typeof request==='string'?request:request.url;
  const mode=options?.cache??request.cache;
  requests.push([url,mode]);
  modes.push(options?.mode);
  if(offline)throw new Error('Offline');
  if(reply)return typeof reply==='function'?reply(options):reply;
  const code=mode==='only-if-cached'?(cacheOnlyStatus??(cacheOnlyMiss?504:status)):status;
  return {status:code,type:'basic',
   clone:()=>({url,headers:new Headers({'content-length':'100'}),arrayBuffer:async()=>new ArrayBuffer(0)})};
 };
 let staged=source;
 if(playerArchive)staged=staged.replace("const PLAYER_ARCHIVE='';",`const PLAYER_ARCHIVE=${JSON.stringify(playerArchive)};`);
 if(startupFiles)staged=staged.replace('const STARTUP_FILES=[];',`const STARTUP_FILES=${JSON.stringify(startupFiles)};`);
 runInNewContext(staged,{self,caches,location:new URL(scope),URL,fetch,AbortController,
  setTimeout:(fn,delay)=>{timers.set(fn,now+delay);return fn},
  clearTimeout:fn=>timers.delete(fn),
 });
 function advance(ms){
  now+=ms;
  for(const [fn,at] of timers)if(at<=now){timers.delete(fn);fn()}
 }
 function dispatch(path,options={}){
  const request={url:new URL(path,scope).href,headers:new Headers(),method:'GET',cache:'default',signal:new AbortController().signal,...options};
  const tasks=[];
  let response;
  events.fetch({request,respondWith:p=>response=p,waitUntil:p=>tasks.push(p)});
  return {response,complete:()=>Promise.all(tasks)};
 }
 async function load(path,options){
  const pending=dispatch(path,options);
  const result=await pending.response;
  await pending.complete();
  return result;
 }
 async function message(data){
  const tasks=[];
  events.message({data,waitUntil:task=>tasks.push(task)});
  await Promise.all(tasks);
 }
 async function activate(){
  const tasks=[];
  events.activate({waitUntil:task=>tasks.push(task)});
  await Promise.all(tasks);
 }
 return {load,dispatch,advance,requests,modes,cache,assets,message,activate,stores,activation};
}

test('activation keeps only exact current maps from prior game shell caches',async()=>{
 const boston='boston-map-ea6aec00518da87b.js';
 const fallRiver='fall-river-map-ea6aec00518da87b.js';
 const newBedford='new-bedford-map-ea6aec00518da87b.js';
 const retiredBoston='boston-map-ea6aec00518da87c.js';
 const valid={status:200,type:'basic'};
 const first='spindle-city-shell-v1',second='spindle-city-shell-v2',unreadable='spindle-city-shell-v3';
 const {cache,stores,requests,activate,activation}=worker({
  startupFiles:[boston,fallRiver,newBedford],
  unreadableCache:unreadable,
  retiredCaches:[
   [first,new Map([[scope+boston,valid],[scope+retiredBoston,valid],
    [scope+'index.html',valid],[scope+'game-ABCD2345.js',valid],[scope+newBedford+'?old=1',valid]])],
   [second,new Map([[scope+boston,{status:206,type:'basic'}],[scope+newBedford,{...valid,redirected:true}]])],
   [unreadable,new Map()],
   ['spindle-city-assets-v2',new Map([[scope+newBedford,valid]])],
   ['tesla-city-drive-shell-v0',new Map([[scope+newBedford,valid]])],
   ['other-cache',new Map([[scope+newBedford,valid]])],
  ],
 });
 const current={...valid,current:true};
 cache.set(scope+fallRiver,current);
 await activate();
 assert.deepEqual([...cache],[[scope+fallRiver,current],[scope+boston,valid]]);
 assert.equal(stores.has(first),false);
 assert.equal(stores.has(second),false);
 assert.equal(stores.has('spindle-city-assets-v2'),false);
 assert.equal(stores.has('tesla-city-drive-shell-v0'),false);
 assert.equal(stores.has('other-cache'),true);
 assert.deepEqual(activation[0],['store',scope+boston]);
 assert.equal(activation.at(-1),'claim');
 assert.deepEqual(requests,[]);
});

test('activation keeps the exact released bundle in the shell without fetching it',async()=>{
 const file='game-ABCD2345.js';
 const previous='spindle-city-shell-old';
 const valid={status:200,type:'basic'};
 const wrong={...valid,redirected:true};
 const retiredCaches=[
  [previous,new Map([[scope+file,valid],[scope+'game-DCBA5432.js',valid]])],
  ['spindle-city-shell-newer',new Map([[scope+file,wrong],[scope+file+'?old=1',valid]])],
  ['spindle-city-assets-old',new Map([[scope+file,{...valid,wrongCache:true}]])],
 ];
 const {activate,cache,requests,stores,activation}=worker({startupFiles:[file],retiredCaches});
 await activate();
 assert.deepEqual([...cache],[[scope+file,valid]]);
 assert.deepEqual(activation[0],['store',scope+file]);
 assert.equal(activation.at(-1),'claim');
 assert.equal(stores.has(previous),false);
 assert.deepEqual(requests,[]);

 const next=worker({startupFiles:['game-VWXY9876.js'],retiredCaches});
 await next.activate();
 assert.equal(next.cache.size,0);
 assert.deepEqual(next.requests,[]);
});

test('activation ignores an older map hash and raw releases still clean up normally',async()=>{
 const file='boston-map-ea6aec00518da87b.js';
 const outdated='boston-map-ea6aec00518da87c.js';
 const previous='spindle-city-shell-v1';
 for(const [startupFiles,saved] of [[[file],outdated],[undefined,file]]){
  const {cache,activate,stores,requests}=worker({
   startupFiles,retiredCaches:[[previous,new Map([[scope+saved,{status:200,type:'basic'}]])]],
  });
  await activate();
  assert.equal(cache.size,0);
  assert.equal(stores.has(previous),false);
  assert.deepEqual(requests,[]);
 }
});

test('ordinary navigation and code requests revalidate the HTTP cache, including non-precached scripts',async()=>{
 const {load,requests,cache}=worker();
 await load('?lights=off',{mode:'navigate'});
 for(const file of ['geography.js','route-planner.js','style.css','manifest.webmanifest'])await load(file);
 assert.deepEqual(requests.map(([,mode])=>mode),Array(5).fill('no-cache'));
 assert.ok(cache.has(scope+'index.html'));
 assert.ok(cache.has(scope+'route-planner.js'));
 await load('app.js',{cache:'reload'});
 assert.equal(requests.at(-1)[1],'reload');
});

test('activation carries only the exact current player rig from retired asset caches',async()=>{
 const player='spindle-player-ea6aec00518da87b.glb.gz',url=scope+player;
 const oldPlayer=scope+'spindle-player-ea6aec00518da87c.glb.gz';
 const valid={status:200,type:'basic',headers:new Headers({'content-length':'1652755'})};
 const newer={...valid,status:206};
 const regular=scope+'assets/models/compact/fall-river-player.glb.gz';
 const prior='spindle-city-assets-old';
 const {activate,assets,requests,stores,activation}=worker({
  playerArchive:player,
  retiredCaches:[
   [prior,new Map([[url,valid],[oldPlayer,valid],[regular,valid]])],
   ['spindle-city-assets-recent',new Map([[url,newer],[url+'?older',valid]])],
   ['spindle-city-shell-old',new Map([[url,{...valid,wrongCache:true}]])],
   ['tesla-city-drive-assets-old',new Map([[url,{...valid,wrongCache:true}]])],
   ['other-cache',new Map([[url,valid]])],
  ],
 });
 await activate();
 assert.deepEqual([...assets],[[url,valid]]);
 assert.deepEqual(activation[0],['store',url]);
 assert.equal(activation.at(-1),'claim');
 assert.equal(stores.has(prior),false);
 assert.equal(stores.has('other-cache'),true);
 assert.deepEqual(requests,[]);
});

test('activation leaves the active player untouched and skips oversized or retired rig URLs',async()=>{
 const url=scope+'spindle-player-ea6aec00518da87b.glb.gz';
 const newer='spindle-player-ea6aec00518da87c.glb.gz';
 const valid={status:200,type:'basic',headers:new Headers({'content-length':'100'})};
 const oversized={...valid,headers:new Headers({'content-length':String(5*1024*1024)})};
 const retiredCaches=[['spindle-city-assets-old',new Map([[url,oversized]])]];
 for(const file of [url.slice(scope.length),newer,undefined]){
  const {assets,activate,requests}=worker({playerArchive:file,retiredCaches});
  await activate();
  assert.equal(assets.size,0);
  assert.deepEqual(requests,[]);
 }
 const {assets,activate}=worker({playerArchive:url.slice(scope.length),retiredCaches});
 assets.set(url,valid);
 await activate();
 assert.deepEqual([...assets],[[url,valid]]);
});

test('a hashed player archive reuses HTTP cache on the first controlled request and stays in bounded asset storage',async()=>{
 const {load,requests,assets}=worker();
 const file='spindle-player-0123456789abcdef.glb.gz',url=scope+file;
 for(let i=0;i<48;i++)assets.set(scope+'street-'+i+'.png',i);
 assert.equal((await load(file)).status,200);
 assert.deepEqual(requests,[[url,'only-if-cached']]);
 assert.equal(assets.size,48);
 assert.equal(assets.has(scope+'street-0.png'),false);
 assert.equal(await load(file),assets.get(url));
 assert.deepEqual(requests,[[url,'only-if-cached']]);

 for(const cache of ['no-store','no-cache','reload'])await load(file,{cache});
 assert.deepEqual(requests.slice(1),[[url,'no-store'],[url,'no-cache'],[url,'reload']]);
});

test('legacy archives and similar filenames still revalidate, while failed player archive responses stay uncached',async()=>{
 const {load,requests}=worker();
 const nested='assets/spindle-player-0123456789abcdef.glb.gz';
 const legacy='assets/models/compact/fall-river-player.glb.gz';
 const query='spindle-player-0123456789abcdef.glb.gz?refresh=1';
 for(const path of [nested,legacy,query])await load(path);
 assert.deepEqual(requests,[nested,legacy,query].map(path=>[scope+path,'no-cache']));
 const file='spindle-player-0123456789abcdef.glb.gz',url=scope+file;
 for(const cacheOnlyStatus of [404,504]){
  const uncached=worker({cacheOnlyStatus});
  assert.equal((await uncached.load(file)).status,200);
  assert.deepEqual(uncached.requests,[[url,'only-if-cached'],[url,'no-cache']]);
 }
 const cacheOnly=worker({cacheOnlyStatus:504});
 assert.equal((await cacheOnly.load(file,{cache:'only-if-cached'})).status,504);
 assert.deepEqual(cacheOnly.requests,[[url,'only-if-cached']]);
 const missing=worker({status:404});
 assert.equal((await missing.load(file)).status,404);
 assert.equal(missing.assets.has(scope+file),false);
});

test('only the released player archive survives pressure inside the 48-entry asset cap',async()=>{
 const active='spindle-player-0123456789abcdef.glb.gz';
 const old='spindle-player-1111111111111111.glb.gz';
 const {load,assets,requests}=worker({playerArchive:active});
 for(const path of [active,old])assert.equal((await load(path)).status,200);
 for(let i=0;i<47;i++)await load('assets/street-'+i+'.png');
 assert.equal(assets.size,48);
 assert.ok(assets.has(scope+active));
 assert.equal(assets.has(scope+old),false);
 for(let i=0;i<47;i++)assert.ok(assets.has(scope+'assets/street-'+i+'.png'));

 const transfers=requests.length;
 assert.equal(await load(active),assets.get(scope+active));
 assert.equal(requests.length,transfers);

 const raw=worker();
 for(let i=0;i<48;i++)await raw.load('assets/street-'+i+'.png');
 assert.equal(raw.assets.size,48);
 assert.ok(raw.assets.has(scope+'assets/street-0.png'));
});

test('a late older rig write cannot displace the released rig or grow the asset cache',async()=>{
 const active='spindle-player-0123456789abcdef.glb.gz';
 const old='spindle-player-1111111111111111.glb.gz';
 const slowWrite=Promise.withResolvers();
 const {dispatch,load,assets}=worker({playerArchive:active,
  assetWrite:url=>url===scope+old?slowWrite.promise:undefined});
 const delayed=dispatch(old);
 await delayed.response;
 await load(active);
 // These writes complete while the retired rig body is still in flight.
 await Promise.all(Array.from({length:52},(_,i)=>load('assets/traffic-'+i+'.glb')));
 assert.equal(assets.size,48);
 assert.ok(assets.has(scope+active));
 slowWrite.resolve();
 await delayed.complete();
 assert.equal(assets.size,48);
 assert.ok(assets.has(scope+active));
 assert.ok(assets.has(scope+old));
 assert.equal(assets.has(scope+'assets/traffic-5.glb'),false);
 assert.ok(assets.has(scope+'assets/traffic-6.glb'));
});

test('offline fallback serves cached pages and code, and leaves range and out-of-scope requests alone',async()=>{
 const {load,cache,requests}=worker({offline:true});
 cache.set(scope+'index.html','title');
 cache.set(scope+'geography.js','map');
 assert.equal(await load('?lights=off',{mode:'navigate'}),'title');
 assert.equal(await load('geography.js'),'map');
 await assert.rejects(load('missing.js'),/Offline/);
 await load('assets/radio.m4a',{headers:new Headers({Range:'bytes=0-100'})});
 await load('../outside.js');
 await load('https://other.example/app.js');
 assert.equal(requests.length,3);
});

test('a temporary server error can use an existing game shell',async()=>{
 const {load,cache}=worker({status:503});
 const page={mode:'navigate'};
 assert.equal((await load('?city=boston',page)).status,503);
 cache.set(scope+'index.html','saved game');
 cache.set(scope+'geography.js','saved script');
 assert.equal(await load('?city=boston',page),'saved game');
 assert.equal((await load('geography.js')).status,503);

 const missing=worker({status:404});
 missing.cache.set(scope+'index.html','saved game');
 assert.equal((await missing.load('?city=boston',page)).status,404);
});

test('slow navigation serves the cached shell before the origin and keeps it after a late deploy response',async()=>{
 const origin=Promise.withResolvers();
 let aborted=false;
 const {dispatch,advance,cache,requests}=worker({reply:({signal})=>{
  signal.addEventListener('abort',()=>{aborted=true;origin.reject(signal.reason)});
  return origin.promise;
 }});
 cache.set(scope+'index.html','known playable shell');
 const visit=dispatch('?city=boston',{mode:'navigate',cache:'reload'});
 let settled=false;
 visit.response.then(()=>{settled=true});
 advance(749);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(settled,false);
 advance(1);
 assert.equal(await visit.response,'known playable shell');
 assert.deepEqual(requests,[[scope+'?city=boston','reload']]);

 await visit.complete();
 assert.ok(aborted);
 assert.equal(cache.get(scope+'index.html'),'known playable shell');
});

test('fast navigation headers cannot strand a cached shell behind a stalled body',async()=>{
 let reading=false,aborted=false;
 const {dispatch,advance,cache}=worker({reply:({signal})=>({
  status:200,type:'basic',clone:()=>({arrayBuffer:()=>{
   reading=true;
   return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>{
    aborted=true;reject(signal.reason);
   }));
  }}),
 })});
 cache.set(scope+'index.html','playable shell');
 const visit=dispatch('?city=boston',{mode:'navigate'});
 let settled=false;
 visit.response.then(()=>{settled=true});
 await new Promise(resolve=>setImmediate(resolve));
 assert.ok(reading);
 assert.equal(settled,false);
 advance(750);
 assert.equal(await visit.response,'playable shell');
 await visit.complete();
 assert.ok(aborted);
 assert.equal(cache.get(scope+'index.html'),'playable shell');
});

test('a complete fresh shell replaces the cached shell and a broken body falls back',async()=>{
 for(const broken of [false,true]){
  const body=Promise.withResolvers();
  const fresh={status:200,type:'basic',clone:()=>({arrayBuffer:()=>body.promise})};
  const {dispatch,cache}=worker({reply:fresh});
  cache.set(scope+'index.html','playable shell');
  const visit=dispatch('?city=boston',{mode:'navigate'});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(cache.get(scope+'index.html'),'playable shell');
  if(broken){
   cache.delete(scope+'index.html');
   body.reject(Error('truncated body'));
  }else body.resolve(new ArrayBuffer(0));
  assert.equal(await visit.response,broken?'playable shell':fresh);
  await visit.complete();
  if(broken)assert.equal(cache.has(scope+'index.html'),false);
  else assert.equal(typeof cache.get(scope+'index.html').arrayBuffer,'function');
 }
});

test('a canceled navigation still aborts its original request',async()=>{
 const client=new AbortController();
 let origin;
 const {dispatch}=worker({reply:({signal})=>{
  origin=signal;
  return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason)));
 }});
 const visit=dispatch('?city=boston',{mode:'navigate',signal:client.signal});
 client.abort();
 await assert.rejects(visit.response,{name:'AbortError'});
 assert.ok(origin.aborted);
});

test('a slow cache miss and a no-store request both await the original navigation',async()=>{
 for(const requestCache of ['default','no-store']){
  const origin=Promise.withResolvers();
  const {dispatch,advance,cache,requests}=worker({reply:origin.promise});
  if(requestCache==='no-store')cache.set(scope+'index.html','saved shell');
  const visit=dispatch('?city=boston',{mode:'navigate',cache:requestCache});
  let settled=false;
  visit.response.then(()=>{settled=true});
  advance(750);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(settled,false);
  const fresh={type:'basic',status:200,clone:()=>'fresh shell'};
  origin.resolve(fresh);
  assert.equal(await visit.response,fresh);
  await visit.complete();
  assert.equal(cache.get(scope+'index.html'),'fresh shell');
  assert.equal(requests.length,1);
 }
});

async function game({controlled=true,waiting=false,compactMap,bundle}={}){
 const sw=new EventTarget(),reg=new EventTarget(),page=new EventTarget(),document=new EventTarget();
 const events=[],buttons=[],timers=[],messages=[];
 let playing=false,now=0;
 const replacement={postMessage:message=>{messages.push(message);events.push(message.type)}};
 sw.controller=controlled?{}:null;
 sw.register=async()=>reg;
 if(waiting)reg.waiting=replacement;
 reg.update=async()=>events.push('check');
 document.body={classList:{contains:name=>name==='playing'&&playing}};
 document.getElementById=id=>id==='settingsControls'?{prepend:note=>buttons.push(note.button)}:null;
 document.querySelector=selector=>selector==='link[rel="modulepreload"]'
  ?bundle&&{getAttribute:()=>bundle}
  :buttons[0];
 document.createElement=()=>({setAttribute(){},append(button){this.button=button}});
 document.addEventListener('app-pausing',()=>events.push('pause'));
 runInNewContext(script('app.js'),{
  navigator:{serviceWorker:sw},activeCity:{compactMap},document,Event,addEventListener:page.addEventListener.bind(page),
  location:{reload:()=>events.push('reload')},Date:{now:()=>now},
  setTimeout:fn=>timers.push(fn),setInterval:fn=>timers.push(fn),
 });
 page.dispatchEvent(new Event('load'));
 await new Promise(resolve=>setImmediate(resolve));
 return {events,buttons,timers,messages,document,start(){playing=true},advance(ms){now+=ms},
  install(){
   const worker=reg.installing=new EventTarget();
   reg.dispatchEvent(new Event('updatefound'));
   reg.waiting=worker;worker.postMessage=replacement.postMessage;
   worker.state='installed';worker.dispatchEvent(new Event('statechange'));
  },
  activate(){
   sw.controller=reg.waiting??replacement;reg.waiting=null;
   sw.dispatchEvent(new Event('controllerchange'));
  },
 };
}

test('first install never reloads, then a release at the title screen activates and reloads once',async()=>{
 const g=await game({controlled:false});
 g.install();g.activate();
 assert.deepEqual(g.events,[]);
 g.install();
 assert.deepEqual(g.events,['ACTIVATE_UPDATE']);
 g.activate();g.activate();
 assert.deepEqual(g.events,['ACTIVATE_UPDATE','reload']);
 assert.equal(g.buttons.length,0);
});

test('the first active worker receives the downloaded startup map and bundle',async()=>{
 const map='boston-map-ea6aec00518da87b.js',bundle='game-ABCD2345.js';
 const g=await game({controlled:false,compactMap:map,bundle});
 assert.deepEqual(g.events,[]);
 g.install();g.activate();
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(g.events,['CACHE_STARTUP_MAP','CACHE_STARTUP_BUNDLE']);
 assert.equal(g.messages[0].map,map);
 assert.equal(g.messages[1].bundle,bundle);
 g.install();g.activate();
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(g.events,['CACHE_STARTUP_MAP','CACHE_STARTUP_BUNDLE','ACTIVATE_UPDATE','reload']);
});

test('a waiting release at launch cannot interrupt a drive started before activation',async()=>{
 const g=await game({waiting:true});
 g.start();g.activate();
 assert.deepEqual(g.events,['ACTIVATE_UPDATE']);
 assert.equal(g.buttons.length,1);
 g.buttons[0].onclick();
 assert.deepEqual(g.events,['ACTIVATE_UPDATE','pause','reload']);
});

test('during play a new worker waits for consent and a second tab cannot force a reload',async()=>{
 const g=await game();
 g.start();g.install();
 assert.deepEqual(g.events,[]);
 assert.equal(g.buttons.length,1);
 g.activate();
 assert.deepEqual(g.events,[]);
 assert.equal(g.buttons.length,1);
 g.buttons[0].onclick();
 assert.deepEqual(g.events,['pause','reload']);
});

test('an explicit reload pauses the game, waits for control and ignores a late timeout',async()=>{
 const g=await game();
 g.start();g.install();g.buttons[0].onclick();
 assert.deepEqual(g.events,['pause','ACTIVATE_UPDATE']);
 g.activate();g.timers.at(-1)();
 assert.deepEqual(g.events,['pause','ACTIVATE_UPDATE','reload']);
});

test('long-lived games check again when visible without polling hidden tabs',async()=>{
 const g=await game();
 g.advance(300000);g.document.hidden=true;g.timers[0]();
 assert.deepEqual(g.events,[]);
 g.document.hidden=false;g.document.dispatchEvent(new Event('visibilitychange'));
 g.timers[0]();
 assert.deepEqual(g.events,['check']);
 g.advance(300000);g.timers[0]();
 assert.deepEqual(g.events,['check','check']);
});

test('immutable bundles can reuse the HTTP cache before populating the shell cache',async()=>{
 const {load,requests,cache}=worker();
 cache.set(scope+'game-ABCD2345.js','current bundle');
 assert.equal(await load('game-ABCD2345.js'),'current bundle');
 assert.equal(requests.length,0);
 await load('game-ABCD2346.js',{cache:'reload'});
 await load('game-ABCD2346.js');
 assert.deepEqual(requests,[[scope+'game-ABCD2346.js','force-cache']]);
});

test('only a matching immutable city map can skip revalidation',async()=>{
 const {load,cache,requests}=worker();
 for(const city of ['boston','fall-river','new-bedford']){
  const current=city+'-map-ea6aec00518da87b.js';
  cache.set(scope+current,city);
  assert.equal(await load(current),city);
 }
 assert.deepEqual(requests,[]);
 await load('new-bedford-map-ea6aec00518da87c.js');
 await load('assets/city-map.js');
 await load('unknown-city-map-ea6aec00518da87c.js');
 assert.deepEqual(requests.map(([,mode])=>mode),['force-cache','no-cache','no-cache']);
});


test('immutable misses preserve explicit no-store and cache-only fetches',async()=>{
 const {load,requests}=worker();
 await load('game-ABCD2345.js',{cache:'no-store'});
 await load('boston-map-ea6aec00518da87b.js',{cache:'only-if-cached'});
 assert.deepEqual(requests.map(([,mode])=>mode),['no-store','only-if-cached']);
});

test('a fresh voice retry bypasses a stored canonical recording',async()=>{
 const file='assets/voices/00/returnHello.mp3';
 const {assets,load,requests}=worker();
 const saved={status:200,type:'basic',saved:true};
 assets.set(scope+file,saved);
 const response=await load(file,{cache:'no-store'});
 assert.equal(response.status,200);
 assert.notEqual(response,saved);
 assert.deepEqual(requests,[[scope+file,'no-store']]);
 assert.equal(assets.get(scope+file),saved);
});

test('packed opening hellos reuse HTTP then the versioned cache and honor active retries',async()=>{
 const {load,cache,assets,requests}=worker();
 const file='opening-00-ea6aec00518da87b/hello.mp3',url=scope+file;
 assert.equal((await load(file)).status,200);
 assert.ok(cache.has(url));
 assert.equal(assets.has(url),false);
 const original=await load(file);
 for(const mode of ['no-store','reload','no-cache']){
  assert.equal((await load(file,{cache:mode})).status,200);
  assert.equal(await load(file),original);
 }
 assert.deepEqual(requests,[[url,'force-cache'],...['no-store','reload','no-cache'].map(mode=>[url,mode])]);
 for(const ordinary of ['assets/voices/00/hello.mp3','opening-03-ea6aec00518da87b/hello.mp3',
  'assets/'+file,file+'?current=1','opening-00-ea6aec00518da87b/food.mp3']){
  await load(ordinary);
  assert.equal(requests.at(-1)[1],'no-cache');
 }
});

test('the startup map message copies only published city map hashes from the HTTP cache',async()=>{
 const {requests,modes,cache,message}=worker();
 const map='boston-map-ea6aec00518da87b.js';
 for(const name of ['assets/'+map,'https://another.example/'+map,map+'?old=1','boston-map.js','unknown-city-map-ea6aec00518da87b.js','game-ABCD2345.js',null]){
  await message({type:'CACHE_STARTUP_MAP',map:name});
 }
 assert.equal(requests.length,0);
 const maps=[map,'fall-river-map-ea6aec00518da87b.js','new-bedford-map-ea6aec00518da87b.js'];
 for(const file of maps){
  await message({type:'CACHE_STARTUP_MAP',map:file});
  await message({type:'CACHE_STARTUP_MAP',map:file});
  assert.equal(cache.get(scope+file).status,200);
 }
 assert.deepEqual(requests,maps.map(file=>[scope+file,'only-if-cached']));
 assert.deepEqual(modes,maps.map(()=>'same-origin'));
});

test('a reported corrupt startup file is dropped from both caches',async()=>{
 const {cache,assets,message,load,requests}=worker();
 const bundle='game-ABCD2345.js',map='boston-map-ea6aec00518da87b.js';
 // Simulate an empty or truncated 200 stored by the immutable path.
 cache.set(scope+bundle,{status:200,type:'basic'});
 assets.set(scope+bundle,{status:200,type:'basic'});
 cache.set(scope+map,{status:200,type:'basic'});

 await message({type:'FORGET_CACHED_URL',url:bundle});
 assert.equal(cache.has(scope+bundle),false);
 assert.equal(assets.has(scope+bundle),false);
 assert.equal(cache.has(scope+map),true,'unrelated entries stay');

 // Only this app's hashed startup files can be evicted.
 for(const name of ['https://another.example/'+map,'assets/'+map,map+'?old=1','entry3d.js','index.html','sw.js',null]){
  await message({type:'FORGET_CACHED_URL',url:name});
 }
 assert.equal(cache.has(scope+map),true);

 // The next load goes back to the network instead of the broken copy.
 const response=await load(bundle);
 assert.equal(response.status,200);
 assert.ok(requests.length>=1);
});

test('an evicted startup file is revalidated instead of replayed from the HTTP cache',async()=>{
 const {cache,message,load,requests}=worker();
 const bundle='game-ABCD2345.js';
 cache.set(scope+bundle,{status:200,type:'basic'});
 await message({type:'FORGET_CACHED_URL',url:bundle});
 assert.equal(cache.has(scope+bundle),false);

 // A normal immutable miss uses the HTTP cache; this one must not.
 await load(bundle);
 assert.deepEqual(requests.at(-1),[scope+bundle,'no-cache']);
 assert.ok(cache.has(scope+bundle),'the fresh response is stored again');

 // Once a good copy is stored the URL is trusted again.
 await load(bundle);
 assert.equal(requests.length,1,'the stored copy is served without another fetch');
});

test('an eviction that races a pending cache write still wins',async()=>{
 const bundle='game-ABCD2345.js';
 let releaseWrite;
 const gate=new Promise(resolve=>{releaseWrite=resolve});
 // Hold the shell write open so the eviction arrives while it is in flight.
 const {cache,message,dispatch}=worker({assetWrite:null,writeGate:()=>gate});
 const pending=dispatch(bundle);
 await pending.response;
 // The eviction runs while the put is still pending.
 const evicting=message({type:'FORGET_CACHED_URL',url:bundle});
 releaseWrite();
 await pending.complete();
 await evicting;
 assert.equal(cache.has(scope+bundle),false,'the late write must not restore the evicted copy');
});

test('a startup map cache miss leaves the normal immutable path available',async()=>{
 const {load,requests,cache,message}=worker({cacheOnlyMiss:true});
 const map='boston-map-ea6aec00518da87b.js';
 await message({type:'CACHE_STARTUP_MAP',map});
 assert.equal(cache.has(scope+map),false);
 const response=await load(map);
 assert.equal(response.status,200);
 assert.deepEqual(requests.map(([,mode])=>mode),['only-if-cached','force-cache']);
 assert.ok(cache.has(scope+map));
});

test('the first worker copies only a hashed game bundle already in the HTTP cache',async()=>{
 const {requests,modes,cache,message}=worker();
 const bundle='game-ABCD2345.js';
 for(const name of ['https://another.example/'+bundle,'assets/'+bundle,'entry3d.js',bundle+'?rev=1',null]){
  await message({type:'CACHE_STARTUP_BUNDLE',bundle:name});
 }
 assert.deepEqual(requests,[]);
 await message({type:'CACHE_STARTUP_BUNDLE',bundle});
 await message({type:'CACHE_STARTUP_BUNDLE',bundle});
 assert.deepEqual(requests,[[scope+bundle,'only-if-cached']]);
 assert.deepEqual(modes,['same-origin']);
 assert.equal(cache.get(scope+bundle).status,200);
});

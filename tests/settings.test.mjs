import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {LEGACY_PREFIX} from '../dist/preferences.js';
import {fields,bindKey,restoreBindings,mappedKey,keyName,soundCaption,loadSettings,saveSettings,renderOptions,frameMeter,autoMeter,speedValue} from '../dist/settings-core.js';

test('Settings help precedes the scrolling controls, including Resume driving',()=>{
 const html=readFileSync(new URL('../dist/index.html',import.meta.url),'utf8');
 const panel=html.slice(html.indexOf('id="pauseOverlay"'),html.indexOf('id="helpPanel"'));
 const [intro,controls]=panel.split('id="settingsControls"');
 assert.ok(controls,'the settings controls need a separate scroll region');
 assert.match(intro,/id="settingsTitle"[\s\S]*Discoveries are saved separately for each city\./);
 assert.match(controls,/id="settingsGrid"[\s\S]*id="keyGrid"[\s\S]*id="resume"/);
});

test('FOV steps in order without changing the default',()=>{
 assert.deepEqual(fields.fov[1],[...fields.fov[1]].sort((a,b)=>a-b));
 assert.equal(loadSettings(null).fov,68);
});

test('preferences round trip, migrate the previous preset and reject corrupt values',()=>{
 const old=LEGACY_PREFIX+'graphics',store=new Map([[old,'balanced']]),writes=[];
 const storage={getItem:k=>store.get(k)??null,setItem(k,v){writes.push([k,v]);store.set(k,v)}};
 const defaults=loadSettings(storage);
 assert.equal(defaults.quality,'balanced');
 assert.deepEqual(loadSettings(storage),defaults);
 assert.deepEqual(writes,[['spindle-city-graphics','balanced']]);
 assert.equal(store.get(old),'balanced');
 const prefs={...defaults,scale:75,shadows:'off',invert:'on',units:'km/h',fov:80};
 assert.ok(saveSettings(storage,prefs));
 assert.deepEqual(loadSettings(storage),prefs);
 saveSettings(storage,{quality:'toString',scale:0,fov:'80',invert:true,unexpected:1});
 assert.deepEqual(loadSettings(storage),{...defaults,quality:'auto'});
 assert.deepEqual(loadSettings({getItem:()=>'{'}),loadSettings(null));
 assert.equal(saveSettings(null,prefs),false);
});

test('saved settings take priority over both standalone presets without rewriting controls or HUD',()=>{
 const prefs={...loadSettings(null),quality:'mobile',captions:'on',contrast:'high',bindings:restoreBindings({w:'i'})};
 const reads=[],writes=[];
 const storage={getItem(k){reads.push(k);return k==='spindle-settings-v1'?JSON.stringify(prefs):'high'},
  setItem(k,v){writes.push([k,v])}};
 assert.deepEqual(loadSettings(storage),prefs);
 assert.deepEqual(reads,['spindle-settings-v1']);
 assert.deepEqual(writes,[]);
});

test('a neutral preset wins over legacy graphics; invalid presets never migrate',()=>{
 const store=new Map([['spindle-city-graphics','high'],[LEGACY_PREFIX+'graphics','mobile']]);
 const storage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
 assert.equal(loadSettings(storage).quality,'high');
 store.delete('spindle-city-graphics');
 store.set(LEGACY_PREFIX+'graphics','invalid');
 assert.equal(loadSettings(storage).quality,'auto');
 assert.equal(store.has('spindle-city-graphics'),false);
});

test('meter measures raw frame intervals; a pause or a brief stall cannot drop a tier',()=>{
 const meter=frameMeter();
 assert.equal(meter(100,false),null);
 for(let i=0;i<24;i++)assert.equal(meter(20,true),null);
 assert.deepEqual(meter(20,true),{ms:20,drop:false,recover:false});
 assert.equal(meter(500,true).drop,false);
 for(let i=0;i<6;i++)assert.equal(meter(100,false),null);
 assert.equal(meter(500,true).drop,false);
 assert.equal(meter(1200,true),null);
 assert.equal(meter(500,true).drop,false);
});

test('Auto tolerates 43 FPS and sparse stalls without hiding them from the HUD',()=>{
 for(const pattern of [[23],[24,24,24,16],[16,17,17,16,17,17,133],[16,17,17,350]]){
  const meter=frameMeter();let peak=0;
  for(let i=0;i<360;i++){
   const sample=meter(pattern[i%pattern.length],true);
   if(sample){assert.equal(sample.drop,false);peak=Math.max(peak,sample.ms)}
  }
  assert.ok(peak>=(pattern.includes(133)||pattern.includes(350)?30:22));
 }
});

test('isolated 300 ms hitches neither clear sustained pressure nor add to it',()=>{
 const meter=frameMeter();let drops=0;
 for(let i=1;i<=90;i++)if(meter(i%45===0?300:45,true)?.drop)drops++;
 assert.equal(drops,1);
 const fresh=frameMeter();
 for(let i=0;i<50;i++)assert.ok(!fresh(50,true)?.drop);
 assert.deepEqual(fresh(500,true),{ms:500,drop:false,recover:false});
 for(let i=0;i<9;i++)assert.ok(!fresh(50,true)?.drop);
 assert.equal(fresh(50,true).drop,true);
});

test('consecutive 300 ms frames downgrade within two pressure periods plus the skipped hitch',()=>{
 const meter=frameMeter();let drops=0;
 for(let i=0;i<22;i++)if(meter(300,true)?.drop)drops++;
 assert.equal(drops,1);
});

test('very slow delivery earns at least half the elapsed time toward a drop',()=>{
 const meter=frameMeter();
 for(let i=0;i<47;i++)assert.ok(!meter(125,true)?.drop);
 assert.equal(meter(125,true).drop,true);
});

test('one fast callback cannot mask sustained 15 FPS or sparse late frames',()=>{
 for(const pattern of [[16.7,...Array(7).fill(1000/15)],[16.7,83.3,100,116.7,133.3,83.3]]){
  const meter=frameMeter();let drops=0;
  for(let i=0;i<96;i++)if(meter(pattern[i%pattern.length],true)?.drop)drops++;
  assert.ok(drops>0);
 }
});

test('time-weighted pressure tolerates a 200 ms compile in each 500 ms window',()=>{
 const meter=frameMeter();
 for(let i=0;i<12;i++){
  for(let j=0;j<15;j++)assert.equal(meter(20,true),null);
  assert.deepEqual(meter(200,true),{ms:31.25,drop:false,recover:false});
 }
});

test('Auto weights time, not frame count, at the 75% boundary',()=>{
 for(const [late,expected] of [[375,1],[374,0]]){
  const meter=frameMeter();let drops=0;
  // Four late frames, followed by eight on-budget frames, total 500 ms.
  for(let i=0;i<72;i++)if(meter(i%12<4?late/4:(500-late)/8,true)?.drop)drops++;
  assert.equal(drops,expected);
 }
});

test('30 Hz gameplay after faster idle frames is pressure, not a display cap',()=>{
 for(const [idle,expected] of [[1000/60,1],[1000/30,0]]){
  const meter=frameMeter();let drops=0;
  for(let i=0;i<60;i++)assert.equal(meter(idle,false,true),null);
  for(let i=0;i<120;i++)if(meter(1000/30,true)?.drop)drops++;
  assert.equal(drops,expected);
 }
});

test('inactive background samples do not teach the meter a faster display cadence',()=>{
 const meter=frameMeter();
 for(let i=0;i<60;i++)meter(16,false,false);
 for(let i=0;i<240;i++)assert.ok(!meter(1000/30,true)?.drop);
});

test('steady 30 Hz with timestamp jitter keeps quality; missed frames still reduce it',()=>{
 const meter=frameMeter();
 for(let i=0;i<900;i++)assert.ok(!meter([33,34,33][i%3],true)?.drop);
 let drops=0;
 for(let i=0;i<120;i++)if(meter(i%4?33:67,true)?.drop)drops++;
 assert.equal(drops,1);
});

test('auto recovers after sustained headroom and backs off after a failed upgrade',()=>{
 const meter=frameMeter();
 function sample(ms,count){
  let recovery=0;
  for(let i=0;i<count;i++)if(meter(ms,true)?.recover)recovery++;
  return recovery;
 }
 sample(50,60);assert.equal(sample(16,320),0);
 assert.equal(sample(16,320),1);
 sample(50,60);assert.equal(sample(16,640),0);
 assert.equal(sample(16,640),1);
 sample(50,60);assert.equal(sample(1000/30,1250),0);
 assert.equal(sample(16,2560),1);
});

test('continuous pressure downgrades auto one step at a time and respects fixed presets',()=>{
 const meter=frameMeter(),prefs=loadSettings(null);
 let drops=0;
 for(let i=0;i<60;i++)if(meter(50,true)?.drop)drops++;
 assert.equal(drops,1);
 for(let i=0;i<180;i++)assert.ok(!meter(16,true)?.drop);
 assert.deepEqual([0,1,2,3].map(n=>renderOptions(prefs,false,n,2).tier),['high','balanced','mobile','mobile']);
 const phone=n=>renderOptions(prefs,true,n,3);
 assert.equal(phone(0).tier,'mobile');assert.ok(phone(1).ratio<phone(0).ratio);
 assert.equal(phone(90).ratio,phone(3).ratio);
 assert.equal(phone(0).post,false);assert.equal(phone(0).shadows,false);
 const manual={...prefs,quality:'high',scale:75,post:'off',shadows:'off',distance:500};
 assert.deepEqual(renderOptions(manual,true,5,2),renderOptions(manual,true,0,2));
 const opts=renderOptions(manual,true,0,2);
 assert.equal(opts.ratio,1.5);assert.equal(opts.far,500);assert.equal(opts.post,false);assert.equal(opts.shadows,false);
});

test('Auto keeps desktop shader paths stable while trimming world, lamps and resolution',()=>{
 const prefs=loadSettings(null);
 for(const mode of ['on','off']){
  const levels=[0,1,2,3,4].map(n=>renderOptions({...prefs,post:mode},false,n,1));
  assert.deepEqual(levels.map(o=>o.tier),['high','balanced','mobile','mobile','mobile']);
  assert.deepEqual(levels.map(o=>o.far),[900,700,500,500,500]);
  for(const o of levels){
   assert.equal(o.post,mode==='on');assert.ok(o.shadows&&o.spotlight);
  }
  assert.ok(levels[3].ratio<levels[2].ratio&&levels[4].ratio<levels[3].ratio);
 }
 for(const n of [0,1,2]){
  const o=renderOptions(prefs,true,n,2);
  assert.ok(!o.post&&!o.shadows&&!o.spotlight);
  assert.ok(o.ratio>=.85);
 }
 for(const quality of ['mobile','balanced'])assert.equal(renderOptions({...prefs,quality},false,0,2).spotlight,false);
 assert.equal(renderOptions({...prefs,shadows:'off'},false,2,2).shadows,false);
});

test('live Auto leaves the HUD raw, settles on load and waits again after each step',()=>{
 const meter=autoMeter(),steps=[];
 for(let ms=50;ms<=21000;ms+=50){
  const sample=meter(50,true);
  if(ms%500===0)assert.equal(sample.ms,50);
  if(sample?.drop)steps.push(ms);
 }
 assert.deepEqual(steps,[9000,18000]);
});

test('a noisy idle baseline cannot drive Auto down the ladder; slower play still can',()=>{
 const meter=autoMeter();
 const noisy=[16.7,116.7,16.6,33.4,83.3,133.3,133.3,133.4];
 for(let i=0;i<48;i++)meter(noisy[i%8],false,true);
 for(let i=0;i<480;i++)assert.ok(!meter(noisy[i%8],true)?.drop);
 let drops=0;
 for(let i=0;i<160;i++)if(meter(150,true)?.drop)drops++;
 assert.ok(drops>0);
});

test('without idle history, an ineffective step does not repeatedly shrink bursty playback',()=>{
 const meter=autoMeter(),burst=[17,117,17,33,83,133,133,133];
 let drops=0;
 for(let i=0;i<720;i++)if(meter(burst[i%8],true)?.drop)drops++;
 assert.equal(drops,1);
 // New sustained load still steps down, even without another pause.
 for(let i=0;i<160;i++)if(meter(125,true)?.drop)drops++;
 assert.ok(drops>1);
});

test('live Auto responds to real slow devices, including a fast frame every eight and recurring hitches',()=>{
 for(const pattern of [[300],[125],[45],[16.7,...Array(7).fill(1000/15)],[...Array(44).fill(45),300]]){
  const meter=autoMeter();let drop=false,ms=0;
  for(let i=0;ms<16500&&!drop;i++){
   const delta=pattern[i%pattern.length];ms+=delta;
   drop=!!meter(delta,true)?.drop;
  }
  assert.ok(drop,`no drop for ${pattern}`);
 }
});

test('remapped controls round trip, swap conflicts and preserve reserved shortcuts',()=>{
 const defaults=loadSettings(null),prefs={...defaults};
 prefs.bindings=bindKey(defaults.bindings,'w','i');
 prefs.bindings=bindKey(prefs.bindings,'e','v');
 let raw;const storage={setItem:(k,v)=>raw=v,getItem:()=>raw};
 saveSettings(storage,prefs);
 const {bindings}=loadSettings(storage);
 assert.equal(mappedKey(bindings,'I'),'w');assert.equal(mappedKey(bindings,'w'),'');
 assert.equal(mappedKey(bindings,'E'),'v');assert.equal(mappedKey(bindings,'v'),'e');
 assert.equal(mappedKey(bindings,'ArrowLeft'),'arrowleft');assert.equal(keyName(' '),'SPACE');
 for(const k of ['c','n','g','h','p','r','Escape'])assert.deepEqual(bindKey(bindings,'m',k),bindings);
 saveSettings(storage,{bindings:{...bindings,w:'s'}});
 assert.deepEqual(loadSettings(storage).bindings,{...bindings,w:'w'});
});
test('partial or damaged keyboard saves keep independent valid bindings',()=>{
 const read=bindings=>loadSettings({getItem:()=>JSON.stringify({bindings})}).bindings;
 const base=loadSettings(null).bindings;
 assert.deepEqual(read({w:'i',a:'n',m:7,q:'t'}),{...base,w:'i',q:'t',t:'q'});
 assert.deepEqual(read({w:'s',s:'s',v:'j'}),{...base,v:'j'});
 assert.deepEqual(read({a:'i',w:'i',d:'l'}),{...base,w:'i',d:'l'});
 assert.deepEqual(read({w:'s',s:null}),{...base,w:'s',s:'w'});
 assert.deepEqual(read({}),base);
});

test('keyboard arrows and D-pad changes swap only the final selection; reset restores defaults',async()=>{
 const {wireBinding}=await import('../dist/settings.js');
 const base=loadSettings(null).bindings,select={};let bindings=base;
 wireBinding(select,'w',()=>bindings,next=>{bindings=next});
 select.onfocus();
 for(const value of ['a','d','e','q']){select.value=value;select.onchange()}
 assert.deepEqual(bindings,{...base,w:'q',q:'w'});
 select.value='w';select.onchange();assert.deepEqual(bindings,base);
 select.value='v';select.onchange();select.onfocus();
 select.value='q';select.onchange();assert.deepEqual(bindings,{...base,v:'w',w:'q',q:'v'});
 assert.deepEqual(restoreBindings(),base);
});
test('directional captions prioritize audible sirens and follow the camera',()=>{
 const player={x:2,y:3},near={x:2,y:9},police={x:-78,y:3,parked:true,police:true};
 const caption=(cars,right=1)=>soundCaption(cars,null,player,right,0,.5);
 assert.equal(caption([near]),'↓ Traffic · 3 m');
 assert.equal(caption([near,police]),'← Siren · 40 m');
 assert.equal(caption([police,near],-1),'→ Siren · 40 m');
 assert.equal(caption([{...police,mode:'leave'},{...near,parked:true},{...police,x:700}]),'');
});
test('speed units use magnitude including reverse',()=>{
 assert.equal(speedValue(-10,'km/h'),36);assert.equal(speedValue(10,'mph'),22);
});

test('Talk has a default key and honors a previous remap of T',()=>{
 const defaults=restoreBindings();
 assert.equal(mappedKey(defaults,'T'),'t');
 const saved=restoreBindings({w:'t'});
 assert.equal(mappedKey(saved,'t'),'w');
 assert.equal(mappedKey(saved,'w'),'t');
 const next=bindKey(defaults,'t','u');
 assert.equal(mappedKey(next,'u'),'t');
 assert.equal(mappedKey(next,'t'),'');
});

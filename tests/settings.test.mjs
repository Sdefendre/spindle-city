import test from 'node:test';
import assert from 'node:assert/strict';
import {loadSettings,saveSettings,renderOptions,frameMeter,speedValue} from '../dist/settings-core.js';

test('preferences round trip, migrate the previous preset and reject corrupt values',()=>{
 const store=new Map([['tesla-city-graphics','balanced']]);
 const storage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
 const defaults=loadSettings(storage);
 assert.equal(defaults.quality,'balanced');
 const prefs={...defaults,scale:75,shadows:'off',invert:'on',units:'km/h',fov:80};
 assert.ok(saveSettings(storage,prefs));
 assert.deepEqual(loadSettings(storage),prefs);
 saveSettings(storage,{quality:'toString',scale:0,fov:'80',invert:true,unexpected:1});
 assert.deepEqual(loadSettings(storage),{...defaults,quality:'auto'});
 assert.deepEqual(loadSettings({getItem:()=>'{'}),loadSettings(null));
 assert.equal(saveSettings(null,prefs),false);
});

test('meter measures raw frame intervals; a pause or a brief stall cannot drop a tier',()=>{
 const meter=frameMeter();
 assert.equal(meter(100,false),null);
 for(let i=0;i<24;i++)assert.equal(meter(20,true),null);
 assert.deepEqual(meter(20,true),{ms:20,drop:false});
 assert.equal(meter(500,true).drop,false);
 for(let i=0;i<6;i++)assert.equal(meter(100,false),null);
 assert.equal(meter(500,true).drop,false);
 assert.equal(meter(1200,true),null);
 assert.equal(meter(500,true).drop,false);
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

test('speed units use magnitude including reverse',()=>{
 assert.equal(speedValue(-10,'km/h'),36);assert.equal(speedValue(10,'mph'),22);
});

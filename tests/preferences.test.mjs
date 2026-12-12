import test from 'node:test';
import assert from 'node:assert/strict';
import {LEGACY_PREFIX,readPreference,writePreference} from '../dist/preferences.js';

function storage(values){
 const writes=[],reads=[];
 return {values,writes,reads,
  getItem(key){reads.push(key);return values[key]??null},
  setItem(key,value){writes.push([key,value]);values[key]=value}
 };
}

test('a current preference wins without consulting the old save',()=>{
 const store=storage({'spindle-city-sound':'on',[LEGACY_PREFIX+'sound']:'off'});
 assert.equal(readPreference('sound',store),'on');
 assert.deepEqual(store.reads,['spindle-city-sound']);
 assert.deepEqual(store.writes,[]);
});

test('valid legacy preferences migrate once and later writes leave the originals alone',()=>{
 for(const [key,value,next] of [['graphics','balanced','mobile'],['sound','off','on']]){
  const old=LEGACY_PREFIX+key,current='spindle-city-'+key,store=storage({[old]:value});
  assert.equal(readPreference(key,store),value);
  assert.equal(readPreference(key,store),value);
  assert.deepEqual(store.writes,[[current,value]]);
  writePreference(key,next,store);
  assert.deepEqual(store.values,{[old]:value,[current]:next});
 }
});

test('missing or corrupt values use defaults without copying bad data',()=>{
 for(const key of ['sound','graphics']){
  for(const value of [null,'','{}','invalid',key==='sound'?'balanced':'off']){
   const store=storage({[LEGACY_PREFIX+key]:value});
   assert.equal(readPreference(key,store),key==='sound'?'on':'auto');
   assert.deepEqual(store.writes,[]);
  }
 }
});

test('blocked reads use defaults and a rejected write still applies a valid old preference',()=>{
 const denied=()=>{throw Error('storage denied')};
 assert.equal(readPreference('graphics',{getItem:denied}),'auto');
 assert.equal(readPreference('sound',{getItem:key=>key===LEGACY_PREFIX+'sound'?'off':null,setItem:denied}),'off');
});

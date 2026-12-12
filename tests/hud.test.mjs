import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bindCinematic} from '../dist/hud.js';

test('cinematic toggles both ways; a tap restores it but a look drag does not',()=>{
 const classes=new Set(),canvas=new EventTarget(),button={};let resumed=false;
 const body={classList:{toggle:k=>classes.delete(k)?false:!!classes.add(k),contains:k=>classes.has(k)}};
 const toggle=bindCinematic(body,canvas,button,()=>resumed=true);
 const send=(type,x)=>canvas.dispatchEvent(Object.assign(new Event(type),{pointerId:1,clientX:x,clientY:50}));
 toggle();assert.ok(classes.has('cinematic'));
 toggle();assert.ok(!classes.has('cinematic'));
 button.onclick();assert.ok(resumed);
 send('pointerdown',12);send('pointerup',100);assert.ok(classes.has('cinematic'));
 send('pointerdown',12);send('pointerup',14);assert.ok(!classes.has('cinematic'));
});

test('cinematic overrides the mobile touch layout and transient HUD even when visible inline',()=>{
 const css=readFileSync(new URL('../dist/style.css',import.meta.url),'utf8');
 const hidden=[...css.matchAll(/([^{}]+)\{\s*display:none!important\s*;?\}/g)].flatMap(m=>m[1].split(',').map(s=>s.trim()));
 for(const id of ['touch','prompt','toast','bottom','extrasHud','missionHud','missionBanner','wantedHud']){
  assert.ok(hidden.includes('.cinematic #'+id),id+' should be hidden');
 }
});

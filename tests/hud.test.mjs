import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bindCinematic,bindHelp,dockTravel,setText} from '../dist/hud.js';

test('steady HUD labels leave the existing text node alone',()=>{
 let text='0 MPH',writes=0;
 const label={get textContent(){return text},set textContent(value){text=value;writes++}};
 setText(label,'0 MPH');assert.equal(writes,0);
 setText(label,'1 MPH');setText(label,'1 MPH');assert.equal(writes,1);
 assert.equal(text,'1 MPH');setText(label,null);assert.equal(text,'');
});

test('a narrow viewport docks travel actions in Pause and rotation puts the same buttons back',t=>{
 let onChange,beforeClick,buttons,resumed=false;
 const tray={append(...items){buttons=items},addEventListener:(type,fn,capture)=>{assert.ok(capture);beforeClick=fn}};
 const media={matches:true,addEventListener:(type,fn)=>onChange=fn};
 globalThis.matchMedia=()=>media;
 globalThis.document={getElementById:id=>id==='pauseTravel'?tray:id,querySelector:()=>({prepend(...items){buttons=items}})};
 t.after(()=>{delete globalThis.document;delete globalThis.matchMedia});
 dockTravel(()=>resumed=true);
 const targets=['cityButton','highwayButton','autoButton'];assert.deepEqual(buttons,targets);
 beforeClick({target:{closest:()=>true}});assert.ok(resumed);
 buttons=null;media.matches=false;onChange();assert.deepEqual(buttons,targets);
});

test('help restores levels, saves changes and consumes H without driving input',t=>{
 const levels=['master','music','sfx'].map(level=>({dataset:{level},nextElementSibling:{}}));
 const dialog={querySelectorAll:()=>levels,showModal(){this.open=true},close(){this.open=false}};
 const elements={helpPanel:dialog,stationSelect:{add(){}},helpButton:{blur(){}},pauseHelp:{},closeHelp:{}};
 globalThis.document={getElementById:id=>elements[id]};globalThis.Option=class{};
 t.after(()=>{delete globalThis.document;delete globalThis.Option});
 const mix={master:0,music:.7,sfx:1,station:2};let resets=0,stopped=false;
 const help=bindHelp({mix,setMix:values=>Object.assign(mix,values)},()=>resets++);
 elements.pauseHelp.onclick();assert.ok(help.active);
 assert.deepEqual(levels.map(l=>l.nextElementSibling.value),['0%','70%','100%']);
 levels[2].value=27;levels[2].oninput();assert.equal(mix.sfx,.27);
 elements.stationSelect.value='0';elements.stationSelect.onchange();assert.equal(mix.station,0);
 dialog.onkeydown({key:'h',stopPropagation:()=>stopped=true,preventDefault(){}});
 assert.ok(stopped&&!help.active);assert.equal(resets,2);
});

test('cinematic toggles both ways; a tap restores it but a look drag does not',()=>{
 const classes=new Set(),canvas=new EventTarget(),button={};let resumed=false;
 const body={classList:{toggle:k=>classes.delete(k)?false:!!classes.add(k),contains:k=>classes.has(k)}};
 let resets=0;
 const exit={blur(){}};
 const toggle=bindCinematic(body,canvas,button,()=>resumed=true,exit,()=>resets++);
 const send=(type,x,pointerType='touch')=>canvas.dispatchEvent(Object.assign(new Event(type),{pointerId:1,pointerType,clientX:x,clientY:50}));
 toggle();assert.ok(classes.has('cinematic'));
 assert.equal(resets,1);
 exit.onclick();assert.ok(!classes.has('cinematic'));
 exit.onclick();assert.equal(resets,1,'a stale tap cannot enter cinematic mode');
 classes.add('taking-photo');classes.add('cinematic');
 exit.onclick();assert.ok(classes.has('cinematic'),'photo mode owns HUD visibility');
 classes.clear();
 button.onclick();assert.ok(resumed);assert.equal(resets,2);
 send('pointerdown',12,'mouse');send('pointerup',12,'mouse');send('click',12,'mouse');assert.ok(classes.has('cinematic'));
 send('pointerdown',12);send('pointerup',100);send('click',100);assert.ok(classes.has('cinematic'));
 send('pointerdown',12);send('pointerup',14);assert.ok(classes.has('cinematic'),'buttons must stay hidden until the tap click');
 send('click',14);assert.ok(!classes.has('cinematic'));
});

test('cinematic overrides the mobile touch layout and transient HUD even when visible inline',()=>{
 const css=readFileSync(new URL('../dist/style.css',import.meta.url),'utf8');
 const hidden=[...css.matchAll(/([^{}]+)\{\s*display:none!important\s*;?\}/g)].flatMap(m=>m[1].split(',').map(s=>s.trim()));
 for(const id of ['touch','prompt','toast','bottom','extrasHud','missionHud','missionBanner','wantedHud']){
  assert.ok(hidden.includes('.cinematic #'+id),id+' should be hidden');
 }
});

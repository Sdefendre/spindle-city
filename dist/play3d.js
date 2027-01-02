import {sceneryReady,startScenery} from './background-assets.js';
import {initExtras} from './extras.js';
import {encounters,walkStart} from './encounters.js';
import {initConversation} from './conversation.js';
import {buildConversation} from './conversation-core.js';
import {makeBrain} from './npc-brain.js';
import {makeVoice} from './npc-voice.js';
import {discoveryKey,discoveries,discoveryNotice,renderPassport,renderDiscoveries} from './passport.js';
import {routeCue,formatDistance,assistedMotion,bypassObstacle} from './route-guide.js';
import {terrainSampler,updateTerrainPanel} from './navigation-terrain.js';
import {createGarage,finish} from './garage.js';
import {speedLimit} from './vehicle-core.js';
import {makeCivilian} from './fleet.js';
import {buildCity} from './city3d.js';
import {Vector3} from './vendor/three.module.js';
import {bindEVSelector,savedEV} from './ev-selector.js';
import {loadEV,makePlayerSuv,upgradeEV} from './vehicles.js';
import {initSettings} from './settings.js';
import {makePresentation} from './presentation.js';
import {makeDetailedCharacter} from './character-model.js';
import {driverView} from './cockpit-view.js';
import {makeCockpit} from './cockpit.js';
import {createPedestrians} from './pedestrians.js';
import {walkerPool} from './npc-model.js';
import {planRoadRoute} from './route-planner.js';
import {addFallRiverLandmarks} from './fall-river-landmarks.js';
import {createPadState,readPad,getPads,requireNeutral,mergeAxis} from './gamepad.js';
import {createPlayerDriving} from './player-car.js';
import {createDriveFeel,bindView,createWallProbe,SHAKE_HIT,HARD_HIT} from './drive-feel.js';
import {updateTraffic} from './traffic.js';
import {createFleet} from './lanes.js';
import {createSignals} from './signals.js';
import {createDrivingAudio} from './audio.js';
import {bindCinematic,bindHelp,dockTravel,setText,stopForSafety} from './hud.js';
import {initPhoto} from './photo.js';
import {drawDrivingDisplay,drawNavigation} from './driving-view.js';
import {readPreference,writePreference} from './preferences.js';
import {createPedestrianPhysics} from './pedestrian-physics.js';
const isMobile=matchMedia('(pointer:coarse)').matches;
const $=id=>document.getElementById(id),canvas=$('game'),config=window.activeCity,Geo=window.Geo;let city;
// Optional local data. Never hold up startup or disable navigation if unavailable.
if(Geo.data.elevation)Geo.elevation=terrainSampler(Geo.data.elevation,Geo.W,Geo.H);
else fetch('assets/navigation-elevation.json').then(r=>r.ok?r.json():null).then(grids=>{
 Geo.elevation=terrainSampler(grids?.[config.id],Geo.W,Geo.H);
}).catch(()=>{Geo.elevation=null});
try{city=buildCity(canvas,Geo)}catch(error){
 window.failStartup('The 3D view couldn’t start. Check that WebGL 2 is available, then try again.');
 throw error;
}
// Keep the original Fall River save key so existing discoveries survive; every
// additional destination gets its own independent local progress record.
const {renderer,scene,camera,sun}=city,character=makeDetailedCharacter(scene),mini=$('mini').getContext('2d'),S=1/1.5,KEY=discoveryKey(config.id);
const presentation=makePresentation(renderer,scene,camera),cockpit=makeCockpit(scene,camera,renderer),playerDriving=createPlayerDriving(Geo,city),driveFeel=createDriveFeel(camera);let lastHardHit=-9;
presentation.setLamps(city.lamps);
const audioEngine=createDrivingAudio(toast,Geo.waterAll),honk=()=>audioEngine.event('horn');let soundOn=readPreference('sound')==='on',mapStreet=false,mapPreview=null,touchThrottle=0,touchBrake=0,touchReverse=false,touchBoost=0,mapDrawTime=0;
audioEngine.setMuted(!soundOn);
const settings=initSettings(city,presentation,driveFeel,isMobile);
const keyName=settings.key;

if(config.id==='fall-river')addFallRiverLandmarks(scene,Geo);
const specs=config.places;
function sourceFor(name){let options=Geo.data.pois.filter(p=>p.name===name&&p.p[0]>0&&p.p[0]<Geo.W&&p.p[1]>0&&p.p[1]<Geo.H),p=options.find(p=>p.tags.tourism)||options[0];if(p)return p;let b=Geo.buildings.find(b=>b.name===name);if(b)return{p:[(b.box.x+b.box.r)/2,(b.box.y+b.box.b)/2],tags:{building:b.type}};let road=Geo.roads.find(r=>r.name===name);return road?{p:road.p[Math.floor(road.p.length/2)],tags:{highway:road.type}}:null}
const places=specs.map(([name,desc])=>{let p=sourceFor(name);if(!p)return null;let safe=Geo.safePoint(...p.p);return{name,desc,x:safe.x,y:safe.y,marker:city.landmark(name,safe.x*S,safe.y*S)}}).filter(Boolean);
const tourNames=config.tours;
const tour=document.getElementById('architectureTour');
function parkPlayerCarNear(spot){
 const model=cars.find(c=>c.evId);
 if(!model||!spot)return;
 const near=Geo.nearestRoad(spot.x,spot.y,true);
 if(!near||!Number.isFinite(near.x))return;
 const h=Math.PI/2-near.angle,lane=Math.max(1.4,Math.min(3.2,(near.r?.width||18)*S/2-1.15))/S;
 const fwdX=Math.sin(h),fwdY=Math.cos(h),rtX=-Math.cos(h),rtY=Math.sin(h);
 let px=near.x+rtX*lane,py=near.y+rtY*lane;
 for(const along of [6.5,-6.5,11,-11,0]){
  const tx=near.x+rtX*lane+fwdX*along,ty=near.y+rtY*lane+fwdY*along;
  if(!Geo.blocked(tx,ty)&&Math.hypot(tx-spot.x,ty-spot.y)>4.5){px=tx;py=ty;break}
 }
 if(Geo.blocked(px,py)){const s=Geo.safePoint(near.x,near.y);px=s.x;py=s.y}
 driveFeel.resetCar(model);model.parked=true;model.velocity=0;model.steer=0;model.x=px;model.y=py;model.heading=h;model.root.visible=true;
 model.root.position.set(px*S,.08,py*S);model.root.rotation.y=h;
}
for(const name of tourNames){const src=Geo.buildings.find(b=>b.name===name);if(!src)continue;const poi=Geo.data.pois.find(p=>p.name===name&&p.look);
 const [cx,cy]=poi?.look??[(src.box.x+src.box.r)/2,(src.box.y+src.box.b)/2],road=Geo.nearestRoad(cx,cy,true,true);const base=poi?.p??(name==='Fall River City Hall'?[2070,3970]:(road&&Number.isFinite(road.x)?[road.x,road.y]:[cx,cy]));let spot=Geo.safePoint(base[0],base[1]);const btn=document.createElement('button');btn.textContent=name;btn.onclick=()=>{if(autoRoute)cancelAuto();mapPreview=null;if(vehicle){driveFeel.resetCar(vehicle);vehicle.parked=true;vehicle.velocity=0;vehicle.steer=0;vehicle.root.visible=true;vehicle=null}touchReverse=false;$('gearTouch').textContent='D';player.x=spot.x;player.y=spot.y;player.heading=Math.atan2(cx-player.x,cy-player.y);yaw=player.heading-Math.PI;pitch=-.12;parkPlayerCarNear(spot);cameraSnap=true;character.root.visible=!firstPerson;mapOpen=false;$('mapOverlay').classList.add('hidden');$('mode').textContent=firstPerson?'FIRST PERSON':'ON FOOT';toast(name+' · car parked nearby ('+keyName('e')+' to drive)')};tour.append(btn)}
const found=discoveries(config);
const highway=Geo.roads.find(r=>r.drive&&(r.id===config.highwayRoadId||config.highway?.test(r.name)));const highwayPoint=highway?Geo.routePoint(highway,Math.min(80,highway.p.length*16)):null,downtown=places.find(p=>p.name===config.spawnPlace),downtownRoad=downtown&&Geo.nearestRoad(downtown.x,downtown.y,true),spawnHeading=downtownRoad?Math.PI/2-downtownRoad.angle:2.4;let spawn=Geo.safePoint(...(downtownRoad?[downtownRoad.x,downtownRoad.y]:config.fallbackSpawn)),player={x:spawn.x,y:spawn.y,heading:spawnHeading},yaw=spawnHeading-Math.PI,pitch=0,distance=4.9,firstPerson=false,started=false,paused=false,mapOpen=false,keys={},joy={x:0,y:0},touchRun=false,elapsed=0,phase=0,last=0,nearest=null,vehicle=null,toastTimer,uiTimer=0,cameraSnap=true;
let autoRoute=null,currentRoadType='',roughSurface=false;
// Controller: one stable active pad, polled every frame (also while paused or in menus).
const padState=createPadState();let padFrame=readPad(padState,[]),padLookHold=0,padMenu=null,padStatusKey='',padWarned='',inputFocused=document.hasFocus();
let seed=213;const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};const cars=[];
const signals=createSignals(scene,Geo,city.propColliders,city.updateStops);
const trafficPoint=new Vector3();
function offscreen(c){
 const p=trafficPoint.set(c.x*S,1,c.y*S).project(camera);
 return p.z>1||Math.abs(p.x)>1.3||Math.abs(p.y)>1.3;
}
const fleet=createFleet(Geo,cars,i=>makeCivilian(city,i),rand,finish);
const evId=savedEV();
const initialEV=makePlayerSuv(city,settings.tier,evId);
let carStart=Geo.nearestRoad(spawn.x+12,spawn.y+5,true),carHeading=Math.PI/2-carStart.angle,curb=Math.max(0,Math.min(3.6,(carStart.r?.width||0)*S/2-1.1))/S,carX=carStart.x-Math.cos(carHeading)*curb,carY=carStart.y+Math.sin(carHeading)*curb;if(Geo.blocked(carX,carY)){carX=carStart.x;carY=carStart.y}cars.push({root:initialEV,x:carX,y:carY,heading:carHeading,parked:true,speed:0,velocity:0,evId,model:initialEV.name});
const playerEV=cars.at(-1);
sceneryReady.then(()=>loadEV(evId)).then(()=>{
 if(playerEV.evId===evId&&upgradeEV(playerEV.root,city,settings.tier,evId))finish(playerEV);
}).catch(()=>{/* The selected car can still drive with the lightweight exterior. */});
const crowd=createPedestrians(scene,Geo,rand);crowd.update(0,0,player);
function warmTexture(map,cutout){if(!started&&(isMobile||(cutout&&renderer.shadowMap.enabled)))renderer.initTexture(map)}
const updateWalkers=walkerPool(scene,isMobile,warmTexture,config.id);
const pedestrianPhysics=createPedestrianPhysics(scene,Geo,{mobile:isMobile});
const wallDistance=createWallProbe(city.wallMeshes,{staticParent:city.wallMeshes[0]?.parent});
const target=new Vector3(),desired=new Vector3(),direction=new Vector3();
function save(){try{localStorage.setItem(KEY,JSON.stringify({found:[...found]}))}catch{}}
function refresh(){const n=found.size,total=places.length;$('count').textContent=n+' / '+total;$('progressBar').style.width=n/Math.max(1,total)*100+'%';renderDiscoveries($('placeList'),config,places,found)}refresh();
function toast(t){$('toast').textContent=t;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),4500)}
// City selection is an explicit destination change, not a simulated highway trip.
function openCities(){renderPassport($('cityChoices'),Object.values(window.CITY_CONFIGS),config,found,changeCity);keys={};joy={x:0,y:0};$('cityOverlay').classList.remove('hidden');$('cityChoices').querySelector('button:not([aria-current="true"])')?.focus()}
function closeCities(){$('cityOverlay').classList.add('hidden')}
function changeCity(id){
 if(id===config.id){closeCities();return}
 const url=new URL(location.href);
 try{localStorage.setItem(window.CITY_SELECTION_KEY,id)}catch{}
 url.searchParams.set('city',id);
 location.assign(url);
}
$('cityButton').onclick=openCities;$('startCityButton').onclick=openCities;$('mapCityButton').onclick=()=>{mapOpen=false;$('mapOverlay').classList.add('hidden');openCities()};$('closeCities').onclick=closeCities;
function isBlocked(x,y,radius=.35){let r=radius*1.5;if([[0,0],[r,0],[-r,0],[0,r],[0,-r]].some(([dx,dy])=>Geo.blocked(x+dx,y+dy)))return true;if(playerDriving.world.blocksWalker(x*S,y*S,radius))return true;if(!vehicle)for(const person of crowd.pedestrians){if((person.c.root.visible||person.knocked)&&Math.hypot((x-person.x)*S,(y-person.y)*S)<radius+(person.knocked?.55:.27))return true;}
 const sideLimit=.94+radius*.6,forwardLimit=2.32+radius*.6;
 // The sum of the half extents bounds either axis at every heading.
 const reach=sideLimit+forwardLimit;
 for(const c of cars){
  if(c===vehicle)continue;
  const dx=(x-c.x)*S,dz=(y-c.y)*S;
  if(Math.abs(dx)>reach||Math.abs(dz)>reach)continue;
  const cos=Math.cos(c.heading),sin=Math.sin(c.heading);
  const side=dx*cos-dz*sin,forward=dx*sin+dz*cos;
  if(Math.abs(side)<sideLimit&&Math.abs(forward)<forwardLimit)return true;
 }
 return false;
}
function move(dx,dy,radius=.35){const sx=player.x,sy=player.y,steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)/.5));for(let i=0;i<steps;i++){if(!isBlocked(player.x+dx/steps,player.y,radius))player.x+=dx/steps;if(!isBlocked(player.x,player.y+dy/steps,radius))player.y+=dy/steps}return Math.hypot(player.x-sx,player.y-sy)>1e-9}
function nearestCar(){let best=null,dist=7*1.5;for(let c of cars){if(c.police)continue;let d=Math.hypot(player.x-c.x,player.y-c.y);if(d<dist){dist=d;best=c}}return best}
const locals=encounters(),voice=makeVoice(audioEngine),brain=makeBrain();
let speaker=null,chatTime=0,previousFov=68,encounterTimer=0;
const talkButton=$('talkButton');
const availableToTalk=person=>!!person?.active&&!person.knocked;
function speak(person,text,key){
 if(soundOn&&audioEngine.mix.master>0&&inputFocused&&!document.hidden)voice.speak(person,text,key);
}
function greet(checkApproach){
 if(vehicle){
  if(locals.near){locals.leave();voice.stop();talkButton.hidden=true}
  return;
 }
 const prior=locals.near;
 const warmVoice=checkApproach&&soundOn&&!voice.muted&&inputFocused&&!document.hidden;
 const {near,greet,approaching}=locals.update(crowd.pedestrians,player,elapsed,Geo.blocked,warmVoice,!checkApproach);
 if(prior&&prior!==near)voice.stop();
 if(approaching)voice.prepareHello(approaching.id);
 const hidden=!availableToTalk(near);
 if(talkButton.hidden!==hidden)talkButton.hidden=hidden;
 if(hidden)return;
 if(greet||talkButton.dataset.speaker!==String(near.id)||talkButton.dataset.key!==keyName('t')){
  talkButton.dataset.key=keyName('t');
  talkButton.dataset.speaker=String(near.id);
  const {local,story}=buildConversation({config,places,player,ped:near});
  near.until=phase+8;
  const hello=story.hello;
  setText(talkButton,'Talk to '+local.name.split(' ')[0]+(isMobile?'':' · '+keyName('t')));
  if(greet){toast(hello);speak(local,hello,'hello')}
 }
}
const conversation=initConversation({config,places,player,...brain,voice,onLine:speak,
 onOpen(ped){
  resetInput();audioEngine.setChat(true);speaker=ped;chatTime=phase;previousFov=camera.fov;
  camera.fov=camera.aspect<.86?40:30;camera.updateProjectionMatrix();
  character.root.visible=false;
 },
 onClose(){
  talkButton.blur();voice.stop();audioEngine.setChat(false);speaker.c.setPresentation?.({talk:false,lookYaw:0});speaker=null;
  camera.fov=previousFov;camera.updateProjectionMatrix();cameraSnap=true;
  character.root.visible=!firstPerson;resetInput();
 }
});
function showSpeaker(dt){
 chatTime+=dt;
 // The walk loop is frozen, but a detailed rig can finish loading mid-chat.
 if(!speaker.c.isRigged)updateWalkers(crowd.pedestrians,player,dt,extrasContext.quality);
 const p=speaker,root=p.c.root,angle=Math.atan2(player.x-p.x,player.y-p.y);
 root.rotation.y=angle;
 p.c.update(chatTime+p.gaitOffset,false,false,{talk:voice.speaking,mouth:voice.mouth,lookYaw:0});
 const portrait=camera.aspect<.86,dx=Math.sin(angle),dz=Math.cos(angle);
 const height=1.60*p.scale,range=portrait?1.72:1.98;
 camera.position.set(root.position.x+dx*range,height+.10,root.position.z+dz*range);
 const pan=portrait?0:Math.min(.426,camera.aspect*.27);
 camera.lookAt(root.position.x+dz*pan,height-(portrait?.385:.19),root.position.z-dx*pan);
}
function talkToLocal(){
 const person=locals.near;
 if(!vehicle&&availableToTalk(person))conversation.open(person);
}
talkButton.onclick=talkToLocal;
function interact(vehicleOnly=false){if(!started||paused||mapOpen)return;if(!vehicleOnly&&!vehicle&&locals.near){talkToLocal();return}if(vehicle){audioEngine.event('open');if(autoRoute)cancelAuto();let exit=null;const ch=Math.cos(vehicle.heading),sh=Math.sin(vehicle.heading);for(const [lat,fwd] of [[1.8,0],[-1.8,0],[2.3,0],[-2.3,0],[0,-3.1],[0,3.1]]){const ex=player.x+(ch*lat+sh*fwd)*1.5,ey=player.y+(-sh*lat+ch*fwd)*1.5;if(!isBlocked(ex,ey)){exit={x:ex,y:ey};break}}if(!exit){toast('Find a clear space to step out.');return}driveFeel.resetCar(vehicle);vehicle.parked=true;vehicle.velocity=0;vehicle.steer=0;vehicle.root.visible=true;vehicle=null;touchReverse=false;$('gearTouch').textContent='D';Object.assign(player,exit);character.root.visible=!firstPerson;$('mode').textContent=firstPerson?'FIRST PERSON':'ON FOOT';cameraSnap=true;return}let c=nearestCar();if(c){startScenery();audioEngine.event('close');if(autoRoute)cancelAuto();vehicle=c;c.parked=true;c.velocity=0;c.steer=0;c.v=0;c.blocker=null;c.braking=false;touchReverse=false;$('gearTouch').textContent='D';player.x=c.x;player.y=c.y;player.heading=c.heading;yaw=c.heading-Math.PI;character.root.visible=false;$('mode').textContent='DRIVING';toast((c.model||'Car')+' · '+(padFrame.status==='active'?'B / ○ to exit':isMobile?'Tap EXIT':keyName('e')+' exit'));cameraSnap=true;return}if(nearest)toast(nearest.name+' — '+nearest.desc);else toast('Follow a landmark marker or open the map to choose a destination.')}
function setView(){firstPerson=!firstPerson;$('view').textContent=firstPerson?'Third person':'First person';$('mode').textContent=vehicle?'DRIVING':firstPerson?'FIRST PERSON':'ON FOOT';character.root.visible=!firstPerson&&!vehicle;cameraSnap=true;toast(firstPerson?'First-person view · drag to look around':'Third-person view · drag to orbit your character')}
function previewDrive(){
 mapPreview=vehicle?planRoadRoute(Geo,player,places[Number($('autoDestination').value)],{approach:true}):null;
 const text=mapPreview?.points.length===1?'Already at the road stop.':mapPreview?formatDistance(mapPreview.distance/1.5,settings.prefs.units)+' · about '+Math.max(1,Math.round(mapPreview.distance/810))+' min':vehicle?'No mapped route from here.':'Enter a vehicle to preview a route.';
 setText($('autoStatus'),text+(mapPreview?.walk?' · stop '+formatDistance(mapPreview.walk,settings.prefs.units)+' from landmark':''));
}
function toggleMap(){if(!started)return;mapOpen=!mapOpen;$('mapOverlay').classList.toggle('hidden',!mapOpen);keys={};joy={x:0,y:0};if(mapOpen){if(vehicle)vehicle.velocity=0;previewDrive();drawMap($('bigmap').getContext('2d'),800,650,true)}else{mapPreview=null}}
function setPaused(value){paused=value;$('pauseOverlay').classList.toggle('hidden',!paused);settings.pause(paused);keys={};joy={x:0,y:0};requireNeutral(padState)}
function pause(){if(!started||mapOpen)return;setPaused(!paused)}
function tune(dir){if(vehicle)audioEngine.tune(dir)}
$('radioButton').onclick=()=>tune(1);
const toggleCinema=bindCinematic(document.body,canvas,$('cinemaButton'),pause,$('cinematicExit'),resetTouch);
function resetTouch(){
 joy={x:0,y:0};touchRun=false;touchThrottle=touchBrake=touchBoost=0;
 stickPointer=null;stick.firstChild.style.transform='';
}
function resetInput(){
 keys={};resetTouch();drag=null;requireNeutral(padState);padFrame=readPad(createPadState(),[]);
}
dockTravel(pause);
const help=bindHelp(audioEngine,resetInput);
// Renderer resize clears the drawing buffer even while the world is paused.
addEventListener('resize',()=>{if(help.active)presentation.render(last/1000)});
const photo=initPhoto({camera,canvas,cockpit:cockpit.root,getSubject:()=>vehicle?.root||character.root,
 render:time=>presentation.render(time),resetInput});
$('photoButton').onclick=()=>{if(!activeOverlay())photo.open()};
// Hidden tab or lost controller: stop all motion, including auto drive, and pause. Never auto-resumes.
function haltForSafety(){
 conversation.close();voice.stop();
 audioEngine.setActive(false);resetInput();padLookHold=0;
 stopForSafety(photo,vehicle,autoRoute?cancelAuto:null,()=>{
  if(started&&!paused){if(mapOpen)toggleMap();setPaused(true)}
 });
}
function activeOverlay(){if(help.active)return help.dialog;for(const id of ['cityOverlay','mapOverlay','pauseOverlay','start']){const el=$(id);if(!el.classList.contains('hidden'))return el}return null}
function cancelAuto(message){autoRoute=null;$('routeCue').hidden=true;$('autoButton').textContent='Auto drive';if(message)toast(message)}
for(const [i,p] of places.entries()){const option=document.createElement('option');option.value=String(i);option.textContent=p.name;$('autoDestination').append(option)}
$('autoButton').onclick=()=>{if(!started)return;if(autoRoute)cancelAuto('Auto drive cancelled');else if(!mapOpen)toggleMap()};
$('startAuto').onclick=()=>{$('autoStatus').textContent='';if(vehicle?.destroyed){$('autoStatus').textContent='Repair the vehicle first.';return}if(!vehicle){$('autoStatus').textContent='Enter a car before starting auto drive.';return}const p=places[Number($('autoDestination').value)];if(!p){$('autoStatus').textContent='Choose a destination.';return}const route=planRoadRoute(Geo,{x:player.x,y:player.y},p,{approach:true});if(route?.points.length===1){$('autoStatus').textContent='Already at the road stop.';return}if(!route){$('autoStatus').textContent='No mapped driving route found from here.';return}mapPreview=null;autoRoute={...route,index:0,name:p.name,blockedTime:0};vehicle.velocity=0;$('autoButton').textContent='Cancel auto';mapOpen=false;$('mapOverlay').classList.add('hidden');keys={};joy={x:0,y:0};toast('Auto drive to '+p.name+' · steer or brake to cancel')};

addEventListener('keydown',e=>{if(photo.active||conversation.active||e.metaKey||e.ctrlKey||e.altKey)return;const el=e.target instanceof Element?e.target:null;if(el?.closest('input,select,textarea,[contenteditable]:not([contenteditable="false"])'))return;if(el?.closest('button,a[href]')&&e.key!=='Escape')return;const menu=activeOverlay(),free=!menu;if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key))e.preventDefault();const key=settings.input(e.key);if(key)keys[key]=true;if(e.repeat)return;if(free&&key==='t')talkToLocal();if(free&&key==='e')interact(!!nearestCar());if((free||menu===$('mapOverlay'))&&key==='m')toggleMap();if(free&&key==='v')setView();if(free&&key==='c')toggleCinema();if(free&&key==='r')tune(1);if(free&&key==='p')photo.open();if((free||menu===$('pauseOverlay'))&&key==='h')help.open();if(free&&key==='f'){if(autoRoute)cancelAuto('Auto drive cancelled');else if(!mapOpen)toggleMap()}if(e.key==='Escape'){if(!$('cityOverlay').classList.contains('hidden'))closeCities();else if(mapOpen)toggleMap();else pause()}});addEventListener('keyup',e=>keys[settings.input(e.key)]=false);addEventListener('blur',()=>{inputFocused=false;haltForSafety()});
addEventListener('focus',()=>{inputFocused=true;requireNeutral(padState)});
document.addEventListener('visibilitychange',()=>{if(document.hidden)haltForSafety()});document.addEventListener('app-pausing',haltForSafety);
addEventListener('gamepaddisconnected',e=>{if(e.gamepad?.index===padState.index){haltForSafety();toast('Controller disconnected · game paused')}});
// Pointer clicks on HUD buttons drop focus so WASD keeps driving; keyboard activation keeps focus.
document.addEventListener('click',e=>{const b=e.target instanceof Element&&e.target.closest('button');if(b&&e.detail>0&&!b.closest('.overlay,dialog'))b.blur()});
addEventListener('pointerdown',()=>document.body.classList.remove('pad-nav'));
let drag=null;canvas.addEventListener('pointerdown',e=>{if(!started||paused||mapOpen)return;drag={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId)});canvas.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;yaw-=(e.clientX-drag.x)*.006;pitch=Math.max(-.65,Math.min(.7,pitch+(e.clientY-drag.y)*.004*settings.lookY));drag={id:e.pointerId,x:e.clientX,y:e.clientY}});const release=()=>drag=null;canvas.addEventListener('pointerup',release);canvas.addEventListener('pointercancel',release);canvas.addEventListener('wheel',e=>{distance=Math.max(2.8,Math.min(12,distance+e.deltaY*.008))},{passive:true});
$('play').onclick=()=>{started=true;inputFocused=true;document.body.classList.add('playing');$('start').classList.add('hidden');$('play').blur();cameraSnap=true;const model=cars.find(c=>c.evId);if(model){player.x=model.x;player.y=model.y;interact();if(!firstPerson)setView()}if(soundOn)audioEngine.unlock().then(refreshSound);toast(isMobile?'Drag to look · left stick steers · GO / BRAKE drive':`${keyName('w')} / ${keyName('s')} drive · ${keyName('a')} / ${keyName('d')} steer · ${keyName('v')} view · ${keyName('m')} map`)};$('walkStart').onclick=()=>{
 started=true;inputFocused=true;document.body.classList.add('playing');$('start').classList.add('hidden');
 $('walkStart').blur();
 const point=walkStart(crowd.pedestrians,player,isBlocked);
 if(point){
  Object.assign(player,{x:point.x,y:point.y,heading:point.heading});
  yaw=point.heading-Math.PI;point.ped.until=phase+12;
  parkPlayerCarNear(player);
  if(soundOn)voice.prepareHello(point.ped.id);
 }
 cameraSnap=true;
 if(soundOn)audioEngine.unlock().then(refreshSound);
 toast(isMobile?'Walk up to a local to talk. Tap DRIVE near any car.':'Walk up to a local to talk. Press '+keyName('e')+' beside a car to take it.');
};
const viewHeld=bindView($('view'),setView,()=>!!vehicle);$('mapButton').onclick=toggleMap;$('closeMap').onclick=toggleMap;$('pause').onclick=pause;$('resume').onclick=pause;$('reset').onclick=()=>{found.clear();save();refresh();drawMap($('bigmap').getContext('2d'),800,650,true)};function teleport(point,heading,label){if(!point)return;if(autoRoute)cancelAuto();mapPreview=null;if(vehicle){driveFeel.resetCar(vehicle);vehicle.parked=true;vehicle.velocity=0;vehicle.steer=0;vehicle.root.visible=true;vehicle=null}touchReverse=false;$('gearTouch').textContent='D';Object.assign(player,{x:point.x,y:point.y,heading});yaw=heading-Math.PI;pitch=0;parkPlayerCarNear(point);cameraSnap=true;character.root.visible=!firstPerson;$('mode').textContent=firstPerson?'FIRST PERSON':'ON FOOT';toast(label)}$('home').onclick=()=>teleport(spawn,spawnHeading,'Back downtown');$('highwayButton').onclick=()=>{if(!highwayPoint){toast('A mapped highway access point is not available in this extract.');return}if(autoRoute)cancelAuto();mapPreview=null;const heading=Math.PI/2-highwayPoint.angle,laneOff=2.2/S,rx=highwayPoint.x-Math.cos(heading)*laneOff,ry=highwayPoint.y+Math.sin(heading)*laneOff;const point=!Geo.blocked(rx,ry)?{x:rx,y:ry}:Geo.safePoint(highwayPoint.x,highwayPoint.y);vehicle=vehicle||cars.find(c=>c.evId)||cars[0];if(!vehicle)return;startScenery();driveFeel.resetCar(vehicle);vehicle.parked=true;vehicle.velocity=0;vehicle.steer=0;touchReverse=false;$('gearTouch').textContent='D';vehicle.x=point.x;vehicle.y=point.y;vehicle.heading=heading;vehicle.root.position.set(point.x*S,.08,point.y*S);vehicle.root.rotation.y=heading;Object.assign(player,{x:point.x,y:point.y,heading});yaw=heading-Math.PI;pitch=0;cameraSnap=true;character.root.visible=false;$('mode').textContent='DRIVING';toast(config.highwayLabel+' · in your car')};$('highwayButton').textContent=config.highwayLabel;$('highwayButton').title='Jump to '+config.highwayLabel;$('fullscreen').onclick=()=>{if(document.fullscreenElement)document.exitFullscreen();else document.documentElement.requestFullscreen?.().catch(()=>toast('Open the game in your browser for full screen.'))};
function refreshSound(){$('sound').textContent=!soundOn?'Sound off':audioEngine.ready?'Sound on':'Enable sound';$('sound').setAttribute('aria-pressed',String(soundOn&&audioEngine.ready))}
$('sound').onclick=async()=>{if(soundOn&&!audioEngine.ready){await audioEngine.unlock()}else soundOn=!soundOn;audioEngine.setMuted(!soundOn);if(soundOn)await audioEngine.unlock();else voice.stop();writePreference('sound',soundOn?'on':'off');refreshSound()};refreshSound();
for(const event of ['pointerdown','keydown','touchend'])document.addEventListener(event,()=>{if(started&&soundOn&&!audioEngine.ready)audioEngine.unlock().then(refreshSound)},{passive:true});
$('mapViewToggle').onclick=()=>{mapStreet=!mapStreet;
 const title=mapStreet?'Street map':'Driving visualization';
 document.querySelector('.maphead h2').textContent=title;
 $('bigmap').setAttribute('aria-label',title);
 $('mapViewToggle').textContent=mapStreet?'Driving visualization':'Street map';drawMap($('bigmap').getContext('2d'),800,650,true)};
$('autoDestination').onchange=()=>{previewDrive();drawMap($('bigmap').getContext('2d'),800,650,true)};
function bindPedal(id,set){const el=$(id);el.onpointerdown=e=>{if(activeOverlay())return;el.setPointerCapture(e.pointerId);set(1);if(soundOn)audioEngine.unlock().then(refreshSound)};el.onpointerup=el.onpointercancel=el.onlostpointercapture=()=>set(0)}
bindPedal('boostTouch',v=>touchBoost=v);bindPedal('accelerateTouch',v=>touchThrottle=v);bindPedal('brakeTouch',v=>touchBrake=v);$('gearTouch').onclick=()=>{if(!vehicle)return;if(Math.abs(vehicle.velocity||0)>.3){toast('Stop before changing direction');return}touchReverse=!touchReverse;$('gearTouch').textContent=touchReverse?'R':'D'};
let stickPointer=null;const stick=$('joystick');function stickMove(e){if(stickPointer!==e.pointerId)return;let r=stick.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2,d=Math.hypot(x,y);if(d>36){x=x/d*36;y=y/d*36}joy={x:x/36,y:y/36};stick.firstChild.style.transform=`translate(${x}px,${y}px)`}stick.onpointerdown=e=>{stickPointer=e.pointerId;stick.setPointerCapture(stickPointer);stickMove(e)};stick.onpointermove=stickMove;stick.onpointerup=stick.onpointercancel=stick.onlostpointercapture=()=>{stickPointer=null;joy={x:0,y:0};stick.firstChild.style.transform=''};$('runTouch').onpointerdown=e=>{e.currentTarget.setPointerCapture(e.pointerId);touchRun=true};$('runTouch').onpointerup=$('runTouch').onpointercancel=$('runTouch').onlostpointercapture=()=>touchRun=false;$('interactTouch').onclick=()=>interact(true);
function displayState(){return{units:settings.prefs.units,player,cars:cars.filter(c=>c!==vehicle),people:crowd.pedestrians.filter(p=>!p.knocked&&p.c.root.visible),Geo,places,found,route:autoRoute||mapPreview,speed:vehicle?.velocity||0,assist:!!autoRoute,road:$('district').textContent,police:cars.filter(c=>c.police)}}
function drawMap(c,w,h,big=false){const state=displayState();
 if(big){
  const panel=$('terrainPanel');
  panel.hidden=!mapStreet||!Geo.elevation;
  if(!panel.hidden)updateTerrainPanel(panel,Geo,player,state.route,state.units);
 }
 if(big&&!mapStreet)drawDrivingDisplay(c,w,h,state);else drawNavigation(c,w,h,{...state,full:big})}
function update(dt){phase+=dt;elapsed+=dt;let forward=(keys.w||keys.arrowup?1:0)-(keys.s||keys.arrowdown?1:0)-joy.y,side=(keys.d?1:0)-(keys.a?1:0)+joy.x;if(vehicle)forward=mergeAxis(forward,touchThrottle*(touchReverse?-1:1));const pf=padFrame;padLookHold=Math.max(0,padLookHold-dt);if(pf.driveInput){side=mergeAxis(side,pf.move.x);forward=mergeAxis(forward,vehicle?pf.throttle-pf.reverse:-pf.move.y)}const padBrake=vehicle?Math.max(pf.brake,touchBrake,keys[' ']?1:0):0;const boostRequested=!!vehicle&&!vehicle.destroyed&&(pf.move.y<-.78||keys.shift||touchBoost>0)&&padBrake<.05&&forward>=0&&(vehicle.velocity||0)>-.1;let boosting=false;if(vehicle){vehicle.boostCharge??=1;if(!boostRequested)vehicle.boostLock=false;if(boostRequested&&!vehicle.boostLock&&vehicle.boostCharge>0){boosting=true;vehicle.boostCharge=Math.max(0,vehicle.boostCharge-dt/2.8);if(!vehicle.boostCharge)vehicle.boostLock=true;forward=1}else vehicle.boostCharge=Math.min(1,vehicle.boostCharge+dt/9);}const turn=(keys.arrowleft?1:0)-(keys.arrowright?1:0);yaw+=turn*dt*1.6;let moving=false,running=!!keys.shift||touchRun||pf.sprint;
 if(vehicle){let v=vehicle;const before=v.velocity||0;
  if(autoRoute&&(Math.abs(forward)>.05||Math.abs(side)>.05||padBrake>.02||pf.driveInput))cancelAuto('Auto drive cancelled · manual control');
  if(autoRoute){
   while(autoRoute.index<autoRoute.points.length&&Math.hypot(autoRoute.points[autoRoute.index].x-player.x,autoRoute.points[autoRoute.index].y-player.y)<.35)autoRoute.index++;
   if(autoRoute.index>=autoRoute.points.length){v.velocity=0;cancelAuto(autoRoute.walk?'Road ends here · '+formatDistance(autoRoute.walk,settings.prefs.units)+' to landmark':'Arrived near your destination');}
   else{
    const motion=assistedMotion(autoRoute,player,before,dt);
    v.heading=motion.heading;v.steer=0;
    moving=move(motion.x,motion.y,.85);
    v.velocity=moving?motion.velocity:0;
    if(!moving&&dt>0){
     autoRoute.blockedTime+=dt;
     if(autoRoute.blockedTime>.75&&!autoRoute.tried){autoRoute.tried=true;bypassObstacle(autoRoute,player,isBlocked,Geo.nearestRoad)}
     if(autoRoute.blockedTime>3)cancelAuto('Auto drive stopped · road is blocked');
    }else if(moving){autoRoute.blockedTime=0;autoRoute.tried=false}
   }
   v.drive={speed:v.velocity||0,acceleration:dt?((v.velocity||0)-before)/dt:0,lateral:0,impact:0,collision:null,braking:v.velocity<before-.001,reversing:false,auto:true};
  }else{
   // Manual driving runs the swept-box bicycle model in driving.js. Leaving a 27 m/s road eases the cap down rather than snapping speed.
   const roadMax=(currentRoadType==='motorway'||currentRoadType==='motorway_link'||currentRoadType==='trunk')?27:18,cap=speedLimit(v,roadMax,boosting,dt);
   const brake=padBrake>.02?padBrake:0,throttle=brake?0:forward,r=playerDriving.step(v,{throttle,steer:side,brake,maxSpeed:cap,boost:boosting,wet:city.wet},dt,cars);
   player.x=v.x;player.y=v.y;moving=r.travel>.0001;
   v.drive={speed:v.velocity,acceleration:r.acceleration,lateral:r.lateral,impact:r.impact,impactDirection:r.impactDirection,collision:r.collision,braking:brake>0||throttle<0&&v.velocity>.05||throttle>0&&v.velocity<-.05,reversing:v.velocity<-.05,auto:false};
   if(r.impact>SHAKE_HIT){driveFeel.impact(r.impact);audioEngine.event('impact',r.impact)}
   if(r.impact>=HARD_HIT&&elapsed-lastHardHit>1.5){lastHardHit=elapsed;toast('Hard hit · '+(r.collision==='boundary'?'blocked':r.collision||'obstacle')+' · '+settings.speed(r.impact))}
  }
  v.x=player.x;v.y=player.y;player.heading=v.heading;v.root.userData.updateWheels?.(v.velocity||0,v.steer||0,dt);driveFeel.updateCar(v,dt);if(!drag&&padLookHold<=0)yaw+=Math.atan2(Math.sin(v.heading-Math.PI-yaw),Math.cos(v.heading-Math.PI-yaw))*(1-Math.exp(-(firstPerson?12:3.5)*dt));setText($('speed'),settings.speed(v.velocity));
 }

 else{let len=Math.max(1,Math.hypot(forward,side)),dx=(-Math.sin(yaw)*forward+Math.cos(yaw)*side)/len,dz=(-Math.cos(yaw)*forward-Math.sin(yaw)*side)/len;if(Math.hypot(dx,dz)>.1){let speed=(running?5.8:2.0)*dt*1.5;moving=move(dx*speed,dz*speed);player.heading=Math.atan2(dx,dz)}setText($('speed'),running&&moving?'RUNNING':moving?'WALKING':'EXPLORING')}
 character.root.position.set(player.x*S,.08,player.y*S);character.root.rotation.y=player.heading;character.update(phase,moving,running);
 extrasContext.garage.update(phase);
 const tier=extrasContext.quality;fleet(player,tier,dt,vehicle,offscreen);signals(player,phase,tier);
 updateTraffic(Geo,cars,player,vehicle,dt,crowd.pedestrians,phase,honk);for(let c of cars){c.root.position.set(c.x*S,.08,c.y*S);c.root.rotation.y=c.heading}
 updateWalkers(crowd.pedestrians,player,dt,tier);
 crowd.update(phase,dt,player,cars,vehicle,0,tier);const humanImpact=pedestrianPhysics.update(dt,vehicle,crowd.pedestrians,player);if(humanImpact){driveFeel.impact(humanImpact*.4);audioEngine.event('impact',humanImpact*.5)}
 let nearestMovingSq=10000;
 for(const c of cars){
  if(c===vehicle||c.parked)continue;
  const dx=(c.x-player.x)*S,dz=(c.y-player.y)*S;
  nearestMovingSq=Math.min(nearestMovingSq,dx*dx+dz*dz);
 }
 const trafficNear=Math.sqrt(nearestMovingSq);
 audioEngine.update({speed:vehicle?.velocity||0,throttle:forward,brake:padBrake>.02?padBrake:0,acceleration:vehicle?.drive?.acceleration||0,lateral:vehicle?.drive?.lateral||0,driving:!!vehicle,walking:!vehicle&&moving,running,x:player.x,y:player.y,nearTraffic:Math.max(0,1-trafficNear/35),inside:firstPerson&&!!vehicle,quality:extrasContext.quality,hour:extrasContext.extras?.state.hour,roadType:currentRoadType,rough:roughSurface,electric:!!vehicle?.evId,dt});
 nearest=null;for(const p of places){let d=Math.hypot(player.x-p.x,player.y-p.y);p.marker.rotation.y=phase;p.marker.position.y=2.7+Math.sin(phase*2)*.15;if(d<28){nearest=p;if(!found.has(p.name)){found.add(p.name);save();refresh();toast(discoveryNotice(config,found,p.name))}}}
 uiTimer+=dt;encounterTimer+=dt;
 const refreshHUD=uiTimer>.18;
 // Check walking distance between HUD refreshes. Keep speculative audio at its existing cadence.
 if(refreshHUD||(!vehicle&&encounterTimer>=.05)){
  encounterTimer=0;greet(refreshHUD);
 }
 if(refreshHUD){uiTimer=0;settings.captions(cars,vehicle,player,S);document.body.classList.toggle('driving',!!vehicle);document.body.classList.toggle('first-person',!!vehicle&&firstPerson);
  setText($('boostStatus'),boosting?'BOOST ACTIVE':(vehicle?.boostCharge??1)>.95?'BOOST READY':'BOOST RECHARGING');$('boostCharge').value=vehicle?.boostCharge??1;setText($('interactTouch'),vehicle?'EXIT':'DRIVE');
  let nearbyRoad=Geo.nearestRoad(player.x,player.y,true),near=Geo.nearestRoad(player.x,player.y,true,true);currentRoadType=nearbyRoad.r?.type||'';roughSurface=nearbyRoad.distance>(nearbyRoad.r?.width||0)/2;setText($('district'),near.r?.name||config.name.toUpperCase());
  if(autoRoute){
   setText($('routeCue'),routeCue(autoRoute,player,settings.prefs.units));
   $('routeCue').hidden=false;
  }
  const c=nearestCar();$('prompt').style.display=vehicle||c||nearest?'block':'none';setText($('prompt'),keyName('e')+' · '+(vehicle?'Step out':c?'Take '+(c.model||'car'):nearest?.name||''));if(!(vehicle&&firstPerson)&&!document.body.classList.contains('cinematic'))drawMap(mini,176,148);
  if(!extrasContext.extras)setText($('time'),new Date().toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}));
 }
}
let lookingBack=false;
function positionCamera(dt){
 const rear=!!(vehicle&&!mapOpen&&(keys.q||padFrame.lookBack||viewHeld()));
 if(rear!==lookingBack){cameraSnap=true;lookingBack=rear}
 const orbit=rear?vehicle.heading:yaw;
 driveFeel.begin();const chaseExtra=driveFeel.chase(dt,{driving:!!vehicle,thirdPerson:!firstPerson,speed:vehicle?.velocity||0,snap:cameraSnap});
 const seat=firstPerson&&vehicle&&!rear?driverView(vehicle,camera.aspect):null;
 if(vehicle)vehicle.root.visible=!firstPerson;
 const px=player.x*S,pz=player.y*S;
 target.set(px,1.45,pz);
 if(firstPerson){
  character.root.visible=false;
  const offset=seat?.side||0,heading=vehicle?.heading||0;
  camera.position.set(px+Math.cos(heading)*offset,seat?.height||(vehicle?1.25:1.75),pz-Math.sin(heading)*offset);
  const drop=seat?Math.tan(seat.down+pitch*.8)*10:Math.sin(pitch)*8;
  camera.lookAt(camera.position.x-Math.sin(orbit)*10,camera.position.y-drop,camera.position.z-Math.cos(orbit)*10);
 }else{let dist=vehicle?Math.max(6.2+Math.max(0,1-camera.aspect)*8,distance)+chaseExtra:distance,shoulder=vehicle?0:.4;desired.set(px+Math.sin(orbit)*dist+Math.cos(orbit)*shoulder,Math.max(.85,2.15+pitch*2+(vehicle?.3:0)),pz+Math.cos(orbit)*dist-Math.sin(orbit)*shoulder);direction.copy(desired).sub(target);let len=direction.length();if(len>.01){direction.divideScalar(len);const hit=wallDistance(target,direction,len);if(hit<len)desired.copy(target).addScaledVector(direction,Math.max(.7,hit-.35))}desired.y=Math.max(.7,desired.y);if(cameraSnap){camera.position.copy(desired);cameraSnap=false}else{camera.position.lerp(desired,driveFeel.follow(dt,!!vehicle));camera.position.y=Math.max(.7,camera.position.y)}camera.lookAt(target.x,target.y-pitch*10,target.z)}sun.position.set(px-65,90,pz-45);sun.target.position.set(px,0,pz);driveFeel.end(dt);
 const darkness=extrasContext.extras?.darkness??0;
 cockpit.update(seat?{displayState,seat,dt,heading:vehicle.heading,steer:vehicle.steer||0,reverse:vehicle.velocity<-.05||touchReverse,
  darkness,night:darkness>.5,time:$('time').textContent,quality:extrasContext.quality}:null);
}
function menuFocusables(menu){return [...menu.querySelectorAll('button,select,input,summary,a[href]')].filter(el=>!el.disabled&&el.getClientRects().length)}
function focusMenu(el){if(!el)return;document.body.classList.add('pad-nav');el.focus({preventScroll:false,focusVisible:true});el.scrollIntoView?.({block:'nearest'})}
function navigateMenu(menu,p){const items=menuFocusables(menu),cur=items.indexOf(document.activeElement);
 if(menu===help.dialog&&(p.back||p.pause)){help.close();return}
 if(p.back){if(menu.id==='cityOverlay')closeCities();else if(menu.id==='mapOverlay')toggleMap();else if(menu.id==='pauseOverlay')pause();return}
 if(p.map&&menu.id==='mapOverlay'){toggleMap();return}
 if(p.pause&&menu.id==='pauseOverlay'){pause();return}
 const el=items[cur];
 if(el?.type==='range'&&(p.left||p.right)){
  el.value=Number(el.value)+(p.right?5:-5);el.dispatchEvent(new Event('input',{bubbles:true}));return;
 }
 if(el?.tagName==='SELECT'&&(p.left||p.right)){const n=el.options.length;if(n){el.selectedIndex=(el.selectedIndex+(p.right?1:n-1))%n;el.dispatchEvent(new Event('change',{bubbles:true}))}return}
 if(p.up||p.down||p.left||p.right){focusMenu(cur<0?items[0]:items[(cur+(p.down||p.right?1:items.length-1))%items.length]);return}
 if(p.confirm){if(cur<0){if(menu.id==='start'&&!$('play').disabled)$('play').click();else focusMenu(items[0])}else if(el.tagName==='SELECT')focusMenu(items[(cur+1)%items.length]);else el.click()}}
function updatePadStatus(){const key=padFrame.status+'|'+padFrame.id;if(key===padStatusKey)return;padStatusKey=key;const name=padFrame.id.split('(')[0].trim().slice(0,40)||'Controller';
 const text=padFrame.status==='active'?name+' connected · standard mapping':padFrame.status==='unsupported'?name+' uses a non-standard mapping and is not supported. Try another browser or controller mode.':'No controller detected · connect one and press a button';
 $('padStatus').textContent=text;$('padHint').textContent=padFrame.status==='none'?'Controller: connect and press a button · A / ✕ start · D-pad menus':text;$('padHint').classList.toggle('pad-warn',padFrame.status==='unsupported');$('padStatus').classList.toggle('pad-warn',padFrame.status==='unsupported');
 if(padFrame.status==='unsupported'&&padWarned!==padFrame.id){padWarned=padFrame.id;toast('Controller not supported: non-standard mapping')}}
function pollPad(dt){const menu=activeOverlay();if(menu!==padMenu){padMenu=menu;requireNeutral(padState)}
 padFrame=readPad(padState,getPads(),{speed:vehicle?.velocity||0});
 if(padFrame.disconnected){haltForSafety();toast('Controller disconnected · game paused')}else if(padFrame.connected)toast('Controller connected · Menu / Options pauses · A / ✕ interacts');
 updatePadStatus();if(document.hidden||!inputFocused||padFrame.status!=='active')return;
 const p=padFrame.pressed;
 if(conversation.active){conversation.pad(padFrame);return}
 if(photo.active){photo.pad(padFrame,dt);return}
 if(menu){navigateMenu(menu,p);padFrame=readPad(createPadState(),[]);return}
 if(p.photo){photo.open();return}if(p.up){help.open();return}if(p.down)toggleCinema();
 if(p.pause){pause();return}if(p.map){toggleMap();return}if(p.view)setView();if(p.back)interact(true);else if(p.confirm)interact();
 if(p.left||p.right)tune(p.right?1:-1);
 const l=padFrame.look;if(l.x||l.y){yaw-=l.x*2.6*dt;pitch=Math.max(-.65,Math.min(.7,pitch+l.y*1.5*dt*settings.lookY));padLookHold=1.5}}
const gl=renderer.getContext();
let ready=false;

function waitForFirstFrameRestore(){
 // Three.js restores its GPU state before the next animation frame.
 canvas.addEventListener('webglcontextrestored',()=>requestAnimationFrame(firstFrame),{once:true});
 window.offerStartupRetry?.('Restoring the 3D view. You can wait or retry.');
}

function frame(t){
 const live=!!last&&started&&!document.hidden&&inputFocused&&!photo.active&&!conversation.active&&!help.active&&$('cityOverlay').classList.contains('hidden');
 settings.frame(t-last,live&&!paused&&!mapOpen,live&&(paused||mapOpen));
 let dt=last?Math.max(0,Math.min((t-last)/1000,.05)):.016;last=t;pollPad(dt);
 if(conversation.active){audioEngine.setActive(inputFocused&&!document.hidden);showSpeaker(dt);presentation.render(t/1000);requestAnimationFrame(ready?frame:firstFrame);return}
 if(photo.active||help.active){audioEngine.setActive(false);if(photo.active)photo.frame(dt);requestAnimationFrame(ready?frame:firstFrame);return}
 audioEngine.setActive(started&&!paused&&!mapOpen&&inputFocused&&!document.hidden&&$('cityOverlay').classList.contains('hidden'));if(mapOpen&&t-mapDrawTime>150){mapDrawTime=t;drawMap($('bigmap').getContext('2d'),800,650,true)};if(started&&!paused&&!mapOpen&&$('cityOverlay').classList.contains('hidden'))update(dt);else if(!started){character.root.position.set(player.x*S,.08,player.y*S);character.root.rotation.y=player.heading;character.update(t/1000,false,false)}
 if(!paused||!ready){positionCamera(dt);presentation.render(t/1000,ready)}
 if(!ready){
  // Rendering can return normally when the canvas loses its context.
  if(gl.isContextLost()){waitForFirstFrameRestore();return}
  $('walkStart').disabled=false;
  $('play').disabled=false;
  $('play').innerHTML=`Start driving <span>↗</span>`;
  settings.intro();
  if(activeOverlay()===$('start')&&document.body.classList.contains('pad-nav'))focusMenu($('play'));
  canvas.dataset.ready='true';
  ready=true;
 }
 requestAnimationFrame(frame);
}
const extrasContext={Geo,scene,sun,toast,S,places,config,presentation,lampHeadMat:city.lampHeadMat,player,cars,crowd,city,playerDriving,audio:audioEngine,teleport,closeMap(){if(mapOpen){document.activeElement?.blur();toggleMap()}},settings,get cockpit(){return !!vehicle&&firstPerson&&!lookingBack&&!photo.active},get quality(){return settings.tier},get vehicle(){return vehicle},get autoDriving(){return !!autoRoute},cancelAuto,get started(){return started},get paused(){return paused||photo.active||help.active||conversation.active},get mapOpen(){return mapOpen}};
extrasContext.garage=createGarage(extrasContext);
bindEVSelector(cars.find(c=>c.evId),city,settings,toast);
fleet(player,extrasContext.quality,0);signals(player,0,extrasContext.quality);
extrasContext.extras=initExtras(extrasContext);
function firstFrame(t){
 try{
  if(gl.isContextLost()){waitForFirstFrameRestore();return}
  frame(t);
 }catch(error){
  if(gl.isContextLost()){waitForFirstFrameRestore();return}
  console.error(error);
  window.failStartup('The first 3D frame couldn’t render. Try loading the game again.');
 }
}
requestAnimationFrame(firstFrame);

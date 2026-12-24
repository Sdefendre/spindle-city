// Day-night coastal lighting, Taunton River / Mount Hope Bay water shader,
// GPS route line, and courier jobs with cash (shared with missions.js).
// Self-contained: play3d.js passes in a context object and this module hooks
// the presentation render call, so it needs no other changes to the game loop.
// Map coordinates are 1.5 units per metre; world = map * S.
import {weatherAt,stepWeather,visibility,makeRain} from './weather.js';
import {solarCycle} from './sky.js';
import {planRoadRoute} from './route-planner.js';
import {setText} from './hud.js';

export function initExtras(g){
 const {Geo,scene,sun,T,toast,S,places}=g,$=id=>document.getElementById(id);
 const KEY='spindle-extras-v1:'+g.config.id;
 // Default to crisp afternoon New England coastal sunlight (15:15) for sculpted shadows & bright granite.
 let st={cash:0,hour:15.25,jobs:0};
 try{Object.assign(st,JSON.parse(localStorage.getItem(KEY)||'{}'))}catch{}
 const gy=(x,z)=>Geo.groundY?Geo.groundY(x,z):0;
 const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(st))}catch{}};
 const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

 // ---- Cash and GPS share the objective column.
 const chip=document.createElement('div');chip.id='extrasHud';
 $('objectives').append(chip);

 // ---- Tune directional sun shadow frustum & bias to eliminate acne and peter-panning
 if(sun.shadow){
  sun.shadow.camera.left=-76;
  sun.shadow.camera.right=76;
  sun.shadow.camera.top=76;
  sun.shadow.camera.bottom=-76;
  sun.shadow.camera.near=10;
  sun.shadow.camera.far=290;
  sun.shadow.bias=-0.00022;
  sun.shadow.normalBias=0.035;
  sun.shadow.camera.updateProjectionMatrix();
 }

 // ---- Upgrade Taunton River / Mount Hope Bay water mesh with animated coastal water shader
 const waterUniforms={
  uTime:{value:0},uRain:{value:0},
  uSunDir:{value:new T.Vector3(-0.5,0.6,-0.6).normalize()},
  uSunColor:{value:new T.Color('#fff2d6')},
  uSkyColor:{value:new T.Color('#8ab8df')},
  uHorizonColor:{value:new T.Color('#d2e1ec')},
  uFogColor:{value:new T.Color('#b8cad8')},
  uFogNear:{value:220},
  uFogFar:{value:980},
  uDay:{value:1},
 };

 function upgradeCoastalWater(){
  const waterMat=new T.ShaderMaterial({
   uniforms:waterUniforms,
   side:T.DoubleSide,
   transparent:false,
   depthWrite:true,
   vertexShader:`
    varying vec3 vWorldPos;
    void main(){
     vec4 wp=modelMatrix*vec4(position,1.0);
     vWorldPos=wp.xyz;
     gl_Position=projectionMatrix*viewMatrix*wp;
    }
   `,
   fragmentShader:`
    varying vec3 vWorldPos;
    uniform float uTime,uFogNear,uFogFar,uDay;
    uniform float uRain;
    uniform vec3 uSunDir,uSunColor,uSkyColor,uHorizonColor,uFogColor;

    float wHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
    float wNoise(vec2 p){
     vec2 i=floor(p),f=fract(p);
     f=f*f*(3.0-2.0*f);
     return mix(
      mix(wHash(i),wHash(i+vec2(1.0,0.0)),f.x),
      mix(wHash(i+vec2(0.0,1.0)),wHash(i+vec2(1.0,1.0)),f.x),
      f.y
     );
    }

    float waveHeight(vec2 p,float t){
     float w=0.0;
     w+=sin(p.x*0.24+p.y*0.11+t*1.15)*0.34;
     w+=sin(p.x*-0.16+p.y*0.29-t*0.92)*0.26;
     w+=sin(p.x*0.58-p.y*0.44+t*1.68)*0.14;
     w+=(wNoise(p*0.42+vec2(t*0.32,-t*0.22))-0.5)*0.36;
     w+=(wNoise(p*1.35+vec2(-t*0.58,t*0.46))-0.5)*0.16;
     return w;
    }

    void main(){
     vec2 p=vWorldPos.xz;
     float t=uTime;
     vec3 toCam=cameraPosition-vWorldPos;
     float dist=length(toCam);
     vec3 V=toCam/max(dist,1e-4);

     float eps=0.35;
     float h0=waveHeight(p,t);
     float hx=waveHeight(p+vec2(eps,0.0),t);
     float hz=waveHeight(p+vec2(0.0,eps),t);
     float detailFade=mix(1.0,0.22,smoothstep(40.0,420.0,dist));
     float slopeScale=0.14*detailFade;
     vec3 N=normalize(vec3((h0-hx)/eps*slopeScale,1.0,(h0-hz)/eps*slopeScale));

     if(uRain>0.01&&dist<65.0){
      vec2 cell=p*1.8;
      float phase=fract(t*1.75+wHash(floor(cell)));
      vec2 offset=fract(cell)-.5;
      float ring=length(offset)-phase*.46;
      float ripple=sin(ring*74.)*(1.-smoothstep(.0,.09,abs(ring)))*(1.-phase);
      N=normalize(N+vec3(offset.x,0.,offset.y)*ripple*uRain*(1.-smoothstep(18.,65.,dist)));
     }
     float NdotV=max(dot(N,V),0.001);
     float fresnel=0.025+0.975*pow(1.0-NdotV,4.6);

     // Depth-tinted New England coastal Atlantic water palette (Mount Hope Bay / Taunton River)
     float depthVar=wNoise(p*0.012);
     vec3 deepWater=mix(vec3(0.012,0.032,0.055),vec3(0.032,0.105,0.145),uDay);
     vec3 coastalTeal=mix(vec3(0.022,0.055,0.082),vec3(0.068,0.185,0.225),uDay);
     vec3 waterBase=mix(deepWater,coastalTeal,depthVar*0.75+0.25*NdotV);

     // Sky & horizon reflection
     vec3 R=reflect(-V,N);
     float skyElev=clamp(R.y*1.45,0.0,1.0);
     vec3 skyRefl=mix(uHorizonColor,uSkyColor,pow(skyElev,0.65));

     // Dual-lobe sun specular sparkle across wavelets
     vec3 L=normalize(uSunDir);
     vec3 H=normalize(L+V);
     float NdotH=max(dot(N,H),0.0);
     float specTight=pow(NdotH,220.0)*2.4;
     float specBroad=pow(NdotH,28.0)*0.24;
     float sunVis=smoothstep(0.02,0.22,L.y);
     vec3 sunSpec=uSunColor*(specTight+specBroad)*sunVis*(0.35+0.65*uDay);

     // Subtle wind-driven foam wisps on wave crests
     float crest=smoothstep(0.56,0.92,h0+wNoise(p*0.85+t*0.4)*0.35);
     float foamMask=crest*0.06*detailFade;
     vec3 foamCol=mix(vec3(0.24,0.30,0.38),vec3(0.86,0.91,0.94),uDay);

     vec3 col=mix(waterBase,skyRefl,clamp(fresnel*0.86+0.08,0.0,0.94));
     col+=sunSpec;
     col=mix(col,foamCol,foamMask);

     // Seamless coastal horizon fog blend
     float fogFactor=smoothstep(uFogNear,uFogFar,dist);
     col=mix(col,uFogColor,clamp(fogFactor,0.0,1.0));
     gl_FragColor=vec4(col,1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }
   `,
  });

  scene.traverse(obj=>{
   if(!obj.isMesh||!obj.material||Array.isArray(obj.material))return;
   if(obj.material.userData.coastalWater){
    obj.material=waterMat;
    obj.receiveShadow=false;
   }
  });
 }
 upgradeCoastalWater();

 // ---- Day & night: physically grounded New England coastal light & atmosphere
 const hemiLights=scene.children.filter(o=>o.isHemisphereLight);
 const ambLights=scene.children.filter(o=>o.isAmbientLight).map(o=>({o,base:o.intensity}));
 const base={
  mist:new T.Color('#99a9b6'),
  moon:new T.Color('#93b7ef'),
  daySun:new T.Color('#fff5e4'),
  goldenSun:new T.Color('#ffa052'),
  daySky:new T.Color('#b6d8f8'),
  goldenSky:new T.Color('#ecc298'),
  nightSky:new T.Color('#50638c'),
  dayGround:new T.Color('#6a6357'),
  nightGround:new T.Color('#101520'),
  dayFog:new T.Color('#b9cde0'),
  goldenFog:new T.Color('#d8bea4'),
  nightFog:new T.Color('#202f4a'),
  dayHorizon:new T.Color('#dce8f2'),
  goldenHorizon:new T.Color('#f0c8a0'),
 };
 const solar={},tmpSunDir=new T.Vector3();
 const tmpHorizon=new T.Color();
 const tmpSkyRefl=new T.Color();

 // Soft-feathered automotive headlight beam at night
 const lamp=new T.SpotLight('#fff2d8',0,56,.46,.68,1.75);lamp.castShadow=false;scene.add(lamp,lamp.target);

 const override=new URLSearchParams(location.search).get('weather'),rain=makeRain(scene);
 const weather=stepWeather(null,weatherAt(st.hour,override));
 function applySky(dt=0){
  if(dt)stepWeather(weather,weatherAt(st.hour,override),dt);
  const {cloud,fog,wet}=weather;
  g.city.wet=wet;
  rain(dt,weather.rain,g.quality,g.cockpit);
  const road=g.city.roadMaterial;
  if(road){road.roughness=.86-.61*wet;road.normalScale.setScalar(.72-.45*wet)}
  const {x,y,z,day,low,intensity,exposure}=solarCycle(st.hour,solar),night=1-day;
  const sky=g.city.sky;
  sky.cover.value=cloud;
  sky.sunPath.value.set(x,y,z);sky.day.value=day;sky.gold.value=low*(1-night*night);
  tmpSunDir.copy(sky.sunPath.value);
  if(y<0)tmpSunDir.negate();

  // Texel-snapped sun target keeps directional shadows rock-solid while driving
  const tx=Math.round(sun.target.position.x*4)/4;
  const ty=sun.target.position.y;
  const tz=Math.round(sun.target.position.z*4)/4;
  sun.target.position.set(tx,ty,tz);
  sun.position.set(tx+tmpSunDir.x*125,ty+tmpSunDir.y*125,tz+tmpSunDir.z*125);

  sun.intensity=intensity*(1-.89*cloud);
  sun.color.copy(base.daySun).lerp(base.goldenSun,low).lerp(base.moon,night);

  for(const h of hemiLights){
   h.color.copy(base.daySky).lerp(base.goldenSky,low*0.48*day).lerp(base.nightSky,night);
   h.groundColor.copy(base.dayGround).lerp(base.nightGround,night);
   h.color.lerp(base.mist,cloud*.55*day);
   h.intensity=.46+(.26+.48*cloud)*day;
  }
  for(const l of ambLights)l.o.intensity=l.base*(0.18+0.82*day);

  scene.environmentIntensity=0.66*(0.14+0.86*day);
  g.city.glass.emissiveIntensity=night;

  if(scene.fog){
   scene.fog.color.copy(base.dayFog).lerp(base.goldenFog,low*.88).lerp(base.nightFog,night);
   scene.fog.color.lerp(base.mist,cloud*day);
   sky.horizon.value.copy(scene.fog.color);
   visibility(scene.fog,g.city.camera.far,day,fog);
  }

  tmpHorizon.copy(base.dayHorizon).lerp(base.goldenHorizon,low*0.58*day).lerp(base.nightFog,night);
  tmpSkyRefl.copy(base.daySky).lerp(base.goldenSky,low*0.40*day).lerp(base.nightSky,night);

  tmpHorizon.lerp(scene.fog.color,cloud);
  tmpSkyRefl.lerp(scene.fog.color,cloud*.83);
  waterUniforms.uSunDir.value.copy(tmpSunDir);
  waterUniforms.uSunColor.value.copy(sun.color).multiplyScalar(1-.96*cloud);
  waterUniforms.uSkyColor.value.copy(tmpSkyRefl);
  waterUniforms.uHorizonColor.value.copy(tmpHorizon);
  if(scene.fog){
   waterUniforms.uFogColor.value.copy(scene.fog.color);
   waterUniforms.uFogNear.value=scene.fog.near;
   waterUniforms.uFogFar.value=scene.fog.far;
  }
  waterUniforms.uDay.value=day;
  waterUniforms.uRain.value=weather.rain;

  g.presentation.setNight?.(night);
  g.presentation.setAtmosphere?.({
   fogColor:scene.fog?.color,
   horizonColor:tmpHorizon,
   sunColor:sun.color,
   sunDir:tmpSunDir,
   exposure,
   dayFactor:day,
   gold:sky.gold.value*(1-cloud),
  });
  if(g.lampHeadMat)g.lampHeadMat.emissiveIntensity=0.2+2.8*night;

  const v=g.vehicle;
  const beam=Math.max(night,weather.rain*.46,fog*.55);
  // Keep the desktop Auto shader's light count fixed even at lower tiers.
  lamp.visible=g.settings.spotlight;
  lamp.intensity=g.quality==='high'&&v&&beam>.01?1850*beam:0;
  const {pose,beam:roadBeam}=g.city.vehicleLight;
  if(v)pose.set(v.x*S,v.y*S,Math.sin(v.heading),Math.cos(v.heading));
  roadBeam.set(v&&!v.destroyed&&!lamp.intensity?beam:0,
   v&&!v.destroyed?wet*beam*(v.drive?.braking?1:.27):0);
  if(v&&lamp.intensity){
   const fx=Math.sin(v.heading),fz=Math.cos(v.heading),gh=gy(v.x*S,v.y*S);
   lamp.position.set(v.x*S+fx*2.4,.92+gh,v.y*S+fz*2.4);
   lamp.target.position.set(v.x*S+fx*19,gh-.25,v.y*S+fz*19);
  }
  const h=Math.floor(st.hour),m=Math.floor((st.hour-h)*60);
  setText($('time'),String(h).padStart(2,'0')+':'+String(m).padStart(2,'0'));
  setText($('clockCity'),g.config.name.toUpperCase()+' · '+(day<.15?'NIGHT':low>.45?(st.hour<12?'SUNRISE':'GOLDEN HOUR'):'DAYLIGHT')+' · '+weather.name.toUpperCase());
 }

 // ---- GPS: a route line on the road to the current target
 let target=null,route=null,routeTimer=0,gpsIndex=-1;
 const ribbon=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({color:'#c4f678',transparent:true,opacity:.6,depthWrite:false,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3}));
 ribbon.frustumCulled=false;ribbon.renderOrder=2;scene.add(ribbon);
 function drawRoute(){
  const pts=route?route.points:[],pos=[];
  for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1,nx=-dy/len*.7,ny=dx/len*.7;
   const q=[[a.x+nx,a.y+ny],[a.x-nx,a.y-ny],[b.x+nx,b.y+ny],[b.x-nx,b.y-ny]].map(p=>[p[0]*S,.17+gy(p[0]*S,p[1]*S),p[1]*S]);
   pos.push(...q[0],...q[1],...q[2],...q[1],...q[3],...q[2])}
  ribbon.geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));ribbon.visible=pos.length>0;
 }
 // sticky targets (mission objectives) stay until their owner clears them; others clear on arrival.
 function setTarget(point,label,opts={}){target=point?{x:point.x,y:point.y,label,sticky:!!opts.sticky,onArrive:opts.onArrive}:null;route=null;routeTimer=2;
  // plan straight away so the map shows the route even while the game is paused behind it
  if(target)try{route=planRoadRoute(Geo,g.player,target)}catch{}drawRoute()}
 function updateRoute(dt){
  if(!target)return;routeTimer-=dt;if(routeTimer>0)return;routeTimer=2;
  route=planRoadRoute(Geo,g.player,target);drawRoute();
 }

 // ---- courier jobs: drive into the orange beacon, then to the drop-off
 const beacon=color=>{const m=new T.Mesh(new T.CylinderGeometry(3.2,3.2,34,24,1,true),new T.MeshBasicMaterial({color,transparent:true,opacity:.3,depthWrite:false,side:T.DoubleSide}));m.visible=false;scene.add(m);return m};
 const pickupMesh=beacon('#ff9d3c'),dropMesh=beacon('#c4f678');let offer=null,job=null,jobsEnabled=true;
 const place=(mesh,p)=>{mesh.position.set(p.x*S,17+gy(p.x*S,p.y*S),p.y*S);mesh.visible=true};
 function roadPoint(from,min,max){
  for(let i=0;i<60;i++){const r=Geo.driving[Math.floor(Math.random()*Geo.driving.length)],p=Geo.routePoint(r,Math.random()*400),d=dist(p,from);
   if(d>min&&d<max&&!Geo.blocked(p.x,p.y))return{x:p.x,y:p.y}}
  return null;
 }
 function newOffer(){offer=roadPoint(g.player,180,620);if(offer)place(pickupMesh,offer);else pickupMesh.visible=false}
 function startJob(){
  for(let i=0;i<12;i++){const drop=roadPoint(offer,500,1500),plan=drop&&planRoadRoute(Geo,offer,drop);
   if(plan){job={drop,length:plan.distance,left:plan.distance/15+28};offer=null;pickupMesh.visible=false;place(dropMesh,drop);setTarget(drop,'Drop-off');toast('Courier job · deliver the parcel before the timer runs out');return}}
  toast('No delivery route from here. Try the next beacon.');newOffer();
 }
 function endJob(done){
  if(done){const pay=Math.round(40+job.length*.06+Math.min(job.left,60)*1.5);st.cash+=pay;st.jobs++;save();toast(`Parcel delivered · +$${pay}`)}
  else toast('Out of time · the parcel went back to the depot');
  job=null;dropMesh.visible=false;setTarget(null);newOffer();
 }
 function updateJobs(dt){
  if(!jobsEnabled)return;const p=g.player;
  if(job){job.left-=dt;if(dist(p,job.drop)<16)endJob(true);else if(job.left<=0)endJob(false);return}
  if(!offer||dist(p,offer)>1500)newOffer();
  if(offer&&g.vehicle&&dist(p,offer)<14)startJob();
 }

 addEventListener('keydown',e=>{
  if(e.repeat||!g.started||g.paused||e.target instanceof Element&&e.target.closest('input,select,textarea'))return;
  const k=e.key.toLowerCase();
  if(k==='g'&&!job&&!target?.sticky){gpsIndex=gpsIndex+1>=places.length?-1:gpsIndex+1;const p=places[gpsIndex];setTarget(p||null,p?.name);toast(p?'GPS · '+p.name:'GPS off')}
  if(k==='n'){st.hour=(st.hour+3)%24;toast('Time skipped three hours')}
 });

 let saveTimer=0;
 function tick(dt){
  st.hour=(st.hour+dt/50)%24;applySky(dt);updateJobs(dt);updateRoute(dt);
  if(target&&!job&&!target.sticky&&dist(g.player,target)<26){const t=target;toast('Arrived · '+t.label);gpsIndex=-1;setTarget(null);t.onArrive?.()}
  const s=Math.sin(performance.now()/400)*.5+.5;pickupMesh.material.opacity=.2+.16*s;dropMesh.material.opacity=.2+.16*s;
  const bits=['$'+st.cash];
  if(job)bits.push('PARCEL '+Math.floor(job.left/60)+':'+String(Math.floor(job.left%60)).padStart(2,'0'));
  else if(offer&&jobsEnabled)bits.push('JOB '+Math.round(dist(g.player,offer)/1.5)+' m');
  if(target)bits.push('GPS '+target.label.toUpperCase()+' '+((route?route.distance:dist(g.player,target))/1.5/1609).toFixed(1)+' mi');
  setText(chip,bits.join('  ·  '));
  saveTimer+=dt;if(saveTimer>10){saveTimer=0;save()}
 }
 // Run just before each rendered frame, after the game has positioned the sun and camera.
 const render=g.presentation.render.bind(g.presentation);let last=performance.now();
 g.presentation.render=time=>{
  const now=performance.now(),dt=Math.min(.1,(now-last)/1000);last=now;
  waterUniforms.uTime.value=time;
  try{if(g.started&&!g.paused&&!g.mapOpen)tick(dt);else applySky()}catch(e){console.error('extras',e)}
  render(time);
 };
 applySky();
 // Missions share this cash and GPS. While one runs, courier jobs pause (a job in progress is dropped).
 function setJobsEnabled(on){
  if(jobsEnabled===!!on)return;jobsEnabled=!!on;
  if(!on){if(job){job=null;dropMesh.visible=false;toast('Courier job dropped · mission started')}offer=null;pickupMesh.visible=false;if(!target?.sticky)setTarget(null)}
 }
 const addCash=n=>{st.cash+=Math.round(n);save()};
 const resetCash=()=>{st.cash=0;st.jobs=0;save()};
 return{state:st,setTarget,tick,setJobsEnabled,addCash,resetCash,getTarget:()=>target,getRoute:()=>route,getJobDrop:()=>job?job.drop:null};
}

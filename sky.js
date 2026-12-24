import * as T from './vendor/three.module.js';

// A tilted circle, with sunrise in the east (+x) and the moon opposite the sun.
// At the horizon direct light falls to zero before the shadow direction flips.
export function solarCycle(hour,out={}){
 const angle=(hour-6)*Math.PI/12,elevation=Math.sin(angle);
 const d=Math.max(0,Math.min(1,(elevation+.16)/.36));
 const day=d*d*(3-2*d),low=Math.max(0,1-Math.abs(elevation)/.55);
 const intensity=elevation>=0?4.15*Math.min(1,elevation*3):.36*Math.min(1,-elevation*4);
 out.x=Math.cos(angle);out.y=.8*elevation;out.z=.6*elevation;
 out.day=day;out.low=low;out.intensity=intensity;
 out.exposure=1.04+.24*(1-day)+.06*low;
 return out;
}

// Sky is drawn only where the depth buffer is still empty. Reuse the existing
// environment's cloud detail, but not its fixed noon light or horizon.
export function makeSky(scene){
 const uniforms={panorama:{value:null},sunPath:{value:new T.Vector3(0,1,0)},
  horizon:{value:new T.Color('#c9d8e7')},day:{value:1},gold:{value:0},cover:{value:0}};
 const mat=new T.ShaderMaterial({uniforms,side:T.BackSide,depthWrite:false,
  vertexShader:`
   varying vec3 ray;
   varying vec2 skyUV;
   void main(){
    ray=position;
    skyUV=vec2(1.0-uv.x,uv.y);
    vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.0);
    gl_Position=clip.xyww;
   }`,
  fragmentShader:`
   varying vec3 ray;
   varying vec2 skyUV;
   uniform sampler2D panorama;
   uniform vec3 sunPath,horizon;
   uniform float day,gold,cover;

   vec3 hash32(vec2 p){
    vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    p3+=dot(p3,p3.yxz+33.33);
    return fract((p3.xxy+p3.yzz)*p3.zyx);
   }

   void main(){
    vec3 dir=normalize(ray);
    vec3 sunDir=normalize(sunPath);
    vec3 moonDir=-sunDir;
    float height=max(0.0,dir.y);
    float muSun=dot(dir,sunDir);
    float muMoon=-muSun;
    float sunFwd=max(muSun,0.0);
    float antiSun=max(-muSun,0.0);
    float moonFwd=max(muMoon,0.0);

    float sunFwd2=sunFwd*sunFwd;
    float sunFwd4=sunFwd2*sunFwd2;
    float sunFwd8=sunFwd4*sunFwd4;
    float sunFwd16=sunFwd8*sunFwd8;
    float sunFwd32=sunFwd16*sunFwd16;
    float sunFwd64=sunFwd32*sunFwd32;

    float moonFwd2=moonFwd*moonFwd;
    float moonFwd4=moonFwd2*moonFwd2;
    float moonFwd8=moonFwd4*moonFwd4;
    float moonFwd16=moonFwd8*moonFwd8;
    float moonFwd32=moonFwd16*moonFwd16;
    float moonFwd64=moonFwd32*moonFwd32;
    float moonFwd128=moonFwd64*moonFwd64;

    float sunAbove=smoothstep(-.16,.10,sunDir.y);
    float moonAbove=smoothstep(-.08,.14,moonDir.y);
    float twilight=clamp(gold*(1.0-day*.55)+1.1*day*(1.0-day),0.0,1.0);
    float aboveHoriz=smoothstep(-.06,.02,dir.y);

    // Multi-band Rayleigh sky dome with subtle moonlit night airglow
    vec3 zenith=mix(vec3(.0025,.006,.022),vec3(.085,.225,.52),day);
    zenith=mix(zenith,vec3(.032,.068,.195),twilight*(1.0-day*.7)*.65);
    vec3 midSky=mix(vec3(.010,.021,.052),vec3(.27,.49,.79),day);
    midSky=mix(midSky,vec3(.14,.19,.37),twilight*.62);

    vec3 moonAirglow=vec3(.022,.036,.068)*moonAbove*(1.0-day)*(.28+.72*moonFwd2);
    zenith+=moonAirglow*.45;
    midSky+=moonAirglow;

    vec3 sky=mix(midSky,zenith,1.0-exp(-height*2.8));

    // Nuanced two-scale exponential atmospheric horizon transition
    float lowHaze=exp(-height*5.8);
    float rimHaze=exp(-height*16.0);
    sky=mix(sky,horizon,clamp(lowHaze*.55+rimHaze*.45,0.0,1.0));

    // Realistic sunset, twilight Belt of Venus, and Earth's shadow
    if(gold>.001){
     float sBandLow=exp(-height*10.5);
     float sBandMid=exp(-height*3.8);
     float sArch=smoothstep(.015,.14,height)*exp(-height*4.2);

     float earthShadow=exp(-height*15.0)*smoothstep(0.0,.035,height)*antiSun*antiSun*gold*(1.0-day*.55);
     sky=mix(sky,vec3(.06,.09,.19),earthShadow*.55);

     float venusBelt=sArch*(.28+.72*antiSun)*gold*(.45+.55*(1.0-day*.4));
     sky=mix(sky,vec3(.68,.30,.44),venusBelt*.48);

     float warmMid=sBandMid*(.16+.84*sunFwd2)*gold*aboveHoriz;
     vec3 midSunsetCol=mix(vec3(.78,.26,.34),vec3(.98,.38,.16),sunFwd);
     sky=mix(sky,midSunsetCol,clamp(warmMid*.68,0.0,.85));

     float warmLow=sBandLow*(.14+.86*(.55*sunFwd+.45*sunFwd4))*gold*aboveHoriz;
     vec3 lowSunsetCol=mix(vec3(.98,.34,.11),vec3(1.0,.74,.36),sunFwd2*(.35+.65*sunAbove));
     sky=mix(sky,lowSunsetCol,clamp(warmLow*.78,0.0,.90));

     float sunHorizonBloom=exp(-height*18.0)*sunFwd8*gold*(.35+.65*sunAbove)*aboveHoriz;
     sky+=vec3(1.0,.68,.30)*sunHorizonBloom*.52;
    }

    // Photoreal panorama clouds shaded for day, sunset, and moonlit night
    float cloudRaw=texture2D(panorama,skyUV).g;
    float cloud=smoothstep(.33,.98,cloudRaw);
    float cloudHeightFade=smoothstep(.015,.22,height);

    vec3 cloudDay=mix(vec3(.54,.63,.78),vec3(.95,.97,1.0),smoothstep(.08,.88,cloud));
    vec3 cloudNight=mix(vec3(.014,.022,.046),vec3(.032,.046,.084),cloud);
    cloudNight+=vec3(.16,.23,.36)*moonAbove*(.22+.78*moonFwd2)*(.35+.65*cloud);
    vec3 cloudCol=mix(cloudNight,cloudDay,day);

    if(gold>.001){
     vec3 cSunsetShadow=mix(vec3(.09,.08,.17),vec3(.42,.26,.35),day);
     vec3 cSunsetLit=mix(vec3(.88,.30,.32),vec3(1.0,.68,.30),.35*sunFwd+.65*sunFwd2);
     float litAmt=clamp(.12+.75*cloud*(.35+.65*sunFwd)+.32*sunFwd4,0.0,1.0);
     vec3 cSunset=mix(cSunsetShadow,cSunsetLit,litAmt*(.35+.65*sunAbove));
     cloudCol=mix(cloudCol,cSunset,gold*.86);
    }

    vec3 rimTint=mix(vec3(1.0,.96,.88),vec3(1.0,.62,.24),gold);
    cloudCol+=rimTint*sunFwd8*(.35+.55*gold)*(1.0-cloud*.45)*(.25+.75*day)*sunAbove;
    sky=mix(sky,cloudCol,cloud*.82*cloudHeightFade);

    float moonVis=(1.0-smoothstep(.18,.96,day))*smoothstep(-.022,.036,dir.y);

    // Distortion-free two-tier starfield with spectral variation and twilight emergence
    if(day<.94&&cover<.98&&height>.02){
     vec2 sp=dir.xz/(1.0+height);
     float night=1.0-day;
     float starAtm=smoothstep(.03,.30,height)*(1.0-smoothstep(.10,.82,cloud))*(1.0-cover);
     float moonOccult=1.0-smoothstep(.99965,.99980,muMoon)*moonVis;
     float moonWash=(1.0-clamp((moonFwd16*.65+moonFwd64*.9)*moonAbove,0.0,.92))*moonOccult;

     vec2 g1=sp*220.0;
     vec2 id1=floor(g1),f1=fract(g1)-.5;
     vec3 h1=hash32(id1+11.7);
     float mag1=smoothstep(.955,1.0,h1.z);
     float d1=length(f1-(h1.xy-.5)*.56);
     float shape1=exp(-d1*d1*120.0)*(1.0-smoothstep(.06,.22,d1));
     vec3 tint1=mix(vec3(.76,.86,1.0),vec3(1.0,.90,.74),h1.x);

     vec2 g2=sp*95.0+vec2(17.3,41.9);
     vec2 id2=floor(g2),f2=fract(g2)-.5;
     vec3 h2=hash32(id2+73.1);
     float mag2=smoothstep(.968,1.0,h2.z);
     float d2=length(f2-(h2.xy-.5)*.54);
     float shape2=(exp(-d2*d2*210.0)+.14*exp(-d2*d2*38.0))*(1.0-smoothstep(.07,.23,d2));
     vec3 tint2=mix(vec3(.74,.85,1.0),vec3(1.0,.84,.62),h2.y);

     float brightVis=night*(1.0-smoothstep(.12,.88,day));
     float faintVis=night*night*(1.0-smoothstep(.02,.45,day))*(1.0-gold*.65);
     vec3 stars=tint1*(shape1*mag1*mag1*.72*faintVis)
      +tint2*(shape2*mag2*(.35+.65*mag2)*1.15*brightVis);
     sky+=stars*starAtm*moonWash;
    }

    // Sun disc with limb darkening, horizon reddening, and multi-layer Mie corona
    float sunHorizVis=smoothstep(-.018,.028,dir.y);
    if(muSun>0.0&&sunHorizVis>0.001){
     float discTrans=(1.0-.82*cloud)*(1.0-.92*cover);
     float haloTrans=(1.0-.42*cloud)*(1.0-.62*cover);
     float sunDisc=smoothstep(.99980,.99993,muSun);
     float sunCore=smoothstep(.99990,.99997,muSun);
     float lowSun=exp(-height*9.0);
     vec3 sunEdgeCol=mix(vec3(1.0,.88,.65),vec3(1.0,.36,.10),clamp(gold+lowSun*.35,0.0,1.0));
     vec3 sunCoreCol=mix(vec3(1.0,.98,.92),vec3(1.0,.78,.42),gold);
     vec3 sunCol=mix(sunEdgeCol,sunCoreCol,sunCore);
     vec3 mieCol=mix(vec3(1.0,.92,.78),vec3(1.0,.48,.18),gold);
     sky+=(sunCol*sunDisc*5.8*discTrans
      +sunEdgeCol*sunFwd64*.58*haloTrans
      +mieCol*sunFwd16*(.14+.18*gold)*haloTrans)*sunHorizVis;
    }

    // Soft moon with limb falloff, subtle analytic maria, and pearl-silver halo
    if(muMoon>0.0&&moonVis>0.001){
     float moonDiscTrans=(1.0-.85*cloud)*(1.0-.94*cover);
     float moonHaloTrans=(1.0-.35*cloud)*(1.0-.65*cover);
     float lowMoon=exp(-height*9.0);
     vec3 moonHaloCol=mix(vec3(.66,.78,.96),vec3(.88,.82,.76),lowMoon*.45);
     sky+=moonHaloCol*(moonFwd128*.22+moonFwd16*.048)*moonHaloTrans*moonVis;

     if(muMoon>.9992){
      vec3 upRef=abs(moonDir.y)>.98?vec3(1.0,0.0,0.0):vec3(0.0,1.0,0.0);
      vec3 mRight=normalize(cross(upRef,moonDir));
      vec3 mUp=cross(moonDir,mRight);
      vec2 mUV=vec2(dot(dir,mRight),dot(dir,mUp))/.0215;
      float r2=dot(mUV,mUV);
      if(r2<1.35){
       float r=sqrt(r2);
       float disc=1.0-smoothstep(.76,1.04,r);
       float limb=sqrt(max(0.0,1.0-min(r2,1.0)));
       float m1=sin(mUV.x*3.1+.6)*cos(mUV.y*2.7-.4);
       float m2=sin(mUV.x*4.8-mUV.y*3.6+1.2)*cos(mUV.x*2.4+mUV.y*5.2-.5);
       float maria=smoothstep(-.35,.55,m1*.65+m2*.35-.15*mUV.y);
       float albedo=mix(.74,1.0,maria);
       vec3 moonTint=mix(vec3(.92,.94,.99),vec3(1.0,.84,.66),lowMoon*.65);
       vec3 moonFace=moonTint*(1.15*(.46+.54*limb)*albedo);
       sky=mix(sky,max(sky,moonFace),disc*moonDiscTrans*moonVis*.94);
       sky+=moonTint*exp(-r2*2.4)*.16*moonHaloTrans*moonVis;
      }
     }
    }

    // Overcast stratus layer with subtle directional light bleed
    vec3 stratus=horizon*mix(1.0,.52+.33*cloud,smoothstep(0.0,.42,height));
    vec3 stratusGlow=mix(
     vec3(.07,.10,.16)*moonAbove*moonFwd2*(1.0-day),
     mix(vec3(.18,.20,.22),vec3(.28,.14,.07),gold)*sunFwd2*sunAbove,
     day
    )*smoothstep(.02,.25,height);
    sky=mix(sky,stratus+stratusGlow,cover);

    gl_FragColor=vec4(sky,1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`});
 const dome=new T.Mesh(new T.SphereGeometry(1,48,24),mat);
 dome.frustumCulled=false;dome.renderOrder=1000;scene.add(dome);
 return uniforms;
}

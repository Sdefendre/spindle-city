const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');

async function install(){
 function load(path){
  return new Promise((resolve,reject)=>{
   const script=document.createElement('script');
   script.src=path;script.onload=resolve;script.onerror=reject;
   document.head.append(script);
  });
 }
 await load('/geography.js');
 const {addStreetDetail}=await import('/street-detail.js');
 const {network,density}=await import('/traffic-core.js');
 const T=await import('/vendor/three.module.js');
 const texture=new T.Texture();
 const cities=new Map();
 async function digest(values){
  const binary=typeof values==='string'?new TextEncoder().encode(values):values;
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',binary))].map(n=>n.toString(16).padStart(2,'0')).join('');
 }
 window.prepareFixture=async({city,map,key})=>{
  await load('/'+map);
  const geo=window.createGeography(window[key]);
  const junctions=network(geo).junctions.length;
  cities.set(city,geo);
  return junctions;
 };
 window.measureStreetDetail=async({city,fingerprint})=>{
  const geo=cities.get(city),scene=new T.Scene();
  const start=performance.now();
  const {colliders,updateStops}=addStreetDetail(scene,geo,texture);
  const elapsed=performance.now()-start;
  if(!fingerprint)return {elapsed};
  updateStops?.({x:geo.data.width/2,y:geo.data.height/2},density.high.signs);
  const checksums=[];
  let instances=0,paint=0;
  for(const o of scene.children){
   const g=o.geometry,m=o.material;
   if(o.isInstancedMesh){
    instances+=o.count;
    if(g.type==='PlaneGeometry')paint+=o.count;
   }
   const attributes=Object.entries(g.attributes);
   const materials=[m.type,m.color.getHex(),m.roughness,m.metalness,m.emissive?.getHex(),m.emissiveIntensity,m.polygonOffset,
    m.polygonOffsetFactor,m.polygonOffsetUnits,m.opacity,m.transparent,m.depthWrite,m.side];
   checksums.push({
    type:o.type,count:o.count,geometry:g.type,materials,flags:[o.castShadow,o.receiveShadow,o.frustumCulled],
    matrices:o.instanceMatrix&&await digest(o.instanceMatrix.array),
    index:g.index&&await digest(g.index.array),
    attributes:await Promise.all(attributes.map(async([n,a])=>[n,await digest(a.array)])),
   });
  }
  return {elapsed,instances,paint,meshes:scene.children.length,colliders:colliders.length,
   checksum:await digest(JSON.stringify({checksums,colliders}))};
 };
}

const keys={boston:'BOSTON_DATA','fall-river':'CITY_DATA','new-bedford':'NEW_BEDFORD_DATA'};
async function run(browser,touch){
 const context=await browser.newContext({viewport:touch?{width:390,height:844}:{width:1280,height:800},
  hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
 try{
  const errors=[];
  const pages=[];
  for(const [dir,port] of [['base',8813],['candidate',8814]]){
   const page=await context.newPage();
   page.on('pageerror',e=>errors.push(e.message));
   page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())});
   await page.goto('http://127.0.0.1:'+port+'/street-fixture.html');
   await page.evaluate(install);
   for(const [city,key] of Object.entries(keys)){
    const map=fs.readdirSync(dir).find(n=>n.startsWith(city+'-map-')&&n.endsWith('.js'));
    const junctions=await page.evaluate(arg=>prepareFixture(arg),{city,map,key});
    assert.ok(junctions>0);
   }
   pages.push(page);
  }
  const measure=async(page,city,fingerprint)=>{
   await page.bringToFront();
   return page.evaluate(arg=>measureStreetDetail(arg),{city,fingerprint});
  };
  const [base,candidate]=pages;
  for(const city of Object.keys(keys)){
   const {elapsed:a,...left}=await measure(base,city,true),{elapsed:b,...right}=await measure(candidate,city,true);
   assert.deepEqual(left,right,city);
   assert.ok(left.paint>0,city);
   console.log(JSON.stringify({touch,city,check:left}));
  }
  for(let run=0;run<12;run++){
   const order=run%4===0||run%4===3?pages:[candidate,base];
   const timings={};
   for(const page of order)timings[page===base?'base':'candidate']=(await measure(page,'boston',false)).elapsed;
   console.log(JSON.stringify({touch,run,...timings}));
  }
  assert.deepEqual(errors,[]);
 }finally{await context.close();assert.equal(context.pages().length,0)}
}

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH,args:['--use-angle=metal','--enable-gpu']});
 try{for(const touch of [false,true])await run(browser,touch)}
 finally{await browser.close();assert.equal(browser.isConnected(),false)}
})().catch(e=>{console.error(e);process.exitCode=1});

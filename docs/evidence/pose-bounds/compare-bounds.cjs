const {chromium}=require('playwright');
const assert=require('node:assert/strict');

async function collect(){
 const {GLTFLoader}=await import('/vendor/GLTFLoader.js');
 const T=await import('/vendor/three.module.js');
 const models=[];
 for(const name of ['fall-river-player','npc_woman_casual','npc_man_workwear']){
  const response=await fetch('/assets/models/compact/'+name+'.glb.gz');
  if(!response.ok)throw Error(response.status+' loading '+name);
  const data=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const glb=await new GLTFLoader().parseAsync(data,'/');
  const scene=glb.scene;
  const meshes=[];
  const anim=glb.animations[0];
  const mixer=new T.AnimationMixer(scene);
  if(anim)mixer.clipAction(anim).play();
  scene.traverse(node=>{if(node.isSkinnedMesh)meshes.push(node)});
  if(!meshes.length)throw Error('Expected skinned meshes in '+name);
  models.push({name,scene,meshes,mixer,anim});
 }
 window.measureBounds=sec=>models.map(({name,scene,meshes,mixer,anim})=>{
  if(anim)mixer.setTime(sec);
  scene.updateMatrixWorld(true);
  const start=performance.now();
  for(const mesh of meshes)mesh.computeBoundingBox();
  const boxMs=performance.now()-start;
  const sphereStart=performance.now();
  for(const mesh of meshes)mesh.computeBoundingSphere();
  const sphereMs=performance.now()-sphereStart;
  return {name,boxMs,sphereMs,values:meshes.map(({boundingBox,boundingSphere})=>[
   ...boundingBox.min.toArray(),...boundingBox.max.toArray(),...boundingSphere.center.toArray(),boundingSphere.radius
  ])};
 });
}

async function measure(browser,touch){
 const context=await browser.newContext({
  viewport:touch?{width:390,height:844}:{width:1280,height:800},hasTouch:touch,isMobile:touch,serviceWorkers:'block'
 });
 const errors=[];
 const pages=[];
 try{
  for(const port of [8803,8804]){
   const page=await context.newPage();
   page.on('pageerror',e=>errors.push(e.message));
   page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())});
   await page.goto('http://127.0.0.1:'+port+'/bounds-fixture.html');
   await page.evaluate(collect);
   pages.push(page);
  }
  const [base,candidate]=pages;
  const runOn=async(page,sec)=>{
   await page.bringToFront();
   return page.evaluate(sec=>measureBounds(sec),sec);
  };
  for(let run=0;run<12;run++){
   const sec=[0,.19,.37,.62][run%4];
   let first,second;
   if(run%4===0||run%4===3){
    first=await runOn(base,sec);
    second=await runOn(candidate,sec);
   }else{
    second=await runOn(candidate,sec);
    first=await runOn(base,sec);
   }
   for(let n=0;n<first.length;n++){
    assert.ok(first[n].values.every(v=>v.every(Number.isFinite)));
    assert.deepEqual(first[n].values,second[n].values);
    const {name,boxMs:baseBox,sphereMs:baseSphere}=first[n];
    const {boxMs:nextBox,sphereMs:nextSphere}=second[n];
    console.log(JSON.stringify({touch,run,name,sec,baseBox,nextBox,baseSphere,nextSphere,meshes:first[n].values.length}));
   }
  }
  assert.deepEqual(errors,[]);
 }finally{await context.close();assert.equal(context.pages().length,0)}
}

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH,args:['--use-angle=metal','--enable-gpu']});
 try{for(const touch of [false,true])await measure(browser,touch)}
 finally{await browser.close();assert.equal(browser.isConnected(),false)}
})().catch(e=>{console.error(e);process.exitCode=1});

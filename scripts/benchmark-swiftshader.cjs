#!/usr/bin/env node
// Cold-start and driving benchmark on software WebGL.
// Usage: node scripts/benchmark-swiftshader.cjs <url> [desktop|mobile|both]
// Needs Playwright. Set BROWSER_PATH to use an installed Chrome.
// MIN_FRAMES keeps sampling past 4 s until that many frames exist (default 0).
const {chromium}=require('playwright');

const views={desktop:{width:1280,height:800},mobile:{width:390,height:844}};
const minFrames=Number(process.env.MIN_FRAMES||0);

function percentile(values,p){
 if(!values.length)return null;
 const s=[...values].sort((a,b)=>a-b),i=(s.length-1)*p,lo=Math.floor(i),hi=Math.ceil(i);
 return +(s[lo]+(s[hi]-s[lo])*(i-lo)).toFixed(1);
}

async function run(url,name){
 const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH,headless:true,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--ignore-gpu-blocklist']});
 try{
  const context=await browser.newContext({viewport:views[name],serviceWorkers:'block'});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
   new MutationObserver((_,o)=>{
    if(document.getElementById('game')?.dataset.ready!=='true')return;
    o.disconnect();
    // Everything transferred up to the moment the game is ready.
    const res=performance.getEntriesByType('resource'),nav=performance.getEntriesByType('navigation')[0];
    const sum=list=>list.reduce((a,r)=>a+r.transferSize,0);
    window.__start={readyMs:Math.round(performance.now()),requests:res.length+1,bytes:sum(res)+nav.transferSize,
     jsBytes:sum(res.filter(r=>/\.m?js$/.test(new URL(r.name).pathname)))};
   }).observe(document,{subtree:true,attributes:true,attributeFilter:['data-ready']});
  });
  await page.goto(url,{waitUntil:'commit',timeout:120000});
  await page.waitForFunction(()=>window.__start,undefined,{timeout:120000,polling:100});
  await page.click('#play',{timeout:60000});
  await page.keyboard.down('KeyW');await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(1500);
  const frames=await page.evaluate(min=>new Promise(done=>{
   const f=[],end=performance.now()+4000;let last=null;
   const step=t=>{if(last!==null)f.push(t-last);last=t;if(performance.now()<end||f.length<min)requestAnimationFrame(step);else done(f)};
   requestAnimationFrame(step);
  }),minFrames);
  const info=await page.evaluate(()=>({...window.__start,
   fcpMs:Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime??NaN),
   speed:document.getElementById('speed').textContent,canvas:document.getElementById('game').width+'x'+document.getElementById('game').height}));
  return {view:name,...info,frames:frames.length,medianMs:percentile(frames,.5),p95Ms:percentile(frames,.95),errors};
 }finally{await browser.close()}
}

(async()=>{
 const [url,which='both']=process.argv.slice(2);
 if(!url)throw Error('Usage: node scripts/benchmark-swiftshader.cjs <url> [desktop|mobile|both]');
 for(const name of which==='both'?Object.keys(views):[which])console.log(JSON.stringify(await run(url,name)));
})().catch(e=>{console.error(e);process.exitCode=1});

#!/usr/bin/env node
// Cold-start and driving benchmark on software WebGL.
// Usage: node scripts/benchmark-swiftshader.cjs <url> [desktop|mobile|both]
// Needs Playwright. Set BROWSER_PATH to use an installed Chrome.
// MIN_FRAMES keeps sampling past 4 s until that many frames exist (default 0),
// which is needed when a single frame takes longer than the window.
// MBPS throttles the connection (with 50 ms latency). STARTUP_ONLY=1 skips driving.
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
  // Merge DevTools and resource timing: either can miss a transfer on its own.
  const cdp=await context.newCDPSession(page),urls=new Map(),done=[];
  let offset=0;
  await cdp.send('Network.enable');
  if(process.env.MBPS)await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:50,downloadThroughput:process.env.MBPS*125000,uploadThroughput:750000});
  cdp.on('Network.requestWillBeSent',e=>{offset=(e.wallTime-e.timestamp)*1000;if(/^http/.test(e.request.url))urls.set(e.requestId,e.request.url)});
  cdp.on('Network.loadingFinished',e=>{if(urls.has(e.requestId))done.push({url:urls.get(e.requestId),bytes:e.encodedDataLength,at:e.timestamp*1000+offset})});
  await page.addInitScript(()=>{
   new MutationObserver((_,o)=>{
    if(document.getElementById('game')?.dataset.ready!=='true')return;
    o.disconnect();
    window.__start={readyMs:Math.round(performance.now()),at:performance.timeOrigin+performance.now()};
   }).observe(document,{subtree:true,attributes:true,attributeFilter:['data-ready']});
  });
  await page.goto(url,{waitUntil:'commit',timeout:120000});
  const {readyMs,at}=await page.evaluate(()=>new Promise(r=>{const w=()=>window.__start?r(window.__start):setTimeout(w,50);w()}));
  await page.waitForTimeout(200);
  const timed=await page.evaluate(end=>performance.getEntriesByType('resource').filter(r=>r.responseEnd<=end&&r.transferSize>0).map(r=>({url:r.name,bytes:r.transferSize})),readyMs);
  const before=done.filter(d=>d.at<=at),seen=new Set(done.map(d=>d.url));
  for(const t of timed)if(!seen.has(t.url))before.push(t);
  const sum=l=>l.reduce((a,d)=>a+d.bytes,0);
  const start={readyMs,requests:before.length,bytes:sum(before),jsBytes:sum(before.filter(d=>/\.m?js$/.test(new URL(d.url).pathname)))};
  if(process.env.STARTUP_ONLY)return {view:name,...start,errors};
  await page.click('#play',{timeout:180000});
  await page.keyboard.down('KeyW');await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(1500);
  const frames=await page.evaluate(min=>new Promise(done=>{
   const f=[],end=performance.now()+4000;let last=null;
   const step=t=>{if(last!==null)f.push(t-last);last=t;if(performance.now()<end||f.length<min)requestAnimationFrame(step);else done(f)};
   requestAnimationFrame(step);
  }),minFrames);
  const info=await page.evaluate(()=>({
   fcpMs:Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime??NaN),
   speed:document.getElementById('speed').textContent,canvas:document.getElementById('game').width+'x'+document.getElementById('game').height}));
  return {view:name,...start,...info,frames:frames.length,medianMs:percentile(frames,.5),p95Ms:percentile(frames,.95),errors};
 }finally{await browser.close()}
}

(async()=>{
 const [url,which='both']=process.argv.slice(2);
 if(!url)throw Error('Usage: node scripts/benchmark-swiftshader.cjs <url> [desktop|mobile|both]');
 for(const name of which==='both'?Object.keys(views):[which])console.log(JSON.stringify(await run(url,name)));
})().catch(e=>{console.error(e);process.exitCode=1});

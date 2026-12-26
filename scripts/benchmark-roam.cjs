#!/usr/bin/env node
/*
 * Repeatable browser-frame benchmark for local Spindle City experiments.
 * Usage: node scripts/benchmark-roam.cjs http://127.0.0.1:8765
 * Emits one compact JSON result to stdout and exits non-zero for page/errors.
 */
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {chromium}=require('playwright');

const VIEWPORT={width:1280,height:800};
const WARMUP_MS=5000;
const SAMPLE_MS=3500;
const LONG_FRAME_MS=33.34;

function chromePath(){
 const direct=[process.env.BROWSER_PATH,process.env.CHROME_PATH,
  '/Applications/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'];
 const cache=path.join(os.homedir(),'Library/Caches/ms-playwright');
 try{for(const entry of fs.readdirSync(cache)){if(!entry.startsWith('chromium-'))continue;direct.push(path.join(cache,entry,'chrome-mac-arm64','Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'));direct.push(path.join(cache,entry,'chrome-mac','Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'));}}catch{}
 return direct.find(candidate=>candidate&&fs.existsSync(candidate));
}
function percentile(values,p){if(!values.length)return null;const n=[...values].sort((a,b)=>a-b),i=(n.length-1)*p,lo=Math.floor(i),hi=Math.ceil(i);return +(n[lo]+(n[hi]-n[lo])*(i-lo)).toFixed(2)}
function frameSummary(values){return{frames:values.length,p50Ms:percentile(values,.5),p95Ms:percentile(values,.95),longFrameFraction:values.length?+((values.filter(v=>v>LONG_FRAME_MS).length/values.length).toFixed(4)):null};}
function localUrl(input){
 const url=new URL(input);if(!['127.0.0.1','localhost','::1'].includes(url.hostname))throw new Error('Benchmark base URL must be a local server.');
 url.searchParams.set('city','boston');return url.href;
}

(async()=>{
 const base=process.argv[2];if(!base)throw new Error('Usage: node scripts/benchmark-roam.cjs http://127.0.0.1:8765');
 const executablePath=chromePath();if(!executablePath)throw new Error('Google Chrome for Testing was not found. Set BROWSER_PATH to its executable.');
 const browser=await chromium.launch({executablePath,headless:process.env.HEADED!=='1',args:['--use-angle=metal','--enable-gpu','--disable-backgrounding-occluded-windows']});
 const context=await browser.newContext({viewport:VIEWPORT,deviceScaleFactor:1,colorScheme:'light'});
 const page=await context.newPage();
 const failures=[],errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
 page.on('requestfailed',request=>failures.push({url:request.url(),reason:request.failure()?.errorText||'request failed'}));
 page.on('response',response=>{if(response.status()>=400)failures.push({url:response.url(),reason:`HTTP ${response.status()}`});});
 try{
  await page.addInitScript(()=>{
   localStorage.setItem('spindle-city-sound','off');
   // A frame observer uses only rAF timestamps; it does not alter rendering.
   window.__roamBenchmark={samples:{},start(label){this.paints=0;let last=null,frames=[],active=true;const step=t=>{if(last!==null)frames.push(t-last);last=t;if(active)requestAnimationFrame(step)};requestAnimationFrame(step);this.stop=()=>{active=false;this.samples[label]=frames;};}};
  });
  const launchStart=performance.now();
  await page.goto(localUrl(base),{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForSelector('#play:enabled',{timeout:60000});
  await page.click('#play');
  await page.waitForSelector('body.first-person',{state:'attached',timeout:60000});
  const startupMs=+(performance.now()-launchStart).toFixed(1);
  await page.waitForTimeout(WARMUP_MS);
  // drawNavigation rotates the player arrow once per paint. Only instrument
  // the HUD canvas, leaving the in-car navigation display untouched.
  await page.evaluate(()=>{
   const mini=document.querySelector('#mini').getContext('2d');
   const rotate=mini.rotate.bind(mini);
   mini.rotate=angle=>{window.__roamBenchmark.paints++;return rotate(angle)};
  });
  async function sample(label,drive){
   await page.evaluate(name=>window.__roamBenchmark.start(name),label);
   if(drive)await page.keyboard.down('w');
   await page.waitForTimeout(SAMPLE_MS);
   if(drive)await page.keyboard.up('w');
   await page.evaluate(()=>window.__roamBenchmark.stop());
   const {frames,minimapPaints}=await page.evaluate(name=>({
    frames:window.__roamBenchmark.samples[name],minimapPaints:window.__roamBenchmark.paints
   }),label);
   if(!frames?.length)throw new Error('No frame samples for '+label);
   return {...frameSummary(frames),minimapPaints};
  }
  const stationary=await sample('stationaryCockpit',false);
  await page.waitForTimeout(500);
  const driving=await sample('forwardDriving',true);
  await page.waitForTimeout(500);
  await page.keyboard.press('v');
  await page.waitForTimeout(600);
  await page.waitForSelector('body:not(.first-person)',{state:'attached',timeout:3000});
  const exterior=await sample('exterior',false);
  const result={
   city:'boston',viewport:VIEWPORT,warmupMs:WARMUP_MS,sampleMs:SAMPLE_MS,startupMs,
   phases:{stationaryCockpit:stationary,forwardDriving:driving,exterior},
   errors:errors.length,failedAssets:failures.length,
  };
  process.stdout.write(JSON.stringify(result)+'\n');
  if(errors.length||failures.length)process.exitCode=1;
 }finally{await context.close();await browser.close();}
})().catch(error=>{process.stderr.write(`benchmark-roam: ${error.stack||error.message}\n`);process.exitCode=1;});

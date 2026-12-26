#!/usr/bin/env node
// Pass a baseline and a staged release URL. Each navigation gets a new profile.
// Compare in ABBA order to reduce sensitivity to machine warmup.
// Override START_MBPS to repeat the same route on a slower link.
const mbps=Number(process.env.START_MBPS??10);
if(!Number.isFinite(mbps)||mbps<=0)throw Error('Expected a positive START_MBPS');
const {chromium}=require('playwright');
async function measure(input){
 const url=new URL(input);
 if(!['127.0.0.1','localhost','[::1]'].includes(url.hostname))throw Error('Serve the candidate locally');
 url.searchParams.set('city','boston');
 const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH,args:['--use-angle=metal','--enable-gpu']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:50,downloadThroughput:mbps*125000,uploadThroughput:750000});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400)errors.push(r.url())});
  page.on('requestfailed',r=>errors.push(r.url()));
  page.on('request',r=>{if(/wllama|kokoro|\.wasm|\.gguf|\.onnx/.test(r.url()))errors.push(r.url())});
  await page.addInitScript(()=>{
   const observer=new MutationObserver(()=>{
    if(document.querySelector('#game')?.dataset.ready!=='true'||!document.querySelector('#walkStart:enabled'))return;
    window.readyMs=Math.round(performance.now());
    window.finished=performance.getEntriesByType('resource').length;
    observer.disconnect();
   });
   observer.observe(document,{subtree:true,attributes:true,attributeFilter:['data-ready','disabled']});
  });
  await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:90000});
  await page.waitForFunction(()=>window.readyMs,undefined,{timeout:90000});
  await page.click('#walkStart');
  await page.waitForSelector('body.playing',{state:'attached'});
  const result=await page.evaluate(()=>({readyMs:window.readyMs,finished:window.finished,walkingMs:Math.round(performance.now())}));
  if(errors.length)throw Error(errors.join(', '));
  console.log(JSON.stringify({url:url.href,mbps,...result}));
 }finally{await browser.close()}
}
(async()=>{
 const [a,b]=process.argv.slice(2);
 if(!b)throw Error('Pass the baseline and staged server URLs');
 for(const url of [a,b,b,a])await measure(url);
})().catch(error=>{console.error(error);process.exitCode=1});

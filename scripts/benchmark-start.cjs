#!/usr/bin/env node
// Pass a baseline and a staged release URL. Each navigation gets a new profile.
// Compare in ABBA order to reduce sensitivity to machine warmup.
// Override START_MBPS for a slower link and START_CITY for another map.
// START_TALK=1 walks to the first resident and records source start and
// calculated signal onset from the actual greeting's decoded samples.
const talk=process.env.START_TALK==='1';
const mbps=Number(process.env.START_MBPS??10);
const city=process.env.START_CITY??'boston';
if(!Number.isFinite(mbps)||mbps<=0)throw Error('Expected a positive START_MBPS');
if(!['boston','fall-river','new-bedford'].includes(city))throw Error('Expected a supported START_CITY');
const {chromium}=require('playwright');
async function measure(input){
 const url=new URL(input);
 if(!['127.0.0.1','localhost','[::1]'].includes(url.hostname))throw Error('Serve the candidate locally');
 url.searchParams.set('city',city);
 const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH,args:['--use-angle=metal','--enable-gpu']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:50,downloadThroughput:mbps*125000,uploadThroughput:750000});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400)errors.push(r.url())});
  page.on('requestfailed',r=>{
   // The approach hint may yield to an audible greeting request as the player reaches a local.
   if(/\/assets\/voices\/\d{2}\/hello\.mp3$/.test(r.url())&&r.failure()?.errorText==='net::ERR_ABORTED')return;
   errors.push(r.url());
  });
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
  if(talk)await page.addInitScript(()=>{
   const sizes=new WeakMap();
   const decode=AudioContext.prototype.decodeAudioData;
   AudioContext.prototype.decodeAudioData=async function(bytes,...args){
    const size=bytes.byteLength;
    const buffer=await decode.call(this,bytes,...args);
    sizes.set(buffer,size);
    return buffer;
   };
   const start=AudioBufferSourceNode.prototype.start;
   AudioBufferSourceNode.prototype.start=function(...args){
    const time=performance.now(),result=start.apply(this,args);
    const size=sizes.get(this.buffer);
    if(!window.helloMs&&size&&this.context.state==='running'&&
     performance.getEntriesByType('resource').some(r=>r.name.endsWith('/hello.mp3')&&r.decodedBodySize===size)){
     const rate=this.buffer.sampleRate,offset=Math.round((args[1]??0)*rate);
     const onset=this.buffer.getChannelData(0).subarray(offset).findIndex(v=>Math.abs(v)>.01);
     if(onset>=0){
      window.helloMs=Math.round(time);
      window.helloAudibleMs=Math.round(time+onset/rate*1000);
     }
    }
    return result;
   };
   new MutationObserver(()=>{
    if(!window.nearMs&&document.querySelector('#talkButton:not([hidden])'))window.nearMs=Math.round(performance.now());
   }).observe(document,{subtree:true,attributes:true,attributeFilter:['hidden']});
  });
  await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:90000});
  await page.waitForFunction(()=>window.readyMs,undefined,{timeout:90000});
  await page.click('#walkStart');
  await page.waitForSelector('body.playing',{state:'attached'});
  const result=await page.evaluate(()=>({readyMs:window.readyMs,finished:window.finished,walkingMs:Math.round(performance.now())}));
  if(talk){
   await page.keyboard.down('w');
   try{await page.waitForSelector('#talkButton:visible',{timeout:12000})}
   finally{await page.keyboard.up('w')}
   await page.waitForFunction(()=>window.nearMs&&window.helloMs,undefined,{timeout:15000});
   Object.assign(result,await page.evaluate(()=>({nearMs:window.nearMs,helloMs:window.helloMs,helloAudibleMs:window.helloAudibleMs,
    prompt:document.querySelector('#talkButton').textContent})));
  }
  if(errors.length)throw Error(errors.join(', '));
  console.log(JSON.stringify({url:url.href,mbps,...result}));
 }finally{await browser.close()}
}
(async()=>{
 const [a,b]=process.argv.slice(2);
 if(!b)throw Error('Pass the baseline and staged server URLs');
 for(const url of [a,b,b,a])await measure(url);
})().catch(error=>{console.error(error);process.exitCode=1});

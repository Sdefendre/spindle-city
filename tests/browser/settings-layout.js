// Optional Chromium regression, separate from the browser-free node:test suite.
// Serve dist/ locally, then run with Playwright on the Node module path:
// node tests/browser/settings-layout.js http://127.0.0.1:8000/ [chromium-executable]
const assert=require('node:assert/strict');
const {chromium}=require('playwright');

function measure(){
 const panel=document.querySelector('.pausePanel'),rect=panel.getBoundingClientRect();
 const top=rect.top+panel.clientTop,bottom=top+panel.clientHeight;
 const range=document.createRange();
 const help=[...panel.querySelectorAll('p')].find(p=>p.textContent.includes('Discoveries are saved separately'));
 range.selectNodeContents(help);
 const lines=[...range.getClientRects()];
 const controls=document.getElementById('settingsControls')||panel;
 return {
  width:innerWidth,height:innerHeight,scrollTop:panel.scrollTop||controls.scrollTop,
  crossing:lines.some(r=>r.top<bottom&&r.bottom>bottom),
  visible:lines.length>0&&lines.every(r=>r.top>=top&&r.bottom<=bottom&&r.left>=rect.left&&r.right<=rect.right),
  gap:getComputedStyle(document.getElementById('settingsGrid')).rowGap
 };
}

async function check(){
 const browser=await chromium.launch({executablePath:process.argv[3]});
 const heights=Array.from({length:211},(_,i)=>700+i);
 const failures=[];
 try{
  for(const [width,sizes] of [[1280,heights],[390,heights],[1366,[768]],[1024,[768]]]){
   const touch=width===390;
   const page=await browser.newPage({viewport:{width,height:sizes[0]},hasTouch:touch,isMobile:touch});
   await page.goto(process.argv[2]||'http://127.0.0.1:8000/',{waitUntil:'domcontentloaded'});
   const press=selector=>touch?page.tap(selector):page.click(selector);
   await press('#play');
   await press('#pause');
   await page.waitForSelector('.pausePanel');
   assert.equal(await page.evaluate(()=>matchMedia('(pointer:coarse)').matches),touch);
   let crossing=0,visible=0;
   for(const height of sizes){
    await page.setViewportSize({width,height});
    const m=await page.evaluate(measure);
    assert.deepEqual([m.width,m.height,m.scrollTop],[width,height,0]);
    if(m.crossing)crossing++;
    if(m.visible)visible++;
    if(!m.visible||m.gap!=='12px')failures.push([width,height,m]);
   }
   console.log(width+'px:',crossing+'/'+sizes.length,'crossing,',visible+'/'+sizes.length,'fully visible');
   await page.close();
  }
 }finally{await browser.close()}
 assert.equal(failures.length,0,'Expected visible Settings help and 12px row gaps. First failure '+JSON.stringify(failures[0]));
}
check().catch(error=>{console.error(error);process.exitCode=1});

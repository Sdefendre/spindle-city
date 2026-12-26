#!/usr/bin/env node
// Serve two raw dist/ directories on loopback ports. With Playwright available:
// node scripts/benchmark-routing.cjs http://127.0.0.1:8767/ http://127.0.0.1:8768/
const {chromium}=require('playwright');
const assert=require('node:assert/strict');

function percentile(samples,p){
 const sorted=samples.slice().sort((a,b)=>a-b);
 return +sorted[Math.ceil(p*sorted.length)-1].toFixed(2);
}

async function sample(browser,url){
 const page=await browser.newPage({viewport:{width:1280,height:800},serviceWorkers:'block'});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 page.on('requestfailed',r=>errors.push(r.url()));
 page.on('response',r=>{if(r.status()>=400)errors.push(r.url())});
 await page.addInitScript(()=>{
  localStorage.setItem('spindle-city-graphics','high');
  localStorage.setItem('spindle-city-sound','off');
 });
 // Expose references in this page only. Opening the real map pauses traffic,
 // so schedule the same planner directly while driving and test the UI later.
 await page.route('**/play3d.js',async route=>{
  const response=await route.fetch();
  const body=await response.text()+'\nwindow.__bench={ctx:extrasContext,renderer,planRoadRoute};';
  await route.fulfill({response,body});
 });
 const t=performance.now();
 await page.goto(url.href);
 await page.click('#play:enabled');
 await page.waitForSelector('body.first-person',{state:'attached'});
 const startup=+(performance.now()-t).toFixed(1);
 await page.waitForTimeout(3500);
 const spawn=await page.evaluate(()=>{
  const {x,y}=window.__bench.ctx.player;
  return {x,y};
 });
 await page.keyboard.down('w');
 await page.waitForTimeout(550);
 await page.keyboard.up('w');
 const data=await page.evaluate(async spawn=>{
  const {ctx,renderer,planRoadRoute}=window.__bench;
  const {Geo,player,places}=ctx;
  const point=(i,t)=>{
   const {x,y}=Geo.routePoint(Geo.driving[i%Geo.driving.length],t);
   return {x,y};
  };
  // The twenty Phase 3 inputs, then all seven in-game destinations.
  const cases=[];
  for(let i=0;i<16;i++){
   const index=7+i*197,start=point(index,.27),approach=i%2===1;
   let end=point(43+i*353,.66);
   if(i===0)end=point(index,.3);
   if(i===14)end={x:-500,y:-500};
   if(approach)for(let j=0;j<Geo.driving.length;j++){
    const p=point(43+i*353+j,.66),gap=Math.hypot(start.x-p.x,start.y-p.y);
    if(gap>=220&&gap<=850){end={x:p.x+23,y:p.y-16};break}
   }
   cases.push([start,end,{approach}]);
  }
  for(let i=0;i<Geo.driving.length&&cases.length<20;i++){
   const p=point(i*127,.7),end={x:p.x+55,y:p.y+45},near=Geo.nearestRoad(end.x,end.y,true);
   if(!near.r||near.distance<32||near.distance>100||/^(motorway|trunk)/.test(near.r.type))continue;
   const {x,y}=Geo.routePoint(near.r,.13);
   cases.push([{x,y},end,{approach:true}]);
  }
  for(const {x,y} of places)cases.push([spawn,{x,y},{approach:true}]);
  if(cases.length!==27||!ctx.started||ctx.quality!=='high')throw Error('Wrong workload');
  const frame=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve(performance.now())));
  const traffic=()=>ctx.cars.filter(c=>c!==ctx.vehicle&&!c.parked&&c.route);
  const before=new Map(traffic().map(c=>[c,[c.x,c.y]]));
  const times=[],gaps=[],routes=[];
  const start=performance.now();
  planRoadRoute(Geo,...cases[20]);
  const first=performance.now()-start;
  const expected=cases.map(args=>planRoadRoute(Geo,...args));
  for(let i=0;i<20;i++)await frame();
  const renders=renderer.info.render.frame;
  let previous=await frame();
  for(let pass=0;pass<6;pass++)for(let i=0;i<cases.length;i++){
   if(document.hidden||ctx.paused||ctx.mapOpen)throw Error('Inactive gameplay');
   const args=cases[i],start=performance.now();
   const result=planRoadRoute(Geo,...args);
   times.push(performance.now()-start);
   routes.push(result);
   const next=await frame();
   gaps.push(next-previous);
   previous=next;
  }
  const frames=renderer.info.render.frame-renders;
  const moved=traffic().filter(c=>before.has(c)&&Math.hypot(c.x-before.get(c)[0],c.y-before.get(c)[1])>.01).length;
  const distance=Math.hypot(player.x-spawn.x,player.y-spawn.y);
  if(!distance||!moved||!renderer.info.render.calls||frames<times.length)throw Error('Missing player, traffic or renders');
  for(const [i,route] of routes.entries()){
   if(JSON.stringify(route)!==JSON.stringify(expected[i%cases.length]))throw Error('Route changed on repeat');
  }
  return {city:ctx.config.id,cars:before.size,moved,frames,first:+first.toFixed(2),cases,expected,times,gaps};
 },spawn);
 assert.equal(data.city,url.searchParams.get('city'));
 assert.deepEqual(errors,[]);
 await page.close();
 return {startup,...data};
}

async function main(){
 const urls=process.argv.slice(2).map(arg=>new URL(arg));
 assert.equal(urls.length,2,'Supply baseline and candidate URLs');
 for(const url of urls)assert.ok(['localhost','127.0.0.1','[::1]'].includes(url.hostname));
 const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH,args:['--use-angle=metal','--enable-gpu']});
 try{
  for(const city of ['boston','fall-river','new-bedford']){
   const results=[[],[]];
   let reference;
   for(const i of [0,1,1,0]){
    urls[i].searchParams.set('city',city);
    const {cases,expected,...run}=await sample(browser,urls[i]);
    assert.ok(expected[0]?.points.length,'Missing same-road route');
    assert.equal(expected[14],null,'Out-of-range goal must be unreachable');
    assert.ok(expected.some(route=>route?.walk>0),'Missing walk to destination');
    assert.ok(expected.slice(20).every(route=>route?.points.length),'Missing landmark route');
    reference??={cases,expected};
    assert.deepEqual({cases,expected},reference);
    results[i].push(run);
   }
   for(const [index,runs] of results.entries()){
    const times=runs.flatMap(r=>r.times),gaps=runs.flatMap(r=>r.gaps);
    const summary={city,build:index?'candidate':'baseline',routes:times.length,
     median:percentile(times,.5),p95:percentile(times,.95),frameP95:percentile(gaps,.95),
     long:gaps.filter(t=>t>33.34).length};
    console.log(JSON.stringify({...summary,runs}));
   }
  }
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});

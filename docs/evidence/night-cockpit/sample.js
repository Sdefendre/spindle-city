// Test page only. Supply the references from play3d.js as described in README.md.
async function sampleCockpit({ctx,camera,renderer,cockpit,keys}){
 const next=()=>new Promise(resolve=>requestAnimationFrame(resolve));
 const gl=renderer.getContext(),timer=gl.getExtension('EXT_disjoint_timer_query_webgl2');
 const stats={parked:[],moving:[],gpu:[]};
 const summary={};
 const p=(arr,k)=>+arr.slice().sort((a,b)=>a-b)[Math.ceil(k*arr.length)-1].toFixed(3);
 const traffic=()=>ctx.cars.filter(c=>c!==ctx.vehicle&&!c.parked&&c.route);
 const start=new Map(traffic().map(c=>[c,[c.x,c.y]]));
 const oldPresent=ctx.presentation.render,oldRender=renderer.render,oldUpdate=cockpit.update;
 let rear=0,cabin=0,submit=0,main=0;
 renderer.render=function(scene,eye){
  if(eye.userData.rearMirror)rear++;
  return oldRender.call(this,scene,eye);
 };
 cockpit.update=function(state){
  const t=performance.now();oldUpdate.call(this,state);cabin=performance.now()-t;
 };
 const timedRender=ctx.presentation.render=function(t){
  const s=performance.now();oldPresent.call(this,t);submit=performance.now()-s;main++;
 };
 const rows=async(kind,n)=>{
  let prev=await next();
  const t=prev;
  for(let i=0;i<n;i++){
   if(!ctx.cockpit||ctx.paused||ctx.mapOpen||document.hidden||!cockpit.root.visible)throw Error('inactive');
   if(kind==='moving')keys.w=prev-t<900;
   rear=main=0;
   const now=await next();
   if(main!==1||now<=prev)throw Error('unexpected frame');
   stats[kind].push([+(now-prev).toFixed(3),+submit.toFixed(3),+cabin.toFixed(3),rear]);
   prev=now;
   if(kind==='moving'&&now-t>2600)break;
  }
  const r=stats[kind],frames=r.map(row=>row[0]),cpu=r.map(row=>row[1]);
  summary[kind]={count:r.length,median:p(frames,.5),p95:p(frames,.95),over20:frames.filter(f=>f>20).length,
   submit:p(cpu,.5),mirrors:r.reduce((a,b)=>a+b[3],0)};
 };
 try{
  for(let i=0;i<36;i++)await next();
  await rows('parked',180);
  // Separate timing pass. These queries wrap the main scene and post pass,
  // excluding the rear target. Never wait synchronously for a GPU result.
  if(timer){
   const pending=[];
   let remaining=60,bad=false;
   gl.getParameter(timer.GPU_DISJOINT_EXT);
   ctx.presentation.render=function(t){
    if(remaining<=0)return oldPresent.call(this,t);
    const q=gl.createQuery();
    remaining--;pending.push(q);
    gl.beginQuery(timer.TIME_ELAPSED_EXT,q);
    try{oldPresent.call(this,t)}finally{gl.endQuery(timer.TIME_ELAPSED_EXT)}
   };
   for(let i=0;i<150&&(pending.length||remaining>0);i++){
    await next();
    if(gl.getParameter(timer.GPU_DISJOINT_EXT))bad=true;
    while(pending.length&&gl.getQueryParameter(pending[0],gl.QUERY_RESULT_AVAILABLE)){
     const q=pending.shift();
     stats.gpu.push(+(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6).toFixed(4));gl.deleteQuery(q);
    }
   }
   if(bad||pending.length||remaining||stats.gpu.some(n=>!(n>0)))stats.gpu=[];
   for(const q of pending)gl.deleteQuery(q);
   if(stats.gpu.length)summary.gpu=[p(stats.gpu,.5),p(stats.gpu,.95)];
  }
  ctx.presentation.render=timedRender;
  // Count actual foreground draws once, separately from the timed frames.
  const visible=new Set();
  cockpit.root.traverseVisible(o=>visible.add(o));
  const direct=renderer.renderBufferDirect;
  let calls=0,triangles=0;
  renderer.renderBufferDirect=function(eye,scene,geo,mat,obj,group){
   if(eye===camera&&visible.has(obj)){
    calls++;
    if(obj.isMesh)triangles+=(geo.index||geo.attributes.position).count/3;
   }
   return direct.apply(this,arguments);
  };
  try{await next()}finally{renderer.renderBufferDirect=direct}
  if(!calls)throw Error('No cockpit rendered');
  summary.draws=calls;summary.triangles=Math.round(triangles);
  const {x,y}=ctx.player;
  await rows('moving',500);
  summary.distance=+Math.hypot(ctx.player.x-x,ctx.player.y-y).toFixed(2);
  summary.traffic=traffic().filter(c=>start.has(c)&&Math.hypot(c.x-start.get(c)[0],c.y-start.get(c)[1])>0).length;
  if(!summary.distance||!summary.traffic||gl.isContextLost())throw Error('Motion or graphics lost');
  return {stats,summary};
 }finally{
  keys.w=false;renderer.render=oldRender;ctx.presentation.render=oldPresent;cockpit.update=oldUpdate;
 }
}

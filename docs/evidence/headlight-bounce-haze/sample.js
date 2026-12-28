// Run only in a local test page with the references described in README.md.
async function sampleHeadlights({ctx,renderer,keys}){
 const next=()=>new Promise(resolve=>requestAnimationFrame(resolve));
 const gl=renderer.getContext(),timer=gl.getExtension('EXT_disjoint_timer_query_webgl2');
 const tier=ctx.quality,original=ctx.presentation.render;
 const frames=[],gpu=[],pending=[];
 let renders=0,queries=0,disjoint=false;
 if(!timer)throw Error('GPU timer unavailable');
 function check(){
  if(ctx.quality!==tier||ctx.cockpit||!ctx.vehicle||ctx.paused||ctx.mapOpen||
     document.hidden||gl.isContextLost())throw Error('Game or tier changed');
 }
 try{
  for(let i=0;i<60;i++)await next();
  check();
  // Time the whole main view, independently of the frame cadence sample.
  gl.getParameter(timer.GPU_DISJOINT_EXT);
  ctx.presentation.render=function(time){
   if(queries>=90)return original(time);
   const query=gl.createQuery();
   pending.push(query);queries++;
   gl.beginQuery(timer.TIME_ELAPSED_EXT,query);
   try{original(time)}finally{gl.endQuery(timer.TIME_ELAPSED_EXT)}
  };
  for(let i=0;i<180&&(queries<90||pending.length);i++){
   await next();check();
   if(gl.getParameter(timer.GPU_DISJOINT_EXT))disjoint=true;
   while(pending.length&&gl.getQueryParameter(pending[0],gl.QUERY_RESULT_AVAILABLE)){
    const query=pending.shift();
    gpu.push(+(gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6).toFixed(4));
    gl.deleteQuery(query);
   }
  }
  if(disjoint||gpu.length!==90||gpu.some(t=>!(t>0)))throw Error('Invalid GPU batch');
  ctx.presentation.render=function(time){renders++;original(time)};
  const {x,y}=ctx.vehicle;
  let previous=await next(),start=previous;
  for(let i=0;i<300;i++){
   if(i===120)start=previous;
   keys.w=i>=120&&previous-start<900;
   renders=0;
   const now=await next();
   check();
   if(renders!==1||now<=previous)throw Error('Invalid animation frame');
   frames.push(+(now-previous).toFixed(2));
   previous=now;
  }
  const metres=ctx.S*Math.hypot(ctx.vehicle.x-x,ctx.vehicle.y-y);
  if(metres<1||gl.getError()!==gl.NO_ERROR)throw Error('Motion or WebGL failure');
  return {tier,metres:+metres.toFixed(2),frames,gpu};
 }finally{
  keys.w=false;ctx.presentation.render=original;
  for(const query of pending)gl.deleteQuery(query);
 }
}

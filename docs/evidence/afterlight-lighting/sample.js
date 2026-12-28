// Run on the local test page with window.bench set as described in README.md.
async function sample({warm,frames,queries,moving}){
 const {ctx,camera,renderer,keys}=bench, gl=renderer.getContext();
 const timer=gl.getExtension('EXT_disjoint_timer_query_webgl2');
 const next=()=>new Promise(requestAnimationFrame);
 const gpu=[],intervals=[],pending=[],tiers=new Set();
 const pos=()=>camera.position.toArray().map(n=>+n.toFixed(4));
 const main=ctx.presentation.render;
 let bad=false,count=0;
 const startPos=pos();
 for(let i=0;i<warm;i++)await next();
 const startHour=ctx.extras.state.hour;
 if(!timer)throw Error('No timer');
 gl.getParameter(timer.GPU_DISJOINT_EXT);
 let prev=await next();
 for(let i=0;i<frames;i++){
  let now=await next();
  if(ctx.paused||!ctx.started||document.hidden||now<=prev)throw Error('inactive');
  intervals.push(+(now-prev).toFixed(2));prev=now;tiers.add(ctx.quality);
 }
 try{
  ctx.presentation.render=function(t){
    if(count>=queries)return main(t);
    const q=gl.createQuery();pending.push(q);count++;
    gl.beginQuery(timer.TIME_ELAPSED_EXT,q);
    try{main(t)}finally{gl.endQuery(timer.TIME_ELAPSED_EXT)}
  };
  for(let i=0;i<queries+100&&(count<queries||pending.length);i++){
   await next();
   if(gl.getParameter(timer.GPU_DISJOINT_EXT))bad=true;
   while(pending.length&&gl.getQueryParameter(pending[0],gl.QUERY_RESULT_AVAILABLE)){
    const q=pending.shift();gpu.push(+(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6).toFixed(4));gl.deleteQuery(q);
   }
  }
 }finally{ctx.presentation.render=main;for(const q of pending)gl.deleteQuery(q)}
 if(bad||gpu.length!==queries||gpu.some(t=>!(t>0))||gl.isContextLost())throw Error('bad GPU samples');
 const endPos=pos(), drive=[];
 prev=await next();const base=prev;
 try{
  if(moving)while(prev-base<2500){
   keys.w=prev-base<1050;const t=await next();drive.push(+(t-prev).toFixed(2));prev=t;
   tiers.add(ctx.quality);
  }
 }finally{keys.w=false}
 return {startHour,tiers:[...tiers],startPos,endPos,driveEnd:pos(),intervals,gpu,drive};
}

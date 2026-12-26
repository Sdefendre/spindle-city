(()=>{
const pick=document.querySelector('#autoDestination'),out=document.querySelector('#autoStatus');
if(!document.body.classList.contains('playing')||document.querySelector('#mapOverlay').classList.contains('hidden')||pick.length!==7)throw new Error('Map not ready');
const results=[],status=[],previous=pick.selectedIndex;
for(let round=-2;round<9;round++){
 const times=[];
 for(let k=0;k<pick.length;k++){
  const n=(k+round+pick.length)%pick.length;
  pick.selectedIndex=n;
  const changed=new Event("change",{bubbles:true});
  const t0=performance.now();
  pick.dispatchEvent(changed);
  times[n]=performance.now()-t0;
  if(status[n]!==undefined && status[n]!==out.textContent)throw new Error('Inconsistent route preview at '+n);
  status[n]=out.textContent;
 }
 if(round>=0)results.push(times);
}
pick.selectedIndex=previous;pick.dispatchEvent(new Event("change",{bubbles:true}));
const totals=results.map(xs=>xs.reduce((a,b)=>a+b,0)/xs.length).sort((a,b)=>a-b);
return {city:activeCity.id, mode:document.querySelector('#mode').textContent, statuses:status, results, summary:[totals[2],totals[4],totals[6]], samples:results.flat().length};
})()

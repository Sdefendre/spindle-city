// Keep the original Fall River record. Stamps are derived from discoveries,
// so old saves count immediately and Reset only clears the active city.
export const discoveryKey=id=>id==='fall-river'?'spindle-city-real-map-v2':'spindle-city-real-map-v3:'+id;

export function discoveries(city,storage){
 try{
  const saved=JSON.parse((storage??localStorage).getItem(discoveryKey(city.id)));
  if(Array.isArray(saved?.found))return new Set(city.places.map(([name])=>name).filter(name=>saved.found.includes(name)));
 }catch{}
 return new Set();
}

// The first five places in each city form its passport tour.
export function progress(city,found){
 const tour=city.places.slice(0,5).map(([name])=>name);
 const count=tour.filter(name=>found.has(name)).length;
 return {tour,count,stamped:count===5};
}

export function discoveryNotice(city,found,name){
 const {tour,stamped}=progress(city,found);
 if(stamped&&tour.includes(name))return `${city.name} passport stamp earned!`;
 return found.size===city.places.length?'Every landmark discovered. Keep exploring!':`${name} discovered · ${found.size} / ${city.places.length}`;
}

const icons={
 'fall-river':'M3 30V17l10-6v6l10-6v6l8-5v18z M29 13l1-9h3l1 26H31 M8 23v2m6-2v2m6-2v2m6-2v2',
 'new-bedford':'M3 23h32l-6 7H9z M18 4v15H6z M22 9v10h10z M6 34q4-3 8 0t8 0t8 0',
 boston:'M4 31h30M6 27h26M8 16h22M10 16a9 9 0 0 1 18 0M19 7V3M10 20v7m6-7v7m6-7v7m6-7v7'
};

export function renderPassport(container,cities,active,found,select){
 const buttons=cities.map(city=>{
  const current=city.id===active.id;
  const {count,stamped}=progress(city,current?found:discoveries(city));
  const button=document.createElement('button');
  button.className='city-choice'+(stamped?' stamped':'');
  button.setAttribute('aria-current',String(current));
  button.innerHTML=`<span class="city-seal" aria-hidden="true"><svg viewBox="0 0 38 38"><path d="${icons[city.id]}"/></svg></span>
   <span class="city-label"><b>${city.name}${current?'<small>Here</small>':''}</b>${city.districts}</span>
   <span class="city-score">${stamped?'Stamped':count+' / 5'}<span aria-hidden="true">${Array.from({length:5},(_,i)=>i<count?'<i class="visited"></i>':'<i></i>').join('')}</span></span>`;
  button.onclick=()=>select(city.id);
  return button;
 });
 container.replaceChildren(...buttons);
}

export function renderDiscoveries(container,city,places,found){
 const {tour,count,stamped}=progress(city,found);
 const title=document.createElement('strong');
 title.textContent=city.name+' passport · '+(stamped?'Stamp earned':count+' / 5');
 const names=places.map(({name})=>{
  const row=document.createElement('span');
  row.className='place'+(found.has(name)?' found':'');
  row.textContent=(found.has(name)?'✓ ':'◇ ')+name;
  return row;
 });
 const more=document.createElement('strong');
 more.textContent='More landmarks';
 container.replaceChildren(title,...names.slice(0,tour.length),more,...names.slice(tour.length));
}

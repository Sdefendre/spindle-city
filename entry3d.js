const city=window.activeCity;
// Start the opening lines and replies alongside the map, before the 3D downloads.
// Audio is optional and must never delay loading the city.
Promise.all([import('./npc-voice.js'),import('./preferences.js')]).then(([voice,prefs])=>{
 if(prefs.readPreference('sound')==='on')voice.warmOpening(city.id);
}).catch(()=>{});
import('./character-assets.js').then(m=>m.warmCharacters(city.id)).catch(()=>{});
async function loadCity(){
 if(!window[city.mapKey])await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=city.mapAsset;script.onload=resolve;script.onerror=()=>reject(new Error('Could not load '+city.name+' map data.'));document.head.append(script)});
 window.CITY_DATA=window[city.mapKey];
 if(window.Geo?.data!==window.CITY_DATA)window.Geo=window.createGeography(window.CITY_DATA);
 document.getElementById('bostonCredit').hidden=city.id!=='boston';
 const brandTitle=(city.brand||'SPINDLE CITY').replace(/\b\w+/g,w=>w[0]+w.slice(1).toLowerCase());
 document.title=`${brandTitle} Drive | ${city.name}`;
 const brandH1=document.querySelector('.brand h1');if(brandH1?.firstChild)brandH1.firstChild.nodeValue=city.brand||'SPINDLE CITY';
 const metaDesc=document.querySelector('meta[name="description"]');if(metaDesc)metaDesc.content=`Walk ${city.name} at street level in 3D. Explore real mapped streets, landmarks and waterfront.`;
 document.getElementById('game').setAttribute('aria-label',`3D ${city.name} street-level exploration game`);
 document.querySelectorAll('[data-city-name]').forEach(el=>el.textContent=city.name);
 document.querySelectorAll('[data-city-state]').forEach(el=>el.textContent=city.state);
 document.querySelectorAll('[data-city-short]').forEach(el=>el.textContent=city.short);
}
loadCity().then(()=>import('./play3d.js')).catch(error=>{console.error(error);document.getElementById('play').disabled=true;document.getElementById('play').textContent='Unable to start 3D';document.getElementById('loadStatus').textContent='3D could not start in this browser. Try Chrome or Safari with WebGL enabled, then reload.';});

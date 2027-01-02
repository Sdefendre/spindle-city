import {prepareCity} from './load-map.js';
import './startup-shell.js';
// A module script fires load even when its body was empty, truncated or invalid,
// so record that this entry really ran. The packed entry checks the marker.
window.__spindleEntryBooted=true;
const city=window.activeCity;
async function boot(){
 try{await (window.cityPreparation??prepareCity(city))}
 catch(error){
  console.error(error);
  window.failStartup('The city map couldn’t load. Check your connection and try again.');
  return;
 }
 // The map and game code get the connection first. Start the closest
 // speaker’s lines before background scenery. Never await a media file.
 const [voice,prefs,actors]=await Promise.all([import('./npc-voice.js'),import('./preferences.js'),import('./character-assets.js')]);
 if(prefs.readPreference('sound')==='on')voice.warmOpening(city.id);
 actors.warmCharacters(city.id);
 await import('./play3d.js');
}
boot().catch(error=>{
 console.error(error);
 window.failStartup('The game couldn’t finish loading. Try loading again.');
});

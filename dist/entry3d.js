import {prepareCity} from './load-map.js';
import './startup-shell.js';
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
boot().then(()=>{
 // The raw fallback finished loading, so a later Retry starts a normal packed
 // load. Clearing it any earlier would lose a Retry pressed mid-download.
 delete window.useRawGameOnRetry;
}).catch(error=>{
 // The raw path failed too. Drop the hint as well so the offered Retry returns
 // to a normal packed load instead of being pinned to a broken raw graph.
 delete window.useRawGameOnRetry;
 console.error(error);
 window.failStartup('The game couldn’t finish loading. Try loading again.');
});

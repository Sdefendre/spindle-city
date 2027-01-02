// Optional Pages optimization. Local development still serves dist/ directly.
// Output is a staging directory that already contains a copy of dist/.
import {compactCityMap} from './compact-map.mjs';
import {packPlayer} from '../../dist/player-pack.js';
import {clipPath} from '../../dist/voice-cast.js';
import {openingResidents} from '../../dist/npc-voice.js';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {gunzipSync,gzipSync} from 'node:zlib';
import {resolve,basename} from 'node:path';
import {fileURLToPath} from 'node:url';
const source=fileURLToPath(new URL('../../dist/',import.meta.url));
const dest=resolve(process.argv[2]||'');
if(!process.argv[2]||dest===resolve(source))throw Error('Pass the staging directory, separate from dist/');
let player,optimizedPlayer;
try{
 player=await readFile(resolve(source,'assets/models/compact/fall-river-player.glb.gz'));
 optimizedPlayer=gzipSync(packPlayer(gunzipSync(player)),{level:9});
}catch(error){
 console.warn('Using the standard player archive:',error.message);
}
let packedPlayer=null;
if(optimizedPlayer&&optimizedPlayer.length<player.length){
 packedPlayer='spindle-player-'+createHash('sha256').update(optimizedPlayer).digest('hex').slice(0,16)+'.glb.gz';
 await writeFile(resolve(dest,packedPlayer),optimizedPlayer);
 console.log(packedPlayer,optimizedPlayer.length,'bytes gzipped');
}
// Only the first approach clips need immutable URLs. Their audio bytes
// are identical to the recordings still served by the raw entry point.
const packedHellos={};
for(const id of Object.values(openingResidents)){
 const recording=await readFile(resolve(source,clipPath(id,'hello')));
 const hash=createHash('sha256').update(recording).digest('hex').slice(0,16);
 const directory='opening-'+String(id).padStart(2,'0')+'-'+hash;
 const file=directory+'/hello.mp3';
 await mkdir(resolve(dest,directory),{recursive:true});
 await writeFile(resolve(dest,file),recording);
 packedHellos[id]=file;
 console.log(file,recording.length,'opening voice bytes');
}
const result=await build({
 entryPoints:[resolve(source,'entry3d.js')],bundle:true,platform:'browser',format:'esm',
 define:{__SPINDLE_PACKED_PLAYER__:JSON.stringify(packedPlayer),__SPINDLE_PACKED_HELLOS__:JSON.stringify(packedHellos)},
 target:'es2022',outdir:dest,entryNames:'game-[hash]',minify:true,legalComments:'eof',
 external:['./vendor/wllama/index.min.js'],metafile:true,write:false
});
const [bundle]=result.outputFiles;
const file=basename(bundle.path);
if(result.outputFiles.length!==1||!bundle.text.includes('./vendor/wllama/index.min.js')||
 Object.keys(result.metafile.inputs).some(path=>/vendor\/(wllama|kokoro)\//.test(path)))throw Error('Unexpected optional model dependency');
const bytes=gzipSync(bundle.contents).length;
if(bytes>512*1024)throw Error('Startup JS exceeds 512 KiB compressed');
const mapAssets={boston:'boston-map.js','fall-river':'city-map.js','new-bedford':'new-bedford-map.js'};
const compactMaps={};
for(const [city,asset] of Object.entries(mapAssets)){
 const original=await readFile(resolve(source,'assets',asset),'utf8');
 const map=compactCityMap(original);
 const mapName=city+'-map-'+createHash('sha256').update(map).digest('hex').slice(0,16)+'.js';
 const mapBytes=gzipSync(map).length;
 if(mapBytes>=gzipSync(original).length)throw Error('Compact map no longer saves bandwidth for '+city);
 await writeFile(resolve(dest,mapName),map);
 compactMaps[city]=mapName;
 console.log(mapName,mapBytes,'bytes gzipped');
}

let html=await readFile(resolve(source,'index.html'),'utf8');
const boot='<script type="module" src="entry3d.js" onerror="failStartup()"></script>';
if(!html.includes(boot))throw Error('Cannot find the entry module');
// Select the entry before a preload can request the packed URL. The footer
// starts only that entry after the game UI and startup error handler exist.
html=html.replace(boot,'<script>window.startPackedGame();delete window.startPackedGame</script>');
const entry=await build({
 stdin:{resolveDir:fileURLToPath(new URL('.',import.meta.url)),contents:`
  import {preparePackedEntry} from './packed-entry.mjs';
  window.startPackedGame=preparePackedEntry(${JSON.stringify(file)});
 `},
 platform:'browser',bundle:true,format:'iife',target:'es2022',minify:true,write:false
});
// Discover the selected map before waiting on stylesheets. The classic
// cities script only reads the URL and saved city, and needs no body nodes.
const cities=await readFile(resolve(source,'cities.js'),'utf8');
const geography=await readFile(resolve(source,'geography.js'),'utf8');
if(/<\/script/i.test(cities+geography))throw Error('A classic script contains an end tag');
const tag='<script src="cities.js"></script><script src="geography.js"></script>';
const shellTag='<script src="startup-shell.js"></script>';
const styleFiles=['style.css','photo.css','hud.css'];
const SHELL_NAMES=['./index.html','./style.css','./app.js','./photo.css','./hud.css','./manifest.webmanifest','./umbrellas.js'];
const styles=styleFiles.map(name=>`<link rel="stylesheet" href="${name}">`).join('');
if(!html.includes(tag)||!html.includes(styles)||!html.includes(shellTag))throw Error('Missing startup shell');
const shell=await readFile(resolve(source,'startup-shell.js'),'utf8');
if(/<\/script/i.test(shell))throw Error('The startup shell contains an end tag');
// The complete first-screen cascade travels with the shell, preserving the
// stylesheet order without making first paint wait for three more requests.
const css=(await Promise.all(styleFiles.map(name=>readFile(resolve(source,name),'utf8')))).join('\n');
if(/<\/style/i.test(css)||/@(?:import|charset)\b/i.test(css))throw Error('Cannot inline the startup styles');
// Decode the selected map and index the streets as soon as it arrives.
// Observe early rejection immediately. The entry module still receives the
// original rejected promise and shows the same load error as local play.
const early=await build({
 stdin:{resolveDir:source,contents:`
  import {prepareCity} from './load-map.js';
  window.cityPreparation=prepareCity(window.activeCity);
  window.cityPreparation.catch(()=>{});
 `},
 platform:'browser',bundle:true,format:'iife',target:'es2022',minify:true,write:false
});
const preload=`<script>${entry.outputFiles[0].text}</script><script>${cities}
window.activeCity.compactMap=${JSON.stringify(compactMaps)}[window.activeCity.id];
${geography}
${early.outputFiles[0].text}
</script>`;
html=html.replace(tag,'').replace(styles,()=>preload+'<style>'+css+'</style>')
 .replace(shellTag,()=>'<script>'+shell+'</script>');
const worker=await readFile(resolve(source,'sw.js'),'utf8');
const playerArchive="const PLAYER_ARCHIVE='';",startupFiles='const STARTUP_FILES=[];';
if(!worker.includes(playerArchive)||!worker.includes(startupFiles))throw Error('Missing startup cache entries in the service worker');
// The cache names come from VERSION, so a deploy that changes a shipped file
// without a manual bump would rewrite the live SHELL_CACHE in place and leave
// the retired bundle, map and hello entries behind forever. Fold a digest of
// the bytes this deploy ships into the version so each changed release gets
// its own caches and activate() can retire the old ones.
const startup=[...Object.values(compactMaps),file];
const shellBytes=await Promise.all(SHELL_NAMES.map(name=>
 readFile(resolve(dest,name.slice(2))).catch(()=>Buffer.alloc(0))));
const releaseDigest=createHash('sha256')
 .update(JSON.stringify({startup,player:packedPlayer||'',hellos:packedHellos}))
 .update(Buffer.concat(shellBytes))
 .digest('hex').slice(0,12);
const version=/VERSION='([^']+)'/.exec(worker);
if(!version)throw Error('Missing VERSION in the service worker');
await writeFile(resolve(dest,'sw.js'),worker
 .replace(playerArchive,()=>`const PLAYER_ARCHIVE=${JSON.stringify(packedPlayer||'')};`)
 .replace(startupFiles,()=>`const STARTUP_FILES=${JSON.stringify(startup)};`)
 .replace(version[0],()=>`VERSION='${version[1]}-${releaseDigest}'`));
await writeFile(bundle.path,bundle.contents);
await writeFile(resolve(dest,'index.html'),html);
console.log(file,Object.keys(result.metafile.inputs).length,'modules,',bytes,'bytes gzipped');

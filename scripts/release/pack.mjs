// Optional Pages optimization. Local development still serves dist/ directly.
// Output is a staging directory that already contains a copy of dist/.
import {ASSETS} from '../../dist/engine/manifest.js';
import {clipPath} from '../../dist/voice-cast.js';
import {openingResidents} from '../../dist/npc-voice.js';
import {createHash} from 'node:crypto';
import {build,transform} from 'esbuild';
import {mkdir,readFile,writeFile,access} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {resolve,basename} from 'node:path';
import {fileURLToPath} from 'node:url';
const source=fileURLToPath(new URL('../../dist/',import.meta.url));
const dest=resolve(process.argv[2]||'');
if(!process.argv[2]||dest===resolve(source))throw Error('Pass the staging directory, separate from dist/');

// Every baked asset the manifest names must exist.
for(const file of Object.values(ASSETS))await access(resolve(source,file));
const maps=Object.keys(ASSETS).filter(k=>k.startsWith('map-'));
const compactMaps=Object.fromEntries(maps.filter(k=>!k.endsWith('-outer')).map(k=>[k.slice(4),ASSETS[k]]));
if(Object.keys(compactMaps).length<3||!ASSETS['char-player']||!ASSETS.surfaces)throw Error('Baked startup assets are missing');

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
}

const common={bundle:true,platform:'browser',format:'esm',target:'es2022',outdir:dest,minify:true,legalComments:'eof',metafile:true,write:false};
const world=await build({...common,entryPoints:[resolve(source,'engine/world-worker.js')],entryNames:'world-[hash]'});
const [worldBundle]=world.outputFiles;
const worldFile=basename(worldBundle.path);

const result=await build({
 ...common,entryPoints:[resolve(source,'entry3d.js')],entryNames:'game-[hash]',
 define:{__WORLD_WORKER__:JSON.stringify(worldFile),__SPINDLE_PACKED_HELLOS__:JSON.stringify(packedHellos)},
 external:['./vendor/wllama/index.min.js']
});
const [bundle]=result.outputFiles;
const file=basename(bundle.path);
if(result.outputFiles.length!==1||!bundle.text.includes('./vendor/wllama/index.min.js')||
 Object.keys(result.metafile.inputs).some(path=>/vendor\/(wllama|kokoro)\//.test(path)))throw Error('Unexpected optional model dependency');
const bytes=gzipSync(bundle.contents).length+gzipSync(worldBundle.contents).length;
if(bytes>256*1024)throw Error('Startup JS exceeds 256 KiB compressed');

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
const cities=await readFile(resolve(source,'cities.js'),'utf8');
if(/<\/script/i.test(cities))throw Error('A classic script contains an end tag');
const tag='<script src="cities.js"></script>';
const shellTag='<script src="startup-shell.js"></script>';
const styleFiles=['style.css','photo.css','hud.css'];
const styles=styleFiles.map(name=>`<link rel="stylesheet" href="${name}">`).join('');
if(!html.includes(tag)||!html.includes(styles)||!html.includes(shellTag))throw Error('Missing startup shell');
const shell=await readFile(resolve(source,'startup-shell.js'),'utf8');
if(/<\/script/i.test(shell))throw Error('The startup shell contains an end tag');
// The complete first-screen cascade travels with the shell.
const css=(await transform((await Promise.all(styleFiles.map(name=>readFile(resolve(source,name),'utf8')))).join('\n'),{loader:'css',minify:true})).code;
if(/<\/style/i.test(css)||/@(?:import|charset)\b/i.test(css))throw Error('Cannot inline the startup styles');
// Start downloading the selected map and the surfaces alongside the bundle.
// A pending raw-map retry skips the early map request.
const early=`(()=>{const c=window.activeCity,m=${JSON.stringify(compactMaps)}[c.id],e=window.earlyFiles={};
const get=f=>{e[f]=fetch(f,{priority:'high'});e[f].catch(()=>{})};
let retry=false;try{retry=sessionStorage.getItem('spindle-city-raw-map-retry-v1')!==null}catch{}
if(m){c.compactMap=m;if(!retry)get(m)}get(${JSON.stringify(ASSETS.surfaces)})})();`;
const preload=`<script>${entry.outputFiles[0].text}</script><script>${cities}
${early}</script>`;
html=html.replace(tag,'').replace(styles,()=>preload+'<style>'+css+'</style>')
 .replace(shellTag,()=>'<script>'+shell+'</script>');

const worker=await readFile(resolve(source,'sw.js'),'utf8');
const playerArchive="const PLAYER_ARCHIVE='';",startupFiles='const STARTUP_FILES=[];';
if(!worker.includes(playerArchive)||!worker.includes(startupFiles))throw Error('Missing startup cache entries in the service worker');
await writeFile(resolve(dest,'sw.js'),worker.replace(playerArchive,
 ()=>`const PLAYER_ARCHIVE=${JSON.stringify(ASSETS['char-player'])};`).replace(startupFiles,
 ()=>`const STARTUP_FILES=${JSON.stringify([...maps.map(k=>ASSETS[k]),ASSETS.surfaces,file,worldFile])};`));
await writeFile(bundle.path,bundle.contents);
await writeFile(worldBundle.path,worldBundle.contents);
await writeFile(resolve(dest,'index.html'),html);
console.log(file,worldFile,Object.keys(result.metafile.inputs).length,'modules,',bytes,'bytes gzipped');

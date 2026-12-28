// Optional Pages optimization. Local development still serves dist/ directly.
// Output is a staging directory that already contains a copy of dist/.
import {compactCityMap} from './compact-map.mjs';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import {readFile,writeFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {resolve,basename} from 'node:path';
import {fileURLToPath} from 'node:url';
const source=fileURLToPath(new URL('../../dist/',import.meta.url));
const dest=resolve(process.argv[2]||'');
if(!process.argv[2]||dest===resolve(source))throw Error('Pass the staging directory, separate from dist/');
const result=await build({
 entryPoints:[resolve(source,'entry3d.js')],bundle:true,platform:'browser',format:'esm',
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
const boot='<script type="module" src="entry3d.js"></script>';
if(!html.includes(boot))throw Error('Cannot find the entry module');
// A cached page may refer to the previous deploy's hash. A load error
// can still boot from the original source modules retained on Pages.
html=html.replace('</head>','<link rel="modulepreload" href="'+file+'"></head>')
 .replace(boot,`<script type="module" src="${file}" onerror="import('./entry3d.js')"></script>`);
// Discover the selected map before waiting on stylesheets. The classic
// cities script only reads the URL and saved city, and needs no body nodes.
const cities=await readFile(resolve(source,'cities.js'),'utf8');
const geography=await readFile(resolve(source,'geography.js'),'utf8');
if(/<\/script/i.test(cities+geography))throw Error('A classic script contains an end tag');
const tag='<script src="cities.js"></script><script src="geography.js"></script>';
const styles='<link rel="stylesheet"';
if(!html.includes(tag)||!html.includes(styles))throw Error('Missing map bootstrap');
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
const preload=`<script>${cities}
window.activeCity.compactMap=${JSON.stringify(compactMaps)}[window.activeCity.id];
${geography}
${early.outputFiles[0].text}
</script>`;
html=html.replace(tag,'').replace(styles,()=>preload+styles);
await writeFile(bundle.path,bundle.contents);
await writeFile(resolve(dest,'index.html'),html);
console.log(file,Object.keys(result.metafile.inputs).length,'modules,',bytes,'bytes gzipped');

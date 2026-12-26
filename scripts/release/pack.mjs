// Optional Pages optimization. Local development still serves dist/ directly.
// Output is a staging directory that already contains a copy of dist/.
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
let html=await readFile(resolve(source,'index.html'),'utf8');
const boot='<script type="module" src="entry3d.js"></script>';
if(!html.includes(boot))throw Error('Cannot find the entry module');
// A cached page may refer to the previous deploy's hash. A load error
// can still boot from the original source modules retained on Pages.
html=html.replace('</head>','<link rel="modulepreload" href="'+file+'"></head>')
 .replace(boot,`<script type="module" src="${file}" onerror="import('./entry3d.js')"></script>`);
// Start the selected map while the browser is downloading and parsing Three.
for(const name of ['cities','geography']){
 const code=await readFile(resolve(source,name+'.js'),'utf8');
 if(/<\/script/i.test(code))throw Error('A classic script contains an end tag');
 const preload=name==='cities'?"\n{const hint=document.createElement('link');hint.rel='preload';hint.as='script';hint.href=window.activeCity.mapAsset;document.head.append(hint)}":'';
 const tag='<script src="'+name+'.js"></script>';
 if(!html.includes(tag))throw Error('Missing '+name);
 html=html.replace(tag,()=>'<script>'+code+preload+'</script>');
}
await writeFile(bundle.path,bundle.contents);
await writeFile(resolve(dest,'index.html'),html);
console.log(file,Object.keys(result.metafile.inputs).length,'modules,',bytes,'bytes gzipped');

// Static server that gzips text like GitHub Pages, for fair local benchmarks.
// Usage: node scripts/serve.mjs <dir> [port]
import http from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {resolve,extname,sep} from 'node:path';

const root=resolve(process.argv[2]||'dist'),port=Number(process.argv[3]||8080);
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json',
 '.webmanifest':'application/manifest+json','.mp3':'audio/mpeg','.wav':'audio/wav','.webp':'image/webp','.wasm':'application/wasm','.txt':'text/plain'};
const cache=new Map();
http.createServer(async(req,res)=>{
 try{
  let path=decodeURIComponent(new URL(req.url,'http://x').pathname);
  if(path.endsWith('/'))path+='index.html';
  const file=resolve(root,'.'+path);
  if(!file.startsWith(root+sep))throw Error('outside');
  const type=types[extname(file)]||'application/octet-stream';
  const headers={'content-type':type,'cache-control':'max-age=600'};
  let body;
  if(/text|json|javascript/.test(type)&&/gzip/.test(req.headers['accept-encoding']||'')){
   const key=file+(await stat(file)).mtimeMs;
   if(!cache.has(key))cache.set(key,gzipSync(await readFile(file)));
   body=cache.get(key);headers['content-encoding']='gzip';
  }else body=await readFile(file);
  res.writeHead(200,{...headers,'content-length':body.length});res.end(body);
 }catch{res.writeHead(404);res.end('Not found')}
}).listen(port,'127.0.0.1',()=>console.log(`Serving ${root} on http://127.0.0.1:${port}/`));

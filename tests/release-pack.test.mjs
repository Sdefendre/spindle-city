import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {cpSync,existsSync,mkdtempSync,readFileSync,rmSync,appendFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('..',import.meta.url));
// pack.mjs needs the pinned build-only esbuild. CI installs it for the bundle
// step, which also runs pack.mjs, so skip here when it is not present yet.
const hasEsbuild=existsSync(join(root,'scripts/release/node_modules/esbuild'));
const skip=hasEsbuild?false:'run npm ci --prefix scripts/release first';

// pack.mjs writes the Pages staging tree. It must give every changed release a
// distinct cache VERSION, otherwise the service worker rewrites the live shell
// cache in place and never retires the previous bundle, maps or hellos.
function pack(t,{edit}={}){
 const dir=mkdtempSync(join(tmpdir(),'spindle-pack-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 cpSync(join(root,'dist'),dir,{recursive:true});
 if(edit)appendFileSync(join(dir,edit.file),edit.text);
 execFileSync(process.execPath,[join(root,'scripts/release/pack.mjs'),dir],{cwd:root,stdio:'pipe'});
 return {dir,sw:readFileSync(join(dir,'sw.js'),'utf8')};
}
const version=sw=>/VERSION='([^']+)'/.exec(sw)?.[1];

test('the packed service worker keeps the hand-written version and adds a release digest',{skip},t=>{
 const {sw}=pack(t);
 const source=readFileSync(join(root,'dist/sw.js'),'utf8');
 const base=/VERSION='([^']+)'/.exec(source)[1];
 const packed=version(sw);
 assert.ok(packed?.startsWith(base+'-'),'the version should extend the hand-written one');
 assert.match(packed,/-[a-f0-9]{12}$/);
 // The placeholders must still be filled in.
 assert.doesNotMatch(sw,/const STARTUP_FILES=\[\];/);
 assert.doesNotMatch(sw,/const PLAYER_ARCHIVE='';/);
});

test('an identical rebuild produces an identical version',{skip},t=>{
 assert.equal(version(pack(t).sw),version(pack(t).sw));
});

test('a changed shell file changes the version so the old cache is retired',{skip},t=>{
 const base=version(pack(t).sw);
 for(const file of ['app.js','style.css','index.html']){
  const changed=version(pack(t,{edit:{file,text:'\n/* release probe */\n'}}).sw);
  assert.notEqual(changed,base,file+' should change the cache version');
 }
});

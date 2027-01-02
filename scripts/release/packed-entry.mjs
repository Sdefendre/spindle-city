const ENTRY_RETRY='spindle-city-raw-entry-retry-v1';

export function preparePackedEntry(bundle,globals=window,doc=document){
 const target=JSON.stringify([globals.location.href,bundle]);
 let retryRaw=false;
 try{
  const storage=globals.sessionStorage,saved=storage.getItem(ENTRY_RETRY);
  if(saved!==null)storage.removeItem(ENTRY_RETRY);
  retryRaw=saved===target;
 }catch{/* Storage restrictions leave the ordinary entry available. */}

 function load(src,onerror,onload){
  const script=doc.createElement('script');
  script.type='module';
  script.async=false;
  script.src=src;
  script.onerror=onerror;
  if(onload)script.onload=onload;
  doc.body.append(script);
 }
 const loadRaw=()=>load('./entry3d.js',()=>globals.failStartup());
 if(retryRaw)return loadRaw;

 const useRaw=()=>{try{globals.sessionStorage.setItem(ENTRY_RETRY,target)}catch{}};
 globals.useRawGameOnRetry=useRaw;
 const preload=doc.createElement('link');
 preload.rel='modulepreload';
 preload.href=bundle;
 doc.head.append(preload);
 const settled=()=>{if(globals.useRawGameOnRetry===useRaw)delete globals.useRawGameOnRetry};
 return ()=>load(bundle,()=>{settled();loadRaw()},settled);
}

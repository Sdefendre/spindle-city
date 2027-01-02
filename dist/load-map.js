// An older page may refer to a hashed asset retired by the next deploy.
// Keep the normal map URL as the fallback for that page and for local play.
function insert(src){
 return new Promise((resolve,reject)=>{
  const script=document.createElement('script');
  script.src=src;
  script.onload=resolve;
  script.onerror=()=>reject(new Error('Failed to load '+src));
  document.head.append(script);
 });
}

const MAP_RETRY='spindle-city-raw-map-retry-v1';
function takeMapRetry(globals,target){
 try{
  const storage=globals.sessionStorage,saved=storage.getItem(MAP_RETRY);
  if(saved!==null)storage.removeItem(MAP_RETRY);
  return saved===target;
 }catch{return false}
}

export async function loadMap(city,globals=window,load=insert){
 function read(){
  const data=globals[city.mapKey];
  // The original Fall River extract predates the city identifier.
  if(!data||(data.city??'fall-river')!==city.id)return;
  if(Number.isFinite(data.width)&&Number.isFinite(data.height)&&
     Array.isArray(data.roads)&&Array.isArray(data.buildings))return data;
 }
 // A retry can skip a stalled compact URL once without changing the link.
 // A different city, address, or build still takes its normal compact path.
 const target=JSON.stringify([city.id,city.compactMap,globals.location?.href]);
 const retry=takeMapRetry(globals,target);
 const useRaw=()=>{try{globals.sessionStorage.setItem(MAP_RETRY,target)}catch{}};
 if(!read()&&city.compactMap&&!retry){
  globals.useRawMapOnRetry=useRaw;
  try{await load(city.compactMap)}catch{/* retry below */}
  finally{if(globals.useRawMapOnRetry===useRaw)delete globals.useRawMapOnRetry}
 }
 // The raw fallback stays retryable. A second Retry pressed while the larger
 // raw map is still loading must skip the stalled compact URL again instead of
 // bouncing back to it, so keep the hint armed until the raw map arrives.
 if(retry&&!read())globals.useRawMapOnRetry=useRaw;
 if(!read())await load(city.mapAsset);
 if(!read())throw Error('Missing map data for '+city.name);
 if(globals.useRawMapOnRetry===useRaw)delete globals.useRawMapOnRetry;
 return read();
}

// Share the same map validation and raw-asset fallback on Pages and in dist/.
// Pages can finish this while the much larger renderer module is in flight.
export async function prepareCity(city,globals=window,load=insert){
 const data=await loadMap(city,globals,load);
 globals.CITY_DATA=data;
 if(globals.Geo?.data!==data)globals.Geo=globals.createGeography(data);
}

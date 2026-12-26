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

export async function loadMap(city,globals=window,load=insert){
 function read(){
  const data=globals[city.mapKey];
  // The original Fall River extract predates the city identifier.
  if(!data||(data.city??'fall-river')!==city.id)return;
  if(Number.isFinite(data.width)&&Number.isFinite(data.height)&&
     Array.isArray(data.roads)&&Array.isArray(data.buildings))return data;
 }
 if(!read()&&city.compactMap){
  try{await load(city.compactMap)}catch{/* retry below */}
 }
 if(!read())await load(city.mapAsset);
 if(!read())throw Error('Missing map data for '+city.name);
 return read();
}

// Share the same map validation and raw-asset fallback on Pages and in dist/.
// Pages can finish this while the much larger renderer module is in flight.
export async function prepareCity(city,globals=window,load=insert){
 const data=await loadMap(city,globals,load);
 globals.CITY_DATA=data;
 if(globals.Geo?.data!==data)globals.Geo=globals.createGeography(data);
}

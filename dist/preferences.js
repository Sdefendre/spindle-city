// The previous namespace is read-only. Never remove a player's rollback copy.
export const LEGACY_PREFIX='tesla-city-';
const PREFIX='spindle-city-';
const choices={graphics:['auto','high','balanced','mobile'],sound:['on','off']};

// A present current key always takes precedence, even if it needs a default.
function resolvePreference(name,current,legacy){
 const allowed=choices[name],value=current??legacy,valid=allowed.includes(value);
 return {value:valid?value:allowed[0],migrate:current===null&&valid};
}

export function readPreference(name,storage){
 try{
  storage??=globalThis.localStorage;
  const current=storage.getItem(PREFIX+name)??null;
  const legacy=current===null?storage.getItem(LEGACY_PREFIX+name):null;
  const {value,migrate}=resolvePreference(name,current,legacy);
  if(migrate)writePreference(name,value,storage);
  return value;
 }catch{return choices[name][0]}
}

export function writePreference(name,value,storage){
 try{(storage??globalThis.localStorage).setItem(PREFIX+name,value)}catch{}
}

'use strict';
// Destinations load independently. The first five places form each passport tour.
window.CITY_CONFIGS={
 fallRiver:{
  id:'fall-river',short:'FR',name:'Fall River',state:'MASSACHUSETTS',brand:'SPINDLE CITY',mapKey:'CITY_DATA',
  mapAsset:'assets/city-map.js',fallbackSpawn:[1966,4130],highwayRoadId:'9099615',highway:/I[- ]?195|Interstate 195/i,highwayLabel:'I-195 access',
  districts:'Waterfront, downtown and South End',
  intro:'Real Fall River streets. A whole new perspective.',welcome:'WELCOME TO FALL RIVER',
  places:[
   ['Battleship Cove','Museum ships beside the waterfront.'],['Bicentennial Park','The riverfront park along Davol Street.'],['Fall River City Hall','Government Center, above Interstate 195.'],['Lizzie Borden House','The historic house on Second Street.'],['Fall River Heritage State Park','Green space beside the waterfront.'],['Quequechan Rail Trail','Follow the river through the city.'],['Kennedy Park','The South End’s historic park.']],
  tours:['Academy Building','Fall River City Hall','Lizzie Borden House','Fall River Justice Center','Narrows Center for the Arts','Tecumseh Mill No.1']
 },
 newBedford:{
  id:'new-bedford',short:'NB',name:'New Bedford',state:'MASSACHUSETTS',brand:'HARBOR CITY',mapKey:'NEW_BEDFORD_DATA',
  mapAsset:'assets/new-bedford-map.js',fallbackSpawn:[2280,1340],spawnPlace:'New Bedford City Hall',
  // The southbound John F. Kennedy Highway. The northbound side only leaves the map.
  highwayRoadId:'9082822',highwayLabel:'Route 18 access',
  districts:'Historic district and working waterfront',
  intro:'Real New Bedford streets, the historic district and working waterfront.',welcome:'WELCOME TO NEW BEDFORD',
  places:[
   ['New Bedford Whaling Museum','The historic whaling district beside Johnny Cake Hill.'],["Seamen's Bethel",'The sailors’ chapel above the waterfront.'],['U.S. Custom House','Greek Revival landmark on North Second Street.'],['New Bedford City Hall','The civic center in the downtown street grid.'],['New Bedford Fishing Heritage Center','Working-waterfront history on the harbor.'],['State Pier','A real mapped harbor landmark and port access.'],['Custom House Square Park','A green pause in the historic district.']],
  tours:['New Bedford Whaling Museum',"Seamen's Bethel",'U.S. Custom House','New Bedford City Hall','New Bedford Fishing Heritage Center','State Pier']
 },
 boston:{
  id:'boston',short:'BOS',name:'Boston',state:'MASSACHUSETTS',brand:'HUB CITY',mapKey:'BOSTON_DATA',
  mapAsset:'assets/boston-map.js',fallbackSpawn:[2313,3056],spawnPlace:'Massachusetts State House',
  highwayRoadId:'828869387',highwayLabel:'Storrow Drive',
  districts:'Beacon Hill, Back Bay and the North End',
  intro:'Follow Beacon Street from the State House to the Common.',welcome:'WELCOME TO BOSTON',
  places:[
   ['Faneuil Hall','The market hall beside Quincy Market.'],
   ['Old North Church','The steeple above Salem Street in the North End.'],
   ['Massachusetts State House','Look for the gold dome above Boston Common.'],
   ['USS Constitution','The historic frigate at the Charlestown Navy Yard.'],
   ['Trinity Church','The stone church on Copley Square.'],
   ['Boston City Hall','Government Center on Congress Street.'],
   ['Custom House Tower','The tower above McKinley Square.']
  ],
  tours:['Faneuil Hall','Old North Church','Massachusetts State House','USS Constitution','Trinity Church','Boston City Hall','Custom House Tower']
 }
};
window.CITY_SELECTION_KEY='spindle-city-selected-city-v1';
const cityById=id=>Object.values(window.CITY_CONFIGS).find(city=>city.id===id);
const requestedCity=new URLSearchParams(window.location?.search).get('city');
const savedCity=(()=>{try{return localStorage.getItem(window.CITY_SELECTION_KEY)}catch{return null}})();
window.activeCity=cityById(requestedCity)||cityById(savedCity)||window.CITY_CONFIGS.fallRiver;
window.activeCityId=window.activeCity.id;

// DOM-free dialogue. The high setting has 24 pedestrians, so every city ships 24 locals.
const PEOPLE={
fallriver:{names:['Maya Santos', 'Nina Cordeiro', 'Derrick Leal', 'Tessa Pacheco', 'Cal Brooks', 'Luz Medeiros', 'Owen Duarte', 'Rita Silva', 'Frankie Goulart', 'Pia Moniz', 'Andre Bettencourt', 'Jules Correia', 'Theo Cabral', 'Marisol Tavares', 'Grant Macedo', 'Celia Rocha', 'Vincent Faria', 'Imani Lopes', 'Rory Raposo', 'Bea Viveiros', 'Sonia Mello', 'Evan Arruda', 'Nico Soares', 'Dana Ferreira'],landmark:'the mills and the Taunton River',welcome:['The river keeps the weather honest.','The mills look stern, but the people are friendly.','A hill is just a viewpoint with bad publicity.','You are never far from a good bakery here.'],place:['the riverwalk after sunset','a table near the old mill windows','a corner store with an opinion about every road','the overlook when the city lights come on'],tips:['Brake before the hill, not halfway down it.','The tight streets reward patience more than horsepower.','Give the buses room; they know the corners better than we do.','If a street looks too steep, it is probably scenic.']},
newbedford:{names:['Jo Pina', 'Elena Duarte', 'Malik Reed', 'Rosa Fernandes', 'Leo Amaral', 'Carmen Araujo', 'Mateo Silva', 'Tori Borden', 'Dante Lopes', 'Iris Correia', 'Paulo Costa', 'Wren Cabral', 'Gabe Medeiros', 'Mina Faria', 'Omar Sousa', 'Celeste Rocha', 'Eli Moniz', 'June Tavares', 'Rafael Mello', 'Kira Goulart', 'Sadie Viveiros', 'Noel Bettencourt', 'Marco Ferreira', 'Asha Raposo'],landmark:'the working waterfront and old wharves',welcome:['The harbor runs on tide time, not meeting time.','Around here, the gulls have stronger opinions than parking signs.','The boats are early risers; the rest of us negotiate.','Salt air makes a short walk feel like an outing.'],place:['the working waterfront before lunch','a wharf bench with a coffee','the museum district when it is quiet','a fish market where everyone knows the price'],tips:['Near the harbor, leave an extra beat for every turn.','Watch the loading zones; they change the shape of a street fast.','Take the cobbles gently and your suspension will thank you.','If you smell the ocean, you are probably driving toward the view.']},
boston:{names:['Avery Chen','Samira Hayes','Noah Flynn','Priya Desai','Miles O’Rourke','Zoe Kaplan','Andre Wallace','Mina Park','Elias Romano','Keisha Grant','Finn Callahan','Leila Brooks','Jonah Mercer','Talia Nguyen','Micah Sullivan','Rhea Patel','Owen Baptiste','Sloane Kim','Diego Alvarez','Harper Wells','Nora Feldman','Quincy Price','Amir Haddad','Cleo Martin'],landmark:'the Common, the harbor, and the side streets',welcome:['Boston is easier once you stop expecting it to be symmetrical.','A shortcut here is mostly a confidence exercise.','The brick has excellent memory.','There is always a faster route, and it is usually closed today.'],place:['a bench on the Common','the harbor walk before the crowds','a side street with a very good lunch counter','a bookstore that makes you miss your turn'],tips:['Read the lane markings twice, then trust the crosswalk.','Leave room for someone who has already decided to merge.','The cleanest route is rarely the fastest one.','A confident blinker is the closest thing to local diplomacy.']}};
const ROLES=['barista','bike mechanic','library aide','harbor hand','community gardener','night-shift nurse','architectural sketcher','music teacher','delivery cyclist','retired ferry mate','museum volunteer','line cook','transit dispatcher','dog walker','union electrician','ceramics student','bookshop clerk','youth coach','florist','software tester','photography student','city planner','carpenter','radio producer'];
const INTERESTS=['birdwatching','old maps','pickup basketball','window boxes','vinyl records','neighborhood history','street photography','kayaking','bread baking','public art','weather reports','tiny diners','bridge design','live jazz','repair cafés','running routes','local theater','garden swaps','ferry schedules','used paperbacks','night skies','good soup','bus routes','bad puns'];
const SPECIALTIES=['finding a quiet view','spotting a decent lunch counter','reading the weather off the water','navigating old streets','keeping a bike alive','knowing which block is lively','finding public art','choosing the calm route','hearing a good band early','locating reliable coffee','explaining local history','avoiding construction','catching the best light','finding an open bench','telling a hill from a cliff','choosing a walkable detour','seeing the small details','making newcomers feel oriented','picking a scenic turn','finding a late bite','recognizing a useful shortcut','knowing when to slow down','making the waterfront feel close','rescuing a day with a joke'];
// Fixed speech copy for offline TTS baking. Only `city` varies by city; every
// other word is stable for a pedestrian ID no matter where it is spawned.
const STORIES=[
 ['Hey, how’s it going?', 'I’ve been up since four pulling espresso shots. Tell me you’re here for a walk.', 'Take your coffee down to the water. I saw a heron there this morning.', 'Go easy on the turns. I’ve lost two coffees on this block.', 'Oh, hey! Did you ever spot that heron?'],
 ['Nice to see a new face.', 'I’ve got a shoebox full of receipts from places that closed down. Even the bike shop next door.', 'There is always a quieter block nearby.', 'Leave space for people with groceries.', 'You again. I found another receipt in my coat.'],
 ['Out for a walk?', 'My grandmother taught me every shortcut worth walking.', 'Look for the little gardens between buildings.', 'Pick a lane early. People get pretty attached to theirs.', 'Welcome back. I still vote for the scenic shortcut.'],
 ['Hey there, stranger.', 'I once missed my bus and found my favorite diner instead.', 'Good cities reward being a little late.', 'A calm turn beats a clever turn.', 'You came back. The diner is still excellent.'],
 ['Hi, my friend.', 'I keep a spare umbrella in every bag I own.', 'The best views rarely advertise themselves.', 'Wet pavement changes every stopping distance.', 'Back so soon? You can borrow my umbrella if you need it.'],
 ['Glad you stopped.', 'I can tell the time by which bakery smells strongest.', 'Follow the good bread and you will be fine.', 'Do not race a delivery van. They have places to be.', 'You’re back! Smells like they’ve got fresh bread out.'],
 ['Hey, how are you?', 'I photograph shadows more than people. Less paperwork.', 'Late light makes ordinary corners look expensive.', 'Watch for doors opening beside parked cars.', 'Back again. The shadows improved while you were gone.'],
 ['You look curious.', 'I learned to skate before I learned to parallel park.', 'A small detour can rescue an ordinary afternoon.', 'Park gently. Curbs remember everything.', 'Hi again. I still cannot parallel park gracefully.'],
 ['What’s up, neighbor?', 'I have a plant that survives entirely on compliments.', 'Find a place where people are reading outside.', 'Signal early. It is free and wildly effective.', 'Back already? My plant says hello too.'],
 ['Good to meet you.', 'I once carried a cake three miles without dropping it.', 'The local walk is better without a destination.', 'Give buses their room. They earned it.', 'Welcome back. The cake made it, somehow.'],
 ['Oh, hi there!', 'I know three songs for every kind of weather.', 'Listen for music before you pick a direction.', 'Leave a little room at crosswalks.', 'You again. Today feels like a second-verse day.'],
 ['Hey, neighbor.', 'My best recipes begin with whatever was on sale.', 'Small storefronts usually have the best stories.', 'Brake easy. I’ve got a pot of soup riding home with me.', 'Back again. I still have no recipe written down.'],
 ['Got a minute?', 'I keep old tickets inside books as bookmarks.', 'The useful places are often the unflashy ones.', 'Read the signs before the last possible second.', 'Nice to see you again. I found another ticket stub.'],
 ['Good timing.', 'A dog once chose my walking route for a whole month.', 'Head toward the park. Half the dogs in this neighborhood know me by name.', 'Expect someone to stop suddenly for a dog.', 'Back already? The dog still recommends that route.'],
 ['Hey, welcome!', 'I have repaired more lamps than I can count.', 'Notice which windows stay warm after dark.', 'Slow down before the hill decides for you.', 'Welcome back. Every lamp is still doing its best.'],
 ['How’s your day going?', 'I make mugs with crooked handles on purpose. Mostly.', 'Handmade things hide in plain sight here.', 'A rough road asks for a lighter foot.', 'You came back. My handles remain confidently crooked.'],
 ['Hello, friend.', 'I shelve books by mood when nobody is looking.', 'Find one quiet doorway and start there.', 'Do not block the intersection, even briefly.', 'Back again. The books are in better moods today.'],
 ['Hey, over here!', 'I coach kids who can outrun every adult I know.', 'There is usually a game happening somewhere nearby.', 'Check mirrors before turning. Tiny cyclists appear fast.', 'Nice to see you again. Nobody outran me today.'],
 ['Hi there, you alright?', 'I can name flowers but forget birthdays.', 'Look for color where concrete gets boring.', 'Give pedestrians the whole crosswalk.', 'Back already? I remembered the flowers, at least.'],
 ['What a day, huh?', 'I test software for a living and still mistrust elevators.', 'The best route is the one you can explain.', 'If traffic feels strange, it probably is.', 'You again. The elevator remains suspicious.'],
 ['Hey, look up.', 'I take photos of signs with accidental poetry.', 'Keep an eye out for the funny little details.', 'A clear signal is better than a dramatic one.', 'Back again. I found a sign that misses you.'],
 ['Going my way?', 'I plan routes, then immediately take the pretty one.', 'A map is useful. A good hunch is useful too.', 'Take the legal turn, even when it feels boring.', 'Welcome back. I still chose the pretty route.'],
 ['Well, hello there.', 'I build shelves and lose every pencil I own.', 'Notice the old wood, brick, and patched-up bits.', 'Potholes deserve your full attention.', 'Back again. I found no pencils, naturally.'],
 ['Hey, you got a second?', 'I make late-night radio and hate dead air.', 'Every neighborhood has a sound worth hearing.', 'Turn the radio down when you park. I swear it helps.', 'You again. No dead air around here.'],
];
const CITY_TOPIC={
 fallriver:['Look for the old mill windows along the river. They catch the last light.','The hills make every view feel earned.','Old streets reward a slower look.','The waterfront changes the whole mood.'],
 newbedford:['Get down to the fishing piers early, before all the boats head out.','The wharves make room for working life.','Salt air follows you farther than expected.','The old buildings still face the water.'],
 boston:['See that gold dome up on Beacon Hill? That’s the State House.','The Common gives the city room to breathe.','Every turn has an opinion about directions.','The harbor keeps the horizon honest.'],
};
export function cityKey(config={}){
 const value=`${config.id||''} ${config.slug||''} ${config.name||''}`.toLowerCase();
 if(value.includes('new bedford')||value.includes('newbedford'))return'newbedford';
 return value.includes('boston')?'boston':'fallriver';
}
export function nearbyPlace(places=[],player={}){
 let best=null,distance=Infinity;
 for(const place of places){
  const next=Math.hypot((place.x||0)-(player.x||0),(place.y||0)-(player.y||0));
  if(next<distance){best=place;distance=next}
 }
 return best?{name:best.name||'the next corner',distance:Math.round(distance)}:null;
}
function safePed(ped={}){
 return {
  id:Number.isFinite(ped.id)?ped.id:0,
  name:typeof ped.name==='string'?ped.name:'',role:typeof ped.role==='string'?ped.role:'',
  city:typeof ped.city==='string'?ped.city:'',persona:typeof ped.persona==='string'?ped.persona:'',
  landmark:typeof ped.landmark==='string'?ped.landmark:'',visit:Math.max(0,Math.floor(ped.visit||0)),
 };
}
function cityLabel(key){return key==='newbedford'?'New Bedford':key==='boston'?'Boston':'Fall River'}
function profile(key,ped){
 const person=safePed(ped),city=PEOPLE[key],index=Math.abs(person.id)%city.names.length;
 return {
  name:person.name||city.names[index],role:person.role||ROLES[index],city:person.city||cityLabel(key),
  persona:person.persona||`${INTERESTS[index]} lover; good at ${SPECIALTIES[index]}`,
  landmark:person.landmark||city.landmark,interest:INTERESTS[index],specialty:SPECIALTIES[index],
  i:index,visit:person.visit,
 };
}
export function buildConversation({config={},places=[],player={},ped={}}={}){
 const raw=safePed(ped),key=cityKey({...config,name:raw.city||config.name});
 const local=profile(key,ped),near=nearbyPlace(places,player),lines=STORIES[local.i];
 const story={
  hello:lines[0],greeting:lines[1],returnHello:lines[4],
  topics:{neighborhood:lines[2],city:CITY_TOPIC[key][local.i%4],drive:lines[3]},
 };
 const greeting=local.visit?story.returnHello:story.greeting;
 return {local,near,story,greeting,topics:[
  {id:'neighborhood',label:'What is good around here?',answer:story.topics.neighborhood},
  {id:'city',label:`What should I notice about ${local.city}?`,answer:story.topics.city},
  {id:'drive',label:'Any advice for driving here?',answer:story.topics.drive},
 ]};
}
export function topicReply(conversation,id){
 const topic=conversation?.topics?.find(item=>item.id===id)||conversation?.topics?.[0];
 return topic?{speaker:conversation.local.name,text:topic.answer}:null;
}

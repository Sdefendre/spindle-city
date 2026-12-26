// A resident carries the same interests across maps. Introductions follow
// the local cast list. The recording script imports these exact strings.
const hobbies=[
 'I watch birds before the café opens. Saw a little night heron today.',
 'Old maps. I love seeing which streets disappeared.',
 'Pickup basketball. You can always use one more for a game.',
 'I grow herbs in window boxes. The basil has taken over.',
 'I collect vinyl. My downstairs neighbor knows every record.',
 'I ask people what used to be here. Everyone remembers a different place.',
 'Street photography. People are more interesting when they forget about the camera.',
 'I kayak when the water’s calm. I’m still figuring out how to stay dry.',
 'Bread. My sourdough starter turns six on Thursday.',
 'I keep a little map of all the murals I find.',
 'I track storms. Even got a rain gauge on my balcony.',
 'I’m trying every diner in the city. One booth at a time.',
 'I draw bridges on napkins. It’s getting out of hand.',
 'I follow a few jazz bands around town. Mostly for the bass players.',
 'I take broken things to repair cafés. Sometimes I even fix them.',
 'I run a different route every week. I like getting a little lost.',
 'Community theater. This year they trusted me with the lights.',
 'I trade seedlings. Turned two tomatoes into a whole herb garden.',
 'I ride the ferry for the view. Sometimes I go straight back again.',
 'I collect paperbacks with notes in the margins.',
 'I photograph the moon. Hardest part is finding a dark corner.',
 'Making soup. I have strong opinions about the size of a carrot.',
 'I ride buses to the end of the line just to see what’s there.',
 'I write awful puns. You’ve been warned.'
];
const food=[
 'Coffee and a warm almond croissant. Try a little bakery off the main street.',
 'I look for a lunch counter with a griddle. Get the grilled cheese.',
 'I’d go for a slice after the game. Fold it right down the middle.',
 'Try a fish sandwich down by the water. Extra lemon.',
 'Find a market and get a tomato sandwich. Salt makes all the difference.',
 'After a night shift, it’s a diner and a stack of pancakes for me.',
 'A corner café, a window seat and the biggest cinnamon roll they have.',
 'I love a bowl of chowder after a day on the water.',
 'I’d follow the smell of fresh bread. That’s how I found my favorite bakery.',
 'Try the food trucks. I usually go for a couple of tacos.',
 'Cold day? I go straight for a bowl of noodles.',
 'Find a diner where you can see the grill. Get the home fries.',
 'A hot pretzel and mustard. I eat mine on a bench.',
 'I’d grab a sandwich to go and eat it in the park.',
 'The best breakfast is an egg sandwich on a toasted roll.',
 'I like the little cafés that bake their own muffins.',
 'Get a coffee and something flaky. Keep it away from the books.',
 'After practice I’m all about a big bowl of pasta.',
 'Fresh fruit from the market. Peaches if you can find them.',
 'The pizza place that’s open late always gets my vote.',
 'I’m a bagel person. Toasted, with way too much cream cheese.',
 'Look for a place serving soup from a big pot. That’s the one.',
 'I pack my own lunch, but I can never walk past a doughnut shop.',
 'Any place that serves breakfast all day. I’m easy.'
];
const moods=[
 'Pretty good. A little overcaffeinated, if I’m honest.',
 'Doing okay. Finally got a minute to myself.',
 'Great, actually. Been looking forward to this walk.',
 'Long morning. The fresh air helps.',
 'Can’t complain. My feet might have a different answer.',
 'I’m tired, but in a good way. How about you?',
 'Better now that I’ve stepped outside for a bit.',
 'Doing alright. Just trying to slow down today.'
];
const goodbyes=['Catch you later.','Take care out there.','See you around the neighborhood.','Enjoy the rest of your walk.','Have a good one.','See you next time.','Glad we got to chat.','Take it easy.'];
const thanks=['Anytime.','You’re welcome.','Hey, happy to help.','No trouble at all.','Of course.','You got it.','Glad that helped.','My pleasure.'];
const unsure=[
 'You’ve got me there. I’m better at coffee tips.',
 'I’m not sure. I could tell you about my work, though.',
 'I don’t know that one. Want a local tip?',
 'Hmm. I’d be guessing. I know a good place for lunch, though.',
 'No idea, sorry. Ask me what I do for fun.',
 'I honestly couldn’t say. I do know these streets.',
 'I’m a little lost. Are you asking about the neighborhood?',
 'I don’t know much about that. I can tell you about the city.'
];
const jokes=[
 'My coffee asked for a day off. Said it was getting roasted at work.',
 'My bike fell over on its own. It was two tired.',
 'I tried reading a book about elevators. Lots of ups and downs.',
 'What did the ocean say to the pier? Nothing. Just waved.',
 'I told my plants I needed space. They started branching out.',
 'I tried to catch some fog this morning. Mist.',
 'What’s a building’s favorite kind of music? House.',
 'I gave my piano a map. It kept getting stuck in the keys.',
 'My bread’s been working overtime. It needs a raise.',
 'I took a picture of a traffic jam. It’s a still life.',
 'I’m reading a book about gravity. Can’t put it down.',
 'I told the chef a joke. Got a little side of laughter.'
];
export function residentLines({i,name,role}){
 const job=(/^[aeiou]/.test(role)&&role!=='union electrician'?'an ':'a ')+role;
 const intro=['I’m '+name+'. I’m '+job+'.',name+'. I work as '+job+'.','My name’s '+name+'. I’m '+job+'.'][i%3];
 return {name:intro,hobby:hobbies[i],food:food[i],mood:moods[i%8],bye:goodbyes[i%8],
  thanks:thanks[i%8],unsure:unsure[i%8],joke:jokes[i%12]};
}

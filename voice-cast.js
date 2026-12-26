// Keep the same actor and cadence for a resident's clips and free chat.
const actors=[
 'af_heart','af_bella','am_michael','af_sarah','am_echo','af_nova',
 'am_eric','af_kore','am_michael','af_heart','am_puck','af_sarah',
 'am_echo','af_kore','am_eric','af_bella','am_puck','af_nova',
 'am_michael','af_sarah','af_kore','am_echo','am_eric','af_heart'
];
export function actor(id){
 const index=id%actors.length;
 return {voice:actors[index],speed:[1.02,1.06,1,.98,1.04][index%5]};
}
export function clipPath(id,key){
 return 'assets/voices/'+String(id).padStart(2,'0')+'/'+key+'.mp3';
}

// Cinematic is a HUD preference, not a pause. Keep normal look and driving input.
export function bindCinematic(body,canvas,button,resume){
 function toggle(){
  const hidden=body.classList.toggle('cinematic');
  button.textContent=hidden?'Show HUD':'Cinematic · hide HUD';
 }
 button.onclick=()=>{toggle();resume()};
 let tap=null;
 canvas.addEventListener('pointerdown',e=>{
  if(body.classList.contains('cinematic'))tap=e;
 });
 canvas.addEventListener('pointerup',e=>{
  if(tap?.pointerId!==e.pointerId)return;
  if(Math.hypot(e.clientX-tap.clientX,e.clientY-tap.clientY)<8&&body.classList.contains('cinematic'))toggle();
  tap=null;
 });
 canvas.addEventListener('pointercancel',()=>tap=null);
 return toggle;
}

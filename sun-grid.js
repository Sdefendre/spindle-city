// Adapted from Overclock.js e2c84df5, engine/src/render/sun-grid.js (MIT).
// See THIRD_PARTY_NOTICES.txt. The light and its target share the city root.
import {Quaternion,Vector3} from './vendor/three.module.js';

export function makeSunGrid(sun){
 const previous=new Vector3(),right=new Vector3(),turn=new Quaternion();
 const centre=new Vector3(),delta=new Vector3();

 // positionCamera has put the unsnapped player position in the target.
 // solarCycle supplies a unit vector pointing towards the sun or moon.
 return function place(direction){
  const {camera,mapSize}=sun.shadow,{up}=camera;
  if(!previous.equals(direction)){
   // Carry the map's up axis with the light. At the horizon the normal
   // reverses, but the plane hardly turns. Avoid an arbitrary 180° roll.
   if(previous.dot(direction)<0)previous.negate();
   if(previous.lengthSq())up.applyQuaternion(turn.setFromUnitVectors(previous,direction));
   right.crossVectors(up,direction);
   if(right.lengthSq()<1e-12)right.set(1,0,0).cross(direction);
   right.normalize();
   up.crossVectors(direction,right).normalize();
   previous.copy(direction);
  }

  // Rotate about the last snapped centre, not the distant city origin.
  // Correct only the two map axes so depth still follows the player.
  const target=sun.target.position;
  const dx=(camera.right-camera.left)/camera.zoom/mapSize.x;
  const dy=(camera.top-camera.bottom)/camera.zoom/mapSize.y;
  delta.subVectors(target,centre);
  const x=delta.dot(right),y=delta.dot(up);
  target.addScaledVector(right,Math.round(x/dx)*dx-x);
  target.addScaledVector(up,Math.round(y/dy)*dy-y);
  centre.copy(target);
  sun.position.copy(target).addScaledVector(direction,125);
 };
}

import * as T from './vendor/three.module.js';

// Camera-local driving controls.  Deliberately logo-free: the silhouettes and
// control language make the variants readable without borrowing branded art.
const CENTER = new T.Vector3(-.105, -.365, -.59);

function leatherTexture() {
  const size=128,data=new Uint8Array(size*size*4);
  for(let i=0;i<size*size;i++){
    const v=32+Math.round(Math.sin(i*13.721)*3);
    data.set([v,v+3,v+6,255],4*i);
  }
  const texture = new T.DataTexture(data,size,size);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.repeat.set(7, 2);
  texture.colorSpace = T.SRGBColorSpace;
  texture.magFilter=T.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}

const leather = new T.MeshPhysicalMaterial({ color: '#ffffff', emissive:0x171d25, roughness: .48, metalness: .03, clearcoat: .12, clearcoatRoughness: .7, map: leatherTexture() });
const soft = new T.MeshStandardMaterial({ color: '#111315', emissive:0x0e141a, roughness: .78 });
const graphite = new T.MeshStandardMaterial({ color: '#2d3135', emissive:0x192029, roughness: .37, metalness: .38 });
const satin = new T.MeshStandardMaterial({ color: '#737b81', roughness: .3, metalness: .75 });
const control = new T.MeshStandardMaterial({ color: '#24282c', roughness: .28, metalness: .2 });
const controlFace = new T.MeshStandardMaterial({ color: '#565e64', roughness: .31, metalness: .33 });
const glyphInk = new T.LineBasicMaterial({color:0xbce2ed});
const indicator = new T.MeshStandardMaterial({ color: '#a9d9e2', emissive: '#4fa8bf', emissiveIntensity: .22, roughness: .25 });

function mesh(geometry, material, x = 0, y = 0, z = 0, parent) {
  const item = new T.Mesh(geometry, material);
  item.position.set(x, y, z);
  item.receiveShadow = true;
  parent?.add(item);
  return item;
}

function tube(points, radius, material, parent, segments = 48) {
  return mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points, false, 'centripetal'), segments, radius, 8, false), material, 0, 0, 0, parent);
}

function loopTube(points, radius, material, parent, segments = 56) {
  return mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points, true, 'centripetal'), segments, radius, 8, true), material, 0, 0, 0, parent);
}

function roundedPad(w, h, depth, material, parent, x, y, z) {
  const shape = new T.Shape(); const r = Math.min(w, h) * .22;
  shape.moveTo(-w / 2 + r, -h / 2); shape.lineTo(w / 2 - r, -h / 2);
  shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r); shape.lineTo(w / 2, h / 2 - r);
  shape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2); shape.lineTo(-w / 2 + r, h / 2);
  shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); shape.lineTo(-w / 2, -h / 2 + r);
  shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  const item = mesh(new T.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSegments: 2, bevelSize: .004, bevelThickness: .003, curveSegments: 6 }), material, x, y, z, parent);
  item.geometry.translate(0, 0, -depth / 2);
  return item;
}

function addScroll(parent, x, y) {
  const wheel = mesh(new T.CylinderGeometry(.011, .011, .021, 14), controlFace, x, y, .036, parent);
  wheel.rotation.x = Math.PI / 2;
  // One fine groove reads as a thumb wheel without the visual bulk of a gear.
  mesh(new T.BoxGeometry(.018, .0015, .0015), graphite, x, y, .047, parent);
}

function glyph(parent, x, y, kind) {
  const dx = kind==='left' ? -.005 : .005;
  const pts = kind==='wave'
    ? [-.006,-.003,0, -.002,.003,0, .002,-.003,0, .006,.003,0]
    : [0,.005,0, dx,0,0, 0,-.005,0];
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
  const mark = new T.Line(geometry, glyphInk);
  mark.position.set(x, y, .049);
  parent.add(mark);
}

function addControlPods(parent, wide = false) {
  const edge = wide ? .122 : .102;
  const podW = wide ? .088 : .076;
  for (const side of [-1, 1]) {
    roundedPad(podW, .043, .012, control, parent, side * edge, .011, .028);
    addScroll(parent, side * (edge - .003), .011);
    glyph(parent, side * (edge + .021), .021, side < 0 ? 'left' : 'right');
    glyph(parent, side * (edge + .021), -.001, 'wave');
  }
}

function addHub(parent, width = .17, height = .105) {
  // Broad, soft horn pad with a recessed perimeter rather than a generic box.
  roundedPad(width, height, .024, soft, parent, 0, -.011, .023);
  roundedPad(width * .90, height * .84, .006, graphite, parent, 0, -.011, .038);
  // A small satin inlay on the horn pad.
  for (const side of [-1,1]) {
    const glint=mesh(new T.BoxGeometry(.018,.0025,.0015),satin,.008*side,-.008,.045,parent);
    glint.rotation.z=side*.24;
  }
}

function addColumn(root, stalks = true) {
  const column = new T.Group(); root.add(column);
  const shaft = mesh(new T.CylinderGeometry(.035, .046, .23, 14), soft, 0, -.045, -.115, column);
  shaft.rotation.x = Math.PI / 2 + .28;
  const collar = mesh(new T.CylinderGeometry(.06, .052, .042, 16), graphite, 0, -.07, -.205, column);
  collar.rotation.x = Math.PI / 2 + .28;
  if (!stalks) return;
  for (const [side, y] of [[-1, -.034], [1, -.073]]) {
    const stalk = mesh(new T.CylinderGeometry(.009, .011, .105, 10), graphite, side * .092, y, -.18, column);
    stalk.rotation.z = side * Math.PI / 2;
    const tip = mesh(new T.CylinderGeometry(.012, .012, .027, 10), controlFace, side * .15, y, -.18, column);
    tip.rotation.z = side * Math.PI / 2;
    mesh(new T.RingGeometry(.007, .009, 12), indicator, side * .161, y, -.18, column).rotation.y = Math.PI / 2;
  }
}

function roundWheel(parent, sport = false) {
  // 326 mm grip centreline + 40 mm wrapped rim = a believable ~.37 m wheel.
  const rim = mesh(new T.TorusGeometry(.163, .020, 9, 56), leather, 0, .004, 0, parent);
  rim.scale.y = sport ? .96 : 1;
  // A hairline seam is integrated into the leather—intentionally charcoal, not a bright trim ring.
  mesh(new T.TorusGeometry(.163, .00115, 5, 56), soft, 0, .004, .0202, parent).scale.y = sport ? .96 : 1;
  // Two continuous horizontal spurs connect the control pods cleanly into the rim.
  for (const side of [-1, 1]) {
    roundedPad(.105, .038, .016, graphite, parent, side * .108, .008, .013);
    roundedPad(.08, .003, .003, satin, parent, side * .102, -.012, .024);
  }
  // Split lower spokes join the rim, leaving an elegant open lower centre.
  for (const side of [-1, 1]) {
    const spoke = roundedPad(.044, .112, .018, graphite, parent, side * .074, -.078, .012);
    spoke.rotation.z = side * .48;
  }
  addHub(parent, .149, .103); addControlPods(parent);
}

function yokeWheel(parent, cyber = false) {
  const r = cyber ? .18 : .165;
  if (cyber) {
    // One continuous loop makes the truck's broad, architectural squircle read at a glance.
    loopTube([new T.Vector3(-r, .092, 0), new T.Vector3(-.105, .124, 0), new T.Vector3(.105, .124, 0), new T.Vector3(r, .092, 0), new T.Vector3(r, -.08, 0), new T.Vector3(.096, -.15, 0), new T.Vector3(-.096, -.15, 0), new T.Vector3(-r, -.08, 0)], .022, leather, parent, 64);
  } else {
    // Model X: genuinely open at the top, with flush rounded end caps.
    tube([new T.Vector3(-r, .075, 0), new T.Vector3(-r, -.04, 0), new T.Vector3(-.102, -.135, 0), new T.Vector3(.102, -.135, 0), new T.Vector3(r, -.04, 0), new T.Vector3(r, .075, 0)], .023, leather, parent, 46);
    for (const side of [-1, 1]) mesh(new T.SphereGeometry(.023, 10, 8), leather, side * r, .075, 0, parent);
  }
  for (const side of [-1, 1]) {
    const spoke = roundedPad(cyber ? .119 : .112, .080, .019, graphite, parent, side * (cyber ? .108 : .09), -.025, .012);
    spoke.rotation.z = side * -.18;
  }
  addHub(parent, cyber ? .17 : .16, .075); addControlPods(parent, true);
}

/**
 * Build one camera-local steering assembly. id accepts y, three, x, or truck.
 * update takes a normalised -1..1 steering input and preserves the tactile
 * steering ratio without spinning an implausible first-person wheel.
 */
export function makeWheel(id = 'y') {
  const root = new T.Group();
  root.name = `cockpit-wheel-${id}`;
  root.position.copy(CENTER);
  root.rotation.x = -.28;

  const steering = new T.Group();
  root.add(steering);
  const isX = id === 'x';
  const isTruck = id === 'truck';
  if (isX) { yokeWheel(steering, false); addColumn(root, false); }
  else if (isTruck) { yokeWheel(steering, true); addColumn(root, false); }
  else { roundWheel(steering, id === 'three' || id === 'coupe'); addColumn(root, id !== 'three'); }

  let displayedSteer = 0;
  return {
    root,
    update(steer = 0, dt = 1/60) {
      const target = T.MathUtils.clamp(Number.isFinite(steer) ? steer : 0, -1, 1) * -1.08;
      displayedSteer += (target - displayedSteer) * (1 - Math.exp(-24*dt));
      steering.rotation.z = displayedSteer;
    },
  };
}

import * as T from './vendor/three.module.js';

const MAP_TO_WORLD = 1 / 1.5;
const UP = new T.Vector3(0, 1, 0);

function distanceToSegment(point, a, b) {
  const abx = b[0] - a[0], abz = b[1] - a[1];
  const apx = point[0] - a[0], apz = point[1] - a[1];
  const denominator = abx * abx + abz * abz || 1;
  const t = Math.max(0, Math.min(1, (apx * abx + apz * abz) / denominator));
  return Math.hypot(apx - abx * t, apz - abz * t);
}

function nearestRoadDistance(point, road) {
  let nearest = Infinity;
  for (let i = 1; i < road.p.length; i++) nearest = Math.min(nearest, distanceToSegment(point, road.p[i - 1], road.p[i]));
  return nearest;
}

function roadLength(road) {
  let length = 0;
  for (let i = 1; i < road.p.length; i++) length += Math.hypot(road.p[i][0] - road.p[i - 1][0], road.p[i][1] - road.p[i - 1][1]);
  return length;
}

function addBeam(beams, a, b, thickness) {
  if (a.distanceToSquared(b) > 0.0001) beams.push({ a, b, thickness });
}

function addInstancedBeams(group, beams, material) {
  if (!beams.length) return;
  const geometry = new T.CylinderGeometry(1, 1, 1, 6, 1, false);
  const mesh = new T.InstancedMesh(geometry, material, beams.length);
  const transform = new T.Object3D();
  const direction = new T.Vector3();
  beams.forEach(({ a, b, thickness }, index) => {
    direction.subVectors(b, a);
    transform.position.copy(a).add(b).multiplyScalar(0.5);
    transform.scale.set(thickness, direction.length(), thickness);
    transform.quaternion.setFromUnitVectors(UP, direction.normalize());
    transform.updateMatrix();
    mesh.setMatrixAt(index, transform.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
}

function worldPoint(point, y = 0) {
  return new T.Vector3(point[0] * MAP_TO_WORLD, y, point[1] * MAP_TO_WORLD);
}

function offsetFor(a, b, distance) {
  const tangent = new T.Vector3(b.x - a.x, 0, b.z - a.z).normalize();
  return new T.Vector3(-tangent.z * distance, 0, tangent.x * distance);
}

function samplePolyline(points, count) {
  const cum = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + points[i - 1].distanceTo(points[i]));
  const total = cum[cum.length - 1];
  if (total < 1) return points.slice();
  const out = [];
  for (let k = 0; k < count; k++) {
    const target = (k / (count - 1)) * total;
    let idx = 0;
    while (idx < cum.length - 2 && cum[idx + 1] < target) idx++;
    const segLen = cum[idx + 1] - cum[idx] || 1;
    const f = Math.max(0, Math.min(1, (target - cum[idx]) / segLen));
    out.push(points[idx].clone().lerp(points[idx + 1], f));
  }
  return out;
}

// 1. Charles M. Braga Jr. Memorial Bridge (distinctive Fall River green steel cantilever through-truss & river piers)
function buildBragaBridge(Geo) {
  const poi = (Geo?.data?.pois || []).find((entry) => /braga/i.test(entry.name || ''));
  const candidates = (Geo?.roads || []).filter((road) => road.bridge !== 'no' && road.p?.length > 1 && road.type === 'motorway');
  if (!poi || !candidates.length) return null;

  const bridgeRoad = candidates.slice().sort((a, b) => {
    const scoreA = nearestRoadDistance(poi.p, a) - roadLength(a) * 0.08;
    const scoreB = nearestRoadDistance(poi.p, b) - roadLength(b) * 0.08;
    return scoreA - scoreB;
  })[0];
  if (roadLength(bridgeRoad) < 120) return null;

  const route = bridgeRoad.p.map((point) => worldPoint(point, 0.38));
  const samples = samplePolyline(route, 17);
  if (samples.length < 4) return null;

  const group = new T.Group();
  group.name = 'Charles M. Braga Jr. Memorial Bridge';

  const steelPrimary = new T.MeshStandardMaterial({ color: '#2b6653', metalness: 0.58, roughness: 0.38 });
  const steelBrace = new T.MeshStandardMaterial({ color: '#3e7f69', metalness: 0.52, roughness: 0.42 });
  const pierMat = new T.MeshStandardMaterial({ color: '#8f8c82', roughness: 0.92 });

  const darkBeams = [];
  const brightBeams = [];
  const clearance = Math.max(9.2, ((bridgeRoad.width || 28) * MAP_TO_WORLD) / 2 + 2.0);
  const deckY = 0.85;

  const trussHeightAt = (u) => {
    const tower1 = Math.exp(-Math.pow((u - 0.30) / 0.14, 2));
    const tower2 = Math.exp(-Math.pow((u - 0.70) / 0.14, 2));
    const centerArch = Math.exp(-Math.pow((u - 0.50) / 0.22, 2));
    const taper = Math.sin(Math.PI * Math.max(0.05, Math.min(0.95, u)));
    return 8.5 * taper + 10.5 * Math.max(tower1, tower2) + 4.8 * centerArch;
  };

  const leftLower = [], leftUpper = [], rightLower = [], rightUpper = [];
  for (let i = 0; i < samples.length; i++) {
    const u = i / (samples.length - 1);
    const before = samples[Math.max(0, i - 1)], after = samples[Math.min(samples.length - 1, i + 1)];
    const h = Math.max(6.8, trussHeightAt(u));
    const gy = Geo.groundY ? Geo.groundY(samples[i].x, samples[i].z) : 0;

    for (const side of [-1, 1]) {
      const off = offsetFor(before, after, clearance * side);
      const basePt = samples[i].clone().add(off);
      const lo = basePt.clone().setY(deckY + gy);
      const hi = basePt.clone().setY(deckY + gy + h);
      if (side < 0) { leftLower.push(lo); leftUpper.push(hi); }
      else { rightLower.push(lo); rightUpper.push(hi); }
    }
  }

  for (const [lower, upper] of [[leftLower, leftUpper], [rightLower, rightUpper]]) {
    for (let i = 1; i < lower.length; i++) {
      addBeam(darkBeams, lower[i - 1], lower[i], 0.34);
      addBeam(darkBeams, upper[i - 1], upper[i], 0.38);
      addBeam(darkBeams, lower[i], upper[i], 0.24);
      const from = i % 2 === 0 ? lower[i - 1] : upper[i - 1];
      const to = i % 2 === 0 ? upper[i] : lower[i];
      addBeam(brightBeams, from, to, 0.22);
    }
    addBeam(darkBeams, lower[0], upper[0], 0.32);
  }

  // Overhead lateral portal & sway cross-bracing high above the roadway
  for (let i = 1; i < leftUpper.length - 1; i++) {
    addBeam(darkBeams, leftUpper[i], rightUpper[i], 0.26);
    if (i < leftUpper.length - 2) {
      addBeam(brightBeams, leftUpper[i], rightUpper[i + 1], 0.16);
      addBeam(brightBeams, rightUpper[i], leftUpper[i + 1], 0.16);
    }
  }

  // Concrete/granite river piers descending cleanly below water level
  const pierIndices = [2, 5, 8, 11, 14];
  const pierGeo = new T.BoxGeometry(2.6, 1, 2.6);
  const capGeo = new T.BoxGeometry(clearance * 2 + 2.8, 1.5, 3.0);
  for (const idx of pierIndices) {
    if (idx >= samples.length) continue;
    const p = samples[idx];
    const before = samples[Math.max(0, idx - 1)], after = samples[Math.min(samples.length - 1, idx + 1)];
    const yaw = Math.atan2(after.x - before.x, after.z - before.z);
    const gy = Geo.groundY ? Geo.groundY(p.x, p.z) : 0;
    const topY = gy + 0.35;
    const botY = -4.0;
    const colH = Math.max(4.5, topY - botY);

    const cap = new T.Mesh(capGeo, pierMat);
    cap.position.set(p.x, topY - 0.75, p.z);
    cap.rotation.y = yaw;
    cap.castShadow = cap.receiveShadow = true;
    group.add(cap);

    for (const side of [-1, 1]) {
      const off = offsetFor(before, after, (clearance - 2.2) * side);
      const col = new T.Mesh(pierGeo, pierMat);
      col.scale.set(1, colH, 1);
      col.position.set(p.x + off.x, botY + colH * 0.5, p.z + off.z);
      col.rotation.y = yaw;
      col.castShadow = col.receiveShadow = true;
      group.add(col);
    }
  }

  addInstancedBeams(group, darkBeams, steelPrimary);
  addInstancedBeams(group, brightBeams, steelBrace);
  return group;
}

function shipPoseFromFootprint(b, fallbackPos, fallbackLen, fallbackYaw) {
  if (!b || !b.p || b.p.length < 3) return { x: fallbackPos[0], z: fallbackPos[1], len: fallbackLen, yaw: fallbackYaw };
  let maxD = 0, pa = b.p[0], pb = b.p[1];
  for (let i = 0; i < b.p.length; i++) {
    for (let j = i + 1; j < b.p.length; j++) {
      const d = Math.hypot(b.p[j][0] - b.p[i][0], b.p[j][1] - b.p[i][1]);
      if (d > maxD) { maxD = d; pa = b.p[i]; pb = b.p[j]; }
    }
  }
  const cx = (pa[0] + pb[0]) * 0.5 * MAP_TO_WORLD;
  const cz = (pa[1] + pb[1]) * 0.5 * MAP_TO_WORLD;
  const yaw = Math.atan2(pb[0] - pa[0], pb[1] - pa[1]);
  return { x: cx, z: cz, len: Math.max(40, maxD * MAP_TO_WORLD), yaw };
}

function makeHullGeometry(sections) {
  const verts = [];
  const pushQuad = (a, b, c, d) => { verts.push(...a, ...b, ...c, ...a, ...c, ...d); };
  for (let i = 1; i < sections.length; i++) {
    const [z0, w0, b0, t0] = sections[i - 1];
    const [z1, w1, b1, t1] = sections[i];
    pushQuad([-w0, b0, z0], [-w1, b1, z1], [-w1, t1, z1], [-w0, t0, z0]);
    pushQuad([w0, b0, z0], [w0, t0, z0], [w1, t1, z1], [w1, b1, z1]);
    pushQuad([-w0, t0, z0], [-w1, t1, z1], [w1, t1, z1], [w0, t0, z0]);
  }
  const first = sections[0], last = sections[sections.length - 1];
  pushQuad([-first[1], first[2], first[0]], [-first[1], first[3], first[0]], [first[1], first[3], first[0]], [first[1], first[2], first[0]]);
  pushQuad([last[1], last[2], last[0]], [last[1], last[3], last[0]], [-last[1], last[3], last[0]], [-last[1], last[2], last[0]]);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
  g.computeVertexNormals();
  return g;
}

// 2. Battleship Cove: USS Massachusetts (BB-59), USS Joseph P. Kennedy Jr. (DD-850), USS Lionfish (SS-298)
function buildBattleshipCove(Geo) {
  const cove = (Geo?.data?.pois || []).find((p) => p.name === 'Battleship Cove' && p.tags?.tourism);
  const ships = (Geo?.buildings || []).filter((b) => b.type === 'ship');
  if (!cove && !ships.length) return null;

  const group = new T.Group();
  group.name = 'Battleship Cove Museum Fleet';

  const hullGray = new T.MeshStandardMaterial({ color: '#616c74', roughness: 0.72, metalness: 0.25, side: T.DoubleSide });
  const lightGray = new T.MeshStandardMaterial({ color: '#7d888f', roughness: 0.68, metalness: 0.22, side: T.DoubleSide });
  const darkGray = new T.MeshStandardMaterial({ color: '#394248', roughness: 0.65, metalness: 0.30, side: T.DoubleSide });
  const bootRed = new T.MeshStandardMaterial({ color: '#7a2f29', roughness: 0.80, side: T.DoubleSide });
  const teakDeck = new T.MeshStandardMaterial({ color: '#9c8665', roughness: 0.88, side: T.DoubleSide });
  const blackCap = new T.MeshStandardMaterial({ color: '#222629', roughness: 0.78 });

  const addBox = (parent, w, h, d, mat, x, y, z, rx = 0, ry = 0) => {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    if (rx) m.rotation.x = rx;
    if (ry) m.rotation.y = ry;
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const addCyl = (parent, rt, rb, h, mat, x, y, z, rx = 0, segs = 12) => {
    const m = new T.Mesh(new T.CylinderGeometry(rt, rb, h, segs), mat);
    m.position.set(x, y, z);
    if (rx) m.rotation.x = rx;
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // --- USS Massachusetts (BB-59) ---
  const bbSrc = ships.find((s) => /massachusetts/i.test(s.name || ''));
  const bbPose = shipPoseFromFootprint(
    bbSrc,
    cove ? [cove.p[0] * MAP_TO_WORLD - 18, cove.p[1] * MAP_TO_WORLD] : [752, 2015],
    207,
    2.46
  );
  const bb = new T.Group();
  bb.name = 'USS Massachusetts (BB-59)';
  bb.position.set(bbPose.x, 0.05, bbPose.z);
  bb.rotation.y = bbPose.yaw;
  const s = bbPose.len / 207;
  bb.scale.set(s, s, s);

  const bbHull = makeHullGeometry([
    [-103.5, 4.2, -2.5, 5.2],
    [-86, 11.5, -2.5, 5.5],
    [-55, 15.6, -2.5, 5.8],
    [0, 16.4, -2.5, 6.0],
    [52, 14.2, -2.5, 6.3],
    [82, 7.6, -2.5, 7.2],
    [103.5, 0.8, -2.2, 8.6],
  ]);
  const bbHullMesh = new T.Mesh(bbHull, hullGray);
  bbHullMesh.castShadow = bbHullMesh.receiveShadow = true;
  bb.add(bbHullMesh);

  const bbBoot = makeHullGeometry([
    [-103.0, 4.35, -2.2, 1.05],
    [-86, 11.68, -2.2, 1.05],
    [-55, 15.78, -2.2, 1.05],
    [0, 16.58, -2.2, 1.05],
    [52, 14.38, -2.2, 1.05],
    [82, 7.75, -2.2, 1.05],
    [102.8, 0.95, -2.0, 1.05],
  ]);
  bb.add(new T.Mesh(bbBoot, bootRed));

  const bbDeck = makeHullGeometry([
    [-98, 3.8, 5.25, 5.35],
    [-82, 10.6, 5.55, 5.65],
    [-52, 14.6, 5.85, 5.95],
    [0, 15.3, 6.05, 6.15],
    [50, 13.2, 6.35, 6.45],
    [79, 6.8, 7.22, 7.32],
    [98, 1.1, 8.25, 8.35],
  ]);
  bb.add(new T.Mesh(bbDeck, teakDeck));

  addBox(bb, 16.5, 4.4, 62, lightGray, 0, 8.2, -4);
  addBox(bb, 12.2, 4.2, 42, lightGray, 0, 12.4, -2);
  addBox(bb, 8.8, 4.8, 22, hullGray, 0, 16.8, 4);
  addBox(bb, 11.4, 2.2, 5.5, lightGray, 0, 19.6, 9);
  addBox(bb, 6.2, 5.2, 9.5, hullGray, 0, 21.8, 5.5);
  addBox(bb, 4.4, 3.2, 5.4, darkGray, 0, 26.0, 6.0);
  addBox(bb, 6.6, 0.65, 0.9, lightGray, 0, 27.6, 6.0);

  const funnel = addCyl(bb, 3.2, 4.1, 13.5, hullGray, 0, 19.2, -9.5, -0.14, 14);
  funnel.scale.set(0.78, 1, 1.35);
  const fCap = addCyl(bb, 3.3, 3.25, 2.2, blackCap, 0, 25.8, -10.5, -0.14, 14);
  fCap.scale.set(0.78, 1, 1.35);

  addCyl(bb, 0.32, 0.85, 16.5, lightGray, 0, 34.0, 4.5, 0, 8);
  addBox(bb, 11.5, 0.28, 0.28, darkGray, 0, 36.5, 4.5);
  addBox(bb, 4.2, 2.6, 0.35, darkGray, 0, 41.2, 4.5);
  addCyl(bb, 0.26, 0.65, 14.0, lightGray, 0, 25.0, -24.0, -0.08, 8);
  addBox(bb, 8.4, 0.24, 0.24, darkGray, 0, 29.0, -24.5);

  const addMainTurret = (zPos, yDeck, dir) => {
    const tg = new T.Group();
    tg.position.set(0, yDeck, zPos);
    if (dir < 0) tg.rotation.y = Math.PI;
    addCyl(tg, 5.4, 5.6, 3.2, hullGray, 0, 1.4, 0, 0, 16);
    addBox(tg, 9.4, 3.3, 11.6, lightGray, 0, 4.2, -0.4);
    addBox(tg, 8.6, 0.7, 9.2, darkGray, 0, 6.0, -0.6);
    for (const bx of [-2.35, 0, 2.35]) {
      const barrel = addCyl(tg, 0.30, 0.52, 16.5, darkGray, bx, 4.75, 12.2, Math.PI / 2 - 0.08, 10);
      barrel.castShadow = true;
    }
    bb.add(tg);
  };
  addMainTurret(54, 6.2, 1);
  addMainTurret(36, 9.6, 1);
  addMainTurret(-54, 5.8, -1);

  for (const side of [-1, 1]) {
    for (const zPos of [-20, -8, 4, 16]) {
      addBox(bb, 3.1, 2.2, 3.6, lightGray, side * 10.2, 10.8, zPos);
      for (const dz of [-0.55, 0.55]) {
        const g5 = addCyl(bb, 0.11, 0.15, 5.2, darkGray, side * 13.0, 11.1, zPos + dz, 0, 6);
        g5.rotation.z = side * (Math.PI / 2 - 0.12);
      }
    }
  }
  group.add(bb);

  // --- USS Joseph P. Kennedy, Jr. (DD-850) ---
  const ddSrc = ships.find((s) => /kennedy/i.test(s.name || ''));
  if (ddSrc) {
    const ddPose = shipPoseFromFootprint(ddSrc, [749, 2155], 119, 0.63);
    const dd = new T.Group();
    dd.name = 'USS Joseph P. Kennedy Jr. (DD-850)';
    dd.position.set(ddPose.x, 0.05, ddPose.z);
    dd.rotation.y = ddPose.yaw;
    const ds = ddPose.len / 119;
    dd.scale.set(ds, ds, ds);

    const ddHull = makeHullGeometry([
      [-59.5, 2.4, -1.8, 3.4],
      [-45, 5.6, -1.8, 3.6],
      [0, 6.2, -1.8, 3.8],
      [40, 4.4, -1.8, 4.4],
      [59.5, 0.5, -1.6, 5.4],
    ]);
    dd.add(new T.Mesh(ddHull, hullGray));
    addBox(dd, 6.4, 3.8, 16, lightGray, 0, 5.8, 16);
    addBox(dd, 4.8, 3.0, 8, hullGray, 0, 9.0, 18);
    addCyl(dd, 1.35, 1.65, 6.8, hullGray, 0, 8.6, 4, -0.1, 10);
    addCyl(dd, 1.4, 1.4, 1.1, blackCap, 0, 12.2, 3.6, -0.1, 10);
    addCyl(dd, 1.25, 1.5, 6.2, hullGray, 0, 8.2, -14, -0.1, 10);
    addCyl(dd, 1.3, 1.3, 1.0, blackCap, 0, 11.4, -14.3, -0.1, 10);
    addCyl(dd, 0.18, 0.42, 13.5, lightGray, 0, 16.5, 15, 0, 7);
    addBox(dd, 6.2, 0.2, 0.2, darkGray, 0, 19.5, 15);
    for (const [tz, dir] of [[38, 1], [-38, -1]]) {
      addBox(dd, 3.2, 2.2, 3.8, lightGray, 0, 5.0, tz);
      for (const bx of [-0.5, 0.5]) addCyl(dd, 0.11, 0.14, 5.6, darkGray, bx, 5.3, tz + dir * 3.8, Math.PI / 2, 6);
    }
    group.add(dd);
  }

  // --- USS Lionfish (SS-298) ---
  const ssSrc = ships.find((s) => /lionfish/i.test(s.name || ''));
  if (ssSrc) {
    const ssPose = shipPoseFromFootprint(ssSrc, [752.7, 2105.2], 96, -1.74);
    const ss = new T.Group();
    ss.name = 'USS Lionfish (SS-298)';
    ss.position.set(ssPose.x, 0.05, ssPose.z);
    ss.rotation.y = ssPose.yaw;
    const ssScale = ssPose.len / 95;
    ss.scale.set(ssScale, ssScale, ssScale);

    const subMat = new T.MeshStandardMaterial({ color: '#2b3238', roughness: 0.72, metalness: 0.28, side: T.DoubleSide });
    const ssHull = makeHullGeometry([
      [-47.5, 0.8, -1.5, 1.2],
      [-32, 3.2, -1.5, 2.0],
      [0, 4.1, -1.5, 2.2],
      [34, 3.0, -1.5, 2.0],
      [47.5, 0.7, -1.5, 1.4],
    ]);
    ss.add(new T.Mesh(ssHull, subMat));
    addBox(ss, 2.4, 3.8, 11.5, subMat, 0, 4.0, 2.0);
    addCyl(ss, 0.12, 0.15, 4.2, darkGray, 0, 7.6, 3.5, 0, 6);
    addCyl(ss, 0.10, 0.12, 3.4, darkGray, 0, 7.2, 1.8, 0, 6);
    group.add(ss);
  }

  return group;
}

function makeRoseWindowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1b2030'; ctx.fillRect(0, 0, 256, 256);
  const cx = 128, cy = 128;
  const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 118);
  grad.addColorStop(0, '#f2c14e');
  grad.addColorStop(0.28, '#9e2638');
  grad.addColorStop(0.62, '#244a88');
  grad.addColorStop(0.88, '#6a2444');
  grad.addColorStop(1, '#c8c0ae');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(cx, cy, 116, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#cbc3b0'; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.arc(cx, cy, 114, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(cx, cy, 64, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 24, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 4;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 24, cy + Math.sin(a) * 24);
    ctx.lineTo(cx + Math.cos(a) * 114, cy + Math.sin(a) * 114); ctx.stroke();
  }
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

// 3. St. Anne's Church & Shrine (818 South Main St — twin Gothic spires, rose window, limestone masonry)
function buildStAnnesShrine(Geo) {
  const wx = 1062 * MAP_TO_WORLD;
  const wz = 5235 * MAP_TO_WORLD;
  const gy = Geo.groundY ? Geo.groundY(wx, wz) : 0;

  const group = new T.Group();
  group.name = "St. Anne's Church & Shrine";
  group.position.set(wx, gy, wz);
  group.rotation.y = -1.24;

  const limestone = new T.MeshStandardMaterial({ color: '#d4ccbc', roughness: 0.88 });
  const limestoneDark = new T.MeshStandardMaterial({ color: '#b4ac9b', roughness: 0.90 });
  const graniteBase = new T.MeshStandardMaterial({ color: '#868378', roughness: 0.92 });
  const slateRoof = new T.MeshStandardMaterial({ color: '#3b444a', roughness: 0.82 });
  const stainedGlass = new T.MeshStandardMaterial({ color: '#273a5e', emissive: '#221a2e', emissiveIntensity: 0.35, roughness: 0.3 });
  const portalDark = new T.MeshStandardMaterial({ color: '#2a221d', roughness: 0.85 });
  const goldMat = new T.MeshStandardMaterial({ color: '#d8b454', metalness: 0.82, roughness: 0.25 });

  const addBox = (w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    return m;
  };

  addBox(30, 3.2, 54, graniteBase, 0, -0.5, 0);
  addBox(24, 17.5, 46, limestone, 0, 9.8, -2);
  addBox(34, 15.5, 14, limestone, 0, 8.8, -8);

  const naveRoof = new T.Mesh(new T.CylinderGeometry(14.5, 14.5, 46.6, 3), slateRoof);
  naveRoof.rotation.set(Math.PI / 2, 0, 0);
  naveRoof.scale.set(0.95, 1, 0.58);
  naveRoof.position.set(0, 21.8, -2);
  naveRoof.castShadow = naveRoof.receiveShadow = true;
  group.add(naveRoof);

  const transeptRoof = new T.Mesh(new T.CylinderGeometry(9.2, 9.2, 34.8, 3), slateRoof);
  transeptRoof.rotation.set(0, 0, Math.PI / 2);
  transeptRoof.scale.set(0.65, 1, 0.92);
  transeptRoof.position.set(0, 19.2, -8);
  transeptRoof.castShadow = transeptRoof.receiveShadow = true;
  group.add(transeptRoof);

  for (const side of [-1, 1]) {
    for (let z = -20; z <= 12; z += 6.4) {
      addBox(1.4, 16.0, 1.3, limestoneDark, side * 12.6, 9.0, z);
      addBox(0.35, 8.5, 2.2, stainedGlass, side * 12.1, 10.5, z + 3.2);
    }
  }

  for (const side of [-1, 1]) {
    const tx = side * 9.8, tz = 20.5;
    addBox(7.2, 26.0, 7.2, limestone, tx, 13.0, tz);
    addBox(7.8, 1.1, 7.8, limestoneDark, tx, 14.5, tz);
    addBox(7.8, 1.2, 7.8, limestoneDark, tx, 26.2, tz);
    addBox(2.2, 6.2, 7.5, portalDark, tx, 21.0, tz);
    addBox(7.5, 6.2, 2.2, portalDark, tx, 21.0, tz);
    for (const px of [-3.1, 3.1]) for (const pz of [-3.1, 3.1]) {
      const pin = new T.Mesh(new T.ConeGeometry(0.65, 4.2, 4), limestoneDark);
      pin.position.set(tx + px, 28.8, tz + pz);
      pin.castShadow = true;
      group.add(pin);
    }
    const spire = new T.Mesh(new T.ConeGeometry(3.6, 20.5, 8), slateRoof);
    spire.position.set(tx, 36.8, tz);
    spire.castShadow = true;
    group.add(spire);
    addBox(0.24, 2.6, 0.24, goldMat, tx, 48.0, tz);
    addBox(1.5, 0.24, 0.24, goldMat, tx, 48.5, tz);
  }

  addBox(13.2, 22.0, 2.4, limestone, 0, 11.5, 21.0);
  const frontGable = new T.Mesh(new T.ConeGeometry(9.6, 7.8, 4), limestone);
  frontGable.rotation.y = Math.PI / 4;
  frontGable.scale.set(1, 1, 0.22);
  frontGable.position.set(0, 26.0, 21.0);
  group.add(frontGable);

  const roseMat = new T.MeshStandardMaterial({ map: makeRoseWindowTexture(), emissive: '#382a45', emissiveIntensity: 0.35, roughness: 0.35 });
  const rose = new T.Mesh(new T.CircleGeometry(3.4, 24), roseMat);
  rose.position.set(0, 15.8, 22.35);
  group.add(rose);
  const roseRing = new T.Mesh(new T.TorusGeometry(3.5, 0.38, 8, 24), limestoneDark);
  roseRing.position.set(0, 15.8, 22.32);
  group.add(roseRing);

  for (const px of [-4.2, 0, 4.2]) {
    const ph = px === 0 ? 5.6 : 4.4;
    const pw = px === 0 ? 3.2 : 2.2;
    addBox(pw + 0.9, ph + 0.8, 1.2, limestoneDark, px, ph * 0.5 + 1.0, 22.1);
    addBox(pw, ph, 1.35, portalDark, px, ph * 0.5 + 0.9, 22.15);
  }
  for (let step = 0; step < 4; step++) {
    addBox(15.5 + step * 0.8, 0.45, 1.2, graniteBase, 0, 0.95 - step * 0.28, 23.0 + step * 0.65);
  }

  return group;
}

export function addFallRiverLandmarks(scene, Geo) {
  const root = new T.Group();
  root.name = 'Fall River Iconic Landmarks';
  const objects = [];

  const braga = buildBragaBridge(Geo);
  if (braga) { root.add(braga); objects.push(braga); }

  const cove = buildBattleshipCove(Geo);
  if (cove) { root.add(cove); objects.push(cove); }

  const stAnnes = buildStAnnesShrine(Geo);
  if (stAnnes) { root.add(stAnnes); objects.push(stAnnes); }

  scene.add(root);
  return { group: root, objects, wallMeshes: [] };
}

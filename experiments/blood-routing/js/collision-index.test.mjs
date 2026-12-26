import test from 'node:test';
import assert from 'node:assert/strict';
import { indexCollisions } from './collision-index.mjs';

function rectangle(x, y, r, b) {
  const box = { x, y, r, b };
  return { box, path: box, p: [[x, y], [r, y], [r, b], [x, b]] };
}
const inside = (box, x, y) => x >= box.x && x <= box.r && y >= box.y && y <= box.b;
const hit = { isPointInPath: inside };

function fixture() {
  const buildings = [rectangle(31, 64, 64, 166), rectangle(200, 70, 264, 154)];
  const waterAll = [rectangle(-7000, 128, 276, 192)];
  const road = (x, y, r, kind) => ({
    p: [[x, y], [r, y]], box: { x, y, r, b: y }, width: 10,
    tunnel: 'no', bridge: 'no', [kind]: 'yes',
  });
  const roads = [road(0, 96, 110, 'tunnel'), road(0, 144, 280, 'bridge')];
  function blocked(x, y) {
    if (x < 20 || y < 20 || x > 300 || y > 220) return true;
    if (buildings.some(b => inside(b.box, x, y)) && !(x <= 110 && Math.abs(y - 96) < 5)) return true;
    return inside(waterAll[0].box, x, y) && Math.abs(y - 144) >= 8;
  }
  return { W: 320, H: 240, buildings, waterAll, roads, blocked };
}

test('boundary inclusivity, building seams, water, bridge and tunnel exceptions', () => {
  const geo = fixture();
  const { blocked } = indexCollisions(geo, hit);
  for (const x of [-1, 19.99, 20, 31, 31.999, 32, 64, 64.001, 127, 128, 255, 276, 300, 301]) {
    for (const y of [19, 20, 64, 91, 91.001, 96, 101, 127.999, 128, 136, 136.01, 144, 152, 192, 220, 221]) {
      assert.equal(blocked(x, y), geo.blocked(x, y), `probe ${x},${y}`);
    }
  }
  assert.equal(blocked(240, 144), true, 'bridge cannot mask a building');
  assert.equal(blocked(120, 144), false, 'bridge crosses water');
  assert.equal(blocked(45, 96), false, 'tunnel crosses building');
});

test('separate map lifetimes and no mutation of the source', () => {
  const a = fixture(), b = fixture();
  b.buildings.length = 0;
  const before = a.blocked;
  const first = indexCollisions(a, hit);
  const second = indexCollisions(b, hit);
  assert.equal(first.blocked(40, 80), true);
  assert.equal(second.blocked(40, 80), false);
  assert.equal(a.blocked, before);
});

test('dry cells classify once, wet cells still use the point-specific bridge rule', () => {
  const lake = rectangle(30, 30, 290, 290);
  lake.p = [[30, 30], [290, 30], [290, 90], [90, 90], [90, 290], [30, 290]];
  const wet = (x, y) => inside(lake.box, x, y) && (x <= 90 || y <= 90);
  let classifications = 0;
  const geo = {
    W: 320, H: 320, buildings: [], waterAll: [lake],
    blocked: (x, y) => wet(x, y) && Math.abs(y - 140) >= 8,
  };
  const { blocked } = indexCollisions(geo, {
    isPointInPath(_, x, y) { classifications++; return wet(x, y); },
  });
  assert.equal(blocked(129, 129), false);
  assert.equal(blocked(158, 158), false);
  assert.equal(classifications, 1);
  assert.equal(blocked(50, 140), false);
  assert.equal(blocked(50, 155), true);
  assert.equal(classifications, 2);
});

test('the closing edge survives overlapping boxes, including a dry first probe', () => {
  const lake = rectangle(145, 30, 250, 250);
  // A triangle whose bounding box covers the lake's closing edge but whose
  // water is confined to the other side of the diagonal.
  const other = rectangle(90, 30, 290, 230);
  other.p = [[90, 30], [290, 30], [290, 230], [200, 140]];
  const contains = (path, x, y) => inside(path, x, y) && (path === lake.path || x >= y + 60);
  const geo = {
    W: 320, H: 320, buildings: [], waterAll: [lake, other],
    blocked: (x, y) => contains(lake.path, x, y) || contains(other.path, x, y),
  };
  const { blocked } = indexCollisions(geo, { isPointInPath: contains });
  assert.equal(blocked(140, 180), false);
  assert.equal(blocked(145, 180), true);
  assert.equal(blocked(150, 180), true);
  assert.equal(blocked(104, 50), false);
  assert.equal(blocked(116, 50), true);
});

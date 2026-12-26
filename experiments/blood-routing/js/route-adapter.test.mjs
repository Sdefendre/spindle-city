import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planRoadRoute } from '../../../dist/route-planner.js';
import { createRoutePlanner } from './route-adapter.mjs';

const file = process.env.BLOOD_ROUTING_WASM;
const module = file && new WebAssembly.Module(readFileSync(file));
function instance() {
  const e = new WebAssembly.Instance(module).exports;
  e.__wasm_call_ctors?.();
  return e;
}
const wasmTest = (name, run) => test(name, { skip: !module && 'Set BLOOD_ROUTING_WASM' }, run);
const road = (p, oneway = 'no', type = 'residential') => ({ p, oneway, type, width: 10, drive: true });
function map(roads, blocked = () => false, pick = () => 0) {
  return { roads, blocked, nearestRoad: (x, y) => ({ r: roads[pick(x, y)], distance: 0 }) };
}
const straight = () => map([road([[0, 0], [10, 0], [40, 0], [50, 0]])]);
const point = (x, y = 0) => ({ x, y });
const cases = [
  ['unrounded lengths', map([road([[0, 0], [10, 1], [21.0001, 0], [50, 4]])]), point(2), point(48)],
  ['same segment', straight(), point(3), point(7)],
  ['reverse one-way', map([road([[0, 0], [10, 0], [40, 0]], '-1')]), point(34), point(4)],
  ['forbidden reverse', map([road([[0, 0], [10, 0], [40, 0]], 'yes')]), point(34), point(4)],
  ['start outside road', straight(), point(2, 30), point(49)],
  ['destination outside range', straight(), point(2), point(46, 101)],
  ['shoreline', map([road([[0, 0], [40, 0], [100, 0]])], x => x >= 30), point(2), point(95), true],
  ['obstacle retry', map([
    road([[0, 0], [10, 0], [40, 0], [50, 0]], 'yes'),
    road([[10, 0], [10, 20], [40, 20], [40, 0]], 'yes'),
  ], (x, y) => x > 18 && x < 32 && y < 5), point(2), point(48), true],
  ['closed first connector', map([
    road([[0, 0], [20, 0], [100, 0], [600, 0]]), road([[0, 0], [0, 20], [20, 20], [20, 0]]),
  ], (x, y) => Math.hypot(x - 10, y) < 2), point(2), point(590), true],
  ['blocked motorway approach', map([
    road([[0, 0], [100, 0]]), road([[100, 0], [200, 0]], 'yes', 'motorway'),
  ], x => x >= 140, x => Number(x > 100)), point(2), point(148), true],
  ['equal-cost forks', map([
    road([[-1, 0], [0, 0]], 'yes'), road([[0, 0], [5, 2], [10, 0]], 'yes'),
    road([[0, 0], [5, -2], [10, 0]], 'yes'), road([[10, 0], [12, 0]], 'yes'),
  ], undefined, x => x > 5 ? 3 : 0), point(-.5), point(11)],
];
for (const approach of [true, false]) {
  cases.push([approach ? 'reachable local stop' : 'disconnected mission', map([
    road([[0, 0], [120, 0]]), road([[120, 90], [210, 90]]),
  ], undefined, (x, y) => Number(y > 0)), point(1), point(120, 90), approach]);
}

test('default and unavailable WASM use the unmodified JS planner', () => {
  const args = [straight(), point(2), point(48)];
  const expected = planRoadRoute(...args);
  const js = createRoutePlanner();
  assert.deepEqual(js.planRoadRoute(...args), expected);
  assert.equal(js.stats.uploads, 0);
  const failed = createRoutePlanner({ wasm: { blood_alloc: () => 0 } });
  assert.deepEqual(failed.planRoadRoute(...args), expected);
  assert.equal(failed.stats.fallbacks, 1);
});

for (const [name, geo, start, end, approach = false] of cases) {
  wasmTest(name, () => {
    const planner = createRoutePlanner({ wasm: instance() });
    try {
      const args = [geo, start, end, { approach }];
      const expected = planRoadRoute(...args);
      const { route, backend, edges } = planner.planDetailed(...args);
      assert.equal(backend, 'wasm', planner.stats.error);
      assert.deepEqual(route, expected);
      assert.equal(edges.length, route ? route.points.length - 1 : 0);
      edges.forEach(({ from, to }, i) => {
        assert.deepEqual(from, route.points[i]);
        assert.deepEqual(to, route.points[i + 1]);
      });
      if (name === 'obstacle retry') {
        assert.ok(planner.stats.attempts > 1);
        assert.ok(edges.some(edge => Number.isInteger(edge.id)));
        assert.equal(planner.planRoadRoute(geo, start, end).distance, 46);
      }
      assert.equal(planner.stats.uploads, 1);
      assert.equal(planner.stats.fallbacks, 0);
    } finally {
      planner.dispose();
    }
  });
}

wasmTest('growth, replacing the map, release and failed search', () => {
  const e = instance();
  const active = new Set();
  const host = {
    ...e,
    blood_alloc(...args) {
      const ptr = e.blood_alloc(...args);
      assert.ok(!active.has(ptr));
      active.add(ptr);
      return ptr;
    },
    blood_free(ptr, bytes) {
      assert.ok(active.delete(ptr));
      e.blood_free(ptr, bytes);
    },
  };
  const planner = createRoutePlanner({ wasm: host });
  const args = [point(1), point(49)];
  for (const geo of [straight(), straight()]) {
    planner.prepare(geo);
    e.memory.grow(1);
    assert.deepEqual(planner.planRoadRoute(geo, ...args), planRoadRoute(geo, ...args));
    assert.equal(active.size, 1);
  }
  assert.equal(planner.stats.uploads, 2);
  planner.dispose();
  planner.dispose();
  assert.equal(active.size, 0);
  const geo = straight();
  const failed = createRoutePlanner({ wasm: { ...host, blood_game_search: () => -1n } });
  assert.deepEqual(failed.planRoadRoute(geo, ...args), planRoadRoute(geo, ...args));
  assert.equal(failed.stats.fallbacks, 1);
  assert.equal(active.size, 0);
});

wasmTest('seeded directed grid matches complete routes including ties and closures', () => {
  let seed = 1234;
  const next = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0);
  const planner = createRoutePlanner({ wasm: instance() });
  try {
    for (let scenario = 0; scenario < 8; scenario++) {
      const roads = [];
      for (let i = 0; i < 6; i++) {
        const coords = Array.from({ length: 6 }, (_, j) => [j * 20, i * 20]);
        for (const p of [coords, coords.map(([x, y]) => [y, x])]) {
          roads.push(road(p, ['yes', '-1', 'no', 'no'][next() % 4]));
        }
      }
      const geo = map(roads, (x, y) => x > 42 && x < 53 && Math.abs(y - 40) < 3,
        (x, y) => y % 20 === 0 ? 2 * (y / 20) : 2 * (x / 20) + 1);
      function sample() {
        const row = (next() % 6) * 20, along = (next() % 1000 + .5) / 10;
        return (next() & 16) ? point(row, along) : point(along, row);
      }
      for (let i = 0; i < 32; i++) {
        const args = [geo, sample(), sample(), { approach: Boolean(i % 2) }];
        const actual = planner.planDetailed(...args);
        assert.equal(actual.backend, 'wasm', planner.stats.error);
        assert.deepEqual(actual.route, planRoadRoute(...args), `grid ${scenario} query ${i}`);
      }
    }
    assert.equal(planner.stats.uploads, 8);
  } finally {
    planner.dispose();
  }
});

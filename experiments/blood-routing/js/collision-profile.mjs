import { planRoadRoute } from '../../../dist/route-planner.js';
import { percentile, round } from './planner-bench.mjs';

// Capture every invocation, including failed attempts and repeated samples.
// Store the reference answers separately from the timed replay.
export function traceRoutes(geo, cases) {
  const xy = [], expected = [], ranges = [];
  const traced = {
    ...geo,
    blocked(x, y) {
      const result = geo.blocked(x, y);
      xy.push(x, y);
      expected.push(result);
      return result;
    },
  };
  const routes = cases.map(([, ...args]) => {
    const start = expected.length;
    const route = planRoadRoute(traced, ...args);
    ranges.push([start, expected.length]);
    return route;
  });
  return { xy: Float64Array.from(xy), expected: Uint8Array.from(expected), ranges, routes };
}

// Count real Canvas calls on the isolated benchmark page, synchronously and
// outside all timers. Restore the method even if a parity assertion fails.
export function countPaths(geo, blocked, trace) {
  const buildings = new Set(geo.buildings.map(b => b.path));
  const water = new Set(geo.waterAll.map(w => w.path));
  const proto = CanvasRenderingContext2D.prototype;
  const original = proto.isPointInPath;
  const counts = { buildings: 0, water: 0, hits: 0 };
  try {
    proto.isPointInPath = function (path, x, y, ...rest) {
      if (buildings.has(path)) counts.buildings++;
      if (water.has(path)) counts.water++;
      return original.call(this, path, x, y, ...rest);
    };
    for (let i = 0; i < trace.expected.length; i++) {
      const result = blocked(trace.xy[2 * i], trace.xy[2 * i + 1]);
      if (Number(result) !== trace.expected[i]) throw new Error('Collision mismatch at probe ' + i);
      if (result) counts.hits++;
    }
  } finally {
    proto.isPointInPath = original;
  }
  return counts;
}

function replay(blocked, trace) {
  const { xy, ranges } = trace;
  let hits = 0;
  const perRequest = [];
  for (const [start, end] of ranges) {
    const t = performance.now();
    for (let i = start; i < end; i++) hits += Number(blocked(xy[2 * i], xy[2 * i + 1]));
    perRequest.push(performance.now() - t);
  }
  return { hits, perRequest, total: perRequest.reduce((a, b) => a + b, 0) };
}

export function profile(trace, variants) {
  const report = {};
  const names = Object.keys(variants);
  const expectedHits = trace.expected.reduce((a, b) => a + b, 0);
  for (const key of names) {
    // Include first-touch water classification before warming the index.
    const first = replay(variants[key], trace);
    if (first.hits !== expectedHits) throw new Error('Unexpected first replay hit count');
    report[key] = { firstReplayMs: round(first.total), samples: [], rows: [] };
  }
  for (let pass = -2; pass < 8; pass++) {
    for (const key of (pass % 2 ? [...names].reverse() : names)) {
      const result = replay(variants[key], trace);
      if (result.hits !== expectedHits) throw new Error('Replay changed collision answers');
      if (pass < 0) continue;
      report[key].samples.push(round(result.total));
      report[key].rows.push(result.perRequest);
    }
  }
  for (const value of Object.values(report)) {
    value.median = percentile(value.samples, .5);
    value.perRequest = trace.ranges.map((_, i) => percentile(value.rows.map(row => row[i]), .5));
    delete value.rows;
  }
  return { probes: trace.expected.length, counts: trace.ranges.map(([a, b]) => b - a), ...report };
}

// Independent of the benchmark routes. Exercise map limits, cell seams,
// random points, polygon boundaries, and the bridge/tunnel exceptions.
export function comparePoints(geo, candidate) {
  let checks = 0, hits = 0;
  function check(x, y) {
    const expected = geo.blocked(x, y);
    if (candidate(x, y) !== expected) throw new Error('Static-map mismatch at probe ' + checks);
    if (expected) hits++;
    checks++;
  }
  let state = 20261226;
  function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  }
  for (let i = 0; i < 4096; i++) check(random() * geo.W, random() * geo.H);
  for (const d of [-.001, 0, .001]) {
    for (const x of [20 + d, geo.W - 20 + d]) check(x, geo.H / 2);
    for (const y of [20 + d, geo.H - 20 + d]) check(geo.W / 2, y);
    for (let x = 32; x < geo.W; x += 32) check(x + d, Math.floor(random() * geo.H / 32) * 32);
    for (let y = 32; y < geo.H; y += 32) check(Math.floor(random() * geo.W / 32) * 32, y + d);
  }
  for (const list of [geo.buildings, geo.waterAll]) {
    const stride = Math.max(1, Math.floor(list.length / 300));
    for (let i = 0; i < list.length; i += stride) {
      const p = list[i].p;
      if (p.length < 2) continue;
      const [x, y] = p[0], [u, v] = p[1];
      check(x, y);
      for (const d of [-.001, 0, .001]) check((x + u) / 2 + d, (y + v) / 2 - d);
    }
  }
  for (const road of geo.roads) {
    if (road.bridge === 'no' && road.tunnel === 'no' || road.p.length < 2) continue;
    const p = geo.routePoint(road, .5);
    check(p.x, p.y);
    check(p.x + road.width / 2, p.y);
    check(p.x, p.y + road.width / 2 + 3);
  }
  return { checks, hits };
}

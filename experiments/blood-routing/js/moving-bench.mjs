import { planRoadRoute, roadGraph } from '../../../dist/route-planner.js';
import { check, round } from './planner-bench.mjs';
import { indexCollisions } from './collision-index.mjs';
import { schedule } from './live-stats.mjs';

const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Select starts before any timing or traffic spawns. Work in map units.
// Use the same named, directed edges on every graphics tier.
export function chooseStarts(graph, spawn, places, clear) {
  const options = [];
  for (const from of graph.values()) {
    for (const { road, to, cost } of from.edges) {
      if (!road.name || cost < 80 || /^(motorway|trunk)/.test(road.type)) continue;
      const dx = (to.x - from.x) / cost, dy = (to.y - from.y) / cost;
      options.push({ slot: options.length, x: from.x + 16 * dx, y: from.y + 16 * dy,
        heading: Math.atan2(dx, dy) });
    }
  }
  const starts = [];
  for (const anchor of [spawn, places[0], places.at(-1)]) {
    const start = options.slice().sort((a, b) => gap(a, anchor) - gap(b, anchor))
      .find(p => starts.every(other => gap(p, other) >= 650) && clear(p));
    if (!start) throw new Error('Insufficient separated starts on this map');
    starts.push(start);
  }
  return starts;
}

export function placeCar(game, trial, throttle) {
  const { player, Geo, places, cars, playerDriving, S } = game;
  const starts = chooseStarts(roadGraph(Geo), player, places, ({ x, y, heading }) => {
    for (let d = 0; d <= 48; d += 2) {
      if (playerDriving.world.hits((x + d * Math.sin(heading)) * S,
          (y + d * Math.cos(heading)) * S, heading)) return false;
    }
    return true;
  });
  const { slot, ...start } = starts[trial.origin];
  const car = cars.find(c => c.evId);
  Object.assign(player, start);
  Object.assign(car, start);
  car.root.position.set(start.x * S, .08, start.y * S);
  car.root.rotation.y = start.heading;
  return { ...trial, start, slot, throttle };
}

// Hold one snapshot for each triple. Reading a live player object in a later
// callback would give the two planners different queries.
export function snapshot(job, player) {
  job.pair.start ??= { x: player.x, y: player.y };
  return job.pair.start;
}

export function prepareMoving({ Geo: geo, places, player }, trial) {
  if (gap(player, trial.start) > .01) throw new Error('Unexpected initial position');
  const begin = performance.now();
  const index = indexCollisions(geo);
  const setupMs = round(performance.now() - begin);
  const view = { ...geo };
  roadGraph(view);
  const options = { approach: true };
  function run({ mode, i, pair }) {
    view.blocked = mode === 'indexed' ? index.blocked : geo.blocked;
    return planRoadRoute(view, pair.start, places[i], options);
  }
  if (places.length !== 7) throw new Error('Expected seven landmarks');
  for (const [i, place] of places.entries()) {
    const pair = { start: { x: player.x, y: player.y } };
    const expected = planRoadRoute(geo, pair.start, place, options);
    for (const mode of ['original', 'indexed']) check(run({ mode, i, pair }), expected, 'warmup ' + i);
  }

  const pairs = [];
  const jobs = schedule(places.length).map(({ mode, i }, j) => {
    if (j % 3 === 0) pairs.push({ i });
    return { mode, i, pair: pairs.at(-1) };
  });
  const reference = [];
  function verify() {
    const offsets = [];
    for (const { i, start, original, indexed } of pairs) {
      const expected = planRoadRoute(geo, start, places[i], options);
      check(original, expected, 'moving original ' + i);
      check(indexed, expected, 'moving indexed ' + i);
      reference.push(expected);
      offsets.push(round(gap(trial.start, start)));
    }
    if (offsets.some((x, i) => !x || (i && x <= offsets[i - 1]))) {
      throw new Error('Car did not advance across consecutive query starts');
    }
    const distance = gap(trial.start, player);
    if (!(distance > offsets.at(-1) && distance <= 48)) throw new Error('Unexpected drive length');
    return { origin: trial.origin, slot: trial.slot, offsets, distance: round(distance) };
  }
  return { jobs, run, verify, reference, setupMs, bytes: index.stats.bytes };
}

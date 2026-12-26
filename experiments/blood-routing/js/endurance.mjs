import { roadGraph, planRoadRoute } from '../../../dist/route-planner.js';
import { check, round } from './planner-bench.mjs';
import { indexCollisions } from './collision-index.mjs';

export const modes = ['control', 'original', 'indexed', 'base', 'pr'];
const queries = 7, cadence = .65;
const point = p => ({ x: p.x, y: p.y });
const gap = (p, q) => Math.hypot(q.x - p.x, q.y - p.y);

// Five rotations and their reverses balance order and adjacent pairs for
// each destination. The five jobs share one copy of the live position.
export function scheduleDrive() {
  const jobs = [];
  for (let pass = 0; pass < 10; pass++) {
    for (let i = 0; i < queries; i++) {
      const pair = { i, group: pass * queries + i };
      const order = [0, 1, 4, 2, 3];
      for (const k of (pass < 5 ? order : order.reverse())) {
        jobs.push({ mode: modes[(k + pass + i) % modes.length], i, pair });
      }
    }
  }
  return jobs;
}

function angle(a, b, c) {
  const x = b.x - a.x, y = b.y - a.y, u = c.x - b.x, v = c.y - b.y;
  return Math.atan2(x * v - y * u, x * u + y * v);
}

// Count bends actually traversed. Use successive position chords, not the
// planned path or camera yaw. Exclude reversals and suppress double counts.
export function trackDrive(start) {
  let last = point(start), a, b = last, distance = 0, left = 0, right = 0;
  let lastTurn = -Infinity, still = 0, frames = 0;
  return {
    step(player) {
      const d = gap(last, player);
      if (!Number.isFinite(d) || d > 1) throw new Error('Invalid player displacement');
      distance += d;
      frames++;
      if (d < .0001) still++;
      last = point(player);
      if (gap(b, last) < 4) return;
      if (a) {
        const delta = angle(a, b, last);
        if (Math.abs(delta) >= Math.PI / 5 && Math.abs(delta) <= Math.PI * .8 && distance - lastTurn >= 12) {
          if (delta > 0) right++;
          else left++;
          lastTurn = distance;
        }
      }
      a = b;
      b = last;
    },
    stats: () => ({ distance: round(distance), left, right, still, frames }),
  };
}

// Prefer a different landmark with an upcoming bend. This is a deliberate
// stress workload. All seven destinations are queried on every pass.
export function pickGoal(routes, previous) {
  let best = -1, bestScore = -Infinity;
  routes.forEach((r, i) => {
    if (!r || r.points.length < 2 || i === previous) return;
    let bends = 0, distance = 0;
    for (let j = 1; j + 1 < r.points.length; j++) {
      const [a, b, c] = r.points.slice(j - 1, j + 2);
      distance += gap(a, b);
      if (distance > 90) break;
      const turn = Math.abs(angle(a, b, c));
      if (turn >= Math.PI / 5 && turn <= Math.PI * .8) bends++;
    }
    const score = Math.min(r.distance, 140) + 100 * bends;
    if (score > bestScore) { bestScore = score; best = i; }
  });
  if (best < 0) throw new Error('No new playable destination');
  return best;
}

export function prepareDrive(game, trial) {
  const { Geo: geo, player, places } = game;
  if (places.length !== queries) throw new Error('Expected seven landmarks');
  const view = { ...geo };
  roadGraph(view);
  const begin = performance.now();
  const index = indexCollisions(geo);
  const setupMs = round(performance.now() - begin);
  const jobs = scheduleDrive(), reference = [], resets = [];
  const options = { approach: true };
  const variants = {};
  for (const [key, module] of Object.entries(trial.revisions)) {
    const map = module.createGeography(geo.data);
    variants[key] = (start, end) => module.planRoadRoute(map, start, end, options);
  }
  function run({ mode, i, pair }) {
    if (variants[mode]) return variants[mode](pair.start, places[i]);
    view.blocked = mode === 'indexed' ? index.blocked : geo.blocked;
    return planRoadRoute(view, pair.start, places[i], options);
  }
  for (const [i, place] of places.entries()) {
    const pair = { start: point(player) };
    const oracle = planRoadRoute(geo, pair.start, place, options);
    for (const mode of modes.slice(1)) check(run({ mode, i, pair }), oracle, mode + ' warmup ' + i);
  }

  // City C has a long straight approach. The first 88-degree bend is
  // 366 map units away. Allow eight updates on this leg before changing
  // the destination, keeping the same ten updates and 70 query groups.
  const longApproach = game.config.id === 'fall-river' && trial.origin === 2;
  const track = trackDrive(player);
  let goal = -1, elapsed = 0;
  function ready(seconds, row, pending) {
    elapsed = seconds;
    track.step(player);
    if (pending) return true;
    const pass = resets.length;
    if (pass < 10 && row === pass * queries * modes.length && seconds >= pass * queries * cadence) {
      // Recompute from the live car, never from a stale timing snapshot.
      const start = point(player);
      if (pass % (longApproach ? 8 : 2) === 0) {
        goal = pickGoal(places.map(p => variants.pr(start, p)), goal);
      }
      const route = variants.pr(start, places[goal]);
      check(route, variants.base(start, places[goal]), 'assisted route ' + pass);
      if (!route || route.points.length < 2) throw new Error('Missing assisted route');
      resets.push({ i: goal, at: round(seconds), active: game.autoDriving });
      trial.follow(route, places[goal].name);
      parent.progress('Sustained drive · ' + (pass + 1) + ' of 10');
      return false;
    }
    return seconds >= (jobs[row].pair.group + .5) * cadence;
  }

  function verify() {
    let walking = 0;
    for (const { pair, i } of jobs.filter(j => j.mode === 'control')) {
      const expected = planRoadRoute(geo, pair.start, places[i], options);
      check(pair.original, expected, 'original ' + pair.group);
      check(pair.indexed, expected, 'indexed ' + pair.group);
      check(pair.pr, pair.base, 'PR versus base ' + pair.group);
      if (!pair.pr) throw new Error('No route on PR at group ' + pair.group);
      if (pair.pr.walk !== undefined) walking++;
      reference.push(expected);
    }
    const stats = track.stats();
    if (resets.length !== 10 || elapsed < 45 || stats.distance < 100 || !stats.left && !stats.right) {
      throw new Error('Incomplete sustained drive ' + JSON.stringify(stats));
    }
    return { ...stats, origin: trial.origin, slot: trial.slot, seconds: round(elapsed),
      resets, prWalking: walking, versions: [trial.revisions.base.revision, trial.revisions.pr.revision] };
  }
  return { jobs, run, reference, setupMs, bytes: index.stats.bytes, ready, verify, modes };
}

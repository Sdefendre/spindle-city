// Experiment only. Mirror the planner's JS geometry and retry policy so the
// production module remains the unmodified oracle and fallback.
import { planRoadRoute as baseline, roadGraph } from '../../../dist/route-planner.js';
import { MAX_ATTEMPTS, uploadRoadGraph } from './game-graph.mjs';

const pointKey = (x, y) => `${Math.round(x * 10)},${Math.round(y * 10)}`;
const key = p => p.key ?? pointKey(p.x, p.y);
const connection = (a, b) => key(a) + '>' + key(b);
const point = ({ x, y }) => ({ x, y });
const local = road => !/^(motorway|trunk)/.test(road.type);

function locate(geo, graph, p) {
  const { r: road, distance } = geo.nearestRoad(p.x, p.y, true);
  if (!road || !Number.isFinite(distance)) return null;
  let best = null;
  for (let i = 1; i < road.p.length; i++) {
    const a = road.p[i - 1], b = road.p[i];
    const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
    if (!length) continue;
    const t = Math.max(0, Math.min(1,
      ((p.x - a[0]) * dx + (p.y - a[1]) * dy) / (length * length)));
    const x = a[0] + dx * t, y = a[1] + dy * t, gap = Math.hypot(p.x - x, p.y - y);
    if (!best || gap < best.distance) {
      best = { road, a: graph.get(pointKey(...a)), b: graph.get(pointKey(...b)), x, y, t, length,
        distance: gap, forward: road.oneway !== '-1', backward: !['yes', '1', 'true'].includes(road.oneway) };
    }
  }
  return best;
}

function obstruction(geo, points) {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y));
    for (let j = 1; j <= steps; j++) {
      const x = a.x + (b.x - a.x) * j / steps, y = a.y + (b.y - a.y) * j / steps, r = 1.275;
      if (geo.blocked(x, y) || geo.blocked(x - r, y) || geo.blocked(x + r, y) ||
          geo.blocked(x, y - r) || geo.blocked(x, y + r)) {
        return { i, a, b, t: Math.max(0, j - 5) / steps };
      }
    }
  }
  return null;
}

function search(geo, session, start, end, approach, closed) {
  const graph = roadGraph(geo);
  const source = locate(geo, graph, start), dest = locate(geo, graph, end);
  if (!source || !dest || source.distance > source.road.width / 2 + 12 ||
      dest.distance > (approach ? 450 : 100)) return null;

  const starts = [], ends = new Map();
  if (source.forward) starts.push([source.b, (1 - source.t) * source.length]);
  if (source.backward) starts.push([source.a, source.t * source.length]);
  const localStop = approach && geo.blocked?.(dest.x, dest.y) && !local(dest.road);
  if (!localStop) {
    if (dest.forward) ends.set(dest.a.key, dest.t * dest.length);
    if (dest.backward) ends.set(dest.b.key, (1 - dest.t) * dest.length);
  }
  for (const id of ends.keys()) if (closed.has(connection(graph.get(id), dest))) ends.delete(id);
  const tree = session.search(starts.filter(([node]) => !closed.has(connection(source, node))), ends, closed);
  const { nodes } = session;
  let id = tree.winner;
  let distance = id === nodes.length ? Infinity : tree.dist[id] + ends.get(nodes[id].key);
  const same = source.road === dest.road && source.a === dest.a && source.b === dest.b;
  if (same && !localStop && !closed.has(connection(source, dest)) &&
      ((source.forward && dest.t >= source.t) || (source.backward && dest.t <= source.t))) {
    const direct = Math.abs(dest.t - source.t) * source.length;
    if (direct < distance) {
      return { points: [point(source), point(dest)], edgeIds: [null], distance: direct,
        ...(approach && dest.distance > 28 ? { walk: dest.distance / 1.5 } : {}) };
    }
  }

  let endpoint = dest;
  if (id === nodes.length && approach) {
    let closest = 450;
    for (let i = 1; i <= tree.count; i++) {
      const candidate = Number(tree.order[i]), node = nodes[candidate];
      const gap = Math.hypot(node.x - end.x, node.y - end.y);
      if (gap >= closest || !node.edges.some(e => local(e.road))) continue;
      closest = gap;
      id = candidate;
      distance = tree.dist[id];
      endpoint = { ...node, distance: gap };
    }
  }
  if (id === nodes.length) return null;
  const chain = tree.pathTo(id);
  const raw = [source, ...chain.path, endpoint];
  const points = [point(source)], edgeIds = [];
  for (let i = 1; i < raw.length; i++) {
    if (Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y) <= .1) continue;
    points.push(point(raw[i]));
    edgeIds.push(chain.edgeIds[i - 2] ?? null);
  }
  return { points, edgeIds, distance, ...(approach && endpoint.distance > 28 ? { walk: endpoint.distance / 1.5 } : {}) };
}

function plan(geo, session, start, end, approach, stats) {
  const closed = new Set();
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    stats.attempts++;
    const route = search(geo, session, start, end, approach, closed);
    if (!route || !approach || !geo.blocked) return route;
    const hit = obstruction(geo, route.points);
    if (!hit) return route;
    const { i, a, b, t } = hit, last = route.points.at(-1);
    if (geo.blocked(last.x, last.y) || i === route.points.length - 1) {
      const stop = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      const gap = Math.hypot(end.x - stop.x, end.y - stop.y);
      if (gap <= 450) {
        const points = route.points.slice(0, i), edgeIds = route.edgeIds.slice(0, i - 1);
        if (t > 0) {
          points.push(stop);
          edgeIds.push(null);
        }
        const distance = points.reduce((d, p, k) => k
          ? d + Math.hypot(p.x - points[k - 1].x, p.y - points[k - 1].y) : d, 0);
        return { points, edgeIds, distance, walk: gap / 1.5 };
      }
    }
    const blocked = connection(a, b);
    if (closed.has(blocked)) break;
    closed.add(blocked);
  }
  return null;
}

// Opt in with an initialized instance's exports. One current map per session.
// A search/ABI failure disables WASM until the caller creates a fresh session.
export function createRoutePlanner({ wasm = null } = {}) {
  let current, session, error;
  const stats = { uploads: 0, bytes: 0, searches: 0, attempts: 0, fallbacks: 0 };
  function release() {
    const old = session;
    session = current = undefined;
    stats.bytes = 0;
    if (old) {
      stats.searches += old.searches;
      old.free();
    }
  }
  function prepare(geo) {
    if (current !== geo) {
      release();
      if (wasm) {
        session = uploadRoadGraph(wasm, roadGraph(geo));
        current = geo;
        stats.uploads++;
        stats.bytes = session.bytes;
      }
    }
  }
  function planDetailed(geo, start, end, options = {}) {
    if (wasm) {
      try {
        prepare(geo);
        const result = plan(geo, session, start, end, options.approach ?? false, stats);
        if (!result) return { route: null, edges: [], backend: 'wasm' };
        const { edgeIds, ...route } = result;
        const edges = edgeIds.map((id, i) => ({ id, from: route.points[i], to: route.points[i + 1] }));
        return { route, edges, backend: 'wasm' };
      } catch (cause) {
        error = String(cause?.message ?? cause);
        wasm = null;
        release();
      }
    }
    if (error) stats.fallbacks++;
    const route = baseline(geo, start, end, options);
    const edges = route?.points.slice(1).map((to, i) => ({ id: null, from: route.points[i], to })) ?? [];
    return { route, edges, backend: 'js' };
  }
  return {
    prepare, planDetailed,
    planRoadRoute(geo, start, end, options) {
      return planDetailed(geo, start, end, options).route;
    },
    get stats() { return { ...stats, searches: stats.searches + (session?.searches ?? 0), error }; },
    dispose() { wasm = null; release(); },
  };
}

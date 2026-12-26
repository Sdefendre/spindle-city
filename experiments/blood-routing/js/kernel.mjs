// Equivalent JavaScript baseline for the Blood v0.0.23 routing kernel.
// This file is experiment-only and is not imported by the game.
//
// Graph input is a directed graph in compressed sparse row (CSR) form:
//   nodeCount: number of nodes (u32 in Blood)
//   offsets:   nodeCount + 1 offsets into edgeTo/edgeCost (u32 in Blood)
//   edgeTo:    target node id per edge (u32 in Blood)
//   edgeCost:  positive integer cost per edge, 1/1000 map unit in map fixtures
//              (u64 in Blood; Number safe integers in this JS baseline)
// Closed connections are packed u64 keys: (from << 32) | to, represented as
// BigInt or decimal string in JS.
//
// Dijkstra details match the Blood kernel:
//   - heap ordering is (cost, node id), lower wins for deterministic ties
//   - relaxation only updates on strictly lower cost, first equal-cost
//     predecessor in CSR order wins
//   - graph/query validation runs before search; route validation runs before
//     a found route is returned

export function connectionKey(from, to) {
  return (BigInt(from) << 32n) | BigInt(to);
}

function invalid(code, detail = {}) {
  return { status: 'invalid', error: { code, ...detail } };
}

function ok() {
  return { ok: true };
}

function fail(error) {
  return { ok: false, error };
}

function asBigInt(key) {
  return typeof key === 'bigint' ? key : BigInt(key);
}

function isClosed(closed, from, to) {
  if (closed.length === 0) return false;
  const key = connectionKey(from, to);
  for (const item of closed) {
    if (asBigInt(item) === key) return true;
  }
  return false;
}

function isU32(value) {
  return Number.isInteger(value) && value >= 0 && value <= 0xffffffff;
}

function endpointError(nodeCount, source, dest) {
  if (!isU32(source) || source >= nodeCount) return fail({ code: 'unknown_node', node: source });
  if (!isU32(dest) || dest >= nodeCount) return fail({ code: 'unknown_node', node: dest });
  return null;
}

function validateClosed(nodeCount, closed) {
  for (const raw of closed) {
    let key;
    try {
      key = asBigInt(raw);
    } catch {
      return fail({ code: 'unknown_closed', key: String(raw) });
    }
    if (key < 0n || key > 0xffffffffffffffffn) return fail({ code: 'unknown_closed', key: String(raw) });
    const from = Number(key >> 32n);
    const to = Number(key & 0xffffffffn);
    if (from >= nodeCount || to >= nodeCount) return fail({ code: 'unknown_closed', key: String(raw) });
  }
  return ok();
}

// Per-query checks for an immutable graph that already passed validation.
export function validateQuery(nodeCount, source, dest, closed = []) {
  return endpointError(nodeCount, source, dest) ?? validateClosed(nodeCount, closed);
}

// Validates the graph, query endpoints, and closed connections.
// Returns { ok: true } or { ok: false, error: { code, ... } }.
export function validateGraph(nodeCount, offsets, edgeTo, edgeCost, source, dest, closed) {
  if (!isU32(nodeCount)) return fail({ code: 'bad_offsets' });
  const error = endpointError(nodeCount, source, dest);
  if (error) return error;
  if (offsets.length !== nodeCount + 1 || offsets[0] !== 0) return fail({ code: 'bad_offsets' });
  if (edgeTo.length !== edgeCost.length) return fail({ code: 'bad_offsets' });
  for (let i = 0; i <= nodeCount; i += 1) {
    if (!isU32(offsets[i])) return fail({ code: 'bad_offsets' });
    if (i > 0 && offsets[i] < offsets[i - 1]) return fail({ code: 'bad_offsets' });
  }
  const edgeCount = edgeTo.length;
  if (offsets[nodeCount] !== edgeCount || edgeCount > 0xffffffff) {
    return fail({ code: 'bad_offsets' });
  }
  for (let e = 0; e < edgeCount; e += 1) {
    const to = edgeTo[e];
    if (!isU32(to) || to >= nodeCount) return fail({ code: 'edge_target_out_of_range', edge: e });
    const cost = edgeCost[e];
    if (!Number.isSafeInteger(cost) || cost < 0) return fail({ code: 'invalid_cost', edge: e });
    if (cost === 0) return fail({ code: 'zero_length_edge', edge: e });
  }
  return validateClosed(nodeCount, closed);
}

// Recomputes a route's edge membership, closures, and total cost.
// Assumes the graph and query have already passed validateGraph.
export function validateRoute(nodeCount, offsets, edgeTo, edgeCost, source, dest, closed, route) {
  const { nodes, edges, cost } = route;
  if (nodes.length === 0 || nodes[0] !== source || nodes[nodes.length - 1] !== dest) {
    return fail({ code: 'path_mismatch' });
  }
  if (edges.length + 1 !== nodes.length) return fail({ code: 'path_mismatch' });
  let total = 0;
  for (let i = 0; i < edges.length; i += 1) {
    const e = edges[i];
    if (!isU32(e) || e >= edgeTo.length) return fail({ code: 'edge_out_of_range', edge: e });
    const from = nodes[i];
    const to = nodes[i + 1];
    if (from >= nodeCount || to >= nodeCount) return fail({ code: 'path_mismatch' });
    if (e < offsets[from] || e >= offsets[from + 1]) return fail({ code: 'path_mismatch' });
    if (edgeTo[e] !== to) return fail({ code: 'path_mismatch' });
    if (isClosed(closed, from, to)) return fail({ code: 'closed_edge', edge: e });
    const w = edgeCost[e];
    if (w === 0) return fail({ code: 'zero_length_edge', edge: e });
    if (w > Number.MAX_SAFE_INTEGER - total) return fail({ code: 'cost_overflow' });
    total += w;
  }
  if (total !== cost) return fail({ code: 'cost_mismatch' });
  return ok();
}

function heapLess(a, b) {
  return a.cost < b.cost || (a.cost === b.cost && a.node < b.node);
}

function heapPush(heap, item) {
  heap.push(item);
  let i = heap.length - 1;
  while (i > 0) {
    const parent = (i - 1) >> 1;
    const parentItem = heap[parent];
    if (!heapLess(item, parentItem)) break;
    heap[i] = parentItem;
    i = parent;
  }
  heap[i] = item;
}

function heapPop(heap) {
  const top = heap[0];
  const last = heap.pop();
  const len = heap.length;
  if (len > 0) {
    let i = 0;
    for (;;) {
      const left = 2 * i + 1;
      if (left >= len) break;
      const right = left + 1;
      const child = right < len && heapLess(heap[right], heap[left]) ? right : left;
      const childItem = heap[child];
      if (!heapLess(childItem, last)) break;
      heap[i] = childItem;
      i = child;
    }
    heap[i] = last;
  }
  return top;
}

// Search on an already validated graph/query. Route validation still runs.
export function searchAfterValidation(nodeCount, offsets, edgeTo, edgeCost, source, dest, closed) {
  if (source === dest) {
    const route = { cost: 0, nodes: [source], edges: [] };
    const checked = validateRoute(nodeCount, offsets, edgeTo, edgeCost, source, dest, closed, route);
    return checked.ok ? { status: 'found', route } : invalid(checked.error.code, checked.error);
  }
  const dist = new Array(nodeCount).fill(Infinity);
  const prevNode = new Array(nodeCount).fill(-1);
  const prevEdge = new Array(nodeCount).fill(-1);
  const heap = [];
  dist[source] = 0;
  heapPush(heap, { node: source, cost: 0 });
  while (heap.length > 0) {
    const item = heapPop(heap);
    if (item.cost !== dist[item.node]) continue;
    if (item.node === dest) break;
    const start = offsets[item.node];
    const end = offsets[item.node + 1];
    for (let e = start; e < end; e += 1) {
      const v = edgeTo[e];
      if (isClosed(closed, item.node, v)) continue;
      const w = edgeCost[e];
      if (w > Number.MAX_SAFE_INTEGER - item.cost) continue;
      const next = item.cost + w;
      if (next < dist[v]) {
        dist[v] = next;
        prevNode[v] = item.node;
        prevEdge[v] = e;
        heapPush(heap, { node: v, cost: next });
      }
    }
  }
  if (dist[dest] === Infinity) return { status: 'unreachable' };
  const nodes = [];
  const edges = [];
  let cur = dest;
  while (cur !== source) {
    nodes.push(cur);
    edges.push(prevEdge[cur]);
    const prev = prevNode[cur];
    if (prev < 0) return invalid('path_mismatch');
    cur = prev;
  }
  nodes.push(source);
  nodes.reverse();
  edges.reverse();
  const route = { cost: dist[dest], nodes, edges };
  const checked = validateRoute(nodeCount, offsets, edgeTo, edgeCost, source, dest, closed, route);
  if (!checked.ok) return invalid(checked.error.code, checked.error);
  return { status: 'found', route };
}

export function shortestPath(nodeCount, offsets, edgeTo, edgeCost, source, dest, closed = []) {
  const checked = validateGraph(nodeCount, offsets, edgeTo, edgeCost, source, dest, closed);
  if (!checked.ok) return invalid(checked.error.code, checked.error);
  return searchAfterValidation(nodeCount, offsets, edgeTo, edgeCost, source, dest, closed);
}

export const BENCH = Object.freeze({
  nodes: 4096,
  outDegree: 4,
  edges: 16384,
  queries: 512,
  rounds: 5,
});

// Deterministic synthetic graph shared with bench.blood.
export function buildBenchGraph() {
  const { nodes, outDegree, edges } = BENCH;
  const offsets = new Array(nodes + 1);
  const to = new Array(edges);
  const cost = new Array(edges);
  let e = 0;
  for (let i = 0; i < nodes; i += 1) {
    offsets[i] = e;
    for (let k = 0; k < outDegree; k += 1) {
      const target = (i + 1 + k + (i % 7)) % nodes;
      const w = 1 + ((i * 31 + k * 17 + (i % 13) * 5) % 97);
      to[e] = target;
      cost[e] = w;
      e += 1;
    }
  }
  offsets[nodes] = e;
  return { nodeCount: nodes, offsets, edgeTo: to, edgeCost: cost, queries: BENCH.queries };
}

export function benchQueries() {
  const { nodes, queries } = BENCH;
  const list = [];
  for (let q = 0; q < queries; q += 1) {
    list.push({
      source: (q * 197 + 11) % nodes,
      dest: (q * 353 + 7) % nodes,
    });
  }
  return list;
}

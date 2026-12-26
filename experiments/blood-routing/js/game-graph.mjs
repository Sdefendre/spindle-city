// Each call borrows the same graph, anchor slots, closure slots and search
// outputs. Only the small heap is owned by Blood. No live typed array crosses
// the call, since the allocator can grow memory and detach its buffer.
export const MAX_ATTEMPTS = 10;

export function uploadRoadGraph(wasm, graph) {
  const nodes = [...graph.values()];
  const ids = new Map(nodes.map((v, i) => [v.key, i]));
  const n = nodes.length;
  const m = nodes.reduce((sum, v) => sum + v.edges.length, 0);
  if (!n || n > 0xffffffff) throw new Error('Unsupported graph size');
  const edges = [];
  const offsets = [0];
  for (const node of nodes) {
    for (const edge of node.edges) {
      if (edge.from !== node || !ids.has(edge.to.key) ||
          !Number.isFinite(edge.cost) || edge.cost <= 0) throw new Error('Invalid graph edge');
      edges.push(edge);
    }
    offsets.push(edges.length);
  }

  const lengths = [n + 1, m, m, 4, 4, MAX_ATTEMPTS, n, n, n + 1];
  const bytes = lengths.reduce((sum, length) => sum + 8 * length, 0);
  if (bytes > 0xffffffff) throw new Error('Graph exceeds wasm32 memory');
  const base = wasm.blood_alloc(bytes, 16) >>> 0;
  if (!base) throw new Error('Graph allocation failed');
  let ptr = base;
  const slices = lengths.map(length => {
    const result = [ptr, length];
    ptr += length * 8;
    return result;
  });
  const view = (i, Type = BigUint64Array) => new Type(wasm.memory.buffer, ...slices[i]);
  let live = true;
  let searches = 0;
  function free() {
    if (!live) return;
    live = false;
    wasm.blood_free(base, bytes);
  }
  try {
    const starts = view(0), targets = view(1), weights = view(2, Float64Array);
    offsets.forEach((value, i) => { starts[i] = BigInt(value); });
    edges.forEach((edge, i) => {
      targets[i] = BigInt(ids.get(edge.to.key));
      weights[i] = edge.cost;
    });
  } catch (error) {
    free();
    throw error;
  }

  // Query-only partial segments have already been filtered by the JS planner.
  // Only closures between two graph vertices belong in the search.
  function search(starts, ends, closed) {
    if (!live) throw new Error('Graph released');
    const anchors = view(3), partial = view(4, Float64Array), keys = view(5);
    anchors.fill(BigInt(n));
    partial.fill(0);
    function anchor(i, key, cost) {
      if (!ids.has(key) || !Number.isFinite(cost) || cost < 0) throw new Error('Invalid anchor');
      anchors[i] = BigInt(ids.get(key));
      partial[i] = cost;
    }
    if (starts.length > 2 || ends.size > 2 || closed.size > MAX_ATTEMPTS) throw new Error('Query overflow');
    starts.forEach(([node, cost], i) => anchor(i, node.key, cost));
    let slot = 2;
    for (const [key, cost] of ends) anchor(slot++, key, cost);
    let used = 0;
    for (const key of closed) {
      const [a, b] = key.split('>');
      if (ids.has(a) && ids.has(b)) keys[used++] = BigInt(ids.get(a)) << 32n | BigInt(ids.get(b));
    }
    searches++;
    const count = Number(wasm.blood_game_search(
      ...slices[0], ...slices[1], ...slices[2], ...slices[3], ...slices[4],
      slices[5][0], used, ...slices[6], ...slices[7], ...slices[8],
    ));
    if (!Number.isInteger(count) || count < 0 || count > n) throw new Error('Search rejected');
    const dist = view(6, Float64Array), prev = view(7), order = view(8);
    const winner = Number(order[0]);
    if (winner > n || (winner < n && !ends.has(nodes[winner].key))) throw new Error('Invalid winner');

    // Copy and verify the winning chain before another call can reuse the scratch.
    function pathTo(id) {
      const path = [], edgeIds = [];
      while (true) {
        if (path.length >= n || !nodes[id] || !(dist[id] >= 0)) throw new Error('Invalid path');
        const v = nodes[id];
        path.push(v);
        const edgeId = Number(prev[id]);
        if (edgeId === m) {
          if (!starts.some(([node, cost]) => node === v && cost === dist[id])) throw new Error('Invalid root');
          break;
        }
        const edge = edges[edgeId];
        if (!edge || edge.to !== v || closed.has(edge.from.key + '>' + v.key)) throw new Error('Invalid edge');
        const from = ids.get(edge.from.key);
        if (dist[from] + edge.cost !== dist[id]) throw new Error('Invalid path cost');
        edgeIds.push(edgeId);
        id = from;
      }
      return { path: path.reverse(), edgeIds: edgeIds.reverse() };
    }
    return { winner, dist, order, count, pathTo };
  }
  return { nodes, bytes, free, search, get searches() { return searches; } };
}

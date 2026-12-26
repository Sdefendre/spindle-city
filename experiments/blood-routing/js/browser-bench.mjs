import {
  BENCH, benchQueries, buildBenchGraph, searchAfterValidation, shortestPath, validateGraph,
} from './kernel.mjs';

const UNREACHABLE = (1n << 64n) - 1n;
const INVALID = UNREACHABLE - 1n;
const WARMUPS = 2;
const ROUNDS = 12;

function costOf(result) {
  if (result.status === 'found') return BigInt(result.route.cost);
  return result.status === 'unreachable' ? UNREACHABLE : INVALID;
}

// Blood slices are (wasm32 byte pointer, element count). Never retain a view
// over memory across an allocation or an export that could grow the heap.
function upload(e, arrays) {
  const bytes = arrays.reduce((n, a) => n + a.byteLength, 0);
  const start = e.blood_alloc(bytes, 16) >>> 0;
  if (!start) throw new Error('Blood allocation failed');
  let ptr = start;
  const slices = arrays.map(array => {
    new BigUint64Array(e.memory.buffer, ptr, array.length).set(array);
    const slice = [ptr, array.length];
    ptr += array.byteLength;
    return slice;
  });
  return { slices, free: () => e.blood_free(start, bytes) };
}

function single(e, graph, source, dest, closed = []) {
  const keys = closed.length ? upload(e, [BigUint64Array.from(closed, BigInt)]) : null;
  try {
    return BigInt.asUintN(64, e.blood_shortest_cost(
      ...graph, BigInt(source), BigInt(dest), ...(keys ? keys.slices[0] : [0, 0]),
    ));
  } finally {
    keys?.free();
  }
}

function jsBatch(graph, queries) {
  const closed = [];
  if (!validateGraph(...graph, queries[0].source, queries[0].dest, closed).ok) {
    throw new Error('Invalid graph');
  }
  return BigUint64Array.from(queries, ({ source, dest }) => {
    if (source >= graph[0] || dest >= graph[0]) throw new Error('Invalid node');
    return costOf(searchAfterValidation(...graph, source, dest, closed));
  });
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return (sorted[mid] + sorted[sorted.length - mid - 1]) / 2;
}

// Only the synthetic workload uses the closure-free batch export. Public
// fixtures include per-query closures and use the fully checked single call.
async function measure(e, fixture, progress) {
  const name = fixture?.name ?? 'synthetic';
  const samples = { pack: [], upload: [], jsSingle: [], wasmSingle: [] };
  if (!fixture) Object.assign(samples, { prepare: [], jsBatch: [], wasmBatch: [] });
  let totalCost;
  for (let round = -WARMUPS; round < ROUNDS; round++) {
    progress(`${name} · ${round < 0 ? 'Warming up' : `Round ${round + 1} of ${ROUNDS}`}`);
    await new Promise(resolve => setTimeout(resolve, 0));
    function time(label, operation) {
      const t = performance.now();
      const result = operation();
      if (round >= 0) samples[label].push(performance.now() - t);
      return result;
    }

    const { nodeCount, offsets, edgeTo, edgeCost, queries } = fixture ?? time('prepare', () => ({
      ...buildBenchGraph(), queries: benchQueries(),
    }));
    const graph = [nodeCount, offsets, edgeTo, edgeCost];
    const arrays = time('pack', () => {
      const inputs = graph.slice(1).map(a => BigUint64Array.from(a, BigInt));
      if (!fixture) {
        inputs.push(BigUint64Array.from(queries.flatMap(q => [q.source, q.dest]), BigInt));
        inputs.push(new BigUint64Array(queries.length).fill(INVALID));
      }
      return inputs;
    });
    const input = time('upload', () => upload(e, arrays));
    try {
      const args = [BigInt(nodeCount), ...input.slices.slice(0, 3).flat()];
      const runs = {
        jsSingle: () => BigUint64Array.from(queries, q =>
          costOf(shortestPath(...graph, q.source, q.dest, q.closed))),
        wasmSingle: () => BigUint64Array.from(queries, q => single(e, args, q.source, q.dest, q.closed)),
      };
      if (!fixture) {
        runs.jsBatch = () => jsBatch(graph, queries);
        runs.wasmBatch = () => {
          const [, , , pairs, out] = input.slices;
          if (e.blood_bench_batch(...args, ...pairs, ...out) !== 1) throw new Error('Batch rejected');
          return new BigUint64Array(e.memory.buffer, ...out).slice();
        };
      }

      // Balance timing positions. Check each output outside the timers.
      const order = Object.keys(runs);
      const first = (round + WARMUPS) % order.length;
      const results = {};
      for (const key of [...order.slice(first), ...order.slice(0, first)]) {
        results[key] = time(key, runs[key]);
      }
      totalCost = 0n;
      for (const [i, query] of queries.entries()) {
        const cost = fixture ? costOf(query.expect) : results.jsSingle[i];
        if (!fixture && cost >= INVALID) throw new Error(`Unexpected failure at query ${i}`);
        for (const key of order) {
          if (results[key][i] !== cost) throw new Error(`${name} ${key}: cost mismatch at query ${i}`);
        }
        if (cost !== UNREACHABLE) totalCost += cost;
      }
      if (round === -WARMUPS && single(e, args, nodeCount, 0) !== INVALID) {
        throw new Error('Invalid node accepted');
      }
    } finally {
      input.free();
    }
  }
  const medianMs = Object.fromEntries(Object.entries(samples).map(([key, values]) => [key, median(values)]));
  return {
    name, nodes: fixture?.nodeCount ?? BENCH.nodes, edges: fixture?.edgeTo.length ?? BENCH.edges,
    queries: fixture?.queries.length ?? BENCH.queries, totalCost: String(totalCost), medianMs, samples,
  };
}

export async function runBenchmark(progress) {
  progress('Loading module and public map fixtures…');
  const bytes = await (await fetch('/routing.wasm')).arrayBuffer();
  const start = performance.now();
  const { instance: { exports: e } } = await WebAssembly.instantiate(bytes);
  e.__wasm_call_ctors?.();
  const instantiateMs = performance.now() - start;
  const fixtures = await (await fetch('/fixtures.json')).json();
  const workloads = [];
  for (const fixture of fixtures) {
    for (const q of fixture.queries) q.closed = q.closed.map(BigInt);
    workloads.push(await measure(e, fixture, progress));
  }
  workloads.push(await measure(e, null, progress));
  return {
    browser: navigator.userAgent, wasmBytes: bytes.byteLength, instantiateMs,
    warmups: WARMUPS, rounds: ROUNDS, workloads,
  };
}

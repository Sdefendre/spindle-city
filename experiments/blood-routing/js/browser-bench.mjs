import {
  buildBenchGraph, benchQueries, searchAfterValidation, shortestPath, validateGraph, validateQuery,
} from './kernel.mjs';
import { loadGraph } from './wasm-graph.mjs';

const UNREACHABLE = (1n << 64n) - 1n;
const INVALID = UNREACHABLE - 1n;
const WARMUPS = 2;
const ROUNDS = 12;

function costOf(result) {
  if (result.status === 'found') return BigInt(result.route.cost);
  return result.status === 'unreachable' ? UNREACHABLE : INVALID;
}

function jsBatch(graph, queries, resident) {
  const closed = [];
  if (!resident && !validateGraph(...graph, queries[0].source, queries[0].dest, closed).ok) {
    throw new Error('Invalid graph');
  }
  return BigUint64Array.from(queries, ({ source, dest }) => {
    if (!validateQuery(graph[0], source, dest, closed).ok) throw new Error('Invalid node');
    return costOf(searchAfterValidation(...graph, source, dest, closed));
  });
}

function jsCosts(graph, queries, resident) {
  return BigUint64Array.from(queries, ({ source, dest, closed = [] }) => {
    if (!resident) return costOf(shortestPath(...graph, source, dest, closed));
    if (!validateQuery(graph[0], source, dest, closed).ok) return INVALID;
    return costOf(searchAfterValidation(...graph, source, dest, closed));
  });
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return (sorted[mid] + sorted[sorted.length - mid - 1]) / 2;
}

// Rotate the four paths within each group and balance which group runs first.
function orderFor(round, batch) {
  const groups = [['jsSingle', 'wasmSingle', 'jsResident', 'wasmResident']];
  if (batch) groups.push(['jsBatch', 'wasmBatch', 'jsResidentBatch', 'wasmResidentBatch']);
  if ((round + Math.floor(round / 4)) % 2) groups.reverse();
  const first = round % 4;
  return groups.flatMap(group => [...group.slice(first), ...group.slice(0, first)]);
}

async function measure(e, fixture, progress) {
  const start = performance.now();
  const { name, nodeCount, offsets, edgeTo, edgeCost, queries } = fixture ?? {
    ...buildBenchGraph(), name: 'synthetic', queries: benchQueries(),
  };
  const graph = [nodeCount, offsets, edgeTo, edgeCost];
  const prepared = performance.now();
  if (!validateGraph(...graph, 0, 0, []).ok) throw new Error('Invalid JS graph');
  const jsValidationMs = performance.now() - prepared;
  const samples = { pack: [], upload: [] };
  let totalCost;
  const resident = loadGraph(e, graph, true);
  try {
    for (let round = -WARMUPS; round < ROUNDS; round++) {
      const phase = round < 0 ? 'Warming up' : `Round ${round + 1} of ${ROUNDS}`;
      progress(`${name} · ${phase}`);
      await new Promise(resolve => setTimeout(resolve, 0));
      const original = loadGraph(e, graph, false);
      try {
        const runs = {
          jsSingle: () => jsCosts(graph, queries, false),
          wasmSingle: () => BigUint64Array.from(queries, q => original.cost(q.source, q.dest, q.closed)),
          jsResident: () => jsCosts(graph, queries, true),
          wasmResident: () => BigUint64Array.from(queries, q => resident.cost(q.source, q.dest, q.closed)),
          jsBatch: () => jsBatch(graph, queries, false),
          wasmBatch: () => original.batch(queries),
          jsResidentBatch: () => jsBatch(graph, queries, true),
          wasmResidentBatch: () => resident.batch(queries),
        };
        const results = {};
        if (round >= 0) {
          samples.pack.push(original.setupMs.pack);
          samples.upload.push(original.setupMs.upload);
        }
        for (const key of orderFor(round + WARMUPS, !fixture)) {
          const t = performance.now();
          results[key] = runs[key]();
          const elapsed = performance.now() - t;
          if (round >= 0) (samples[key] ??= []).push(elapsed);
        }

        totalCost = 0n;
        const entries = Object.entries(results);
        for (const [i, query] of queries.entries()) {
          const cost = fixture ? costOf(query.expect) : results.jsSingle[i];
          if (!fixture && cost >= INVALID) throw new Error(`Unexpected failure at query ${i}`);
          for (const [key, costs] of entries) {
            if (costs[i] !== cost) throw new Error(`${name} ${key}: cost mismatch at query ${i}`);
          }
          if (cost !== UNREACHABLE) totalCost += cost;
        }
        if (round === -WARMUPS && resident.cost(nodeCount, 0) !== INVALID) {
          throw new Error('Invalid node accepted');
        }
      } finally {
        original.free();
      }
    }
    const medianMs = Object.fromEntries(Object.entries(samples).map(([key, v]) => [key, median(v)]));
    return {
      name, nodes: nodeCount, edges: edgeTo.length, queries: queries.length, totalCost: String(totalCost),
      prepareMs: prepared - start, jsValidationMs, residentBytes: resident.bytes,
      residentSetupMs: resident.setupMs, medianMs, samples,
    };
  } finally {
    resident.free();
  }
}

async function loadInputs(progress) {
  progress('Loading module and public map fixtures…');
  const bytes = await (await fetch('/routing.wasm')).arrayBuffer();
  const start = performance.now();
  const { instance: { exports: e } } = await WebAssembly.instantiate(bytes);
  e.__wasm_call_ctors?.();
  const instantiateMs = performance.now() - start;
  const fixtures = await (await fetch('/fixtures.json')).json();
  for (const fixture of fixtures) {
    for (const q of fixture.queries) q.closed = q.closed.map(BigInt);
  }
  return { e, fixtures, wasmBytes: bytes.byteLength, instantiateMs };
}

export async function runBenchmark(progress) {
  const { e, fixtures, wasmBytes, instantiateMs } = await loadInputs(progress);
  const workloads = [];
  for (const fixture of fixtures) {
    workloads.push(await measure(e, fixture, progress));
  }
  workloads.push(await measure(e, null, progress));
  return {
    browser: navigator.userAgent, wasmBytes, instantiateMs,
    warmups: WARMUPS, rounds: ROUNDS, workloads,
  };
}

// Time the whole sequence, including graph setup and release. Keeping the
// old export with just one upload isolates the cost of re-uploading alone.
export async function runReuseBenchmark(progress) {
  const { e, fixtures, wasmBytes, instantiateMs } = await loadInputs(progress);
  const sets = 10;
  const workloads = [];
  for (const { name, nodeCount, offsets, edgeTo, edgeCost, queries } of fixtures) {
    const graph = [nodeCount, offsets, edgeTo, edgeCost];
    const expected = queries.map(q => costOf(q.expect));
    const samples = { jsResident: [], wasmReload: [], wasmKeep: [], wasmResident: [] };
    const keys = Object.keys(samples);
    function wasmSets(resident, count) {
      const g = loadGraph(e, graph, resident);
      try {
        return Array.from({ length: count }, () =>
          BigUint64Array.from(queries, q => g.cost(q.source, q.dest, q.closed)));
      } finally {
        g.free();
      }
    }
    const runs = {
      jsResident() {
        if (!validateGraph(...graph, 0, 0, []).ok) throw new Error('Invalid JS graph');
        return Array.from({ length: sets }, () => jsCosts(graph, queries, true));
      },
      wasmReload: () => Array.from({ length: sets }, () => wasmSets(false, 1)[0]),
      wasmKeep: () => wasmSets(false, sets),
      wasmResident: () => wasmSets(true, sets),
    };
    for (let round = -WARMUPS; round < ROUNDS; round++) {
      progress(`${name} · Ten sets · ${round < 0 ? 'Warming up' : round + 1}`);
      await new Promise(resolve => setTimeout(resolve, 0));
      const first = (round + WARMUPS) % keys.length;
      for (const key of [...keys.slice(first), ...keys.slice(0, first)]) {
        const start = performance.now();
        const results = runs[key]();
        const elapsed = performance.now() - start;
        if (round >= 0) samples[key].push(elapsed);
        for (const costs of results) {
          if (expected.some((cost, i) => costs[i] !== cost)) throw new Error(`${name} ${key} mismatch`);
        }
      }
    }
    const medianMs = Object.fromEntries(keys.map(k => [k, median(samples[k])]));
    workloads.push({ name, sets, queries: queries.length * sets, medianMs, samples });
  }
  return { browser: navigator.userAgent, wasmBytes, instantiateMs, warmups: WARMUPS, rounds: ROUNDS, workloads };
}

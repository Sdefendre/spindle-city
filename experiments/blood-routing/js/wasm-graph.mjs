// Host-owned WASM allocations. Save byte offsets, never a typed view that
// might be detached by memory growth during the next call.
const INVALID = (1n << 64n) - 2n;

function upload(e, arrays) {
  const bytes = arrays.reduce((n, a) => n + a.byteLength, 0);
  const start = e.blood_alloc(bytes, 16) >>> 0;
  if (!start) throw new Error('Blood allocation failed');
  let ptr = start;
  try {
    const slices = arrays.map(array => {
      new BigUint64Array(e.memory.buffer, ptr, array.length).set(array);
      const slice = [ptr, array.length];
      ptr += array.byteLength;
      return slice;
    });
    return { slices, bytes, free: () => e.blood_free(start, bytes) };
  } catch (error) {
    e.blood_free(start, bytes);
    throw error;
  }
}

function asWeightOrIndex(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('Invalid graph integer');
  return BigInt(value);
}

// The resident path borrows these same slices for the allocation's lifetime.
// The comparison path uses the old exports that copy and validate on each call.
export function loadGraph(e, graph, resident) {
  const start = performance.now();
  const nodeCount = asWeightOrIndex(graph[0]);
  const arrays = graph.slice(1).map(a => BigUint64Array.from(a, asWeightOrIndex));
  const packed = performance.now();
  const input = upload(e, arrays);
  const args = [nodeCount, ...input.slices.flat()];
  const uploaded = performance.now();
  const cost = resident ? e.blood_resident_cost : e.blood_shortest_cost;
  const batch = resident ? e.blood_resident_batch : e.blood_bench_batch;
  let live = true;
  function free() {
    if (live) input.free();
    live = false;
  }
  try {
    if (resident && e.blood_validate_csr(...args) !== 1) throw new Error('Invalid resident graph');
  } catch (error) {
    free();
    throw error;
  }
  const validated = performance.now();
  return {
    bytes: input.bytes,
    setupMs: { pack: packed - start, upload: uploaded - packed, validate: validated - uploaded },
    free,
    cost(source, dest, closed = []) {
      if (!live) throw new Error('Graph released');
      if (!Number.isSafeInteger(source) || !Number.isSafeInteger(dest)) return INVALID;
      const keys = closed.length ? BigUint64Array.from(closed, key => {
        const n = BigInt(key);
        if (n < 0n || n >= 1n << 64n) throw new Error('Invalid closure key');
        return n;
      }) : null;
      const scratch = keys ? upload(e, [keys]) : null;
      try {
        return BigInt.asUintN(64, cost(
          ...args, BigInt(source), BigInt(dest), ...(scratch ? scratch.slices[0] : [0, 0]),
        ));
      } finally {
        scratch?.free();
      }
    },
    batch(queries) {
      if (!live) throw new Error('Graph released');
      if (!queries.length || queries.some(q => q.closed?.length)) throw new Error('Expected open queries');
      // Only the graph persists. Include the new query list and output in each batch.
      const pairs = BigUint64Array.from(queries.flatMap(q => [q.source, q.dest]), asWeightOrIndex);
      const scratch = upload(e, [pairs, new BigUint64Array(queries.length).fill(INVALID)]);
      try {
        const [pairsSlice, out] = scratch.slices;
        if (batch(...args, ...pairsSlice, ...out) !== 1) throw new Error('Batch rejected');
        return new BigUint64Array(e.memory.buffer, ...out).slice();
      } finally {
        scratch.free();
      }
    },
  };
}

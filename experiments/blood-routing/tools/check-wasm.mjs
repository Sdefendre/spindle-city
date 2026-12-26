// Probe the release ABI and host lifetime rules using a real module.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadGraph } from '../js/wasm-graph.mjs';

const { instance: { exports: e } } = await WebAssembly.instantiate(readFileSync(process.argv[2]));
e.__wasm_call_ctors?.();
let validations = 0;
const active = new Set();
const host = {
  ...e,
  blood_validate_csr(...args) {
    validations++;
    return e.blood_validate_csr(...args);
  },
  blood_alloc(...args) {
    const ptr = e.blood_alloc(...args) >>> 0;
    assert.ok(ptr && !active.has(ptr));
    active.add(ptr);
    return ptr;
  },
  blood_free(ptr, bytes) {
    assert.ok(active.delete(ptr));
    e.blood_free(ptr, bytes);
  },
};
assert.throws(() => loadGraph(host, [2, [0, 1, 1], [1], [0]], true), /Invalid resident graph/);
assert.equal(active.size, 0);
const graph = [3, [0, 2, 2, 3], [1, 2, 1], [4, 2, 3]];
const a = loadGraph(host, graph, true);
graph[3][0] = 1;
const b = loadGraph(host, graph, true);
assert.equal(active.size, 2);
assert.equal(a.cost(0, 1), 4n);
assert.equal(b.cost(0, 1), 1n);
e.memory.grow(1);
assert.equal(a.cost(0, 1, [1n]), 5n);
assert.equal(a.cost(0, 1), 4n);
assert.equal(a.cost(1, 0), (1n << 64n) - 1n);
assert.equal(a.cost(0, 0, [3n]), (1n << 64n) - 2n);
assert.equal(a.cost(3, 1), (1n << 64n) - 2n);
assert.deepEqual([...a.batch([{ source: 0, dest: 1 }, { source: 1, dest: 1 }])], [4n, 0n]);
assert.throws(() => a.batch([{ source: 0, dest: 3 }]), /Batch rejected/);
assert.throws(() => a.batch([{ source: 0, dest: 1, closed: [1n] }]), /open queries/);
assert.equal(active.size, 2);
a.free();
a.free();
assert.throws(() => a.cost(0, 1), /released/);
assert.throws(() => a.batch([]), /released/);
assert.equal(b.cost(0, 1), 1n);
b.free();
assert.equal(active.size, 0);
assert.equal(validations, 3);
console.log('WASM graph validation, isolation, memory growth, queries and release passed');

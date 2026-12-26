# Blood routing kernel prototype

Standalone, opt-in experiment for a tiny directed weighted shortest-path kernel in Blood, with a JavaScript parity baseline. It is not imported by the game, does not change production files, and is only for fictional game-map routing. Do not use it for real-world navigation or safety decisions.

## Scope

- `kernel.blood`: graph/query validation, Dijkstra with a deterministic `(cost, node)` heap, and route verification.
- `kernel_tests.blood`: unit tests plus replay of both public game-map fixtures.
- `bench.blood`: synthetic paired benchmark entry (`blood_routing.main`).
- `wasm_export.blood`: optional `@export("blood_shortest_cost")` wrapper for a future C/WASM build.
- `js/kernel.mjs`: JavaScript baseline with the same CSR graph, closure keys, tie rules, and search/route-validation split.
- `js/kernel.test.mjs`, `js/bench.mjs`: baseline tests and benchmark.
- `tools/build-public-fixtures.mjs`: regenerates and parses the public-map fixtures.
- `fixtures/public-map-fixtures.txt`: generated parity fixtures.

## Contract

Graph input is compressed sparse row (CSR):

- `node_count`: number of nodes; validated to fit `u32`.
- `offsets`: `node_count + 1` monotonic edge offsets; `offsets[0] == 0`; last offset equals edge count; values/edge ids fit `u32`.
- `edge_to`: target node id per edge, in range.
- `edge_cost`: positive integer cost per edge. JS requires a non-negative safe integer; Blood uses `u64`, so the JS-only `invalid_cost` negative/fractional checks have no Blood equivalent.
- `closed`: packed `u64` keys `(from << 32) | to`, with both endpoints in range. JS accepts `bigint` or decimal strings.

Dijkstra details:

- Heap order is `(cost, node)`, lower wins.
- Relaxation only updates on a strictly lower cost, so the first equal-cost predecessor in CSR order wins.
- `shortest_path` validates graph, endpoints, and closures before searching, then verifies the returned route (edge membership, bounds, closures, total cost) before returning `Found`.
- `search_after_validation` is the prevalidated benchmark entry point; route verification still runs.
- A same-node query returns `cost = 0`, one node, and no edges.

Complexity per query is `O((V + E) log V)` with `O(V)` state; closed-edge checking scans the closure list for each examined edge.

## Public map fixtures

The public map assets do not carry the game's `drive` flag. The generator applies the documented game OSM drive-type filter (`motorway` through `service` and their link types), sets `drive: true`, and imports `roadGraph` from `dist/route-planner.js`. Raw distances are quantized with `Math.round(rawDistance * 1000)`; the generator rejects any zero raw or quantized cost. Map-derived queries cover same-node, reachable paths, closing the first edge of a route, and closing all outgoing edges of a source.

Generated fixture stats:

| Fixture | Nodes | Edges | Drive roads | Skipped roads | Queries | Min raw |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| city-map | 9417 | 17893 | 2227 | 635 | 11 | 0.40000000000009095 |
| new-bedford | 6870 | 13572 | 1445 | 289 | 11 | 0.3162277660168379 |

Regenerate with:

```sh
node tools/build-public-fixtures.mjs
```

## Tests actually run

Environment: macOS (`darwin`), Node `v26.15.0`, branch `t3/blood-routing-kernel-prototype` worktree. Blood is absent from `PATH` and `wasm-ld` is absent, so **no Blood check, test, lint, native build, or WASM build has been run locally**. Blood sources are written against the pinned Blood docs/source at `anomalyco/blood` commit `f3fc22cb0beab5bef698feaf274a7d472deb61af` (whose skill text labels the syntax snapshot `v0.0.22`).

Run locally from `experiments/blood-routing`:

```sh
node tools/build-public-fixtures.mjs
node --test js/kernel.test.mjs
node js/bench.mjs
```

Observed on the local machine:

- `node --test js/kernel.test.mjs`: 10 tests passed, 0 failed.
- JS benchmark output format (sample run; timings vary by machine/load):

```text
prep_ns 625625 nodes 4096 edges 16384 queries 512 rounds 5
round 0 transfer_ns 85125 search_ns 157448917 checksum 2728915
round 1 transfer_ns 45250 search_ns 294543834 checksum 2728915
round 2 transfer_ns 86333 search_ns 146552708 checksum 2728915
round 3 transfer_ns 41125 search_ns 102390709 checksum 2728915
round 4 transfer_ns 47833 search_ns 116031458 checksum 2728915
```

The benchmark graph is deterministic (`4096` nodes, 4 outgoing edges each, `16384` edges, `512` queries, `5` rounds): edge `k` of node `i` targets `(i + 1 + k + (i % 7)) % 4096` with cost `1 + ((i * 31 + k * 17 + (i % 13) * 5) % 97)`; query `q` uses source `(q * 197 + 11) % 4096` and destination `(q * 353 + 7) % 4096`. Blood's `bench.blood` prints the same line format and checksum formula, but has not been compiled or timed. No Blood-versus-JS speedup is claimed.

## Cloud Linux runbook (unverified locally)

Target: Linux x86-64-v3 with Clang 16+ (or another supported Blood host), `wasm-ld` only for the optional WASM step. Use a Blood release whose compiler matches the pinned docs, e.g. install via the Blood installer or a verified release archive as described by `blood guide`. From the repo root:

```sh
cd experiments/blood-routing
blood --version
blood check
blood test
blood lint
blood build --release -o /tmp/blood-routing-bench
/tmp/blood-routing-bench
node --test js/kernel.test.mjs
node js/bench.mjs
```

`blood test` should run the unit tests and the public-map fixture replay. The fixture test reads `fixtures/public-map-fixtures.txt` relative to `experiments/blood-routing` and provides `std.sys.Host` for `std.sys.Fs.read_text`.

Optional WASM/C ABI path:

```sh
# Requires wasm-ld available to Blood (or BLOOD_WASM_LD set) and a package-level ffi declaration.
blood build blood_routing --target wasm32-unknown-unknown --emit cdylib --export-memory -o /tmp/blood_routing.wasm
```

`shortest_cost_export` returns the route cost on success, `std.u64.MAX` when unreachable, and `std.u64.MAX - 1` when validation or route checks fail. The exact `blood build` entry selector for `@export` and the WASM linker setup must be verified on the cloud toolchain. Do not treat this wrapper as tested until `blood check` and a wasm build succeed there.

## Limitations

- Blood compiler/checker/lint/tests/build and WASM export are unverified locally.
- Public map fixtures come from a filter-based reconstruction of `roadGraph`, not from game runtime state; routing behavior may differ if the game uses additional flags or runtime edits.
- Costs are quantized to milli-units, and all arithmetic remains integer; JS uses safe integers and rejects costs outside that range.
- Closure lists are linear-scanned; this is a prototype kernel, not a production routing engine.
- Error variant parity is partial: Blood has no negative or fractional integer cost input, so `invalid_cost` exists only in JS.
- No performance comparison exists yet. The benchmark's transfer phase is only a buffer-clone proxy and the checksum is intentionally small.
- Everything here is game-only; do not use it for travel, emergency, or safety-critical guidance.

# Blood routing kernel prototype

Standalone, opt-in experiment for a tiny directed weighted shortest-path kernel in Blood, with a JavaScript parity baseline. It is not imported by the game, does not change production files, and is only for fictional game-map routing. Do not use it for real-world navigation or safety decisions.

**[Phase 6 — sustained drives and rerouting](PHASE6.md)** compares the prototype and the routing modules from PR #53 against their respective baselines during longer drives with turns and live traffic.

**[Phase 5 — moving vehicles and graphics presets](PHASE5.md)** tests the JS index on both maps with a moving player car, three starting areas and three graphics presets.

**[Phase 4 — 3D rendering and live traffic](PHASE4.md)** measures the JavaScript index during active game frames and checks the destination menu. It runs without a compiler or WASM.

**[Phase 3 — collision checks](PHASE3.md)** tests a JavaScript spatial index with both planners. It includes complete route timings, a separate replay of individual collision checks and the raw browser samples.

**[Phase 2 — complete routes and simulated frames](PHASE2.md)** compares the unmodified game planner with an opt-in adapter. It uses the actual browser geography, floating-point weights and two possible anchors at each end. No gameplay code imports the adapter.

The sections below describe the original Phase 1 integer kernel. Its measurements refer to the pre-Phase 2 module.

## Phase 1 scope

- `kernel.blood`: graph/query validation, Dijkstra with a deterministic `(cost, node)` heap, and route verification.
- `kernel_tests.blood`: unit tests plus replay of both public game-map fixtures.
- `bench.blood`: synthetic paired benchmark entry (`blood_routing.main`).
- `wasm_export.blood` exposes the original and resident graph paths for both single queries and batches.
- `js/wasm-graph.mjs` manages graph storage, query buffers and release.
- `bench.html`, `js/browser-bench.mjs` and `tools/serve-bench.mjs` run the browser comparison on loopback.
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

## Tests and native benchmark

Use [Blood v0.0.23](https://github.com/anomalyco/blood/releases/tag/v0.0.23), a supported native toolchain and Node. Run from `experiments/blood-routing` on macOS or Linux. No npm packages are required.

```sh
out=$(mktemp -d)
blood --version
blood check
blood lint
blood test
blood test --release --engine native
node --test js/kernel.test.mjs
blood build --release -o "$out/routing-native"
"$out/routing-native"
node js/bench.mjs
```

The Blood tests read the fixture file relative to this directory. The Node suite checks that the generator reproduces the checked-in fixtures without rewriting them.

The native and Node programs build the same deterministic 4,096-node graph with 16,384 edges. They report preparation once, then time copying the graph and searching the copy separately for five rounds of 512 queries. This copy is a transfer proxy. Each search verifies its route. The expected checksum of costs, path lengths and buffer lengths is `2728915`.

## Browser benchmark

With `wasm-ld` on PATH or `BLOOD_WASM_LD` set to its executable path, use the same output directory.

```sh
blood build blood_routing --release --target wasm32-unknown-unknown --emit cdylib -o "$out/routing.wasm"
node tools/check-wasm.mjs "$out/routing.wasm"
node tools/serve-bench.mjs "$out/routing.wasm"
```

Open the printed loopback URL, keep the tab active and click **Run benchmark**. The server reads the module and fixtures at startup. Restart it after a rebuild. Stop it with Ctrl+C. Blood v0.0.23 exports memory by default for this target and rejects the standalone `--export-memory` flag.

### What stays in memory

`loadGraph(exports, [nodeCount, offsets, targets, costs], true)` packs the three arrays into one allocation in WASM linear memory. Blood checks the graph once using `blood_validate_csr`. A single query and a batch both borrow the same read-only slices directly. Each call still checks endpoints, applies any per-query closures, searches from scratch and verifies the returned route. Only the graph persists. The JS comparison likewise validates its graph once and checks every new query.

Call `cost(source, dest, closed)` for individual queries, or `batch(queries)` for a nonempty set without closures. The two largest unsigned 64-bit costs mean unreachable and invalid respectively. Batch failure discards the entire output. Use safe integer path totals for JS comparisons.

Call `free()` in a `finally` block. The wrapper keeps offsets across memory growth, rejects calls after release and allows independent live graphs. Rebuild the allocation to change topology or weights. The resident exports require the exact validated buffers to stay allocated and unchanged. They are for the trusted benchmark host. Direct callers can bypass that contract by changing linear memory. The original exports still copy and check the graph with every call.

`tools/check-wasm.mjs` exercises the compiled module, including simultaneous graphs, a host-side edit, explicit memory growth, changing closures, invalid inputs, failed setup, double release and use after release.

### Timing boundaries

- Each workload has two warmups and twelve timed rounds. Each path takes turns in each timing position. All output costs and statuses are compared outside the timers. A mismatch stops the run.
- `jsSingle` and `wasmSingle` check the graph per query. `jsBatch` and `wasmBatch` check it once per 512-query batch. The original WASM calls include copying into owned vectors. Only the synthetic graph uses batches. The public maps exercise changing closures.
- `jsResident`, `wasmResident` and their batch counterparts reuse the same validated graph across warmups and measured rounds. The JS graph validation and WASM packing, upload and validation are recorded once per workload in `jsValidationMs` and `residentSetupMs`. The original WASM path gets a separate upload per round measured in `pack` and `upload`.
- All WASM timings include returning costs, handling closure keys, and, for batches, packing and transferring the query pairs and copying out results. The graph-only setup times exclude those costs. `prepareMs` records shared input preparation, including synthetic graph generation. Module startup (`instantiateMs`), fetches and map parsing are outside the query timers. Short phases can fall below the browser timer resolution.

### M4 Mac mini sample

Blood v0.0.23, LLD 23.1.8, Chromium 152 and Node 26.15.1 on macOS ARM64. The release WASM module was 18,036 bytes with no imports. Both Blood suites passed 10/10, lint reported zero findings, and Node passed 11/11. The host lifetime checks passed.

**Run benchmark** compares warm query times with the inputs already available. Medians are milliseconds per full query set over six runs of 12 measured rounds each. The first three runs preceded the addition of the ten-set button. All six used the same WASM binary, timing loop and graphs. All 22 public-map outcomes and 512 synthetic costs matched in every round. The synthetic cost sum was 2,504,793.

| Workload | Original JS | Original WASM | JS validated once | Resident WASM |
| --- | ---: | ---: | ---: | ---: |
| City map, 11 calls | 3.10 | 1.80 | 2.40 | 1.50 |
| New Bedford, 11 calls | 3.00 | 1.80 | 2.50 | 1.50 |
| Synthetic, 512 calls | 99.10 | 52.35 | 80.55 | 39.25 |
| Synthetic, one batch of 512 | 80.65 | 39.45 | 81.25 | 39.45 |

Median one-time WASM graph setup (pack, upload and validate) took 1.80 ms for City map, 1.30 ms for New Bedford and 1.45 ms for synthetic. The respective graph buffers occupied 361,632, 272,120 and 294,920 bytes, excluding query scratch and runtime memory. Setup varied substantially, reaching 11.70 ms for City map. A one-off query set can cost more than the warm timings suggest.

**Time 10 sets per map with setup** measures ten passes through the same 11 fixture queries, including graph setup, query handling and release. The original export always copies and checks the graph per call. Comparing ten uploads with one isolates the benefit of keeping the input buffers. The resident export also avoids those internal graph copies and repeated graph validation. JS validates the graph once. Medians are milliseconds for the entire 110-query sequence over three runs of 12 measured rounds each.

| Map | JS validated once | Original WASM, 10 uploads | Original WASM, 1 upload | Resident WASM, 1 upload |
| --- | ---: | ---: | ---: | ---: |
| City map | 65.75 | 81.40 | 38.90 | 31.60 |
| New Bedford | 66.95 | 68.10 | 35.55 | 30.40 |

Keeping the input buffers saved most of the time on the repeated workloads. The resident export improved on the single-upload original in 34 of 36 City map rounds and 29 of 36 New Bedford rounds. In the third New Bedford run its median was slower (67.00 vs 62.85 ms). The two benchmark modes ran separately under varying system load. Compare within each table. These repeated fixtures do not model a live gameplay workload.

## Phase 1 limitations

- The experiment starts at graph nodes. Snapping, approach selection, waterfront and obstacle checks, and route guidance stay in the game planner.
- Public map fixtures come from a filter-based reconstruction of `roadGraph`, not from game runtime state; routing behavior may differ if the game uses additional flags or runtime edits.
- Costs are quantized to milli-units, and all arithmetic remains integer; JS uses safe integers and rejects costs outside that range.
- Closure lists are linear-scanned; this is a prototype kernel, not a production routing engine.
- Error variant parity is partial: Blood has no negative or fractional integer cost input, so `invalid_cost` exists only in JS.
- Browser parity covers status and cost. The native tests separately check route structure and deterministic tie handling.
- Everything here is game-only; do not use it for travel, emergency, or safety-critical guidance.

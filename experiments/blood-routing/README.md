# Blood routing kernel prototype

Standalone, opt-in experiment for a tiny directed weighted shortest-path kernel in Blood, with a JavaScript parity baseline. It is not imported by the game, does not change production files, and is only for fictional game-map routing. Do not use it for real-world navigation or safety decisions.

## Scope

- `kernel.blood`: graph/query validation, Dijkstra with a deterministic `(cost, node)` heap, and route verification.
- `kernel_tests.blood`: unit tests plus replay of both public game-map fixtures.
- `bench.blood`: synthetic paired benchmark entry (`blood_routing.main`).
- `wasm_export.blood` exposes the single-query cost and a separate benchmark batch.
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
node tools/serve-bench.mjs "$out/routing.wasm"
```

Open the printed loopback URL, keep the tab active and click **Run benchmark**. The server reads the module and fixtures at startup. Restart it after a rebuild. Stop it with Ctrl+C. Blood v0.0.23 exports memory by default for this target and rejects the standalone `--export-memory` flag.

- Each workload gets two warmups and twelve timed rounds. The runner rotates the order of the timed paths and checks every cost or status after timing. A mismatch aborts the run. The page reports raw samples and medians in milliseconds for the entire query set.
- **Individual calls** validate the graph per query in both languages. Blood copies the uploaded graph into its own vectors each call. These copies, closure handling and returning costs to JS are timed. Both public maps include a reroute and an unreachable query.
- **Batch** validates the graph once and checks every endpoint. Blood copies the graph once per batch. Both versions verify routes and return all 512 costs. This mode only handles the synthetic workload without closures.
- **Setup** records synthetic graph and query creation (`prepare`), conversion to 64-bit input buffers (`pack`), and allocation and copying into WASM memory (`upload`) separately. Map JSON parsing and module fetching are outside the timed runs. `instantiateMs` covers module instantiation and constructors. Upload can fall below browser timer resolution.
- The single-call export uses unsigned 64-bit costs, with the two highest values reserved for unreachable and invalid results. The host uses BigInt and refreshes views after memory growth. Use safe integer path totals for JS comparisons. The batch export returns 1 for success and 0 if the host must discard the output.

### M4 Mac mini sample

Blood 0.0.23, LLD 23.1.8 and Chromium 152 on macOS ARM64. Native and default Blood tests passed 8/8 each, lint reported no findings, and Node 26.15.1 passed 10/10 tests. The release WASM module was 15,241 bytes with no imports.

Median milliseconds per query set across three browser runs (36 measured rounds per row). The last column takes the median of each round’s WASM time plus that round’s packing and upload. The synthetic single-call row includes the shared batch buffers in setup. All 22 fixture results and all 512 synthetic costs matched in every round. The synthetic costs sum to `2504793`.

| Workload | Queries | JS | WASM with inputs loaded | WASM including input setup |
| --- | ---: | ---: | ---: | ---: |
| City map | 11 | 2.90 | 1.75 | 3.20 |
| New Bedford | 11 | 2.95 | 1.80 | 2.90 |
| Synthetic, individual calls | 512 | 103.65 | 55.10 | 56.35 |
| Synthetic, batch | 512 | 83.60 | 41.50 | 42.75 |

The first run’s map timings were substantially higher than the next two. With input setup included, the small map workloads showed no consistent advantage. The synthetic batch took about half the JS time. These results compare the two experimental kernels in one browser. They do not measure gameplay or full route planning.

## Limitations

- The experiment starts at graph nodes. Snapping, approach selection, waterfront and obstacle checks, and route guidance stay in the game planner.
- Public map fixtures come from a filter-based reconstruction of `roadGraph`, not from game runtime state; routing behavior may differ if the game uses additional flags or runtime edits.
- Costs are quantized to milli-units, and all arithmetic remains integer; JS uses safe integers and rejects costs outside that range.
- Closure lists are linear-scanned; this is a prototype kernel, not a production routing engine.
- Error variant parity is partial: Blood has no negative or fractional integer cost input, so `invalid_cost` exists only in JS.
- Browser parity covers status and cost. The native tests separately check route structure and deterministic tie handling.
- Everything here is game-only; do not use it for travel, emergency, or safety-critical guidance.

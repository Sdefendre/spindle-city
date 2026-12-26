# Phase 2 — complete route comparison

This opt-in experiment runs the production `planRoadRoute` and a JS/Blood adapter side by side. The game does not load this code. The public assets are used only to exercise fictional gameplay.

## Reproduce

From `experiments/blood-routing`, with Node and [Blood v0.0.23](https://github.com/anomalyco/blood/releases/tag/v0.0.23) available, point `BLOOD_WASM_LD` at the linker if it is outside PATH.

```sh
out=$(mktemp -d)
blood check
blood lint
blood test
blood test --release --engine native
blood build blood_routing --release --target wasm32-unknown-unknown --emit cdylib -o "$out/routing.wasm"
node tools/check-wasm.mjs "$out/routing.wasm"
node --test ../../tests/route-guide.test.mjs js/kernel.test.mjs
BLOOD_ROUTING_WASM="$out/routing.wasm" node --test js/route-adapter.test.mjs
node tools/serve-bench.mjs "$out/routing.wasm"
```

Open the printed loopback address and follow **Phase 2**. Click **Run Phase 2** and keep the tab visible. Expand **Measurements and samples** for the raw numbers. Stop the server with Ctrl+C. To reproduce the sample below, click three times, waiting for each run to finish. The server reads files at startup and only serves the allowlisted experiment files and game dependencies. The Node adapter tests skip WASM cases if the module path is omitted.

## How the adapter works

- `createRoutePlanner()` in `js/route-adapter.mjs` defaults to the unmodified JS planner. Pass `{ wasm: instance.exports }` from an initialized module to opt in. The caller can keep the default if loading or instantiation fails. `planRoadRoute(geo, start, end, options)` has the game's return shape. `planDetailed` also returns the backend and one edge per consecutive pair of waypoints. IDs refer to the current graph's directed edge order. Snapped connectors, direct segments, clipped endpoints and baseline-only results have null IDs.
- The session holds one current geography. `js/game-graph.mjs` uploads the production `roadGraph` once, including its original edge order and Float64 distances. The graph, partial segment slots, closure keys and search outputs share one WASM allocation. Blood borrows the slices during a call. The host rebuilds its views after possible memory growth, verifies the winning chain and copies the result before scratch reuse. The raw export requires trusted, validated storage.
- `game_search.blood` performs multi-source Dijkstra with the two possible legal starts, up to two ends, and their partial costs. It follows the planner's cost-only binary heap comparisons and retains the first equal-cost predecessor. It returns the winning vertex, predecessor edge IDs, raw costs and discovery order. The latter is needed to break ties for reachable local stops.
- The JS adapter mirrors the production snapping, direct segment, obstruction retry, local stop, shoreline clipping and walking rules. This is a separate implementation of the private JS helpers. Recheck it whenever the production planner changes. The comparison imports the actual planner as the oracle and uses the game's `nearestRoad` and `blocked` methods on both sides.
- Query-specific closures reset for the next request. Switching geography objects releases the previous allocation. Keep graph topology and weights immutable while the session is active. Use a new geography for edits because the production graph also caches by object identity. Call `dispose()` on shutdown. Allocation or search errors during planning disable WASM and retry in JS. Explicit `prepare(geo)` surfaces setup failures for the benchmark. No-route answers are valid and do not trigger fallback.

## Browser protocol

`js/planner-bench.mjs` uses the actual `dist/geography.js`, both public game maps and the game's guide functions. Each map has 20 deterministic requests covering longer trips, same-road travel, approaches, four off-street destinations and an out-of-range goal. The adapter must match null results, every x/y coordinate in order, distance and optional walk exactly. A mismatch, fallback, unexpected upload count or stalled frame invalidates the run.

The benchmark records module instantiation, shared road graph construction or cache lookup, and WASM upload separately. It warms both planners and then replays each request four times per planner, alternating order. The timer includes the complete warm request, including retries, waypoint assembly and WASM result handling. Route comparison runs outside the timer. Frame intervals use the elapsed time between animation callbacks around one request, a map and route redraw, eight simulated motion steps and a route cue when a path exists. The control renders the same cases without planning. A long frame exceeds 1.5 times that map run's median control interval.

This is a small canvas simulation. It omits the full renderer, live traffic and input. Frame intervals measure callback timing, not GPU presentation. Repeated cases are correlated. These results cannot establish a game-wide frame rate change.

## M4 Mac mini results

Chromium 152, macOS ARM64, Node 26.15.1, Blood 0.0.23 and LLD 23.1.8. Both Blood suites passed 12/12 with zero lint findings. Node passed 16/16 adapter tests including 256 seeded grid comparisons, 11/11 kernel tests and 7/7 route-guide tests. The compiled module also passed the graph lifetime checks.

Three completed runs, 240 timed requests per planner per map. All 480 paired requests matched without fallback. The 40 distinct requests included 34 found routes, six null results and seven walking segments. Both maps exercised obstacle retries. The table pools the reported samples, averaging the middle two values for the median and using nearest rank for p95. All times are milliseconds.

| Map | Planner | Route median | Route p95 | Frame p95 | Long frames |
| --- | --- | ---: | ---: | ---: | ---: |
| City map | Game JS | 1.170 | 8.555 | 8.765 | 12/240 |
| City map | JS + Blood | 0.505 | 8.305 | 8.470 | 12/240 |
| New Bedford | Game JS | 0.725 | 8.400 | 8.630 | 12/240 |
| New Bedford | JS + Blood | 0.353 | 8.450 | 8.690 | 12/240 |

Median warm request times fell by 57% and 51%. The long-frame count did not change. In a separate untimed check, the slowest request on each map (zero-based indices 7 and 15) made 6,616 and 7,431 calls to `blocked` respectively in both implementations. Each needed only one graph search. Profiling the shared JS obstruction checks is a useful next test. Call counts alone do not establish where the time went.

The release WASM was 22,375 bytes with no imports. Median instantiation took 0.52 ms. The adapter uploaded once per map per run. Median preparation took 2.05 ms for City map and 1.605 ms for New Bedford, beyond JS graph construction. Graph and scratch allocations measured 586,448 and 436,160 bytes respectively. Linear memory grew from 1,114,112 to 1,638,400 bytes at first use and stayed there in all timed replays. Disposal released the graph allocation. WASM retained its linear memory capacity. The page-wide JS heap snapshots include both planners, the map and garbage collection, so they cannot establish the adapter's incremental JS footprint.

Keep this opt-in until a full gameplay test shows a benefit that justifies the extra module, setup time and maintenance of the mirrored JS policy.

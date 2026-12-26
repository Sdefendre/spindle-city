# Phase 3 — collision checks

On the M4 Mac mini, a JavaScript spatial index cut the existing planner's 95th percentile route time by about 81% on both game maps. Both indexed planners had zero long frames in this small simulation. Test the JS index with the full renderer and traffic next. Blood saved additional time on some requests, but the JS planner alone met the frame threshold here.

## Reproduce

Use the [Phase 2 build instructions](PHASE2.md#reproduce) with Blood v0.0.23 and a WASM linker. From `experiments/blood-routing`, after building the module, run the following commands.

```sh
node tools/check-wasm.mjs "$out/routing.wasm"
BLOOD_ROUTING_WASM="$out/routing.wasm" node --test js/*.test.mjs ../../tests/route-guide.test.mjs
node tools/serve-bench.mjs "$out/routing.wasm"
```

Open the printed loopback address, follow **Phases 2 and 3**, then click **Run Phase 3 · Collision checks**. Keep the tab visible. Copy the JSON under **Measurements and samples**. Use a fresh tab for each of three runs, then stop the server with Ctrl+C. The collision unit tests alone need only `node --test js/collision-index.test.mjs`.

## What changed

The game checks obstacles repeatedly during approaches. Phase 2 found that even a single graph search could involve thousands of calls to `geo.blocked`. The original method tests building paths from a 128-unit bucket and water polygons within their bounding boxes. Many calls are far from either kind of obstacle.

[The index](js/collision-index.mjs) divides the static map into 32-unit cells. Each cell has a compact list of nearby building boxes and a water flag. A one-unit margin around boxes and edges allows for Canvas coordinate rounding.

- Cells intersecting a water edge's bounding rectangle, including the closing edge, always use the game predicate. The same applies to water shapes without usable vertices.
- Elsewhere within a water bounding box, polygon containment is constant across a cell. The first query checks the actual paths with Canvas. A dry cell can skip future water checks. Wet cells still call the game predicate for each point because a bridge can change the answer.
- Points near a building box or outside the playable interior also go through the original method. It retains control of exact polygon tests, tunnels, bridges and map limits. Only clear points return early.

Pass `indexCollisions(geo).blocked` to a local copy of the geography before planning. Keep the source geography immutable and rebuild the index on map changes. This assumes straight-sided polygons and the current static rules in `createGeography`. Curved paths, moving obstacles and additional collision rules would need new checks. The experiment never patches the game's geography, changes route sampling or enables an index in gameplay.

## Browser results

Three fresh Chromium 152 tabs on macOS ARM64, using the [same 40 requests as Phase 2](PHASE2.md#browser-protocol). [Raw measurements](results/phase3-m4.json) include the samples, control intervals, index sizes and probe counts for each run. All times below are milliseconds.

| Map | Planner | Route median | Route p95 | Frame p95 | Long frames |
| --- | --- | ---: | ---: | ---: | ---: |
| City map | Game JS | 1.705 | 18.105 | 18.300 | 29/240 |
| City map | Game JS + index | 0.673 | 3.435 | 7.110 | 0/240 |
| City map | JS + Blood | 0.867 | 18.145 | 18.360 | 31/240 |
| City map | JS + Blood + index | 0.495 | 3.295 | 7.105 | 0/240 |
| New Bedford | Game JS | 1.015 | 11.450 | 12.135 | 27/240 |
| New Bedford | Game JS + index | 0.413 | 2.120 | 7.435 | 0/240 |
| New Bedford | JS + Blood | 0.538 | 15.940 | 16.230 | 26/240 |
| New Bedford | JS + Blood + index | 0.328 | 1.040 | 7.135 | 0/240 |

[The benchmark](js/collision-bench.mjs) warms each mode, then runs each request four times per mode. Each mode occupies every order position once per request. All four modes share the same game graph. Blood uploads once per map. Route time covers the entire warm call including retry logic, path construction and any WASM result handling. Compilation, graph preparation, index creation, rendering and assertions are outside this timer.

Frame time spans successive animation callbacks around one request and the Phase 2 simulated redraw. A long frame exceeds 1.5 times the median of 20 control intervals for that map and run. Control medians ranged from 6.895 to 6.942 ms. The table pools 240 samples per row, averages the two middle observations for the median, takes observation 228 in sorted order for p95 and sums each run's long frames.

These are repeated requests on one machine. Timing varied across runs. New Bedford's unindexed JS p95 ranged from 10.560 to 16.545 ms. Both indexed modes reduced route p95 in every run on both maps. Compare modes within Phase 3 because control timing and system load can change between sessions. The frame measurements exclude the full renderer, live traffic and player input. They cannot establish a game-wide frame rate.

## Where the time went

[The profiler](js/collision-profile.mjs) records each point and answer from the original JS planner, including repeats and failed attempts. It replays the same ordered points without graph search or rendering. First replay includes lazy water classification. After two warmups, eight alternating replays per mode per run measure steady-state cost. Setup and first replay are medians of three observations. Warm replay is the median of 24 totals, each covering all 20 requests on that map.

| Map | Probes | Index setup | First original → indexed | Warm original → indexed | Index arrays |
| --- | ---: | ---: | ---: | ---: | ---: |
| City map | 43,609 | 2.530 | 41.775 → 7.155 | 41.915 → 6.085 | 294,077 B |
| New Bedford | 32,200 | 2.435 | 28.070 → 2.880 | 27.300 → 1.428 | 199,918 B |

Index size counts typed-array storage only. JS object and Canvas overhead are excluded. These replay totals isolate the collision workload and should never be added to the complete route times.

| Map | Building path tests | Water path tests | Total reduction |
| --- | ---: | ---: | ---: |
| City map | 351,005 → 32,002 | 18,202 → 3,030 | 90.5% |
| New Bedford | 270,856 → 5,505 | 8,832 → 321 | 97.9% |

Counts cover one warm replay. After all timing on both maps, the isolated benchmark page briefly wraps Canvas `isPointInPath` to count calls by path identity and compare each answer. It restores the method in a `finally` block. Initial cell classifications are excluded from these counts.

## Verification

- All 1,920 timed calls matched the unmodified planner on reachability, every waypoint, distance and optional walk. The 40 distinct requests included 34 routes, seven with walking segments, and six null results. No WASM fallback occurred. Linear memory stayed at 1,638,400 bytes during timing. Disposal released the graph allocation.
- Each run matched all 75,809 route probes and 12,975 additional checks covering seeded points, map limits, cell seams, polygon vertices and edges, bridges and tunnels. A separate untimed check replayed the probes in both directions with fresh indexes and repeated the additional checks from a fresh index. All matched.
- Blood v0.0.23 check and lint passed. Default and release-native tests each passed 12/12. LLD 23.1.8 linked the 22,375-byte release module. WASM validation, isolation, growth, queries and release passed.
- Node 26.15.1 passed 38/38 tests with the real module, including four collision tests, 16 adapter tests with 256 seeded comparisons, 11 kernel tests and seven route-guide tests. The Phase 2 button also completed a separate regression run with 160 timed pairs and no fallback.

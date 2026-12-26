# Phase 6 — sustained driving, turns and repeated rerouting

The tested PR #53 planner completed 414 of 420 warm searches faster than its base. Route p95 fell 32% on City and 29% on New Bedford. Frame p95 changed by less than 0.15 ms on each map. These measurements support faster route queries. They do not establish a higher game frame rate.

Six drives covered 3,294.167 game units in 271.457 seconds of simulation, with 7 left turns, 11 right turns and 60 live route updates. Each of the 420 captured positions was tested with four planners and one no-query control. All 1,680 timed route calls matched their respective references. Every query returned a route, including 180 with a walk per planner. Between 25 and 45 traffic vehicles advanced per measured frame.

## M4 Mac mini results

Each row pools 210 measured intervals. Times are milliseconds.

| Map | Mode | Route median | Route p95 | Frame p95 | Long frames | Over 16.67 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| City map | No query | — | — | 8.260 | 1 | 0 |
| City map | Phase 5 original | 9.385 | 129.800 | 133.135 | 137 | 69 |
| City map | Phase 5 index | 2.835 | 4.535 | 8.885 | 0 | 0 |
| City map | PR base | 1.303 | 2.095 | 8.280 | 0 | 0 |
| City map | PR #53 | 0.915 | 1.425 | 8.415 | 1 | 0 |
| New Bedford | No query | — | — | 7.605 | 0 | 0 |
| New Bedford | Phase 5 original | 1.208 | 5.905 | 9.020 | 1 | 0 |
| New Bedford | Phase 5 index | 0.435 | 2.325 | 8.035 | 0 | 0 |
| New Bedford | PR base | 0.345 | 1.260 | 8.080 | 0 | 0 |
| New Bedford | PR #53 | 0.200 | 0.895 | 8.010 | 1 | 1 |

**Outlier.** A New Bedford frame containing a PR query took 120.045 ms. Search used only 0.160 ms of 119.470 ms of synchronous work. Most of that delay happened during the rest of the game callback. The cause remains unresolved. The sample is included in the table.

**Protocol adjustment.** The first City C attempt covered 609.109 units without a qualifying bend. It failed the turn requirement and is excluded. Inspection found the first 88° bend on the initial route 366 game units away. Changing destinations every 9.1 seconds kept the car on the straight section. The replacement kept the initial target through eight updates. It logged one left turn. The number of timed queries and updates stayed the same.

## What was tested

PR #53 moved beyond the experimental branch and removed its benchmark tools. To keep the game workload comparable with Phase 5, these trials use the [Phase 5 game](https://github.com/Sdefendre/spindle-city/tree/8b1376613258f5295e1a143502bd3feb8c6a7d9f) on both of its maps. The loopback server also loads only the two routing modules, `geography.js` and `route-planner.js`, from each of two local Git revisions. Each geography gets a separate Canvas context, graph and map instance. The public City and New Bedford map assets are unchanged across these revisions.

- **PR comparison.** Compare [the PR's base](https://github.com/Sdefendre/spindle-city/tree/4d643006fc764ac481b82004d701f4f3a4dc84b9) with [PR #53 at 3061254](https://github.com/Sdefendre/spindle-city/tree/3061254c9e0ddce8b4dc50a2e777b907787701b1). The base already includes earlier optimizations. Only these two columns measure the incremental change in the PR.
- **Prototype comparison.** Compare the original Phase 5 planner with the same planner using the opt-in static collision index. Recheck both against the unmodified game after timing. No Blood compiler or WASM module is involved.

## Drive protocol

Each map runs once from each of the [three Phase 5 starts](PHASE5.md), in the order City A, New Bedford A, City B, New Bedford B, New Bedford C, City C. The game uses its own assisted movement, obstacle checks, bypass logic, ambient vehicles, pedestrians, cockpit and renderer. A fresh private Chromium 152 tab runs each trial on the M4 Mac mini with High graphics and a 960 × 540 drawing buffer. Audio stays off. Warmup includes at least two seconds, 120 frames and each planner's first call to every landmark.

- **Route updates.** At the start of each leg, use route geometry to favor a different reachable landmark with upcoming bends. Replan every 4.55 seconds of simulation from the current player position. Change the destination every second update except on City C, which holds its first goal for eight updates. Each of these ten updates checks the PR result against its base before applying it to the live game. Preserve current speed. No position is assigned after the initial spawn. Route updates and destination selection occur outside the measured queries.
- **Query timing.** Every 0.65 seconds of simulation, copy one current position. Use it unchanged for four planners and a no-query control. Every group uses one of seven destinations in menu order. Ten passes use rotations and reversals so each mode occupies every order position twice per destination. There is an ordinary game frame between timed frames. Allow stops in traffic. Require the clock, traffic and rendering to advance on each measured frame.
- **Validation.** After the drive, compare each planner with its own reference for reachability, exact waypoint sequence, distance and optional walk. Check that the car covered at least 100 game units and turned. Count turns from successive displacement vectors of at least four game units. Accept heading changes from 36° through 144°, with at least 12 game units between counted bends. This excludes reversals and can miss gradual curves.
- **Statistics.** Use nearest rank for p95 and average the middle observations for even-sized medians. A long frame exceeds 1.5 times the same drive's median no-query interval, rounded to 0.001 ms. Also count intervals longer than 1,000 / 60 ms separately. Frame intervals measure time between callbacks, including scheduling. GPU presentation is outside this measurement.

These are deliberately frequent warm queries on one machine. Route timers cover only the synchronous call. Frame timers include the game update and render submission. The moving car can reach a slightly different position on another run. The comparison measures routing inside the earlier game shell. It does not cover Boston, the newer full game, other GPUs, phones, cold load or end-to-end input latency.

## Reproduce

The checkout needs the two pinned commits locally. The server disables lazy fetch when reading them. It serves the revision modules in memory, only when started with `--phase6`. From the experiment directory run the following commands.

```sh
node --test --test-concurrency=1 js/endurance.test.mjs js/moving-bench.test.mjs \
  js/live-stats.test.mjs js/collision-index.test.mjs js/kernel.test.mjs \
  ../../tests/route-guide.test.mjs ../../tests/city-drive.test.mjs ../../tests/terrain.test.mjs \
  ../../tests/traffic.test.mjs ../../tests/traffic-core.test.mjs ../../tests/traffic-map.test.mjs \
  ../../tests/traffic-models.test.mjs
node tools/report-endurance.mjs
node tools/serve-live.mjs --phase6
```

Open the printed loopback address in a fresh private tab for each trial. Choose Phase 6 and the desired start, select High, then choose the game map. Leave the tab visible without input. Save the JSON after completion. Stop the server with Ctrl+C.

The [recorded measurements](results/phase6-m4.json) store samples as columns in execution order. The [report](tools/report-endurance.mjs) checks versions, coverage, query order, route update schedule and per-drive thresholds before pooling the samples. The [drive code](js/endurance.mjs) contains the selection and turn rules. Node 26.15.1 passed 96 of 96 tests. A separate Phase 5 Balanced regression completed 42 paired New Bedford queries.

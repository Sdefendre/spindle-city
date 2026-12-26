# Phase 5 — route queries from moving cars

The [JS index](PHASE3.md) had its largest effect on the City map. In 378 measured frames per planner, 113 original frames and zero indexed frames exceeded the 60 Hz time budget. New Bedford stayed within that budget in both modes. All **1,512 timed calls** matched the game planner's answers for the 756 paired queries.

## Results

M4 Mac mini, Chromium 152, WebGL 2 with Metal, 960 × 540 cockpit view, sound off. Mobile, Balanced and High are the game's graphics presets on the Mini. Each row pools 126 samples per mode across three starts. Each All row pools 378. Times are milliseconds. Arrows show original JS → indexed JS. The control runs the game without a route query.

| Map | Preset | Route p95 | Control frame p95 | Frame p95 | Long frames | Over 16.67 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| City map | Mobile | 127.790 → 4.625 | 7.170 | 129.870 → 7.310 | 71 → 0 | 37 → 0 |
| City map | Balanced | 132.780 → 5.110 | 8.165 | 135.995 → 9.070 | 77 → 1 | 39 → 0 |
| City map | High | 129.035 → 5.145 | 8.470 | 132.115 → 9.860 | 78 → 2 | 37 → 0 |
| City map | All | 130.225 → 4.975 | 8.310 | 133.240 → 9.110 | 226 → 3 | 113 → 0 |
| New Bedford | Mobile | 6.315 → 2.340 | 8.100 | 8.585 → 7.625 | 1 → 0 | 0 → 0 |
| New Bedford | Balanced | 5.675 → 2.105 | 7.615 | 8.070 → 7.615 | 0 → 0 | 0 → 0 |
| New Bedford | High | 6.185 → 2.275 | 8.265 | 9.835 → 8.275 | 0 → 2 | 0 → 0 |
| New Bedford | All | 6.095 → 2.300 | 8.020 | 8.920 → 7.860 | 1 → 2 | 0 → 0 |

- **City map.** All 54 original requests to the second landmark, Bicentennial Park, took at least 119.470 ms. With the index the slowest took 5.145 ms. As a sensitivity check, excluding that destination left 324 paired queries. Frame p95 still fell from 33.835 to 8.755 ms, with 59 original and zero indexed frames over the 60 Hz budget.
- **New Bedford.** The median frame interval was close to 6.95 ms either way. The two long indexed frames on High took 13.675 and 13.550 ms. Route calls accounted for 1.255 and 1.375 ms respectively. The same run also had two long control frames. These measurements cannot identify the source of the remaining delays.
- **Setup.** Median index creation cost 2.925 ms on City and 2.070 ms on New Bedford, outside route timing. The typed arrays used 294,077 and 199,918 bytes. No WASM module or compiler was used for this phase.

## Method

The [moving benchmark](js/moving-bench.mjs) reuses the [Phase 4 game loop](PHASE4.md). In the loopback response only, it places the car before the game populates the traffic fleet. It picks three starts from named directed segments of at least 80 game units, excluding motorway and trunk classes. The selection uses proximity to the default player location, first landmark and last landmark in order. Starts must be at least 650 game units apart and pass a static footprint check every two units along the first 48 units. The selected segment slots matched across all three presets.

After at least two seconds and 120 frames of warmup, the experiment warms both planners on every landmark. It then supplies a fixed throttle input below a speed threshold and coasts above it. The game's driving physics, collision handling, traffic, camera and renderer remain active. No position is assigned during a measured drive. After 0.9 seconds of simulated motion, the benchmark starts collecting samples.

1. For each landmark, capture the current player position once for a group of three frames. Give the same copied coordinates and destination to the original and indexed planners, plus a no-request control frame. The car continues moving. Each landmark gets all six orders of the three modes. An ordinary game frame separates measurements.
2. Measure the complete warm route call and the interval until the next animation callback. During each measured frame require an advancing player, moving traffic, an advancing simulation clock, a valid cockpit and WebGL rendering. Mobile draws directly. Balanced and High also run post-processing. Across the runs, 11–45 traffic cars advanced per measured frame and the player travelled 11.785–16.607 map units per run.
3. After timing, replay each snapshot against the unmodified planner on the original geography. Compare reachability, every waypoint in order, distance and optional walking distance. All 756 snapshots produced a route and 324 included a walk. The earlier phases cover unreachable cases. This phase exercises the static collision index only for planning. The vehicle's own collision checks stay unchanged.

A long frame exceeds 1.5 times that run's median control interval, rounded to 0.001 ms. The separate 60 Hz count uses intervals greater than 1,000 / 60 ms. Medians average the two middle samples for even counts. P95 is nearest rank. Intervals measure callback timing and include instrumentation and scheduling. They cannot establish display presentation time.

These are short straight drives on one computer with deliberately frequent planning. The landmark menu normally pauses traffic. Queries were injected before updates to test concurrent load. The order is balanced within runs, but the traffic and player trajectories evolve with elapsed time. The exact positions can vary between runs. Interpret changes within a preset and map. This experiment does not measure performance on a phone or on long trips with turns.

## Reproduce

Use a Git checkout, Node and a WebGL 2 desktop browser. From the repository root, run the following commands.

```sh
cd experiments/blood-routing
node --test --test-concurrency=1 js/moving-bench.test.mjs js/live-stats.test.mjs \
  js/collision-index.test.mjs js/kernel.test.mjs ../../tests/route-guide.test.mjs \
  ../../tests/city-drive.test.mjs ../../tests/terrain.test.mjs ../../tests/traffic.test.mjs \
  ../../tests/traffic-core.test.mjs ../../tests/traffic-map.test.mjs ../../tests/traffic-models.test.mjs
node tools/report-moving.mjs
node tools/serve-live.mjs
```

Node 26.15.1 passed all 92 tests. The [report script](tools/report-moving.mjs) validates the schedule, motion, start selection and thresholds and recomputes the tables from the [saved browser samples](results/phase5-m4.json). Sample columns preserve chronological order. Every three consecutive samples share one query snapshot. The offsets are the distances from the starting position at those 42 snapshots.

Open the printed address in a fresh private tab for each run. Choose a Phase 5 start and graphics preset, then select the map. Keep the game visible and leave the controls alone until it finishes. Save the JSON for each trial. Read each row below from left to right, alternating City and New Bedford. Stop the server with Ctrl+C.

| Round | City | New Bedford | City | New Bedford | City | New Bedford |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | A Mobile | A Balanced | B Balanced | B High | C High | C Mobile |
| 2 | B High | B Mobile | C Mobile | C Balanced | A Balanced | A High |
| 3 | C Balanced | C High | A High | A Mobile | B Mobile | B Balanced |

All 18 runs finished. A separate New Bedford Phase 4 regression run also completed all 486 frames with matching routes. No production game files changed.

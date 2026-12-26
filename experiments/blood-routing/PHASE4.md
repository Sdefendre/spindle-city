# Phase 4 — routing with the 3D renderer and traffic

The [JavaScript collision index](PHASE3.md) reduced long frames from **127 to 1** across 972 measured frames per planner. All 1,944 route calls matched the existing game planner. The largest delay came from a City map landmark that the earlier 20-request replay missed.

The next useful test is the index on a moving player’s routes across more starting positions and graphics tiers. Keep the change opt-in until those tests cover a wider range of collision cases. Phase 4 runs entirely in JavaScript. It makes no new comparison with Blood or WASM.

## Results on the M4 Mac mini

Chromium 152 reported Apple M4 through Metal. Each run used the full game loop, a fixed 960 × 540 drawing buffer, Balanced graphics, cockpit view, a stationary player car and live traffic. In every measured frame, the simulation clock advanced, 18–28 traffic vehicles changed position along their lanes and the renderer ran two passes. Times are milliseconds. Each row pools 486 samples from three fresh tabs.

| Map | Request | Route median | Route p95 | Frame median | Frame p95 | Long frames | Over 16.67 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| City map | No request | — | — | 6.930 | 8.215 | 0 | 0 |
| City map | Original | 1.765 | 33.520 | 6.990 | 36.865 | 93 | 54 |
| City map | Indexed | 0.607 | 4.750 | 6.950 | 8.540 | 1 | 0 |
| New Bedford | No request | — | — | 6.930 | 8.335 | 0 | 0 |
| New Bedford | Original | 0.965 | 8.375 | 6.965 | 11.355 | 34 | 0 |
| New Bedford | Indexed | 0.343 | 1.265 | 6.935 | 8.070 | 0 | 0 |

Typical frame intervals stayed near 7 ms. The main difference was fewer stalls during the slowest requests. The single long indexed frame took 11.605 ms. The original planner's worst City frame took 140.555 ms. Median one-time index construction took 2.560 ms for City and 1.825 ms for New Bedford. Index arrays used 294,077 and 199,918 bytes respectively, excluding JS object and Canvas overhead.

### What the landmark cases add

Each run included the same 20 requests as Phase 3 and seven additional requests from the in-game player’s initial position to the destination menu entries. The table separates these groups. Each cell compares the original planner with the indexed planner.

| Map | Group | Frames per planner | Route p95, original → indexed | Frame p95, original → indexed |
| --- | --- | ---: | ---: | ---: |
| City map | Earlier replay | 360 | 8.385 → 2.460 | 13.370 → 7.995 |
| City map | Landmarks | 126 | 134.225 → 5.300 | 137.825 → 8.950 |
| New Bedford | Earlier replay | 360 | 8.640 → 1.210 | 11.950 → 8.155 |
| New Bedford | Landmarks | 126 | 6.025 → 2.315 | 8.910 → 8.005 |

The game pauses traffic while its map is open. For the live test, the [frame wrapper](js/live-bench.mjs) submits one synchronous query immediately before a normal game update and render. It uses a local geography copy for both modes, sharing one road graph. Only the planner's static collision predicate changes. The simulation still uses the game's original collision checks. Queries never move the player or activate assisted driving.

In a separate City menu test, the actual change handler for **Bicentennial Park** took a median **134.435 ms** with the original predicate and **4.375 ms** with the index. That timing includes the synchronous map redraw. All seven destination status labels matched. This check ran with the menu open and its samples are excluded from the frame results.

## How to reproduce

From a Git checkout with Node and a WebGL 2 browser, run the following commands. No compiler, package install or external assets are required.

```sh
cd experiments/blood-routing
node --test --test-concurrency=1 js/live-stats.test.mjs js/collision-index.test.mjs js/kernel.test.mjs \
  ../../tests/route-guide.test.mjs ../../tests/city-drive.test.mjs ../../tests/terrain.test.mjs \
  ../../tests/traffic.test.mjs ../../tests/traffic-core.test.mjs ../../tests/traffic-map.test.mjs \
  ../../tests/traffic-models.test.mjs
node tools/report-live.mjs
node tools/serve-live.mjs
```

Node 26.15.1 passed all 90 tests. The report command recomputes the tables from [the recorded samples](results/phase4-m4.json). The [server](tools/serve-live.mjs) uses a fresh loopback port and an allowlist. It removes service worker startup and appends the frame wrapper only to responses in memory. The checkout's game files stay unchanged.

Open the printed address in a private desktop window, select one map and leave the tab visible with no input. The page sets map, graphics and silent audio preferences on its local origin. Save the completed JSON before closing the tab. Repeat in fresh tabs, in order City, New Bedford, New Bedford, City, City, New Bedford. Stop the server with Ctrl+C. The saved file groups each run’s raw rows by column in execution order. Each column index denotes the same frame. The first 20 case IDs are the earlier replay and IDs 20–26 are landmarks in menu order.

### Timing and validation

- Wait for extras, missions and wanted systems, start through the game button and warm up for at least 120 frames and two seconds. Build the oracle, index and graph, then warm both planners on every request. The browser rejects missing movement, missing render passes, a paused or hidden game, a lost graphics context, failed resource responses and route mismatches.
- Each request runs in all six permutations of control, original and indexed. An ordinary game frame separates measured frames. Compare reachability, exact waypoint coordinates and order, distance and optional walk against the game's answers after each measured interval. Across the 54 distinct cases there were 48 routes, 13 with walking segments, and six null results.
- Route time includes the complete warm call. Work time adds the synchronous game update and render submission. The frame interval runs from callback entry to the next callback, including traffic instrumentation and scheduling. It does not measure GPU presentation. Median averages the middle two observations for even counts. P95 uses nearest rank.
- Long frames exceed 1.5 times the median of that map run’s no-request intervals, rounded to 0.001 ms. Thresholds ranged from 10.383 to 10.403 ms. The separate 60 Hz comparison counts intervals greater than 1,000 / 60 ms. Repeated routes on a single computer are correlated. The workload deliberately stresses planning more frequently than typical play.

<details>
<summary>Separate menu check for the City map</summary>

In a dedicated extra tab on the private benchmark origin, select City and run the following in the top-level benchmark page once it shows “Comparing route requests during gameplay”. Discard that tab’s live frame results. The check alternates order over four measured passes after one warmup. It temporarily substitutes the predicate only during synchronous menu events in this disposable game instance and restores it on exit.

```js
(async () => {
  const { indexCollisions } = await import('/experiments/blood-routing/js/collision-index.mjs');
  const w = frames[0], geo = w.Geo, id = key => w.document.getElementById(key);
  const menu = id('autoDestination');
  if (menu.options.length !== 7 || !w.document.body.classList.contains('playing')) throw Error('Not ready');
  const original = geo.blocked;
  const index = indexCollisions({ ...geo });
  const answers = [], samples = [];
  id('mapButton').click();
  try {
    if (id('mapOverlay').classList.contains('hidden')) throw Error('Map closed');
    for (let pass = -1; pass < 4; pass++) {
      for (let i = 0; i < menu.options.length; i++) {
        for (const indexed of ((pass + i) % 2 ? [true, false] : [false, true])) {
          const event = new w.Event('change', { bubbles: true });
          menu.value = String(i);
          geo.blocked = indexed ? index.blocked : original;
          const t = performance.now();
          menu.dispatchEvent(event);
          const ms = Math.round((performance.now() - t) * 1000) / 1000;
          geo.blocked = original;
          const label = id('autoStatus').textContent;
          if (!label || (answers[i] && answers[i] !== label)) throw Error('Preview mismatch');
          answers[i] = label;
          if (pass >= 0) samples.push({ i, indexed, ms });
        }
      }
    }
  } finally {
    geo.blocked = original;
    id('closeMap').click();
  }
  return { samples, restored: geo.blocked === original, matched: answers.length };
})()
```

</details>

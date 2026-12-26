# Route planning during play

The planner stores road targets and full-precision costs in contiguous arrays. Traffic still
uses the original road objects. Building, water, bridge and street grids limit which shapes
need checking. The game still checks individual points at shorelines, bridges and tunnels.
The nearest street retains map order on ties and falls back to scanning the full map for
distant goals. Each new route starts with a fresh set of blocked connections.

## Compare two builds

Serve the raw `dist/` folders from `4d64300` and this revision on separate loopback ports.
With Playwright and Chrome for Testing available, set `BROWSER_PATH` to the browser executable
and run the following command from this revision.

```sh
node scripts/benchmark-routing.cjs http://127.0.0.1:8767/ http://127.0.0.1:8768/
```

This [benchmark](../../../scripts/benchmark-routing.cjs) uses fresh pages in baseline,
candidate, candidate, baseline order. Each starts in the cockpit, warms up, and holds W for
550 ms. The destination menu pauses the simulation, so the test calls the real planner
directly during normal WebGL frames. Playwright exposes module references only in the test.
The renderer, traffic simulation and player controls run as usual.

Each page plans 20 repeatable trips and all seven landmarks from spawn, then repeats that set
six times, one request per animation frame. Every result must match across repeats and builds,
including unreachable goals, exact waypoints, total distance and the final walk. Failed
requests, console errors, a stationary fleet or a missing renderer invalidate a run.

Measured on an Apple M4 Pro with Chromium 151, Metal, High graphics, 1280 × 800, sound off.
Each entry pools 324 timed requests per build. There were 45 traffic cars in each session
and 42–45 changed position during measurement. Times are in milliseconds.

| City | Median before → after | Route p95 before → after | Frame interval p95 before → after |
| --- | ---: | ---: | ---: |
| Boston | 1.0 → 0.4 | 2.9 → 1.2 | 11.1 → 10.2 |
| Fall River | 0.5 → 0.4 | 2.8 → 2.2 | 11.1 → 11.5 |
| New Bedford | 0.3 → 0.2 | 1.2 → 0.7 | 10.3 → 10.3 |

No measured interval exceeded 33.34 ms in this comparison. Frame intervals include other game
work and scheduling. The improvement was in warm route latency. Frame rates and startup
did not consistently improve. Building the search arrays costs time on the first route.
For example, the first New Bedford request took 2.9 ms on both candidate pages versus
1.3 and 1.4 ms on the baseline pages.

## Testing the prototype

A separate comparison used the [original experiment](https://github.com/Sdefendre/spindle-city/tree/8b1376613258f5295e1a143502bd3feb8c6a7d9f/experiments/blood-routing)
with the current maps. We built its 22,375-byte WebAssembly module with Blood 0.0.23 and
LLD 23.1.8. The six modes rotated order for each of the 27 requests over six passes per city
during full cockpit rendering with live traffic. All 2,916 timed results matched, with zero
WebAssembly fallbacks. This table gives warm route p95 in milliseconds.

| Method | Boston | Fall River | New Bedford |
| --- | ---: | ---: | ---: |
| Original JavaScript | 2.8 | 2.6 | 0.8 |
| Original JavaScript and prototype collision index | 2.8 | 2.3 | 0.7 |
| Blood | 2.3 | 2.0 | 0.4 |
| Blood and prototype collision index | 2.3 | 1.9 | 0.4 |
| Blood and final grids | 1.7 | 1.9 | 0.4 |
| Packed JavaScript and final grids | 1.4 | 1.8 | 0.5 |

The packed JavaScript planner also had the lowest mean landmark latency in all three cities.
WebAssembly graph uploads alone took 11.4, 18.0 and 6.2 ms respectively. We kept the JavaScript
implementation. Checks against the original geography matched for 309,039 route collision
probes, 20,494 boundary and other map probes, and 12,024 nearest-road queries.

## Player controls

The [clip](route.mp4) shows Boston route changes and Auto drive to Faneuil Hall. The
[desktop](after/desktop.png) and [touch](after/mobile.png) captures show the same route as
the [desktop baseline](before/desktop.png) and [touch baseline](before/mobile.png). All seven
Boston previews matched on both viewports. The car accelerated, the turn cue appeared, and
braking on desktop cancelled assistance. Touch was emulated at 390 × 844 on the same Mac.

With the Mobile graphics preset and 16 traffic cars, we also compared routes from the
moving car during the first seconds of assisted driving. For 126 consecutive frames in
each city, the destination cycled through the seven landmarks. All 378 results matched
the original planner from the same player coordinates, including 108 with a final walk.

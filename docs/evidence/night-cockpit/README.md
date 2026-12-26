# Night cockpit on the M4 Mac mini

The new cabin submits 44% fewer visible draw calls on High and 41% fewer on Mobile. The biggest visible changes are the readable night map, light from the display and trim, and the removal of streetlight patches on the floor. The runs show no meaningful change in frame cadence.

## Measurements

Headless Chrome 159.0.8154.113 on Apple M4 with Metal, 16 runs, 5,355 frame intervals and 960 valid GPU queries. Mobile is touch emulation on the same Mac. All durations are milliseconds. Each row pools the indicated number of runs for one revision.

| View | Revision | Runs | Cabin draws | Triangles | GPU median | GPU p95 | Parked p95 | Moving p95 | Frames over 20 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| High | Before | 3 | 94 | 26,360 | 5.227 | 8.310 | 16.7 | 16.8 | 3 |
| High | After | 3 | 53 | 19,880 | 5.092 | 7.941 | 16.7 | 16.7 | 4 |
| Mobile | Before | 4 | 81 | 24,214 | 1.532 | 2.207 | 16.7 | 16.8 | 4 |
| Mobile | After | 4 | 48 | 19,682 | 1.514 | 2.344 | 16.7 | 16.7 | 4 |
| High, lamps off | Before | 1 | 94 | 26,360 | 4.993 | 8.133 | 16.8 | 16.7 | 1 |
| High, lamps off | After | 1 | 53 | 19,880 | 4.921 | 8.067 | 16.7 | 16.8 | 1 |

The counts describe the visible cockpit at the starting position. GPU time covers the entire main view and post-processing. On High, both GPU percentiles fell slightly. A single pair with lamps disabled is a diagnostic control only.

The first two Mobile pairs showed higher GPU time (median 1.504 → 1.549, p95 2.052 → 2.359). Two more pairs brought the median close to even. Across all four pairs the GPU p95 was still 0.137 ms higher, with individual p95 values ranging from 2.002 to 2.784 before and 2.124 to 2.445 after. This leaves a possible mobile cost to investigate on physical hardware. The short samples and near-60 Hz frame cadence do not establish a sustained FPS gain.

## Repeat the measurement

Use a disposable browser profile with a local copy of the game. Serve `dist/` at the root on loopback, bypass service workers and append this line to the local **response** for `play3d.js` (a DevTools Local Override also works). The shipped game has no benchmark hook.

```js
window.bench = {renderer, camera, scene, cockpit, ctx: extrasContext, keys}
```

1. Use a fresh page with empty local storage for each run. Set the device scale factor to 1. Use High at 1280 × 800 without touch or Mobile at 390 × 844 with touch. Before navigation, set `spindle-city-sound` to `off`, `spindle-city-graphics` to `high` or `mobile`, `spindle-city-ev-v1` to `y` and `spindle-clock-v1:boston` to `{"hour":22}` in local storage for that origin.
2. Load `/?city=boston&weather=clear`. For the lamp control append `&lights=off`. Click Play as soon as it enables. Stay in the starting first-person view on Park Street. Wait 4.3 seconds after entering that view. The in-game clock read 22:05 here.
3. Evaluate [sample.js](sample.js) in the page and call `await sampleCockpit(window.bench)`. These runs used Chrome's debugging pipe and headless mode with ANGLE Metal. Keep the page visible and use no input during sampling. Check the GPU string and timer availability before comparing platforms.
4. Alternate which revision runs first. Pool samples for each revision and preset separately and use nearest-rank percentiles. [runs.json](runs.json) preserves collection order. `base` used `21393b8`, which has the identical Git tree as main at `6c72167`. `new` used the game files in this change.

The sampler warms up for 36 animation frames, records 180 stationary frame intervals, then times 60 GPU frames separately using asynchronous `EXT_disjoint_timer_query_webgl2` queries. Disjoint or incomplete GPU batches are discarded. Queries wrap the main scene and post-processing, excluding the rear mirror target. A separate frame counts actual cockpit draw calls and submitted mesh triangles in the main camera. The driving sample holds the in-game accelerator for 900 ms and then coasts until 2.6 seconds have elapsed. Live traffic moved in every run (45 vehicles on High, 16 on Mobile).

Each `stats.parked` or `stats.moving` row gives the animation frame interval in ms, JavaScript render submission time in ms, cockpit update time including mirror work in ms, and mirror pass count. Frame intervals capture the full loop, including mirror updates. Submission time measures CPU wall time. `stats.gpu` holds GPU durations in ms. Absolute timings can vary with traffic, scheduling, shader caches and display cadence.

## Visual checks

[Desktop before](before/desktop.png) · [Desktop after](after/desktop.png) · [Touch before](before/mobile.png) · [Touch after](after/mobile.png)

[Passenger side before](before/side.png) · [Passenger side after](after/side.png) · [Rain before](before/rain.png) · [Rain after](after/rain.png) · [Drive and look around](after/drive.webm)

Checked the standard cabin in clear weather, the yoke in rain, a truck at night and a sedan at dusk on Balanced. Swept the game clock across dusk, night, sunrise and daylight, then switched out of and back into the cockpit. No console errors or warnings appeared in the captured runs. Portrait still shows only part of the center screen. The cabin mask uses distance, so an exterior object very close to the camera can also lose some lamp light. Physical phones, Safari, long drives and thermal behavior remain untested.

## Automated checks

```sh
node --test --test-concurrency=1 tests/{cockpit,presentation,sky,weather,hud,terrain}.test.mjs
node --test --test-concurrency=1 tests/*.mjs
git diff --check
```

All 34 focused tests and all 293 tests in the full suite passed.

## Release retest against main

The conflict after the street-loading change was limited to the service-worker version. The following tests use main at `283e0ef` and the resolved branch, each staged with `node scripts/release/pack.mjs`. The screenshots and clip show those staged builds. The earlier M4 mini study above records the separate draw-call experiment.

Chromium on the M4 Pro used Metal and started at 22:00 in Boston. The desktop comparison alternated in ABBA order at 1280 × 800. Both builds used High, 100% resolution scale, 900 m draw distance, shadows, mirrors, sky, streetlights and post-processing. The HUD confirmed the night and weather. Each phase waited for the detailed traffic assets before timing. A separate raw-module diagnostic confirmed 45 moving cars in both releases.

| Metric | Main | Candidate |
| --- | ---: | ---: |
| Median cold controls at 10 Mbps | 1.276 s | 1.271 s |
| Median cold entry to the cockpit | 1.789 s | 1.786 s |
| All cold entry samples | 1.747–1.942 s | 1.753–3.153 s |
| Driving at 40 MPH, mean FPS | 118.2–118.3 | 118.1–118.3 |
| Driving p95 frame interval | 8.9–9.3 ms | 9.1–9.2 ms |
| Touch-emulated driving FPS | 113.9–114.6 | 113.5–113.9 |

Cold runs used fresh Chromium profiles, 50 ms added latency, and the order ABBA/BAAB. The first candidate run had a slow cockpit transition. A follow-up with Chromium’s shader disk cache disabled measured 2.04 s versus 2.15 s median entry. The click-to-driving portion took 554 ms versus 649 ms in that follow-up. Changes in median load and frame cadence did not reproduce the first run's slower transition.

Both releases accelerated to 20 MPH with the on-screen control in the touch run. Both also drove in rain with the truck selected. No browser or asset errors were recorded. The vehicle and weather matched within the rain comparison. The in-cockpit navigation has a night palette and the separate full-screen map retains its familiar daytime palette. Physical phones and sustained thermal performance remain outside the test.

# Stabilizing the pole shadow on William Street

[Before strip](before/strip.png) · [After strip](after/strip.png) · [Side-by-side drive at half speed](drive.mp4) · [Samples](samples.json)

The same 2.971 m drive moved the old shadow grid by fractional texels on 13 of 120 frame transitions. The new grid moved in whole texels on all three presets. In the High recording, the root mean square (RMS) change in pixel brightness along a static pole shadow fell by 97.33%.

| Fixed 08:30 drive | Before | After |
| --- | ---: | ---: |
| High 4096², RMS phase change in texels | 0.068171 | 4.30 × 10⁻¹² |
| Balanced 2048², RMS phase change in texels | 0.203897 | 2.41 × 10⁻¹² |
| Mobile 1024², RMS phase change in texels | 0.134401 | 1.21 × 10⁻¹² |
| High shadow edge, RMS luma change on a 0–255 scale | 0.277926 | 0.007425 |
| High shadow edge, pixel pairs changing by more than 2 out of 1,008,000 | 3,130 | 0 |
| High unshadowed road, RMS luma change | 0 | 0 |

## Recording and measurement

Chrome for Testing 151.0.7922.34 used WebGL 2 with ANGLE Metal on an Apple M4. The baseline was an unmodified copy of `dist/` at `187ddb5c9d6832c79608cdf5f2759424a122e639`. Each recording started from a fresh browser context with service workers blocked and device scale 1. Desktop used 1280 × 800 on High and Balanced. Portrait used 390 × 844 on Mobile with touch, coarse pointer and **Shadows on**. Mobile normally disables shadows. These are emulated phone results. Physical iPhones and Safari were outside this test.

1. Start the default Y on `/?city=new-bedford&weather=clear`. Switch to the exterior camera and hide the HUD. Set the clock to 08:30 and keep it there. A local debugger breakpoint exposed the existing game objects for stepping, with no edits to either served build.
2. Start 9 m ahead of spawn at world (1308.338872, 0, 1310.599533), heading 1.710773 radians. Use pitch 0.11, shake off and 68° vertical FOV. Hold the exterior camera at its starting transform so road pixels stay registered. Advance the game at 1/60 s per step with vehicle speed set to 1.5 m/s before each physics step. Keep the presentation time fixed at 10 s. The captures matched exactly on vehicle trajectory, view matrix, FOV, time and map dimensions within each pair.
3. Project the starting ground point through Three's rendered `sun.shadow.matrix` and multiply UV by the actual shadow target dimensions. For each of 120 steps, subtract the nearest integer from each component of the change in texels. Report the RMS length of that residual vector. This separates fractional grid movement from ordinary whole-texel tracking.
4. Measure the absolute change between consecutive PNGs at each pixel of the pole shadow at (245, 425), 120 × 70. Use the same size control at (110, 375), coordinates from the desktop viewport's top left. Compute luma as `0.2126 R + 0.7152 G + 0.0722 B` on 8-bit screenshot channels. Pool all squared changes before taking the square root of their mean. The strips show frames 0, 40, 80 and 120. The bottom row magnifies differences from frame 0 by 32× for visibility. Measurements use the original unamplified frames.

[Desktop before](before/desktop.png) · [Desktop after](after/desktop.png) · [Touch before](before/mobile.png) · [Touch after](after/mobile.png)

## Solo browser performance

**No repeatable slowdown on this Mac.** In the five requested pairs, median driving FPS held near 140. The stationary and driving p95 frame times increased by 0.28 and 0.09 ms. Neither increase repeated when the run order was reversed. Across the ten pairs, the median within-pair change during driving was 0.000 FPS and −0.100 ms at p95. Every phase in every run had a median frame interval of 6.9 ms. Median long-frame rates were unchanged at 0.20% driving and 0% stationary and exterior (over 33.34 ms).

The earlier large swings occurred during concurrent GPU benchmarking. The original `roam` and `elapsedRoam` records remain in [samples.json](samples.json) for comparison and are excluded from the solo results. `soloRoam.primary` and `soloRoam.reverse` contain all 20 solo runs in capture order. These short samples cannot rule out smaller costs or predict sustained performance on a phone.

### Five pairs, AB, BA, AB, BA, AB

A is main at `187ddb5`. B is the shadow port at `388b4f2`. Before and After show medians (minimum–maximum). The final column is the median of the five individual After minus Before differences, calculated before rounding.

| Metric | Before | After | Median paired change |
| --- | ---: | ---: | ---: |
| Stationary cockpit FPS | 144.01 (144.00–144.02) | 144.00 (143.95–144.02) | -0.012 |
| Stationary cockpit p95 (ms) | 7.50 (7.50–7.68) | 7.78 (7.58–7.99) | +0.280 |
| Forward drive FPS | 139.97 (139.43–140.00) | 140.00 (139.73–140.04) | +0.024 |
| Forward drive p95 (ms) | 7.61 (7.20–7.90) | 7.70 (7.40–7.80) | +0.050 |
| Exterior FPS | 144.00 (144.00–144.02) | 144.00 (143.95–144.01) | -0.008 |
| Exterior p95 (ms) | 7.30 (7.10–7.58) | 7.28 (7.10–7.70) | +0.090 |

### Reverse-order check, BA, AB, BA, AB, BA

This independent series checked whether the p95 increases would repeat. Only the order changed.

| Metric | Before | After | Median paired change |
| --- | ---: | ---: | ---: |
| Stationary cockpit FPS | 144.00 (143.99–144.03) | 144.00 (143.96–144.03) | -0.008 |
| Stationary cockpit p95 (ms) | 7.60 (7.38–7.88) | 7.59 (7.40–7.60) | +0.000 |
| Forward drive FPS | 139.72 (139.66–140.03) | 140.00 (139.68–140.04) | -0.032 |
| Forward drive p95 (ms) | 7.76 (7.50–8.05) | 7.66 (7.25–7.70) | -0.100 |
| Exterior FPS | 144.01 (143.96–144.05) | 144.00 (144.00–144.02) | -0.012 |
| Exterior p95 (ms) | 7.50 (7.00–7.80) | 7.50 (7.00–7.70) | +0.000 |

### Protocol

- Serve each revision’s unbundled `dist/` on loopback. Use the same Apple M4, Chrome for Testing 151.0.7922.34, ANGLE Metal and Playwright 1.66.1. Run one browser at a time. Boston uses the normal advancing clock, clear weather and a 1280 × 800 viewport.
- Run `node scripts/benchmark-roam.cjs 'http://127.0.0.1:18453/?weather=clear'` for A and port 18454 for B. A temporary copy added only `elapsedMs: values.reduce((total, ms) => total + ms, 0)` to the returned frame summary. FPS is 1,000 times the interval count divided by the recorded elapsed milliseconds. The benchmark’s p95 calculation is unchanged.
- Each run starts a fresh headless browser, warms up for 5 s and samples each phase for 3.5 s. The process monitor checked before, between and after runs and once per second during them. All 360 in-run checks saw the benchmark browser and no competing Chrome, Chromium or Playwright process. No page errors or failed assets occurred.
- One setup run was excluded before the series. The initial monitor counted the test browser’s two detached crash reporters as competing browsers. The corrected monitor excludes those helpers.

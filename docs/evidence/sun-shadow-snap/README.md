# Stabilizing the pole shadow on William Street

**Held locally.** The elapsed-time check measured lower median driving FPS and higher p95 frame time. Both builds varied widely, so the measurements leave the cause uncertain. The port did not clear the zero-regression requirement.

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

## Browser performance

The stock benchmark ran separately with its normal moving clock in Boston, clear weather, 1280 × 800. Each run used a new browser, a 5 s warmup and three 3.5 s samples. Approximate FPS is the reported frame interval count divided by 3.5 s. The table reports median (minimum–maximum) over five runs of each build. The order was AB, BA, AB, BA, AB with main as A. The three earlier baseline trials are recorded separately as pilots. The last pilot overlapped scene scouting.

| Metric | Before | After |
| --- | ---: | ---: |
| Stationary cockpit FPS | 144.00 (94.29–144.29) | 144.00 (95.14–144.00) |
| Stationary cockpit p95 (ms) | 8.00 (7.70–25.43) | 8.00 (7.40–23.34) |
| Forward drive FPS | 139.14 (88.00–140.00) | 138.86 (87.71–140.00) |
| Forward drive p95 (ms) | 8.00 (7.50–34.63) | 7.90 (7.56–34.87) |
| Exterior FPS | 144.00 (86.86–144.29) | 144.00 (86.29–144.29) |
| Exterior p95 (ms) | 8.00 (7.50–34.80) | 7.70 (7.47–36.06) |

The stock benchmark counts frame intervals within a requested sample window. The driving difference was one interval, so a second set of five pairs measured the actual time spanned by the recorded intervals. A temporary copy of `scripts/benchmark-roam.cjs` added only `elapsedMs: values.reduce((total, ms) => total + ms, 0)` to the returned frame summary. The second set reversed the order to BA, AB, BA, AB, BA. FPS here is 1,000 times the interval count divided by elapsed milliseconds. Both sets include every run. No page errors or failed assets were reported.

| Elapsed-time check | Before | After |
| --- | ---: | ---: |
| Stationary cockpit FPS | 142.23 (92.54–144.04) | 143.99 (91.81–144.03) |
| Stationary cockpit p95 (ms) | 8.00 (7.50–26.59) | 8.00 (7.80–34.60) |
| Forward drive FPS | 139.15 (83.97–139.47) | 119.89 (86.68–139.44) |
| Forward drive p95 (ms) | 7.80 (7.50–35.11) | 13.90 (7.70–34.70) |
| Exterior FPS | 133.72 (86.57–144.02) | 138.35 (87.57–144.00) |
| Exterior p95 (ms) | 13.36 (7.10–34.79) | 8.20 (7.80–34.37) |

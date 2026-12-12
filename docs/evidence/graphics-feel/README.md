# Graphics and driving comparison

Before: `5052a906b318b1b33a036e50c9cffdd6341efce5` (main). After screenshots and timings: `c0328014533f1636d4d1db9c927403206fb2ef54`. All 12 original Before images are unchanged. Both served `dist` directories were verified file by file against the corresponding Git blobs.

## Replay

Fall River, South Main Street, stock SUV spawn, stationary for image pairs. Each run starts with a clean browser context, saved Fall River clock set before navigation, and a seeded `Math.random` (seed 405). Random consumption changes between builds, so incidental pedestrians and job distances can differ. Start driving, then switch from cockpit to chase except for rain. Capture at CSS resolution on 1280×800 desktop (DPR 1) and 390×844 mobile emulation (DPR 2, touch, coarse pointer). Desktop After lighting shots use High to show headlights. Mobile uses Auto. The base has no weather or frame-time overlay.

| Filename suffix | Scene |
| --- | --- |
| `day` | Clear, 15:31, chase |
| `night` | Clear, 21:21, chase |
| `rain` | `?weather=rain`, 15:21, cockpit |
| `fog` | `?weather=fog`, 08:36, chase |
| `perf` | Clear, 15:31, `?perf` on Auto |
| `settings` | Same afternoon drive, F3 to dismiss the counter, then Esc or tap pause |

[Driving clip](after/south-main-rain.mp4): hold forward, then use N twice to move from daylight into the evening rain and on to clear night. The original desktop High clip (`e3472333`) is unchanged. Neither it nor screenshot HUD values are used for timing.

## Raw frame times

Desktop pooled means improved, but touch means got worse. Pooled p95 matched main in three modes. Fixed Mobile p95 was **0.1 ms higher**: 39/554 feature intervals (7.04%) reached 133.4 ms versus 27/591 (4.57%) on main, moving p95 across that threshold. Both builds had a run-to-run p95 range of 133.3–133.4 ms on Mobile. The share of intervals ≥100 ms also rose on fixed Mobile (33.3% to 37.9%) and Auto touch (43.1% to 49.1%). On High, the mean of run p95s increased 4.15 ms: only main reached 116.7 ms in pair four. Blank-tab p95 was 116.7 and 133.4 ms. That variability is not proof the touch slowdown is all scheduling noise. Its exact cause remains unresolved.

[All 6,056 raw intervals, drawing buffers and the probe](raf-intervals.json) are in acquisition order. Both builds used the same external `requestAnimationFrame` timestamp differences, **including all stalls**. No F3 samples, physics deltas, filtering, clipping, control subtraction or recording. Intervals are stored in milliseconds to 0.001 ms precision. Mean = sum / count. p95 = sorted interval at zero-based index `floor(0.95 × count)`. Pooled stats weight every interval equally, so faster runs count more. Run means and run p95s weight each run equally and include min–max. Differences are computed before rounding. All times below are milliseconds.

| Mode | Build | n | Pooled mean / p95 | Run means: avg (range) | Run p95s: avg (range) | ≥100 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| High | main | 813 | 49.36 / 133.3 | 51.81 (34.66–59.27) | 129.18 (116.7–133.4) | 188 |
| High | feature | 886 | 45.33 / 133.3 | 45.47 (42.62–49.03) | 133.33 (133.3–133.4) | 184 |
| Mobile | main | 591 | 68.16 / 133.3 | 69.60 (56.11–83.05) | 133.35 (133.3–133.4) | 197 |
| Mobile | feature | 554 | 72.47 / 133.4 | 72.91 (67.45–82.10) | 133.38 (133.3–133.4) | 210 |
| Auto desktop | main | 892 | 45.07 / 133.3 | 48.97 (29.37–64.84) | 116.70 (66.7–133.4) | 168 |
| Auto desktop | feature | 981 | 41.08 / 133.3 | 46.43 (24.23–59.21) | 108.35 (33.4–133.4) | 142 |
| Auto touch | main | 527 | 76.12 / 133.4 | 76.53 (68.60–83.05) | 133.38 (133.3–133.4) | 227 |
| Auto touch | feature | 519 | 77.61 / 133.4 | 78.27 (68.83–89.53) | 133.40 (133.4–133.4) | 255 |
| Blank | control | 293 | 68.71 / 133.3 | 71.06 (58.09–84.02) | 125.05 (116.7–133.4) | 86 |

### Per-run mean / p95 (interval count)

| Mode | Build | 1 | 2 | 3 | 4 |
| --- | --- | ---: | ---: | ---: | ---: |
| High | main | 58.19 / 133.3 (173) | 59.27 / 133.4 (169) | 55.13 / 133.3 (182) | 34.66 / 116.7 (289) |
| High | feature | 42.62 / 133.3 (235) | 49.03 / 133.4 (206) | 43.55 / 133.3 (230) | 46.66 / 133.3 (215) |
| Mobile | main | 65.90 / 133.3 (153) | 83.05 / 133.4 (121) | 56.11 / 133.4 (180) | 73.35 / 133.3 (137) |
| Mobile | feature | 67.45 / 133.3 (149) | 68.72 / 133.4 (146) | 82.10 / 133.4 (122) | 73.35 / 133.4 (137) |
| Auto desktop | main | 51.36 / 133.4 (196) | 64.84 / 133.4 (155) | 29.37 / 66.7 (341) | 50.33 / 133.3 (200) |
| Auto desktop | feature | 47.48 / 133.3 (212) | 54.77 / 133.3 (185) | 24.23 / 33.4 (414) | 59.21 / 133.4 (170) |
| Auto touch | main | 83.05 / 133.4 (121) | 80.26 / 133.4 (125) | 74.19 / 133.3 (135) | 68.60 / 133.4 (146) |
| Auto touch | feature | 89.53 / 133.4 (113) | 68.83 / 133.4 (146) | 77.65 / 133.4 (129) | 77.10 / 133.4 (131) |
| Blank | control | 58.09 / 116.7 (173) | 84.02 / 133.4 (120) | n/a | n/a |

### Paired differences

Feature minus main, averaged across the four pairs (min–max). Negative is faster.

| Mode | Mean difference | p95 difference |
| --- | ---: | ---: |
| High | -6.34 (-15.56 to 12.01) | 4.15 (0.00 to 16.60) |
| Mobile | 3.30 (-14.33 to 25.99) | 0.03 (0.00 to 0.10) |
| Auto desktop | -2.55 (-10.06 to 8.88) | -8.35 (-33.30 to 0.10) |
| Auto touch | 1.75 (-11.43 to 8.49) | 0.03 (0.00 to 0.10) |

### Method

- Headless Chrome 158.0.8127.108, ANGLE Metal on Apple M4, one fresh context at a time, service workers blocked. Same parked South Main Street chase view, seed 405, `?hour=15.25&weather=clear&perf`, 3 s warm-up after changing view, then at least 10 s of timestamps per run. Chrome flags: `--disable-backgrounding-occluded-windows --disable-renderer-backgrounding --mute-audio --enable-gpu`. No console or page errors. Blank controls: new desktop contexts on `about:blank` before and after, 600 ms warm-up, same 10 s probe.
- Four rounds: High desktop, Mobile touch, Auto desktop, Auto touch. Main first in rounds 1 and 3 for High and Auto touch; feature first for Mobile and Auto desktop. Reverse those orders in rounds 2 and 4. No instrumented runs in this table.
- Fixed buffers: 1280×800 High and 487×1055 Mobile. Main normally rescales even on Mobile; the driver skipped only its `adapt(time)` call in that fixed case. Auto used both production scalers unchanged. In every desktop Auto pair, both buffers started and ended at 1280×800, with the feature reporting High at both endpoints. On touch, main went from 487×1055 to 429×928 each time; the feature started and ended at 487×1055 (Mobile). The Auto touch comparison includes this resolution difference; the fixed Mobile comparison does not.
- Touch means Chrome emulation, not physical iPhone or Safari. These results do not demonstrate the 60 FPS desktop or 30+ FPS phone targets.

### What the diagnostics showed

Separate replays, not inputs to the raw table:

- On the original graphics build, Auto switches grew WebGL links from 85 to 131 in one run, with a 279.1 ms frame. Auto now checks the share of late frames, not just the window mean, before downgrading. The instrumented desktop Auto replay on `c0328014` stayed High at 86 links with no switches. The stationary camera also reuses an unchanged wall query, and unchanged HUD text is no longer rewritten.
- On `918f813b`, three first-use texture uploads during pedestrian shadow draws produced 109.1 and 107.1 ms worst CPU frames. Opaque depth draws no longer request color maps; cutouts keep their masks. The next two traces on `42add2e3` peaked at 29.1 and 41.5 ms. On `c0328014`, preparing the touch pedestrian’s textures before Play reduced a separate 163.4 ms first-use frame to 10.5 and 10.6 ms maxima in repeat traces. This moves work to startup; it does not eliminate upload cost.
- On `c0328014`, independent 14.5 s instrumented replays measured CPU / GPU p95 of 7.9 / 21.95 ms (High), 4.3 / 8.31 ms (Mobile) and 7.4 / 16.93 ms (desktop Auto). No main-thread long tasks were recorded in those three replays. GPU timing used `EXT_disjoint_timer_query_webgl2`. In 22 of 40 High and 47 of 65 Mobile gaps of at least 100 ms, a fence showed submitted GL work had finished at least 25 ms before the next callback. This and the blank tabs show that not every large gap needs a slow draw. They do not isolate browser scheduling from compositing or explain every difference.

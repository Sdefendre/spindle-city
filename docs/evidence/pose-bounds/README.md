# Reuse bone matrices while measuring character bounds

Each skinned mesh box or sphere scan samples one pose. Reusing its full-precision joint matrices keeps the same vertices, accumulation order and bounds. The cache lasts for one scan, so animation and morph changes are reflected on the next scan. Custom vertex or bone transform methods still run through the existing dispatch.

## Character scan time

In Chromium, load the real compact character assets from both builds and alternate the order of the scans. Each viewport has 12 paired runs across four animation times. All box and sphere coordinates and the sphere radius matched exactly for every sample across 29 skinned meshes. The test below checks work inside the bounds scans. Paired navigation timings are measured separately.

| Input | Model | Box main → candidate | Sphere main → candidate |
| --- | --- | ---: | ---: |
| Desktop | `fall-river-player` | 42.3 → 26.25 ms | 41.7 → 26.4 ms |
| Desktop | `npc_woman_casual` | 12.35 → 7.5 ms | 12.1 → 7.4 ms |
| Desktop | `npc_man_workwear` | 11.05 → 7.1 ms | 10.85 → 7 ms |
| Emulated touch | `fall-river-player` | 40.1 → 26.5 ms | 40.1 → 25.95 ms |
| Emulated touch | `npc_woman_casual` | 11.7 → 7.5 ms | 11.7 → 7.4 ms |
| Emulated touch | `npc_man_workwear` | 10.55 → 7.1 ms | 10.5 → 6.95 ms |

The combined box and sphere scans for the player and Boston starter resident went from 108.45 to 67.4 ms on desktop and 103.65 to 67.3 ms with touch emulation.

Run the [browser comparison](compare-bounds.cjs) with Playwright and `BROWSER_PATH`. Serve the baseline on port 8803 and the candidate on port 8804. Each staging root needs a plain `bounds-fixture.html` document and the source modules and compact GLBs that come with the normal Pages build.

## Packed Boston startup and voice

The exact candidate and baseline use the same staged Pages packaging and an alternating four-visit comparison at each input and speed. Network simulation adds 50 ms of latency. Walking uses the keyboard on desktop and a drag on the touch joystick on the emulated mobile viewport. The speech metric includes the non-silent part of the decoded recording.

| Link and input | Controls ready | Walking | First audible greeting |
| --- | ---: | ---: | ---: |
| desktop, 10 Mbps | 1044 → 1051.5 ms | 1381 → 1389 ms | 1887.5 → 1899.5 ms |
| desktop, 1.5 Mbps | 3808.5 → 3811.5 ms | 4127.5 → 4111.5 ms | 4644.5 → 4632 ms |
| touch, 10 Mbps | 959 → 969.5 ms | 1234.5 → 1238.5 ms | 1921 → 1839 ms |
| touch, 1.5 Mbps | 3734.5 → 3721 ms | 3990 → 3968 ms | 4603.5 → 4493.5 ms |

The separate quick-chat test starts a fresh browser, walks to Avery, opens the actual conversation and types a food question. Repeat visits use a controlling service worker and clear the HTTP cache. The test records Web Audio onset at the game audio graph and verifies both modeled characters and the authored reply. Both optional downloads stay off.

| Input | Build | Visit | Controls (ms) | Walking (ms) | First audible greeting (ms) | Submit to first audible reply (ms) |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| desktop | Main | fresh | 502 | 1239 | 1832 | 61 |
| desktop | Main | repeat | 428 | 1191 | 1711 | 72 |
| desktop | Candidate | fresh | 504 | 1251 | 1751 | 70 |
| desktop | Candidate | repeat | 416 | 1144 | 1744 | 71 |
| touch | Candidate | fresh | 460 | 1131 | 1834 | 66 |
| touch | Candidate | repeat | 386 | 923 | 1561 | 66 |
| touch | Main | fresh | 467 | 1156 | 1730 | 64 |
| touch | Main | repeat | 385 | 970 | 1631 | 81 |

## Full rendering with moving traffic

The `scripts/benchmark-roam.cjs` harness ran four Standard comparisons in ABBA order after the normal five-second warm-up. Four runs used the same steps with a High preset override, a 900 m view distance, shadows and postprocessing. All eight runs had zero page or asset errors.

- Standard forward-drive p95 in run order was 16.8, 16.7, 16.7, 16.8 ms.
- High forward-drive p95 in run order was 16.7, 16.7, 16.8, 16.8 ms.

| Input | Build | Forward FPS | Forward p95 (ms) | Moving cars |
| --- | --- | ---: | ---: | ---: |
| Desktop | Main | 57.4 | 16.8 | 45 |
| Desktop | Candidate | 58.3 | 16.8 | 45 |
| Emulated touch | Main | 60 | 16.8 | 45 |
| Emulated touch | Candidate | 57.8 | 16.8 | 45 |

The rainy night runs entered, drove, exited and re-entered the Cybertruck. One frame over 33.34 ms in a short touch candidate run lowered its mean FPS. The forward p95 held at 16.8 ms, with 45 moving cars in each build.

[Boston walking and conversation clip](boston-characters.mp4)

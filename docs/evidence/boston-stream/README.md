# First conversation on Beacon Street

Baseline `83b49b9` and the candidate used separate staged Pages builds on two loopback ports with gzip. Chromium on an M4 Pro used Metal, a fresh browser per navigation, the normal renderer, the default crowd and moving traffic. No dialogue, assets or network responses were mocked in the timing runs.

## From navigation to a spoken hello

Each run clicked Start on foot as soon as possible, held W until Talk appeared and stopped. The observer checked the 1.77-second greeting in a non-silent Web Audio buffer. Desktop used ABBA order, 1280 × 800, 10 Mbps and 80 ms latency. Times are milliseconds from navigation.

| Event | Baseline | Candidate |
| --- | ---: | ---: |
| Controls enabled | 1517, 1875 | 1485, 1753 |
| On foot | 1966, 2808 | 2055, 2491 |
| First greeting starts | 3167, 3993 | 2508, 3156 |
| First resident GLB transfer complete | 5819, 5630 | 2690, 2710 |

The shorter approach accounts for much of the greeting improvement. The resident still waits for the player to approach. Starting 6 map units away puts the player a little under a metre outside greeting range. The local quick-reply model and recorded speech run without requesting the optional generative model or speech worker.

The screenshots show the approach about 2.3 seconds after the greeting starts. Screenshot timing includes renderer stalls. The touch run used a 390 × 844 emulated viewport, a tap to start and the same W movement. The [gameplay clip](walk.mp4) shows an unthrottled run with Web Audio, including typed questions.

At 3 Mbps and 80 ms in BAAB order the first resident GLB finished at 19.60 and 19.39 seconds on the baseline, 8.42 and 18.09 seconds on the candidate. There is a seven-second cap on the resident's network priority. The rest of the scene can continue streaming if a transfer stalls. Starting to drive releases that priority immediately. The avatar can still be a placeholder during the greeting on a slow connection.

## Rendering and rejected experiments

WebGL draw counters on the tiled prototype counted triangles across passes including shadow and mirror draws. During forward driving the submitted count fell from about 2.07 million to 1.24 million per frame at 1280 × 800. Calls rose from 556 to 606. The cockpit painted 138 sign textures instead of 406. Rendering keeps the same geometry, lighting, camera distance and shadow settings. Submitted geometry measures GPU work, not displayed FPS.

Delaying only material images for 3.5 seconds left the first resident download at 19.35 seconds on both builds at 3 Mbps. A shader math change showed no consistent improvement under load. Both experiments were discarded. The first row-based map prototype altered key order. The shipped version groups fields in columns and tests exact serialized equality, including order.

## Repeat

Use the same local baseline and candidate servers with [the experiment protocol](../free-roam/program.md). Set `START_TALK=1` for the greeting check in `scripts/benchmark-start.cjs`. Its standard latency is 50 ms. The runner counts audio after the actual hello file is decoded and checks the buffer before accepting a sample.

### Driving cross-check

The fixed `scripts/benchmark-roam.cjs` run used ABBA order, muted audio, five seconds of warmup, then 3.5 seconds per phase. Counts are frames observed via requestAnimationFrame. Each sample had zero browser or asset errors.

| Phase | Baseline frames | Candidate frames | Baseline p95 ms | Candidate p95 ms |
| --- | ---: | ---: | ---: | ---: |
| Cockpit | 421, 420 | 420, 419 | 9.1, 9.1 | 9.2, 9.2 |
| Forward | 406, 406 | 406, 407 | 9.2, 9.2 | 9.1, 9.27 |
| Outside | 330, 421 | 420, 419 | 17.51, 9.3 | 9.11, 9.2 |

The isolated slower exterior run did not repeat. The 120 Hz display limits the headroom for showing a sustained FPS difference. These are desktop measurements. Real mobile hardware, higher latency and a busy GPU can behave differently.

The final 10 Mbps / 50 ms ABBA run enabled controls in 1400 and 1342 ms on main, 1298 and 1360 ms on the candidate. Walking times overlapped (1787 and 1690 ms against 1711 and 1826 ms). The greeting started at 2978 and 2884 ms on main, 2168 and 2257 ms on the candidate. Both candidate recordings began 8 ms after the prompt. This rerun covered the final release bundle after the scenery release trigger moved from the driving button into vehicle entry so it also covers taking a car on foot.

### Storrow Drive regression check

A separate browser check deliberately held the opening resident's GLB request. The EV, HDR and asphalt requests had to stay queued until choosing a driving path and then start while the GLB was still held. Starting on foot and jumping to Storrow Drive released all three within 35 ms of selecting the shortcut. Starting directly in the car released them within 232 ms. After allowing the transfer and accelerating, the two runs showed 14 and 12 MPH with no page or console errors.

# Build horizontal street attributes directly

Roads, sidewalks, markings, parks and water already consist of horizontal triangles with unshared vertices. Their geometry builder fills normals and texture coordinates directly. It uses the position buffer's Float32 coordinates for the cross product, so both windings and collapsed triangles match Three.js.

## Attribute construction

The Node 22 comparison ran the original Three.js geometry path and the new builder six times each in ABBA order on the same surface batches. Position, normal and UV buffers matched byte for byte in all three cities.

| City | Vertices | Main median | Candidate median |
| --- | ---: | ---: | ---: |
| Boston | 280,092 | 6.96 ms | 2.01 ms |
| Fall River | 243,624 | 5.75 ms | 1.42 ms |
| New Bedford | 165,330 | 3.81 ms | 0.98 ms |

The browser diagnostic timed the same geometry code in a clean Boston page, with the service worker disabled so the instrumentation loaded. The desktop sample went from 10.5–10.6 ms to 3.4–3.8 ms. Touch emulation went from 9.2–9.5 ms to 3.3 ms.

## Boston startup

`START_TALK=1 node scripts/benchmark-start.cjs http://127.0.0.1:8793/ http://127.0.0.1:8794/` tested the staged Pages builds in ABBA order using Chrome with Metal on an Apple M4 Pro. The slower repeat used `START_MBPS=1.5`. Both profiles used 50 ms simulated latency.

| Metric | Main | Candidate |
| --- | ---: | ---: |
| Controls at 10 Mbps | 1,222–1,296 ms | 1,213–1,217 ms |
| Walking at 10 Mbps | 1,555–1,691 ms | 1,540–1,549 ms |
| First voiced greeting at 10 Mbps | 2,022–2,151 ms | 2,003–2,012 ms |
| Controls at 1.5 Mbps | 4,112–4,152 ms | 4,136–4,148 ms |
| Walking at 1.5 Mbps | 4,419–4,459 ms | 4,442–4,464 ms |
| First voiced greeting at 1.5 Mbps | 4,884–4,938 ms | 4,922–4,937 ms |

The timed geometry path shows the repeatable startup CPU savings. Total loading at the slower network rate stayed within run-to-run variation.

The cached desktop repeat reached controls in 556–561 ms on main and 550–551 ms on the candidate. The candidate played Avery's first greeting within 2 ms of the Talk prompt on desktop and touch. The recorded answer to the typed coffee question began 14–15 ms after submission. Both optional models remained unloaded.

## Full rendering and traffic

The staged roam benchmark pinned the High preset, 900 m draw distance, shadows and post-processing. Driving p95 ranged from 16.7 to 16.8 ms on main and measured 16.7 ms in both candidate runs. A separate night drive confirmed 45 moving vehicles on each revision and 16.8 ms driving p95 on both. The on-screen accelerator reached 20 mph in the touch pair. The desktop and touch screenshots show the same sidewalk after the spoken reply. The clip follows the same street at night from the cockpit and exterior.

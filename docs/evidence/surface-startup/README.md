# Build street surfaces without unused attributes

The city used to build temporary vertex colors and local UVs for road, sidewalk, park and water triangles. The meshes use a single material color and create their UVs from world coordinates. The new builder emits the same triangle positions in the same order and saves the discarded arrays.

## Surface construction

The Node 22 comparison extracted the actual surface-building blocks from the two releases and ran both against the same prepared geography in each city. Alternating the code eight times per build gave the following median times. The harness compared the complete position arrays, including batch and vertex order, and hashed the GPU position buffers after conversion to Float32.

| City | Main | Candidate | Vertices unchanged | Discarded numbers removed |
| --- | ---: | ---: | ---: | ---: |
| Boston | 23.4 ms | 4.8 ms | 280,092 | 1,400,460 |
| Fall River | 22.6 ms | 6.1 ms | 243,624 | 1,218,120 |
| New Bedford | 14.6 ms | 3.4 ms | 165,330 | 826,650 |

## Boston in the browser

On an Apple M4 Pro with Chrome and Metal, `START_TALK=1 node scripts/benchmark-start.cjs http://127.0.0.1:8789/ http://127.0.0.1:8790/` compared two staged Pages builds in ABBA order. The same run with `START_MBPS=1.5` checked a slower link. All four candidate greetings started within 3–11 ms of Talk appearing. A combined walk, greeting, typed question and cache reload matched the legacy map bitmap and used no optional model files. In the desktop pair the typed coffee answer started in 7 ms on both builds.

| Metric | Main | Candidate |
| --- | ---: | ---: |
| Controls ready at 10 Mbps | 1435, 1441 ms | 1418, 1478 ms |
| Controls ready at 1.5 Mbps | 4254, 4196 ms | 4208, 4171 ms |
| Walking at 1.5 Mbps | 4720, 4556 ms | 4563, 4516 ms |
| First greeting at 1.5 Mbps | 5200, 5024 ms | 5030, 4982 ms |
| Cached controls, desktop smoke | 677 ms | 651 ms |

Browser-level samples overlap, so use the repeatable surface generation result to judge the isolated construction improvement. Desktop and touch screenshots show the same street and NPC after the spoken reply. The gameplay clip shows the same Boston roads through the windshield and outside the vehicle.

A separate attempt to defer the legacy overview canvas preserved its bitmap but showed no repeatable startup benefit. It stayed out of this change.

The `scripts/benchmark-roam.cjs` sequence used the High preset with shadows and post-processing fixed on. Both builds produced 405–407 forward frames in 3.5 seconds. Driving p95 was 9.3 and 10.2 ms on main, 10.1 ms twice on the candidate. Parked and exterior samples reached the 120 Hz limit on both builds. All four runs reported zero page and asset errors.

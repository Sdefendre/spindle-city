# Architecture normal generation

The architecture builder creates independent triangles for walls, roofs, trim, glass and lettering. Each triangle now gets one normal calculation, shared by its three vertices. The calculation reads Float32 positions and rounds the cross product to Float32 before normalizing, matching the order used by the shipped Three.js version.

## Geometry and loading

In cold browser launches, the position, normal, UV and color buffers had identical SHA-256 hashes for every architecture batch. Bounding spheres matched as well.

| City | Batches | Vertices |
| --- | ---: | ---: |
| Boston | 1,076 | 1,327,452 |
| Fall River | 1,610 | 10,213,959 |
| New Bedford | 1,003 | 4,045,467 |

The normal-generation timer covered the original and replacement calls in the actual game. Each median uses four fresh launches per revision and viewport. Startup uses the packaged Pages build with two launches per revision at each network speed. Times are milliseconds from navigation unless specified.

| Boston measurement | Main | Candidate |
| --- | ---: | ---: |
| Normal generation, desktop | 15.90 | 3.35 |
| Normal generation, emulated touch | 15.40 | 3.50 |
| Controls, 10 Mbps and 50 ms | 1,227 | 1,215 |
| Walking, 10 Mbps and 50 ms | 1,573 | 1,541 |
| Audible greeting, 10 Mbps and 50 ms | 2,026 | 1,991 |
| Controls, 1.5 Mbps and 50 ms | 4,157 | 4,150 |
| Walking, 1.5 Mbps and 50 ms | 4,465 | 4,449 |
| Audible greeting, 1.5 Mbps and 50 ms | 4,941 | 4,918 |

The normal-generation reduction is repeatable. The end-to-end differences are small compared with network and browser variance. The gzip bundle increases by 174 bytes in the local Pages pack.

The local HTTP repeat entered controls in 540–548 ms on main and 527–530 ms with the candidate. Emulated touch reached controls on repeat in 460 and 457 ms respectively. A typed coffee question played the recorded reply 6–17 ms after submission across the desktop and touch runs. Both optional language and voice model downloads stayed idle.

## Full rendering and traffic

The Boston comparison used Chrome with Metal, High graphics, a 900 m draw distance, shadows and post-processing. The 22:00 cockpit runs reached 40 mph and directly observed all 45 traffic vehicles moving on both revisions. Main averaged 59.2 FPS on both runs, and the candidate averaged 59.5 and 59.1 FPS. Driving p95 stayed between 16.7 and 16.8 ms. The separate warmed roam comparison also had driving p95 between 16.7 and 16.8 ms. Its candidate runs had two frames over 33.34 ms each, compared with one each on main. The longer night windows had one or two such frames on the candidate and two on main.

At 390 × 844 on the same machine with touch emulation, both revisions reached 40 mph and averaged 59.9 FPS, with 16.8 ms driving p95. The snapshots show the same cockpit and buildings on the packaged builds. [The recording](drive.webm) continues down the street and switches to the exterior view. Chrome with Metal on a single Mac was tested. Physical phones, Safari and sustained thermal performance were outside this comparison.

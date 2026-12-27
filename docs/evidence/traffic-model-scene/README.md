# Detach traffic placeholders after detailed models load

Each civilian car starts with procedural body panels and wheels. Once its detailed model loads, the superseded meshes are removed from the scene graph. The detailed mesh, contact shadow, chassis and suspension pivot stay attached. This skips matrix updates for seven hidden meshes per loaded car in Boston.

In the staged Boston scene, the 45 moving cars had 495 scene nodes on main and 180 on the candidate. Each revision had 45 visible detailed meshes and 45 contact shadows. The timing below covers world-matrix updates for the whole scene, including the rearview mirror pass.

| Per 7.5-second night drive | Main | Candidate |
| --- | ---: | ---: |
| Desktop matrix CPU time | 402.4–456.8 ms | 375.6–422.8 ms |
| Desktop average FPS | 59.1 | 59.2 |
| Desktop driving p95 | 16.7 ms | 16.7–16.8 ms |
| Emulated touch matrix CPU time | 487.5–510.6 ms | 511.1–532.2 ms |
| Emulated touch average FPS | 58.8–59.2 | 59.1–59.7 |
| Emulated touch driving p95 | 16.8 ms | 16.7 ms |

The matrix timings varied across runs. The touch runs processed different numbers of mirror and main-scene updates during the same time window. The scene graph consistently has 315 fewer meshes to visit per matrix pass, while the driving frame times held. The comparison used Chrome with Metal, High graphics, 900 m draw distance, shadows, post-processing, mirrors, and all 45 traffic cars moving. The driver stepped out, got back in, and reached 40 mph. The paired screenshots and [drive clip](drive.webm) show the Boston night cockpit. Touch tests used emulation on the same Mac.

In a frozen scene, restoring the hidden meshes produced an identical rendered canvas and identical world matrices for the visible vehicle meshes. With the GLB requests held during startup, each procedural vehicle stayed visible. Resuming the requests installed the same detailed models in both revisions. The browser then entered a civilian compact, drove it and stepped out with the normal controls on each revision.

The staged Pages build reached Boston controls in 1.266–1.323 s on main and 1.217–1.346 s on the candidate at 10 Mbps and 50 ms latency. At 1.5 Mbps, the ranges were 4.158–4.219 s and 4.141–4.205 s. The walking and first voiced greeting timings overlapped on both profiles.

Cold and service-worker repeat visits on both viewports played Avery's greeting and the recorded answer to a typed question without requesting either optional model. Four warm roam runs measured driving p95 of 16.7–16.8 ms.

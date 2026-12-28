# Keep the city scene root at identity

The city is built in world coordinates. Its root transform stays at identity, so it can keep its existing local matrix. Three.js still updates the scene hierarchy and all moving objects. Road signs and other children that have already baked their local matrices avoid a forced world-matrix update on each pass.

The Boston scene had 406 children with baked matrices. In a frozen rainy cockpit view, all rendered pixels and world matrices matched when the root's automatic local update was toggled. On the final candidate, alternating batches of 600 scene updates had a median of 232.2 ms with the old root behavior and 218.3 ms with the identity root held stable.

| Per 7.5-second Boston night drive in rain | Main | Candidate |
| --- | ---: | ---: |
| Desktop scene matrix CPU time, including mirror passes | 475.6–479.9 ms | 417.1–435.0 ms |
| Desktop driving FPS | 59.2–59.3 | 59.2 |
| Emulated touch scene matrix CPU time, including mirror passes | 560.0 ms | 474.2 ms |
| Emulated touch driving FPS | 60.0 | 60.0 |

Driving p95 held at 16.7–16.8 ms. Each run used the full WebGL renderer with High graphics, 900 m draw distance, mirrors, shadows and post-processing. All 45 traffic cars moved, and the player reached 40 mph. The paired screenshots and [drive clip](drive.webm) show the Boston cockpit in rain. Chrome with Metal ran on one Mac, including touch emulation. Physical phones and Safari were outside the test.

Controls were ready in 1.207–1.217 s on main and 1.204–1.222 s on the candidate at 10 Mbps. At 1.5 Mbps, the corresponding ranges were 4.146–4.151 s and 4.147–4.158 s. Paired cold and cached Boston visits exercised walking, the first audible greeting, and the voiced typed reply using local recordings.

A separate traffic speed-cap trial skipped route scans when a car was already below its minimum turn speed. Its browser CPU timings overlapped and the trial was discarded.

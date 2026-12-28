# Keep merged building transforms fixed

Merged building geometry already uses world-coordinate vertices. Each batch starts with an identity local matrix and requests an initial world update. Later renders can reuse the local matrix. Three.js continues to propagate any changes from the parent. The geometry, materials, shadow flags and collision meshes stay the same.

The Boston scene had 1,076 merged architecture batches. Alternating four batches of 600 updates in the same frozen scene produced identical rendered pixels and object world matrices. Median matrix CPU time went from 196.40 to 163.85 ms on desktop and from 202.45 to 166.45 ms in touch emulation.

| Per 7.5-second rainy Boston night drive | Main | Candidate |
| --- | ---: | ---: |
| Desktop scene matrix CPU time including mirrors | 412.5–428.8 ms | 335.6–342.0 ms |
| Desktop average driving FPS | 59.3 | 59.2–59.3 |
| Emulated touch scene matrix CPU time including mirrors | 492.8 ms | 373.3 ms |
| Emulated touch average driving FPS | 60.0 | 60.0 |

Driving p95 held at 16.7–16.8 ms. Every sample reached 40 mph with 45 moving traffic cars, High WebGL rendering, shadows, mirrors, post-processing and a 900 m draw distance. The paired images and [drive clip](drive.webm) show the Boston night cockpit in rain. The tests used Chrome and Metal on one Mac. Physical phones and Safari were outside the test.

Cold controls at 10 Mbps measured 1.205–1.208 s on main and 1.204–1.212 s on the candidate. At 1.5 Mbps, they measured 4.150–4.151 s and 4.149–4.165 s. Cold and cached visits exercised walking, the audible greeting and voiced typed replies without requesting either optional model.

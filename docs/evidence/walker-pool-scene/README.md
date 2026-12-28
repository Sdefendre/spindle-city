# Detach procedural walkers while their detailed rigs are active

The walker pool remembers the original scene parent when it gives a pedestrian a detailed rig. The procedural root stays available for reassignment. It returns to the same parent when the pedestrian gives up its rig slot.

Boston's seven desktop slots had 497 hidden nodes in their procedural walkers. Four slots under touch emulation had 286. Detaching those nodes reduces the work of updating scene matrices.

| Median CPU time for 600 matrix updates in the same rainy scene | Hidden roots attached | Hidden roots detached |
| --- | ---: | ---: |
| Desktop Chrome | 141.50 ms | 121.65 ms |
| Emulated touch | 136.45 ms | 126.00 ms |

Four batches per condition alternated in each frozen scene. Canvas pixels and visible hand matrices matched. The 7.5-second rainy walks averaged 60 FPS with High rendering, 900 m draw distance, shadows, post-processing and moving traffic. Whole-scene matrix times were 273.8–300.6 ms on desktop main and 250.6–266.9 ms on the candidate. The emulated touch walk measured 304.6 and 307.2 ms. These walks did not show a change in sustained FPS.

Switching from High to Mobile restored the three displaced procedural roots. Switching back to High reassigned all seven detailed slots. The paired images and [gameplay clip](walk.webm) show the rainy Boston sidewalk and the resident's umbrella. The browser tests used Chrome with Metal on one Mac. Physical phones and Safari were outside the test.

The staged Pages bundle kept the 17 other procedural roots on desktop and 20 under touch emulation. Both rainy views still had three open umbrellas and 45 traffic cars. A delayed model download left the procedural characters, umbrellas, first greeting and voiced typed reply available. Detailed residents appeared when the downloads resumed.

The paired startup runs measured cold controls, walking and audible greetings at 10 Mbps and 1.5 Mbps. Cold and service-worker repeat dialogue used the recorded replies without either optional model. The four full-render warm roam runs held 16.7–16.8 ms driving p95.

# Reject distant traffic obstacles earlier

The traffic update checks a car's existing distance bounds before looking at its lane edge. It checks the same nearby cars in fleet order, then applies the existing lane and gap rules.

## Deterministic Boston replay

The Node 22 replay used the shipped Boston road network, a player moving along Park Street, a parked wreck, pedestrians and a fixed seed. High generated 45 moving cars and Mobile generated 16. The replay ran 2,400 updates per build and preset. Every sampled blocker identity, clearance, route, junction reservation, speed and position matched the reference over all updates.

The timing columns show the median of five runs per variant. Each run timed 2,220 traffic updates after 180 warm-up updates.

| Approach | High | Mobile |
| --- | ---: | ---: |
| Main fleet scan | 131.29 ms | 20.14 ms |
| Earlier range check | 100.42 ms | 15.19 ms |
| Direct two-dimensional grid | 63.72 ms | 13.82 ms |
| Scan present rows and columns | 79.61 ms | 17.61 ms |
| Scan present columns with a y check | 68.80 ms | 14.72 ms |

The earlier range check is the shipped variant. The column index raised total traffic CPU time in the 7.5-second browser drives from 42.6–42.7 ms on main to 43.4–45.7 ms. The two-dimensional grid was faster in the Node replay. In the shorter browser drives it averaged about 0.119–0.121 ms per update, close to the earlier range check at 0.115–0.118 ms. The earlier check avoids allocating and sorting candidate lists.

## Startup and local dialogue

`START_TALK=1 node scripts/benchmark-start.cjs http://127.0.0.1:8793/ http://127.0.0.1:8794/` compared staged Pages builds in ABBA order. The slow run used `START_MBPS=1.5`. Both runs simulated 50 ms latency.

| Metric | Main | Candidate |
| --- | ---: | ---: |
| Controls at 10 Mbps | 1,224–1,227 ms | 1,228–1,232 ms |
| Walking at 10 Mbps | 1,566–1,577 ms | 1,567–1,583 ms |
| First voiced greeting at 10 Mbps | 2,026 ms | 2,021–2,033 ms |
| Controls at 1.5 Mbps | 4,157–4,162 ms | 4,157–4,167 ms |
| Walking at 1.5 Mbps | 4,469–4,480 ms | 4,476–4,480 ms |
| First voiced greeting at 1.5 Mbps | 4,945–4,949 ms | 4,947 ms |

The candidate's cached desktop controls were ready in 559–561 ms. Avery's greeting began within 2 ms of the Talk prompt, and the recorded coffee reply began 12–16 ms after submitting the typed question on desktop and touch. Both optional models stayed unloaded.

## Moving traffic with full rendering

The repeated staged roam benchmark pinned the High preset, 900 m draw distance, shadows and post-processing. The two versions produced 203–204 forward frames in 3.5 seconds with 16.7–16.8 ms p95.

An instrumented Boston night drive used the complete WebGL scene in desktop Chrome on an Apple M4 Pro. Each run reached 40 mph and verified that 45 traffic cars moved. Across ABBA samples, the total time inside `updateTraffic` went from 42.73–43.51 ms to 39.86–40.74 ms over 7.5 seconds. Normalized per update, the reduction was about 6%. Driving p95 stayed at 16.67 ms. The paired touch-emulated drive used the on-screen accelerator, and the clip shows the driving and camera transition.

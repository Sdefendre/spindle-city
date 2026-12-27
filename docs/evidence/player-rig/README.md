# Remove the procedural player rig after detailed loading

The procedural player appears while the GLB loads and continues to animate if loading fails. After the detailed mixer is ready, the game attaches the GLB to the existing player root and removes the original procedural children. This stops procedural animation and removes 101 hidden nodes from world-matrix updates.

## Detailed pose and traversal

A Chrome test loaded the real player GLB and ran the same 210 idle, walking, running and look-direction updates. The 83 detailed scene nodes, their poses and shadow flags matched byte for byte across the original and both trial changes.

Each comparison timed animation and world-matrix updates for 1,800 frames after warmup. The table reports the combined median of ten timing samples per version on an Apple M4 Pro.

| Variant | Nodes under player root, including root | Time per 1,800 updates |
| --- | ---: | ---: |
| Keep updating hidden fallback, main | 185 | 25.16 ms |
| Skip the hidden animation | 185 | 23.39 ms |
| Detach the hidden rig | 84 | 15.65 ms |

Detaching also saves the renderer's world-matrix traversal of the hidden branches. The candidate retains the detailed mixer and the same player root placement.

## Startup and dialogue

`START_TALK=1 node scripts/benchmark-start.cjs http://127.0.0.1:8793/ http://127.0.0.1:8794/` compared staged Pages builds in ABBA order. The slower repeat used `START_MBPS=1.5`. Both used 50 ms simulated latency.

| Metric | Main | Candidate |
| --- | ---: | ---: |
| Controls at 10 Mbps | 1,218–1,227 ms | 1,232–1,238 ms |
| Walking at 10 Mbps | 1,544–1,560 ms | 1,562–1,574 ms |
| First voiced greeting at 10 Mbps | 2,001–2,018 ms | 2,026–2,039 ms |
| Controls at 1.5 Mbps | 4,143–4,154 ms | 4,142–4,157 ms |
| Walking at 1.5 Mbps | 4,441–4,480 ms | 4,447–4,460 ms |
| First voiced greeting at 1.5 Mbps | 4,922–4,956 ms | 4,913–4,941 ms |

The candidate’s cached desktop controls appeared in 536–538 ms. Avery’s greeting began within 2 ms of the Talk prompt and the spoken coffee answer began 10–16 ms after submitting the question on desktop and touch. Both optional models stayed unloaded.

## Full rendering and asset failure

Four desktop walks and two touch walks used High rendering, a 900 m view distance, shadows, post-processing and 45 moving traffic cars. The desktop samples each ran 192 player animation and world-matrix updates. Player world-matrix time fell from 6.75–6.89 ms to 3.26–3.55 ms over each walk. Animation time fell from 6.95–7.23 ms to 5.74–5.97 ms. Walking p95 was 16.67 ms across all six runs. The repeated staged cockpit and exterior roam tests had 16.7–16.8 ms forward-driving p95.

The browser proof stepped out of the starting car, reentered, stepped out again and walked with keyboard or touch controls. Blocking both the compact and original player GLB requests exercised the animated procedural fallback in the same drive and walk sequence. The normal-load screenshots and clip show the detailed player after leaving the car.

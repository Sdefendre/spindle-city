# Trace map paths and collect their bounds in one pass

Map preparation collects each shape's bounding box while tracing its existing Canvas path. This removes four temporary coordinate arrays per shape. The path starts, point order, polygon closure and coordinate precision match the original.

## Map preparation

The comparison recorded each path command and bounding box across all three city datasets. Every serialized trace matched, including signed zero. The timing below is the median of ten runs per version on Node 22 using stand-ins for the browser's canvas and Path2D.

| City | Shapes | Vertices | Main | Candidate |
| --- | ---: | ---: | ---: | ---: |
| Boston | 9,838 | 69,223 | 38.80 ms | 27.86 ms |
| Fall River | 13,375 | 105,165 | 54.32 ms | 37.80 ms |
| New Bedford | 10,003 | 78,075 | 38.50 ms | 26.00 ms |

The first loop variant took longer in the Boston Node sample. The retained version reads the two coordinates directly and reuses local references to the min and max functions.

Chrome with Metal on an Apple M4 Pro ran the staged Pages builds in alternating order with native Canvas and Path2D. The Boston geography factory's cold median went from 19.95 to 15.80 ms on desktop. The touch viewport went from 18.25 to 14.75 ms. Each run used a new browser profile and the same serialized Boston dataset.

## Startup and dialogue

`START_TALK=1 node scripts/benchmark-start.cjs http://127.0.0.1:8793/ http://127.0.0.1:8794/` calls the staged Pages builds in ABBA order. The slower run used `START_MBPS=1.5`. Both simulated 50 ms latency.

| Metric | Main | Candidate |
| --- | ---: | ---: |
| Controls at 10 Mbps | 1,227–1,266 ms | 1,230–1,241 ms |
| Walking at 10 Mbps | 1,557–1,632 ms | 1,574–1,580 ms |
| First voiced greeting at 10 Mbps | 2,017–2,080 ms | 2,030–2,031 ms |
| Controls at 1.5 Mbps | 4,159–4,161 ms | 4,163–4,172 ms |
| Walking at 1.5 Mbps | 4,487–4,500 ms | 4,473–4,492 ms |
| First voiced greeting at 1.5 Mbps | 4,955–4,977 ms | 4,944–4,962 ms |

On a repeat desktop visit, the geography factory's median fell from 16.70 to 11.65 ms. The candidate's cached desktop controls appeared in 560–639 ms. The first greeting began within 2 ms of the Talk prompt, and the spoken coffee answer began 11–17 ms after the typed question on desktop and touch. Both optional models stayed unloaded. Total startup timings overlapped in both network profiles.

## Full rendering and traffic

The staged roam sequence pinned High graphics, a 900 m view distance, shadows and post-processing. Both builds had 16.70–16.78 ms forward-driving p95 across the four runs. The night checks confirmed that all 45 traffic cars moved on desktop and touch. In the night checks, driving p95 was 16.7–16.8 ms across desktop and touch. The touch accelerator reached 20 mph. The committed images show the same street beside Avery after the spoken reply, and the clip shows a night drive and camera switch.

# Use the road center for pedestrian range checks

Boston pedestrians use the road center to decide whether to run the nearby walking-path checks. The range check now projects directly onto the route segment. The sidewalk frame still controls lane position, corner offsets and character placement.

The browser compared both calculations at each of 5,208 range checks in a staged Boston walk with moving traffic. All distances matched exactly. An additional replay used 274 inputs from that walk. Across two passes on each revision, 274,000 checks took 31.83–33.39 ms on main and 8.05–8.10 ms on the candidate in Node 22. Tests also cover route ends, duplicate map points, a bend and a route with no usable segment.

| CPU time for 10,824 checks in each 7.5-second walk | Main | Candidate |
| --- | ---: | ---: |
| Desktop Chrome | 2.3, 2.8 ms | 1.4, 2.5 ms |
| Emulated touch | 2.8, 2.9 ms | 1.9, 2.1 ms |

The timer covers the range calculation. The desktop measurements overlap. Each walk averaged 60 FPS with a 16.7–16.8 ms p95 and 44 or 45 moving traffic cars. The paired screenshots and [walk clip](walk.webm) show the route, player and approaching residents with High rendering, 900 m draw distance, shadows and post-processing. The browser tests used Chrome with Metal on one Mac. Physical phones and Safari were outside the test.

The staged Pages build reached Boston controls in 1.207–1.212 s on main and 1.201–1.213 s on the candidate at 10 Mbps and 50 ms. On the 1.5 Mbps profile the ranges were 4.142–4.157 s and 4.144–4.149 s. The cold walking and voiced greeting times also held on both profiles.

Four full-render warm roam samples had driving p95 of 16.7–16.8 ms. The Boston night cockpit check also measured 16.7–16.8 ms driving p95 with all 45 traffic cars moving. Cold and service-worker repeat visits walked up to Avery, played the local greeting, and answered the typed food question with recorded speech on desktop and emulated touch. The visits used neither optional model.

Filtering visible pedestrians once per frame in the traffic loop was also tested separately. The per-update browser timings overlapped, so that experiment was discarded.

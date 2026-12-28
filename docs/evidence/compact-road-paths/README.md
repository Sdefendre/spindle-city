# Ship a smaller Boston map

The Pages build puts the first point of each map feature in its own stream. The road encoder also predicts each step from the preceding step and stores the signed difference. The decoder reconstructs the original coordinates and feature order.

| Staged Boston startup measurement | Main | Candidate |
| --- | ---: | ---: |
| Boston map gzip size | 251,242 bytes | 242,617 bytes |
| Controls ready at 10 Mbps | 1.160–1.161 s | 1.152–1.154 s |
| Controls ready at 1.5 Mbps | 4.095–4.104 s | 4.038–4.056 s |
| Walking after choosing Walk at 1.5 Mbps | 4.400–4.409 s | 4.344–4.366 s |
| First voiced greeting at 1.5 Mbps | 4.862–4.872 s | 4.811–4.833 s |

Startup used fresh Chrome profiles with 50 ms simulated latency in baseline, candidate, candidate, baseline order. The compressed map saves 8,625 bytes. The staged decoded Boston map matched every field, path, vertex and ordering in the original map. The browser loaded the new map, built the geography once and entered walking. A simulated missing compact asset loaded the original Boston map and produced the same data.

Standard and High-render roaming held 16.7–16.8 ms driving p95. The 7.5-second rainy night cockpit runs reached 40 mph with 45 moving cars and used High rendering, shadows, mirrors, post-processing and a 900 m draw distance. Desktop driving averaged 59.2 FPS on main and 59.3 FPS on the candidate. Emulated touch averaged 59.9 FPS on both. Rainy walking held 60 FPS. The paired images and [driving clip](drive.webm) show the same route.

Both builds played Avery's audible approach greeting and recorded typed reply on cold and cached visits without either optional model.

An update from the previous service worker activated the new map and removed the old map from Cache Storage. After clearing the browser HTTP cache, a new revisit received the compact map through the worker with zero network bytes. Synthetic road paths at the grid limits round-tripped with exact coordinates and field order. Five malformed streams were rejected.

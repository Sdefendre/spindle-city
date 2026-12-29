# Ship a smaller Three.js startup bundle

The game now imports the Three.js members used by the play loop, world extras and garage directly. These modules all use the same vendored Three.js instance as the renderer and model loaders. The Pages build can omit the exports that the game never uses.

| Packaged game | Main | Candidate |
| --- | ---: | ---: |
| Gzipped startup JS | 373,828 bytes | 343,919 bytes |
| Bundled modules | 76 | 76 |

| Cold staged Boston test | Main | Candidate |
| --- | ---: | ---: |
| Desktop controls, 1.5 Mbps | 4.097–4.559 s | 3.911–3.928 s |
| Desktop first audible greeting, 1.5 Mbps | 5.041–5.663 s | 4.854–4.867 s |
| Touch controls, 1.5 Mbps | 4.023–4.108 s | 3.845–3.869 s |
| Touch first audible greeting, 1.5 Mbps | 4.912–5.004 s | 4.726–4.748 s |
| Desktop controls, 10 Mbps | 1.156–1.223 s | 1.124–1.129 s |
| Touch controls, 10 Mbps | 1.081–1.083 s | 1.044–1.045 s |

The staged Pages benchmark used fresh Chrome profiles, 50 ms latency and baseline, candidate, candidate, baseline order. The touch runs tapped Walk on a 390 × 844 viewport, then held the walk key to reach the local. The first greeting time is the decoded-sample estimate produced by the startup benchmark. The table retains both desktop baseline samples, including the slower first run.

Each compact map is byte-identical to the previous publication. Cold visits and controlled repeats played Avery's greeting and typed answer with both optional models unloaded. A repeat after clearing the HTTP cache loaded the bundle and map from Cache Storage. The paired screenshots show Avery answering a typed question in the staged game.

With a simulated retired bundle URL, Boston loaded through the original entry module and walked. Boston and New Bedford both started driving when the bundle and compact map URLs were retired together. Fall River walked after retrying the original map with the packaged game.

# Start pedestrian rig slots empty

City rig slots start as hidden groups. A slot takes over an existing pedestrian only after its detailed model has loaded. The crowd continues to use its ordinary pedestrians while models load or if a model fails. Standalone NPC creation still provides an immediate procedural body.

| Boston walker pool initialization | Main | Candidate |
| --- | ---: | ---: |
| Desktop CPU time | 3.5–3.7 ms | 0.2 ms |
| Touch emulation CPU time | 2.1–2.2 ms | 0.1–0.2 ms |
| Desktop fallback nodes created | 483 | 0 |
| Touch fallback nodes created | 276 | 0 |
| Desktop fallback geometry buffers | 1,548,680 bytes | 0 bytes |
| Touch fallback geometry buffers | 884,960 bytes | 0 bytes |

The timing is the wall-clock duration of the synchronous walker pool construction in four alternating navigations per viewport. Geometry totals count unique backing buffers for the fallback mesh attributes and indices. They exclude object, material and texture overhead.

Both variants loaded the same seven desktop rigs and four touch-emulated rigs. The loaded pools kept the same 33 and 30 skinned meshes and animated in the rain. Holding the GLB requests left ordinary pedestrians visible. The frozen image matched pixel for pixel when hidden fallback children were removed. Releasing the requests restored detailed pedestrians. Failed requests left the ordinary crowd visible and released all rig reservations.

Staged Pages controls were ready in 1.20–1.24 s at 10 Mbps and 4.14–4.16 s at 1.5 Mbps across both builds. Standard and High-render driving runs kept 16.7–16.8 ms p95. Cold and cached Boston visits verified walking, Avery's non-silent greeting and a recorded reply to a typed question without an optional model download.

The desktop quality control cycled from High to Mobile and back, returning from seven assigned rigs to four and back to seven. The [recorded walk](walk.webm) and paired screenshots show the rainy Boston route on the same Mac. The touch viewport used Chrome emulation.

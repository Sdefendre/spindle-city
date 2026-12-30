# Cull distant camera wall meshes

Static colliders reuse the exact position bounds already collected while building the city. The chase and third-person walking cameras skip wall batches outside the finite camera segment. The remaining meshes use Three.js raycasting in their original order. An architecture parent with a world transform uses ordinary raycasting.

## Camera obstruction work

| Ray replay | Main µs per ray | Local box only | Candidate | Rays | Wall hits |
| --- | ---: | ---: | ---: | ---: | ---: |
| Desktop | 223.2 | 206.4 | 160.3 | 4,161 | 480 |
| Emulated touch | 225.7 | 208.2 | 161.6 | 4,170 | 480 |

Each result is the median of four Chrome replays per variant in a loaded Boston High scene. The sequence combines real moving chase and on-foot wall-contact rays with mapped sweeps along Beacon, Salem, Tremont, Congress and Storrow. The exterior camera returned identical hit distances and misses for every ray. Repeated full-render captures of the same frozen wall-contact view varied even with the original probe, so the rendered captures serve as a visual check. The wall-contact camera positions match exactly when recalculated from the returned distances. The name “Emulated touch” refers to Chrome touch input at 390×844. Offline checks matched the ordered geometry, materials and world matrices in all three cities and verified exact bounding boxes for 842 Boston, 1,484 Fall River and 954 New Bedford wall meshes.

## Frame times with full rendering

| High, rainy Boston at night | Main drive FPS | Candidate drive FPS | Candidate drive p95 | Candidate moving cars |
| --- | ---: | ---: | ---: | ---: |
| Desktop | 59.2 | 59.2 | 16.8 ms | 45 |
| Emulated touch | 59.6 | 58.9 | 16.8 ms | 45 |

The cockpit table shows median drive FPS and the higher p95 across two runs per build and input. Both inputs drove, exited and re-entered the vehicle at night in rain with shadows, postprocessing, a 900 m view distance and 45 detailed traffic cars. Eight Standard and High roam runs recorded 16.7–16.8 ms forward-drive p95 with zero page or asset errors. Six uncapped High chase runs per build averaged 141.6 → 143.5 FPS, with median run p95 of 9.15 → 8.95 ms. Four baseline-only repeats ranged from 110.2 to 155.9 FPS. These browser FPS results include the cost of rendering and traffic.

## Boston startup and quick chat

The staged Pages startup harness used fresh profiles, 50 ms added latency and four runs per build per connection and input. Cells show medians. The first greeting combines source start with decoded onset.

| Simulated link and input | Controls-ready | Walking | First audible greeting |
| --- | ---: | ---: | ---: |
| 10 Mbps, desktop | 1065.0 → 1065.5 ms | 1368.0 → 1376.5 ms | 1881.5 → 1882.0 ms |
| 10 Mbps, emulated touch | 982.0 → 977.5 ms | 1236.5 → 1220.5 ms | 1748.5 → 1736.0 ms |
| 1.5 Mbps, desktop | 3839.0 → 3836.0 ms | 4130.0 → 4123.5 ms | 4653.5 → 4649.5 ms |
| 1.5 Mbps, emulated touch | 3749.5 → 3763.5 ms | 3980.0 → 4000.0 ms | 4506.0 → 4531.0 ms |

Candidate repeat controls were ready in 0.397–0.412 s on desktop and 0.326–0.327 s on emulated touch. Repeat visits used Cache Storage for the map and game bundle. The touch test cleared the HTTP cache before reloading. Recorded replies reached the audio graph 53–79 ms after submission. The harness used a silent sink and both optional models stayed off.

# Shared NPC skin palettes

The three Boston resident models with multiple mesh primitives now reuse
the source skin's bone palette within each NPC. Each mesh keeps its bind
matrices, and separate residents keep separate bones.

A staged Chromium and Metal fixture loaded the actual casual woman,
workwear man and jacket man. In each of its four poses, both camera views
matched byte for byte. All 460,380 evaluated vertex positions and the
per-mesh bind matrices matched. A second copy of the woman had independent
bones and palettes. The fixture did the following with shadows enabled.

| Measurement | Main | Candidate |
| --- | ---: | ---: |
| Skinned mesh parts | 29 | 29 |
| Palette updates per camera render | 29 | 3 |
| WebGL bone texture uploads per camera render | 29 | 3 |
| Bone texture bytes per camera render | 185,600 | 19,200 |
| Median CPU time for 300 palette update passes | 11.05 ms | 1.40 ms |

The CPU measurement isolates palette updates. Full-game frame timings
come from the separate drive tests below.

## Staged startup

The desktop and touch runs used a 1.5 Mbps line with 50 ms latency.
Each input had two runs per build in alternating order. The greeting
endpoint includes the onset of the existing decoded recording.

| Median time from navigation | Desktop before | Desktop after | Touch before | Touch after |
| --- | ---: | ---: | ---: | ---: |
| Controls ready | 3,764 ms | 3,748 ms | 3,662 ms | 3,665 ms |
| Walking | 4,098 ms | 4,066 ms | 3,949 ms | 3,946 ms |
| First audible greeting | 4,631 ms | 4,598 ms | 4,486 ms | 4,485 ms |

[Desktop before](before/desktop.png) · [Desktop after](after/desktop.png) ·

[Touch before](before/mobile.png) · [Touch after](after/mobile.png)



[Before walk and conversation](before/boston-walk.webm) · [After walk and conversation](after/boston-walk.webm)

## Boston walking and driving

In normal Boston play, the conversation camera rendered two nine-part
residents using 18 palettes before and two after. The player's 11 mesh
parts used one separate palette in both builds. Both inputs heard the
existing greeting and typed reply on fresh and repeat visits with the
optional AI and speech downloads off. Repeat visits used the cached map.

The standard warm driving benchmark gave forward p95 frame times of
16.7, 16.7, 16.8 and 16.7 ms in baseline, candidate, candidate, baseline order.
With High graphics, shadows and post-processing, all 45 detailed traffic
cars moved during the rainy-night cockpit runs and the player exited and
re-entered the car.

| Rainy night forward drive | Desktop before | Desktop after | Touch before | Touch after |
| --- | ---: | ---: | ---: | ---: |
| FPS | 59.1 | 59.3 | 60.0 | 60.0 |
| p95 frame time | 16.8 ms | 16.8 ms | 16.8 ms | 16.8 ms |

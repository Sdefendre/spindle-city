# Start recorded NPC speech sooner

The voice player can now skip up to 500 ms of quiet lead-in on a recorded clip. It checks each channel against the existing quiet threshold and retains at least 25 ms before signal for every additional skip. Existing approach offsets still apply when their lead-in is already tight. Both audio playback and mouth animation use the same offset.

## Observed speech onset

| Samira’s Boston quick chat | Approach greeting | Chat opened | Typed name reply | Typed food reply |
| --- | ---: | ---: | ---: | ---: |
| Desktop | 157 → 50.5 ms | 170 → 73 ms | 146.5 → 64 ms | 180.5 → 56.5 ms |
| Emulated touch | 157.5 → 49 ms | 164.5 → 80 ms | 149 → 64 ms | 181 → 64.5 ms |

Each cell shows the median of two runs per build. The controlled Boston sidewalk fixture placed the player 9.2 map units from Samira. Normal keyboard and touch movement triggered her greeting. The browser then opened chat and submitted questions through the game UI. The measured interval ends when the playback analyser first sees a sample above 0.01. The tests left both optional model downloads off, checked spoken clips against their captions, and used a silent audio sink. The packed site separately exercised Avery’s regular walk-in path. All four measured Avery offsets matched.

All 432 MP3s matched byte for byte. Chromium checks at 44.1 and 48 kHz compared rendered samples from the selected offset through the end against the same suffix of the original decoded buffer. Exactly 134 recordings advanced at each rate, including 20 approach greetings. The saved lead-in averaged 32.0 ms per recording across the full bank and reached 200 ms on the longest affected clip. The 400 ms experiment covered the same 134 clips and gave 80 of them smaller gains in the decoded replay.

## Boston startup and repeat quick chat

The staged Pages harness used fresh profiles, 50 ms added latency and four runs per build at each connection speed and input. The first greeting combines source start with decoded onset.

| Simulated link and input | Controls ready | Walking | First audible greeting |
| --- | ---: | ---: | ---: |
| 10 Mbps, desktop | 1057.0 → 1060.0 ms | 1360.0 → 1364.5 ms | 1875.0 → 1874.0 ms |
| 10 Mbps, emulated touch | 973.0 → 972.0 ms | 1226.5 → 1227.5 ms | 1739.5 → 1741.0 ms |
| 1.5 Mbps, desktop | 3813.5 → 3815.5 ms | 4095.0 → 4097.5 ms | 4622.0 → 4622.5 ms |
| 1.5 Mbps, emulated touch | 3727.5 → 3737.5 ms | 3953.5 → 3963.5 ms | 4481.5 → 4490.5 ms |

Candidate repeat controls were ready in 0.400–0.403 s on desktop and 0.327–0.330 s on emulated touch. Repeat visits used Cache Storage for the map and bundle, with the touch test clearing the HTTP cache. Avery’s recorded food reply reached the audio graph 60–82 ms after typed submission. Both optional downloads stayed off.

## Frame times with full rendering

| High, rainy Boston at night | Main drive FPS | Candidate drive FPS | Candidate drive p95 | Candidate moving cars |
| --- | ---: | ---: | ---: | ---: |
| Desktop | 59.2 | 59.2 | 16.8 ms | 45 |
| Emulated touch | 59.2 | 60.0 | 16.7 ms | 45 |

Both inputs drove, exited and re-entered the vehicle with shadows, postprocessing, a 900 m viewing distance and 45 detailed traffic cars. Eight Standard and High roam runs recorded 16.7–16.8 ms forward-drive p95 with zero page or asset errors. Four uncapped High chase runs per build averaged 141.4 → 144.8 FPS, with median run p95 of 8.85 → 7.85 ms. Four baseline-only repeats ranged from 142.5 to 151.9 FPS. Touch used Chrome emulation.

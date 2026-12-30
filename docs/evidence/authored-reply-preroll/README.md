# Shorten the quiet lead-in on recorded NPC replies

Conversation greetings and recorded replies can skip more of the silent lead-in. The player checks every channel against the existing quiet threshold. A longer skip retains at least 25 ms before the first sample to cross that threshold and is capped at 300 ms. The optional speech model, mouth clock and automatic approach greeting keep their existing behavior.

Chromium decoded all 432 original recordings at 44.1 and 48 kHz. The 408 conversation clips started 6.9–100 ms closer to the first audible sample, with a median reduction of 61.0 ms. The 24 approach greetings used their previous offsets. Every rendered suffix matched the same region in the original decoded buffer. All MP3 files matched byte for byte.

## Spoken quick chat in Boston

Four fresh Chrome contexts per build and input alternated the stages in both orders. The scripted inputs walked to Avery Chen, heard the automatic greeting, opened the dialogue and waited for that greeting before typing each question. Cells show medians from the prompt, open input or submit event to the first sample above 0.01 observed in the running Web Audio graph. The analyser used a silent sink. Every caption and clip identity matched, and neither optional model loaded.

| Boston action to first non-silent audio | Desktop | Emulated touch |
| --- | ---: | ---: |
| Approach greeting | 65.5 → 66.0 ms | 66.5 → 66.0 ms |
| Open conversation | 159.0 → 93.5 ms | 165.0 → 99.0 ms |
| Ask for the resident’s name | 172.5 → 97.0 ms | 166.0 → 98.5 ms |
| Ask for coffee | 164.0 → 72.5 ms | 165.0 → 65.0 ms |

## Boston startup and warm visits

The staged Pages startup harness used fresh profiles, 50 ms added latency and four runs per build for each connection and input. Cells show medians. The first greeting combines source start with decoded onset.

| Simulated link and input | Controls-ready | Walking | First audible greeting |
| --- | ---: | ---: | ---: |
| 10 Mbps, desktop | 1064.0 → 1070.5 ms | 1380.5 → 1382.0 ms | 1888.0 → 1894.5 ms |
| 10 Mbps, emulated touch | 986.5 → 978.5 ms | 1250.5 → 1249.0 ms | 1754.0 → 1758.0 ms |
| 1.5 Mbps, desktop | 3839.5 → 3851.0 ms | 4133.0 → 4150.5 ms | 4660.5 → 4674.5 ms |
| 1.5 Mbps, emulated touch | 3753.0 → 3756.0 ms | 4003.0 → 3991.0 ms | 4534.5 → 4521.0 ms |

Candidate repeat controls were ready in 0.413–0.420 s on desktop and 0.333–0.334 s on emulated touch. Both served the map and game bundle from Cache Storage on repeat. The touch test cleared the HTTP cache before reloading. In the ordinary navigation-to-chat run, fresh recorded food replies reached the audio graph after 61–83 ms.

## Full rendering and traffic

| High, rainy Boston at night | Main drive FPS | Candidate drive FPS | Candidate drive p95 | Candidate moving traffic |
| --- | ---: | ---: | ---: | ---: |
| Desktop | 59.2 | 59.5 | 16.7 ms | 45 |
| Emulated touch | 60 | 60 | 16.7 ms | 45 |

The rainy night cockpit used High with shadows, postprocessing and a 900 m view distance. Desktop and touch drove through moving traffic, exited the truck and re-entered it. Standard and High desktop roam measured 16.7–16.8 ms forward-drive p95 with zero page or asset errors. Six uncapped High chase runs per build averaged 251.9 → 254.4 FPS, with median run p95 of 4.55 → 4.55 ms. Baseline-only repeats ranged from 252.4 to 260.7 FPS.

Before and after captures show the same quick-chat exchange. The conversation exercise matched the staged HTML, game bundle and Boston map.

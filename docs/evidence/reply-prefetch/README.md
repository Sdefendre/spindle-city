# Warm one voiced quick reply during typing

Quick chat classifies the draft in the browser and can warm one existing MP3 after it points to the same reply for 150 ms. A pending greeting download gets the connection first. When the player submits, the full text and conversation history select the reply through the usual classifier. A completed matching fetch supplies the recording. An unfinished or mismatched hint is canceled so the selected audio can use the existing high-priority request.

## First typed reply in Boston

| Samira’s Boston quick chat | Open to audible greeting | Submit to audible reply | Open to audible reply |
| --- | ---: | ---: | ---: |
| Desktop, 1.5 Mbps | 362 → 349.5 ms | 263 → 64.5 ms | 2287.5 → 2065.5 ms |
| Emulated touch, 1.5 Mbps | 357 → 347 ms | 264.5 → 57 ms | 2306.5 → 2097 ms |
| Desktop, 10 Mbps | 158 → 154 ms | 130 → 47 ms | 1941 → 1855 ms |
| Emulated touch, 10 Mbps | 149 → 150 ms | 132 → 65 ms | 1966 → 1900 ms |

The paired packed builds used the same test-only spawn placement 9.2 map units from Samira. The game’s keyboard or touch joystick moved the player the rest of the way, and the game opened the actual dialog. Chromium then entered “Where can I find coffee?” at 65 ms per key with a simulated 50 ms network round trip. At 1.5 Mbps there were two runs per build and input in alternating order. At 10 Mbps there was one per build and input. The slower link and the faster link both issued one food request per paced question. The stage checks matched the packed HTML, game and map bytes and heard the existing grilled-cheese clip at its expected playback offset. The tests used a silent sink and both optional downloads stayed off.

| Desktop at 1.5 Mbps | Main submit to audio | Candidate submit to audio |
| --- | ---: | ---: |
| Paste and submit | 246 ms | 264 ms |
| Replace a typed question | 247 ms | 263 ms |
| Simulate a stalled matching hint | 264 ms | 264 ms |

Changing the drafted question started one name request in the test. It was canceled after 32 ms with zero transferred bytes. The stalled-hint fixture held the low-priority fetch without a response body. Submission canceled it and issued the normal request.

| Service-worker-controlled touch | First visit | Repeat visit | Food in Cache Storage before repeat typing |
| --- | ---: | ---: | --- |
| Base | 64 ms | 65 ms | Yes |
| Candidate | 64 ms | 66 ms | No |

The local repeat test used the same browser context, cleared the HTTP cache and checked Cache Storage before typing. The candidate repeat showed a Cache Storage miss for the food clip before typing and reached audio in 66 ms on loopback. The paced slow-link and fallback comparisons blocked service workers. The earlier alternative of sending multiple reply clips together would move around 400 KB for a complete resident bank. A loopback greeting-and-food pack improved food availability only if players waited long enough before asking. The selected experiment sends only the clip identified by the draft.

## Startup and repeat quick chat

The staged Pages harness used fresh profiles, 50 ms added latency and four runs per build at each connection speed and input. A third alternating block increased the 1.5 Mbps touch sample to six runs per build. The first greeting combines source start and decoded onset.

| Simulated link and input | Controls ready | Walking | First audible greeting |
| --- | ---: | ---: | ---: |
| 10 Mbps, desktop | 1272.5 → 1156.5 ms | 1771.0 → 1664.0 ms | 2266.0 → 2164.5 ms |
| 10 Mbps, emulated touch | 1047.0 → 1062.5 ms | 1498.0 → 1483.5 ms | 1980.0 → 1978.0 ms |
| 1.5 Mbps, desktop | 4015.0 → 3929.5 ms | 4771.5 → 4372.5 ms | 5279.5 → 4898.5 ms |
| 1.5 Mbps, emulated touch | 3803.0 → 3799.5 ms | 4177.0 → 4176.0 ms | 4698.0 → 4686.5 ms |

Candidate repeat controls were ready in 0.516–0.527 s on desktop and 0.423–0.452 s on emulated touch. Repeat visits used the cached map and bundle. In the ordinary walk-in benchmark, Avery’s recorded food reply reached the audio graph 59–82 ms after submission.

## Full rendering with moving traffic

| High, rainy Boston at night | Main drive FPS | Candidate drive FPS | Candidate drive p95 | Candidate moving cars |
| --- | ---: | ---: | ---: | ---: |
| Desktop | 59.2 | 59.9 | 16.8 ms | 45 |
| Emulated touch | 60.0 | 59.1 | 16.7 ms | 45 |

Both inputs drove, exited and re-entered the vehicle with shadows, postprocessing, a 900 m viewing distance and 45 detailed traffic cars. Eight Standard and High roam runs recorded 16.7–16.8 ms forward-drive p95 with zero page or asset errors. Four uncapped High chase runs per build averaged 139.4 → 134.3 FPS and had a median run p95 of 9.85 → 8.85 ms. Four baseline-only repeats ranged from 138.4 to 149.9 FPS. Touch used Chrome emulation.

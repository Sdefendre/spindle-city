# Shorten the quiet lead-in of automatic NPC greetings

When a resident automatically says hello as the player approaches, the voice can skip 300 ms of quiet lead-in. The existing quiet-sample guard applies to every channel. The playback offset is 200 ms if only the shorter prefix qualifies and zero if that prefix contains speech or the recording is too short. The mouth animation uses the selected playback offset.

The browser checked all 24 automatic hellos at 44.1 and 48 kHz. Eleven qualified for 300 ms and thirteen used 200 ms at both rates. Each offline rendered suffix matched its decoded source samples exactly. The 432 recorded MP3 files and all three compact maps were byte-identical. The staged game bundle gained 27 gzip bytes.

## Boston speech timing

| Boston, Talk prompt to audible hello | Main | Candidate |
| --- | ---: | ---: |
| Avery, fresh desktop | 166–167 ms | 65–66 ms |
| Avery, fresh emulated touch | 161–167 ms | 64–66 ms |
| Avery, cached desktop | 157–174 ms | 67–69 ms |
| Avery, cached emulated touch | 164–166 ms | 63–66 ms |
| Avery, repeat after browser HTTP cache clear | 160 ms | 61 ms |
| Samira, normal approach | 265 ms | 166 ms |
| Samira, stalled approach request | 282 ms | 164 ms |

The test recorded the first sample over the 0.01 threshold from the playing Web Audio graph with a silent sink. The Avery runs used the real packaged game and familiar spawn. The Samira test used a repeatable sidewalk approach; the stalled run delayed the low-priority prefetch and let the normal demand request replace it. The candidate's fresh desktop typed replies started speaking in 161–162 ms after submission, with their original 200 ms offset. Explicit conversation greetings and custom worker output retain their previous playback behavior. Both optional model downloads stayed off.

## Staged Pages startup

Fresh profiles ran in baseline, candidate, candidate, baseline order with 50 ms added latency. The first speech column measures navigation to the decoded audible onset. The separate prompt-to-speech table reports observed audio-graph timings. Touch uses Chromium emulation on the same Mac.

| Simulated link and input | Main controls | Candidate controls | Candidate walking | Candidate first speech |
| --- | ---: | ---: | ---: | ---: |
| 10 Mbps, desktop | 1.141–1.224 s | 1.133–1.143 s | 1.534–1.555 s | 2.020–2.034 s |
| 10 Mbps, emulated touch | 1.038–1.061 s | 1.039–1.040 s | 1.335–1.363 s | 1.831–1.842 s |
| 1.5 Mbps, desktop | 3.902–3.933 s | 3.902–3.923 s | 4.244–4.273 s | 4.756–4.774 s |
| 1.5 Mbps, emulated touch | 3.799–3.803 s | 3.805–3.806 s | 4.083–4.090 s | 4.588–4.611 s |

The [Boston conversation clip](walk.webm) shows walking up to Avery, opening quick chat and receiving a typed answer. The playback timing measurements are in the tables.

## Full-render traffic

| High, rainy Boston at night | Main drive FPS | Candidate drive FPS | Candidate drive p95 | Candidate moving traffic |
| --- | ---: | ---: | ---: | ---: |
| Desktop | 59.1 | 59.3 | 16.8 ms | 45 |
| Emulated touch | 60 | 60 | 16.7 ms | 45 |

High rainy night used a 900 m view distance, shadows and postprocessing, with 45 detailed moving cars. Both input tests drove, stepped out and re-entered. Standard and High desktop roam tests measured 16.7–16.8 ms forward-driving p95 with zero page or asset errors. Six uncapped High chase runs per build averaged 158.9 → 162.6 FPS, with median-of-run p95 at 7.95 → 7.15 ms. Same-build repeats ranged from 137.3 to 169.9 FPS.

# Prioritize the greeting when the player reaches a resident

On the public release, Samira’s 14.9 KB hello MP3 took 30.017 seconds to complete on a low-priority request during a cold raw-module load. A separate packaged repeat reached the Talk prompt and waited more than 15 seconds for audio. A finished low-priority clip can play immediately. If its request is pending when the Talk prompt appears, the game cancels it and starts the player-facing request at high priority.

## Reproduction

Chrome approached Samira on the same real Boston sidewalk in each run. The harness held the first hello request for 4.2 seconds and allowed replacement requests through normally. Timings measure from “Talk to Samira” to playback of her non-silent MP3 in Web Audio.

| View | Main | Candidate |
| --- | ---: | ---: |
| Desktop, two runs per version | 2,639–2,684 ms | 16–17 ms |
| Emulated touch | 2,753 ms | 17 ms |

In the three candidate tests, the original request ended without downloading an audio body. One 14,853-byte replacement completed on each run. The test then asked a food question and heard Samira’s matching recorded reply. The before/after images show her actual dialogue on desktop and emulated touch. The [walk recording](approach.webm) shows reaching the resident and seeing her reply. Browser instrumentation measured the audio playback separately.

A second pair with an 800 ms delay let the speculative MP3 complete during the walk. Each revision made one request and spoke 18 and 16 ms after the prompt respectively. The muted runs made zero resident requests. The packaged cold and first-repeat dialogue checks used the resident-specific captions and MP3s with both optional downloads idle. The emulated touch repeats reached Samira about 6.6 seconds after walking began. Both played her ready hello 3 ms after the Talk prompt.

In four packaged launches at 10 Mbps and 50 ms latency, controls appeared after 1.222–1.230 s on main and 1.216–1.222 s on the candidate. At 1.5 Mbps the ranges were 4.143–4.145 s and 4.139–4.158 s. The fresh profiles also walked and played the opening resident’s non-silent MP3.

At High graphics with 900 m draw distance, shadows and post-processing, all 45 traffic cars moved during the Boston nighttime checks. Both short desktop runs averaged 57.8 FPS and both touch runs averaged 59.6 FPS, with p95 between 16.7 and 16.8 ms. The warm roam driving p95 was 16.7 ms on main and 16.8 ms with the candidate. Chrome on a Mac and touch emulation were tested. Physical phones and Safari are unverified.
